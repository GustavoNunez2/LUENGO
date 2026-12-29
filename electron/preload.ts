import { contextBridge, ipcRenderer } from 'electron';
import {
  AppSettings,
  AppUpdateState,
  BinarySuiteStatus,
  DownloadRequest,
  DownloadTask,
  LuengoIpcApi,
  RetagRequest,
  SearchMode,
  SpotifyAlbumDetail,
  SpotifyAlbumPage,
  SpotifyArtist,
  TrackMetadata,
  UnifiedTrackResult,
} from '../shared/types';

const api: LuengoIpcApi = {
  searchUnified: (query: string, mode?: SearchMode, offset?: number) =>
    ipcRenderer.invoke('search:unified', query, mode, offset),
  searchSpotifyArtists: (query: string): Promise<SpotifyArtist[]> =>
    ipcRenderer.invoke('search:spotifyArtists', query),
  getSpotifyArtistAlbums: (
    artistId: string,
    offset?: number
  ): Promise<SpotifyAlbumPage> =>
    ipcRenderer.invoke('search:spotifyArtistAlbums', artistId, offset),
  getSpotifyAlbumDetail: (albumId: string): Promise<SpotifyAlbumDetail> =>
    ipcRenderer.invoke('search:spotifyAlbumDetail', albumId),
  getAudioWaveform: (filePath: string, bars?: number) =>
    ipcRenderer.invoke('audio:waveform', filePath, bars),
  resolveSmartCandidates: (track: UnifiedTrackResult) =>
    ipcRenderer.invoke('search:candidates', track),
  inspectFormats: (sourceUrl: string) =>
    ipcRenderer.invoke('formats:inspect', sourceUrl),
  enrichMetadata: (partial: TrackMetadata) =>
    ipcRenderer.invoke('metadata:enrich', partial),
  fetchLyrics: (meta: TrackMetadata) =>
    ipcRenderer.invoke('lyrics:fetch', meta),

  enqueueDownload: (req: DownloadRequest) =>
    ipcRenderer.invoke('downloads:enqueue', req),
  getDownloads: () => ipcRenderer.invoke('downloads:list'),
  cancelDownload: (taskId: string) =>
    ipcRenderer.invoke('downloads:cancel', taskId),
  retryDownload: (taskId: string) =>
    ipcRenderer.invoke('downloads:retry', taskId),
  retryDownloadWithSource: (taskId: string, sourceUrl: string) =>
    ipcRenderer.invoke('downloads:retryWithSource', taskId, sourceUrl),
  removeDownload: (taskId: string) =>
    ipcRenderer.invoke('downloads:remove', taskId),
  clearCompletedDownloads: () =>
    ipcRenderer.invoke('downloads:clearCompleted'),
  getQueueRecoveryStatus: () =>
    ipcRenderer.invoke('downloads:recoveryStatus'),
  resumePersistedQueue: () =>
    ipcRenderer.invoke('downloads:resumePersisted'),
  discardPersistedQueue: () =>
    ipcRenderer.invoke('downloads:discardPersisted'),
  toggleQueuePaused: () =>
    ipcRenderer.invoke('downloads:togglePaused'),

  getLibrary: () => ipcRenderer.invoke('library:list'),
  removeLibraryItem: (id: string, deleteFileFromDisk?: boolean) =>
    ipcRenderer.invoke('library:remove', id, deleteFileFromDisk),
  analyzeLocalFile: (filePath: string) =>
    ipcRenderer.invoke('dsp:analyzeFile', filePath),
  retagLocalFile: (req: RetagRequest) =>
    ipcRenderer.invoke('library:retag', req),
  importLocalAudioFiles: () =>
    ipcRenderer.invoke('library:importLocalFiles'),
  openInFolder: (filePath: string) =>
    ipcRenderer.invoke('shell:openInFolder', filePath),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke('settings:update', patch),
  pickDownloadDirectory: () =>
    ipcRenderer.invoke('settings:pickDirectory'),

  getBinaryStatus: () => ipcRenderer.invoke('binaries:status'),
  checkEngineUpdates: () => ipcRenderer.invoke('binaries:checkUpdates'),
  installOrUpdateEngines: (force?: boolean) =>
    ipcRenderer.invoke('binaries:installOrUpdate', force),
  checkYtDlpUpdate: () =>
    ipcRenderer.invoke('binaries:checkYtDlpUpdate'),
  updateYtDlp: () =>
    ipcRenderer.invoke('binaries:updateYtDlp'),

  getAppUpdateState: () => ipcRenderer.invoke('updater:getState'),
  checkForAppUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadAppUpdate: () => ipcRenderer.invoke('updater:download'),
  quitAndInstallAppUpdate: () => ipcRenderer.invoke('updater:quitAndInstall'),

  openExternalUrl: (url: string) =>
    ipcRenderer.invoke('shell:openExternal', url),

  setTitleBarOverlay: (color: string, symbolColor: string) =>
    ipcRenderer.invoke('window:setTitleBarOverlay', color, symbolColor),

  onDownloadsUpdated: (cb: (tasks: DownloadTask[]) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, tasks: DownloadTask[]) =>
      cb(tasks);
    ipcRenderer.on('downloads:updated', listener);
    return () => ipcRenderer.removeListener('downloads:updated', listener);
  },

  onBinaryStatusUpdated: (cb: (status: BinarySuiteStatus) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: BinarySuiteStatus) =>
      cb(status);
    ipcRenderer.on('binaries:status', listener);
    return () => ipcRenderer.removeListener('binaries:status', listener);
  },

  onAppUpdateStateChanged: (cb: (state: AppUpdateState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: AppUpdateState) =>
      cb(state);
    ipcRenderer.on('updater:state', listener);
    return () => ipcRenderer.removeListener('updater:state', listener);
  },
};

contextBridge.exposeInMainWorld('luengoApi', api);
