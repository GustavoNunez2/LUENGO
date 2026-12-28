import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { app, BrowserWindow, protocol } from 'electron';
import { registerIpcHandlers, ServiceContainer } from './ipc';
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

// Prevent unexpected async errors from popping blocking OS dialogs
process.on('uncaughtException', (err) => {
  console.error('[Luengo Main UncaughtException]:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[Luengo Main UnhandledRejection]:', reason);
});

// Register custom media protocol before app is ready for streaming local audio files in mini-player
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'luengo-media',
    privileges: {
      standard: true,
      secure: true,
      stream: true,
      supportFetchAPI: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;

function getMimeForExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.mp3':
      return 'audio/mpeg';
    case '.flac':
      return 'audio/flac';
    case '.wav':
      return 'audio/wav';
    case '.m4a':
    case '.aac':
      return 'audio/mp4';
    case '.opus':
      return 'audio/opus';
    case '.ogg':
      return 'audio/ogg';
    default:
      return 'application/octet-stream';
  }
}

function setupLocalMediaProtocol(): void {
  protocol.handle('luengo-media', (request) => {
    try {
      const parsed = new URL(request.url);
      const encodedPath = parsed.searchParams.get('path') || decodeURIComponent(parsed.pathname);
      const filePath = path.normalize(encodedPath);

      if (!fs.existsSync(filePath)) {
        return new Response('File not found', { status: 404 });
      }

      const stat = fs.statSync(filePath);
      const total = stat.size;
      const mime = getMimeForExt(path.extname(filePath));
      const rangeHeader = request.headers.get('range');

      if (rangeHeader) {
        const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
        if (match) {
          const start = match[1] ? parseInt(match[1], 10) : 0;
          const end = match[2] ? parseInt(match[2], 10) : total - 1;
          const chunkSize = end - start + 1;
          const nodeStream = fs.createReadStream(filePath, { start, end });
          const webStream = Readable.toWeb(nodeStream) as ReadableStream;

          return new Response(webStream, {
            status: 206,
            headers: {
              'Content-Range': `bytes ${start}-${end}/${total}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': String(chunkSize),
              'Content-Type': mime,
            },
          });
        }
      }

      const nodeStream = fs.createReadStream(filePath);
      const webStream = Readable.toWeb(nodeStream) as ReadableStream;
      return new Response(webStream, {
        status: 200,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Length': String(total),
          'Content-Type': mime,
        },
      });
    } catch {
      return new Response('Internal error reading media', { status: 500 });
    }
  });
}

function buildServices(): ServiceContainer {
  const settingsStore = new SettingsStore();
  const libraryStore = new LibraryStore();
  const binaryManager = new BinaryManager(settingsStore);
  const ytdlpProvider = new YtDlpProvider(binaryManager);
  const metaSearch = new MetaSearchService(ytdlpProvider, settingsStore);
  const lyricsProvider = new LyricsProvider();
  const dspAnalyzer = new DspAnalyzer(binaryManager);
  const tagger = new AudioTagger(binaryManager);
  const downloadManager = new DownloadManager(
    settingsStore,
    binaryManager,
    metaSearch,
    lyricsProvider,
    dspAnalyzer,
    tagger,
    libraryStore
  );
  const appUpdater = new AppUpdaterService(settingsStore);

  return {
    settingsStore,
    libraryStore,
    binaryManager,
    ytdlpProvider,
    metaSearch,
    lyricsProvider,
    dspAnalyzer,
    tagger,
    downloadManager,
    appUpdater,
  };
}

function createMainWindow(): BrowserWindow {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(app.getAppPath(), 'build', 'icon.ico');

  const win = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#07080c',
    title: 'Luengo Music Downloader — Gustavo Nuñez',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0c0e15',
      symbolColor: '#94a3b8',
      height: 38,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'));
  }

  return win;
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    setupLocalMediaProtocol();
    const services = buildServices();
    registerIpcHandlers(services, () => mainWindow);
    mainWindow = createMainWindow();

    // Background engine verification / auto-install + optional update checks on startup
    const settings = services.settingsStore.get();
    setTimeout(() => {
      services.binaryManager
        .ensureInstalledAndUpdated({
          checkUpdates: settings.autoCheckEngineUpdatesOnStartup,
        })
        .catch(() => {});

      if (settings.autoCheckAppUpdatesOnStartup && app.isPackaged) {
        services.appUpdater.checkForUpdates().catch(() => {});
      }
    }, 1200);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
