import type { FileUse, RunToolReport } from '@domain/types';
import { summarizeFiles } from '@domain/toolReport';

const FOLDER_GROUPS: { prefix: string; label: string }[] = [
  { prefix: 'source/', label: 'source/' },
  { prefix: 'chapters/', label: 'Chapters' },
  { prefix: 'series/', label: 'Series' },
];

function groupByFolder(files: FileUse[]): { label: string; prefix: string; files: FileUse[] }[] {
  const prefixOf = (path: string): string => FOLDER_GROUPS.find((g) => path.startsWith(g.prefix))?.prefix ?? '';
  return [...FOLDER_GROUPS, { prefix: '', label: 'Other' }]
    .map((group) => ({ ...group, files: files.filter((f) => prefixOf(f.path) === group.prefix) }))
    .filter((group) => group.files.length > 0);
}

function FileSection({ title, files }: { title: string; files: FileUse[] }): React.ReactElement | null {
  if (files.length === 0) return null;
  return (
    <div className="mt-2">
      <div className="font-medium">{title}</div>
      {groupByFolder(files).map((group) => (
        <div key={group.label} className="ml-2 mt-1">
          <div>{group.label}</div>
          {group.files.map((file) => (
            <div key={file.path} title={file.path} className="ml-2 font-mono break-all text-zinc-600 dark:text-zinc-400">
              {file.path.slice(group.prefix.length)}
              {file.count > 1 && <span className="ml-1">×{file.count}</span>}
              {file.supplied && <span className="ml-1 font-sans italic">supplied</span>}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** The files a reply read and wrote, collapsed to one line. */
export function FileActivity({ report }: { report: RunToolReport }): React.ReactElement | null {
  const { read, written } = summarizeFiles(report);
  const counts = [
    ...(read.length > 0 ? [`Read ${read.length}`] : []),
    ...(written.length > 0 ? [`Wrote ${written.length}`] : []),
  ];
  if (counts.length === 0 && !report.readsUnreported) return null;

  return (
    <div
      data-testid="file-activity"
      className="mt-2 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-100/50 dark:bg-zinc-900/50 px-3 py-2 text-xs text-zinc-500"
    >
      {counts.length > 0 && (
        <details>
          <summary className="cursor-pointer">{counts.join(' · ')}</summary>
          <FileSection title="Read" files={read} />
          <FileSection title="Wrote" files={written} />
        </details>
      )}
      {report.readsUnreported && <div>Files read aren&apos;t listed: this provider doesn&apos;t report them.</div>}
    </div>
  );
}
