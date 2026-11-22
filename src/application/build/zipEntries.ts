import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

/**
 * Just enough ZIP to edit a text entry in a file Pandoc wrote (DOCX, EPUB).
 * No ZIP64, encryption or multi-disk support: Pandoc writes none of those.
 */

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_RECORD = 0x06054b50;
const LOCAL_SIZE = 30;
const CENTRAL_SIZE = 46;
const END_SIZE = 22;
/** Flag bit 3: sizes follow the data. Cleared, because sizes go in the header here. */
const DATA_DESCRIPTOR_FLAG = 0x0008;

type Entry = {
  central: Buffer;
  name: Buffer;
  method: number;
  localOffset: number;
  data: Buffer;
};

function readEntries(zip: Buffer): Entry[] {
  let end = zip.length - END_SIZE;
  while (end >= 0 && zip.readUInt32LE(end) !== END_RECORD) end--;
  if (end < 0) throw new Error('Not a ZIP file');

  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  const entries: Entry[] = [];
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(at) !== CENTRAL_HEADER) throw new Error('Damaged ZIP directory');
    const nameLength = zip.readUInt16LE(at + 28);
    const localOffset = zip.readUInt32LE(at + 42);
    const start = localOffset + LOCAL_SIZE + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28);
    entries.push({
      central: Buffer.from(zip.subarray(at, at + CENTRAL_SIZE)),
      name: zip.subarray(at + CENTRAL_SIZE, at + CENTRAL_SIZE + nameLength),
      method: zip.readUInt16LE(at + 10),
      localOffset,
      data: zip.subarray(start, start + zip.readUInt32LE(at + 20)),
    });
    at += CENTRAL_SIZE + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  // File order matters: an EPUB's `mimetype` must stay first.
  return entries.sort((a, b) => a.localOffset - b.localOffset);
}

/**
 * Return a copy of `zip` with entry `name` replaced by `edit(text)`. Every
 * other entry keeps its compressed bytes and its position. Returns `zip`
 * itself when the entry is absent or unchanged.
 */
export function editZipTextEntry(zip: Buffer, name: string, edit: (text: string) => string): Buffer {
  const entries = readEntries(zip);
  const target = entries.find((entry) => entry.name.toString('utf-8') === name);
  if (!target) return zip;

  const before = (target.method === 0 ? target.data : inflateRawSync(target.data)).toString('utf-8');
  const after = edit(before);
  if (after === before) return zip;

  const content = Buffer.from(after, 'utf-8');
  target.data = target.method === 0 ? content : deflateRawSync(content);
  target.central.writeUInt32LE(crc32(content) >>> 0, 16);
  target.central.writeUInt32LE(content.length, 24);

  const body: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const { central, name: entryName, data } of entries) {
    central.writeUInt16LE(central.readUInt16LE(8) & ~DATA_DESCRIPTOR_FLAG, 8);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt16LE(0, 30); // extra field
    central.writeUInt16LE(0, 32); // comment
    central.writeUInt32LE(offset, 42);

    const local = Buffer.alloc(LOCAL_SIZE);
    local.writeUInt32LE(LOCAL_HEADER, 0);
    // Version through name length: same layout as in the central header.
    central.copy(local, 4, 6, 30);

    body.push(local, entryName, data);
    directory.push(central, entryName);
    offset += LOCAL_SIZE + entryName.length + data.length;
  }

  const directoryBytes = Buffer.concat(directory);
  const end = Buffer.alloc(END_SIZE);
  end.writeUInt32LE(END_RECORD, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directoryBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...body, directoryBytes, end]);
}
