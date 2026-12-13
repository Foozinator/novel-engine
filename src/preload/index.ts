import { contextBridge, ipcRenderer } from 'electron';
import { createNovelEngineApi, type BridgeTransport } from '../bridge/api';

/** The desktop transport: Electron IPC. The event argument is dropped before it reaches a subscriber. */
const transport: BridgeTransport = {
  invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
  send: (channel, ...args) => ipcRenderer.send(channel, ...args),
  on: (channel, callback) => {
    const handler = (_: Electron.IpcRendererEvent, ...args: unknown[]) => callback(...args);
    ipcRenderer.on(channel, handler);
    return () => {
      ipcRenderer.removeListener(channel, handler);
    };
  },
};

contextBridge.exposeInMainWorld('novelEngine', createNovelEngineApi(transport));
