import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { BrowserWindow, dialog, ipcMain, shell } from 'electron';
import {
  AppSettings,
  DownloadRequest,
  LibraryItem,
  RetagRequest,
  SearchMode,
  SpotifyAlbumDetail,
  SpotifyAlbumPage,
  SpotifyArtist,
  TrackMetadata,
  UnifiedTrackResult,
} from '../shared/types';
import { AppUpdaterService } from './services/appUpdater';
import { BinaryManager } from './services/binaryManager';
import { DownloadManager } from './services/downloadManager';
import { DspAnalyzer } from './services/dspAnalyzer';
import { LibraryStore } from './services/libraryStore';
import { LyricsProvider } from './services/providers/lyricsProvider';
import { MetaSearchService } from './services/providers/metaSearchService';
import { YtDlpProvider } from './services/providers/ytdlpProvider';
import { SettingsStore } from './services/settingsStore';
import { AudioTagger } from './services/tagger';
import { WaveformService } from './services/waveformService';

export interface ServiceContainer {
  settingsStore: SettingsStore;
  libraryStore: LibraryStore;
  binaryManager: BinaryManager;
  ytdlpProvider: YtDlpProvider;
  metaSearch: MetaSearchService;
  lyricsProvider: LyricsProvider;
  dspAnalyzer: DspAnalyzer;
  tagger: AudioTagger;
  downloadManager: DownloadManager;
  waveformService: WaveformService;
  appUpdater: AppUpdaterService;
}

export function registerIpcHandlers(
  services: ServiceContainer,
  getMainWindow: () => BrowserWindow | null
): void {
  const broadcast = (channel: string, payload: unknown) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  };

  services.downloadManager.onTasksUpdated((tasks) => {
    broadcast('downloads:updated', tasks);
  });

  services.binaryManager.onStatusChange((status) => {
    broadcast('binaries:status', status);
  });

  services.appUpdater.onStateChange((state) => {
    broadcast('updater:state', state);
  });

  // Search & Resolution
  ipcMain.handle(
    'search:unified',
    (_e, query: string, mode?: SearchMode, offset?: number) =>
      services.metaSearch.searchUnified(query, mode, offset)
  );

  ipcMain.handle('search:spotifyArtists', (_e, query: string): Promise<SpotifyArtist[]> =>
    services.metaSearch.searchSpotifyArtists(query)
  );

  ipcMain.handle(
    'search:spotifyArtistAlbums',
    (_e, artistId: string, offset?: number): Promise<SpotifyAlbumPage> =>
      services.metaSearch.getSpotifyArtistAlbums(artistId, offset)
  );

  ipcMain.handle(
    'search:spotifyAlbumDetail',
    (_e, albumId: string): Promise<SpotifyAlbumDetail> =>
      services.metaSearch.getSpotifyAlbumDetail(albumId)
  );

  ipcMain.handle('search:candidates', (_e, track: UnifiedTrackResult) =>
    services.metaSearch.resolveCandidatesForTrack(track)
  );

  ipcMain.handle(
    'audio:waveform',
    (_e, filePath: string, bars?: number) =>
      services.waveformService.getWaveform(filePath, bars)
  );

  ipcMain.handle('formats:inspect', (_e, sourceUrl: string) =>
    services.ytdlpProvider.inspectFormats(sourceUrl)
  );

  ipcMain.handle('metadata:enrich', (_e, partial: TrackMetadata) =>
    services.metaSearch.enrichMetadata(partial)
  );

  ipcMain.handle('lyrics:fetch', (_e, meta: TrackMetadata) =>
    services.lyricsProvider.fetchLyrics(meta)
  );

  // Downloads
  ipcMain.handle('downloads:enqueue', (_e, req: DownloadRequest) => {
    if (req.outputSubdir !== undefined && typeof req.outputSubdir !== 'string') {
      throw new Error('La subcarpeta de descarga debe ser texto');
    }
    return services.downloadManager.enqueue(req);
  });

  ipcMain.handle('downloads:list', () => services.downloadManager.getTasks());

  ipcMain.handle('downloads:cancel', (_e, taskId: string) => {
    services.downloadManager.cancel(taskId);
  });

  ipcMain.handle('downloads:retry', (_e, taskId: string) => {
    services.downloadManager.retry(taskId);
  });

  ipcMain.handle(
    'downloads:retryWithSource',
    (_e, taskId: string, sourceUrl: string) => {
      services.downloadManager.retryWithSource(taskId, sourceUrl);
    }
  );

  ipcMain.handle('downloads:remove', (_e, taskId: string) => {
    services.downloadManager.remove(taskId);
  });

  ipcMain.handle('downloads:clearCompleted', () => {
    services.downloadManager.clearCompleted();
  });

  ipcMain.handle('downloads:recoveryStatus', () =>
    services.downloadManager.getQueueRecoveryStatus()
  );
  ipcMain.handle('downloads:resumePersisted', () =>
    services.downloadManager.resumePersistedQueue()
  );
  ipcMain.handle('downloads:discardPersisted', () =>
    services.downloadManager.discardPersistedQueue()
  );
  ipcMain.handle('downloads:togglePaused', () =>
    services.downloadManager.toggleQueuePaused()
  );

  // Library & Local DSP / Re-Tagging
  ipcMain.handle('library:list', () => services.libraryStore.getAll());

  ipcMain.handle('library:remove', (_e, id: string, deleteFromDisk?: boolean) => {
    services.libraryStore.remove(id, deleteFromDisk);
  });

  ipcMain.handle('dsp:analyzeFile', (_e, filePath: string) =>
    services.dspAnalyzer.analyzeAudioFile(filePath)
  );

  ipcMain.handle('library:retag', async (_e, req: RetagRequest): Promise<LibraryItem> => {
    if (!fs.existsSync(req.filePath)) {
      throw new Error(`El archivo no existe en disco: ${req.filePath}`);
    }

    const settings = services.settingsStore.get();
    const existing = req.libraryItemId
      ? services.libraryStore.getById(req.libraryItemId)
      : undefined;

    const dsp = req.reAnalyzeDsp
      ? await services.dspAnalyzer.analyzeAudioFile(req.filePath, req.metadata.onlineBpm)
      : existing?.dsp;

    const lyrics = req.lyricsOverride
      ? req.lyricsOverride
      : req.fetchLyrics
        ? await services.lyricsProvider.fetchLyrics(req.metadata)
        : existing?.lyrics;

    const { lrcFilePath } = await services.tagger.writeTagsAndArtwork({
      filePath: req.filePath,
      metadata: req.metadata,
      dsp,
      lyrics,
      embedLyrics: settings.embedLyricsInTags,
      saveLrcSidecar: req.saveLrcSidecar ?? settings.saveLrcSidecar,
      writeCamelotToKeyTag: settings.writeCamelotToKeyTag,
    });

    const stat = fs.statSync(req.filePath);
    const ext = path.extname(req.filePath).replace(/^\./, '').toUpperCase();

    const updatedItem: LibraryItem = {
      id: existing?.id || crypto.randomUUID(),
      addedAt: existing?.addedAt || new Date().toISOString(),
      filePath: req.filePath,
      lrcFilePath: lrcFilePath || existing?.lrcFilePath,
      fileSizeBytes: stat.size,
      formatLabel: existing?.formatLabel || `${ext} Local`,
      isNativeStream: existing?.isNativeStream ?? true,
      sourcePlatform: existing?.sourcePlatform || 'local',
      sourceUrl: req.metadata.sourceUrl || existing?.sourceUrl,
      metadata: req.metadata,
      dsp,
      lyrics,
    };

    return services.libraryStore.upsert(updatedItem);
  });

  ipcMain.handle('library:importLocalFiles', async (): Promise<LibraryItem[]> => {
    const win = getMainWindow();
    const dialogRes = await dialog.showOpenDialog(win ?? undefined!, {
      title: 'Importar archivos de audio para análisis DSP (BPM/Camelot/LUFS) y Tagging',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Audio Profesional',
          extensions: ['mp3', 'flac', 'wav', 'm4a', 'opus', 'ogg', 'aac'],
        },
      ],
    });

    if (dialogRes.canceled || dialogRes.filePaths.length === 0) {
      return [];
    }

    const imported: LibraryItem[] = [];
    for (const filePath of dialogRes.filePaths) {
      const specs = await services.dspAnalyzer.probeAudioSpecs(filePath);
      const dsp = await services.dspAnalyzer.analyzeAudioFile(filePath);
      const parsedName = path.parse(filePath).name;
      const parts = parsedName.split(' - ');

      const baseMeta: TrackMetadata = {
        artist:
          specs.existingTags['artist'] ||
          (parts.length > 1 ? parts[0].trim() : 'Artista Local'),
        title:
          specs.existingTags['title'] ||
          (parts.length > 1 ? parts.slice(1).join(' - ').trim() : parsedName),
        album: specs.existingTags['album'],
        genre: specs.existingTags['genre'],
        year: (specs.existingTags['date'] || specs.existingTags['year'] || '').slice(0, 4) || undefined,
        isrc: specs.existingTags['isrc'] || specs.existingTags['tsrc'],
        durationSec: Math.round(dsp.verifiedDurationSec),
      };

      const stat = fs.statSync(filePath);
      const ext = path.extname(filePath).replace(/^\./, '').toUpperCase();

      const item: LibraryItem = {
        id: crypto.randomUUID(),
        addedAt: new Date().toISOString(),
        filePath,
        fileSizeBytes: stat.size,
        formatLabel: `${ext} (${dsp.bitrateKbps} kbps)`,
        isNativeStream: true,
        sourcePlatform: 'local',
        metadata: baseMeta,
        dsp,
      };
      services.libraryStore.upsert(item);
      imported.push(item);
    }

    return imported;
  });

  ipcMain.handle('shell:openInFolder', (_e, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    } else if (filePath) {
      shell.openPath(path.dirname(filePath));
    }
  });

  ipcMain.handle('shell:openExternal', (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) {
      return shell.openExternal(url);
    }
  });

  ipcMain.handle(
    'window:setTitleBarOverlay',
    (_e, color: string, symbolColor: string) => {
      const win = getMainWindow();
      if (win && !win.isDestroyed() && typeof win.setTitleBarOverlay === 'function') {
        try {
          win.setTitleBarOverlay({
            color,
            symbolColor,
            height: 38,
          });
        } catch {
          // ignore on platforms without titleBarOverlay
        }
      }
    }
  );

  // Settings
  ipcMain.handle('settings:get', () => services.settingsStore.get());

  ipcMain.handle('settings:update', (_e, patch: Partial<AppSettings>) => {
    const updated = services.settingsStore.update(patch);
    services.downloadManager.pumpQueue();
    return updated;
  });

  ipcMain.handle('settings:pickDirectory', async () => {
    const win = getMainWindow();
    const current = services.settingsStore.get().downloadDir;
    const res = await dialog.showOpenDialog(win ?? undefined!, {
      title: 'Seleccionar carpeta destino de descargas',
      defaultPath: current,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    services.settingsStore.update({ downloadDir: res.filePaths[0] });
    return res.filePaths[0];
  });

  // Managed Binary Engines (yt-dlp + FFmpeg)
  ipcMain.handle('binaries:status', () => services.binaryManager.probeInstalledBinaries());

  ipcMain.handle('binaries:checkUpdates', async () => {
    const res = await services.binaryManager.checkRemoteUpdates();
    return res.status;
  });

  ipcMain.handle('binaries:installOrUpdate', async (_e, force?: boolean) => {
    if (services.downloadManager.getActiveDownloadCount() > 0) {
      throw new Error('Esperá a que terminen las tareas activas antes de actualizar los motores');
    }
    const wasPaused = services.downloadManager.isQueuePaused();
    services.downloadManager.setQueuePaused(true);
    try {
      return await services.binaryManager.ensureInstalledAndUpdated({
        checkUpdates: true,
        forceReinstall: Boolean(force),
      });
    } finally {
      services.downloadManager.setQueuePaused(wasPaused);
    }
  });

  ipcMain.handle('binaries:checkYtDlpUpdate', () =>
    services.binaryManager.checkYtDlpUpdate()
  );

  ipcMain.handle('binaries:updateYtDlp', async () => {
    if (services.downloadManager.getActiveDownloadCount() > 0) {
      throw new Error('Esperá a que terminen las descargas activas antes de actualizar yt-dlp');
    }
    const wasPaused = services.downloadManager.isQueuePaused();
    services.downloadManager.setQueuePaused(true);
    try {
      if (services.downloadManager.getActiveDownloadCount() > 0) {
        throw new Error('Hay una descarga activa; no se puede reemplazar yt-dlp ahora');
      }
      return await services.binaryManager.updateYtDlpOnly();
    } finally {
      services.downloadManager.setQueuePaused(wasPaused);
    }
  });

  // App Auto-Updater
  ipcMain.handle('updater:getState', () => services.appUpdater.getState());
  ipcMain.handle('updater:check', () => services.appUpdater.checkForUpdates());
  ipcMain.handle('updater:download', () => services.appUpdater.downloadUpdate());
  ipcMain.handle('updater:quitAndInstall', () => services.appUpdater.quitAndInstall());
}
