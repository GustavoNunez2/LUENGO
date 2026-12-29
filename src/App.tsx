import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Disc3,
  DownloadCloud,
  Library,
  Loader2,
  Palette,
  Rocket,
  Search,
  Settings,
} from 'lucide-react';
import {
  AppSettings,
  AppUpdateState,
  AlbumDownloadContext,
  BinarySuiteStatus,
  DownloadTask,
  ExportFormatSelection,
  LibraryItem,
  LyricsResult,
  QueueRecoveryStatus,
  SearchMode,
  SearchResponse,
  TrackMetadata,
  UiPresetId,
  UiThemeMode,
  UnifiedTrackResult,
} from '@shared/types';
import { AppUpdateModal } from './components/AppUpdateModal';
import { DownloadsView } from './components/DownloadsView';
import { FormatInspectorModal } from './components/FormatInspectorModal';
import { LibraryView } from './components/LibraryView';
import { QueueRecoveryModal } from './components/QueueRecoveryModal';
import { ActivePlayerTrack, MiniPlayer } from './components/MiniPlayer';
import { SearchView } from './components/SearchView';
import { ThemePresetsView } from './components/ThemePresetsView';
import { UpdatesAndSettingsView } from './components/UpdatesAndSettingsView';
import { buildPresetSelection } from './constants/formats';
import { getPresetDefinition } from './constants/themes';

type NavTab =
  | 'search'
  | 'downloads'
  | 'library'
  | 'appearance'
  | 'updates'
  | 'settings';

export const App: React.FC = () => {
  const [activeNav, setActiveNav] = useState<NavTab>('search');

  const [settings, setSettings] = useState<AppSettings>({
    downloadDir: '',
    maxConcurrentDownloads: 3,
    filenameTemplate: '{artist} - {title} [{bpm} BPM - {camelot}].{ext}',
    defaultConversionPreset: 'mp3_320',
    ytDlpChannel: 'stable',
    autoCheckEngineUpdatesOnStartup: true,
    autoCheckYtDlpUpdatesOnStartup: false,
    autoCheckAppUpdatesOnStartup: true,
    embedLyricsInTags: true,
    saveLrcSidecar: true,
    runLocalDspOnDownload: true,
    writeCamelotToKeyTag: true,
    githubOwner: 'GustavoNunez2',
    githubRepo: 'LUENGO',
    spotifyClientId: '',
    spotifyClientSecret: '',
    notifyOnAlbumComplete: true,
    minimizeToTrayMode: 'never',
    uiPreset: 'brutalism',
    uiThemeMode: 'dark',
  });

  const [binaryStatus, setBinaryStatus] = useState<BinarySuiteStatus | null>(null);
  const [appUpdateState, setAppUpdateState] = useState<AppUpdateState | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [downloads, setDownloads] = useState<DownloadTask[]>([]);
  const [queueRecovery, setQueueRecovery] = useState<QueueRecoveryStatus | null>(null);
  const [library, setLibrary] = useState<LibraryItem[]>([]);

  const [searchState, setSearchState] = useState<SearchResponse | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [inspectorTrack, setInspectorTrack] = useState<UnifiedTrackResult | null>(null);
  const [retagItem, setRetagItem] = useState<LibraryItem | null>(null);
  const [playerTrack, setPlayerTrack] = useState<ActivePlayerTrack | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4200);
  };

  const handleAppUpdateState = (state: AppUpdateState) => {
    setAppUpdateState(state);
    if (state.status === 'available' || state.status === 'downloaded') {
      setIsUpdateModalOpen(true);
    }
  };

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.preset = settings.uiPreset;
    root.dataset.themeMode = settings.uiThemeMode;

    const palette = getPresetDefinition(settings.uiPreset).modes[
      settings.uiThemeMode
    ];
    const api = window.luengoApi;
    if (api?.setTitleBarOverlay) {
      api
        .setTitleBarOverlay(palette.titleBarColor, palette.titleBarSymbolColor)
        .catch(() => {});
    }
  }, [settings.uiPreset, settings.uiThemeMode]);

  useEffect(() => {
    if (!window.luengoApi) return;

    window.luengoApi.getSettings().then(setSettings).catch(() => {});
    window.luengoApi.getBinaryStatus().then(setBinaryStatus).catch(() => {});
    window.luengoApi
      .getAppUpdateState()
      .then(handleAppUpdateState)
      .catch(() => {});
    window.luengoApi.getDownloads().then(setDownloads).catch(() => {});
    window.luengoApi
      .getQueueRecoveryStatus()
      .then((status) => {
        setQueueRecovery(status.pendingCount > 0 ? status : null);
      })
      .catch((error) => console.error('No se pudo consultar la cola anterior:', error));
    window.luengoApi.getLibrary().then(setLibrary).catch(() => {});

    const unsubDownloads = window.luengoApi.onDownloadsUpdated((tasks) => {
      setDownloads(tasks);
      // Refresh library when any task reaches completed
      if (tasks.some((t) => t.stage === 'completed')) {
        window.luengoApi.getLibrary().then(setLibrary).catch(() => {});
      }
    });

    const unsubBinaries = window.luengoApi.onBinaryStatusUpdated((st) => {
      setBinaryStatus(st);
    });

    const unsubUpdater = window.luengoApi.onAppUpdateStateChanged((st) => {
      handleAppUpdateState(st);
    });

    return () => {
      unsubDownloads();
      unsubBinaries();
      unsubUpdater();
    };
  }, []);

  const handleExecuteSearch = async (
    query: string,
    mode: SearchMode,
    offset = 0
  ) => {
    setSearching(true);
    setSearchError(null);
    try {
      const res = await window.luengoApi.searchUnified(query, mode, offset);
      if (offset > 0) {
        setSearchState((current) => {
          if (!current || current.query !== query) return res;
          const byId = new Map(current.results.map((track) => [track.id, track]));
          for (const track of res.results) byId.set(track.id, track);
          return { ...res, results: Array.from(byId.values()) };
        });
      } else {
        setSearchState(res);
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : String(err));
    } finally {
      setSearching(false);
    }
  };

  const handleConfirmDownload = async (params: {
    track: UnifiedTrackResult;
    selectedSourceUrl?: string;
    format: ExportFormatSelection;
    customMetadata: TrackMetadata;
    lyricsOverride?: LyricsResult;
    embedLyrics: boolean;
    saveLrcSidecar: boolean;
    runLocalDsp: boolean;
  }) => {
    await window.luengoApi.enqueueDownload({
      track: params.track,
      selectedSourceUrl: params.selectedSourceUrl,
      format: params.format,
      customMetadata: params.customMetadata,
      lyricsOverride: params.lyricsOverride,
      embedLyrics: params.embedLyrics,
      saveLrcSidecar: params.saveLrcSidecar,
      runLocalDsp: params.runLocalDsp,
    });
    showToast(`Agregado a cola: ${params.customMetadata.artist} - ${params.customMetadata.title}`);
  };

  const handleQuickDownload = async (track: UnifiedTrackResult) => {
    const format = buildPresetSelection(settings.defaultConversionPreset);
    await window.luengoApi.enqueueDownload({
      track,
      format,
      embedLyrics: settings.embedLyricsInTags,
      saveLrcSidecar: settings.saveLrcSidecar,
      runLocalDsp: settings.runLocalDspOnDownload,
    });
    showToast(`Descarga rápida iniciada (${format.label}): ${track.metadata.title}`);
  };

  const handleQuickDownloadAlbum = async (
    tracks: UnifiedTrackResult[],
    outputSubdir: string,
    albumMetadata: Omit<AlbumDownloadContext, 'batchId'>
  ) => {
    const format = buildPresetSelection(settings.defaultConversionPreset);
    const albumContext: AlbumDownloadContext = {
      ...albumMetadata,
      batchId: crypto.randomUUID(),
    };
    for (const track of tracks) {
      await window.luengoApi.enqueueDownload({
        track,
        outputSubdir,
        albumContext,
        format,
        embedLyrics: settings.embedLyricsInTags,
        saveLrcSidecar: settings.saveLrcSidecar,
        runLocalDsp: settings.runLocalDspOnDownload,
      });
    }
    showToast(`Agregadas ${tracks.length} canciones a la cola (${format.label})`);
  };

  const handleResumePersistedQueue = async () => {
    try {
      await window.luengoApi.resumePersistedQueue();
      setQueueRecovery(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'No se pudo reanudar la cola');
    }
  };

  const handleDiscardPersistedQueue = async () => {
    try {
      await window.luengoApi.discardPersistedQueue();
      setQueueRecovery(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'No se pudo descartar la cola');
    }
  };

  const activeDownloadsCount = downloads.filter(
    (d) =>
      d.stage !== 'completed' &&
      d.stage !== 'failed' &&
      d.stage !== 'cancelled'
  ).length;

  const hasUpdatesBadge =
    Boolean(binaryStatus?.ytDlp.updateAvailable) ||
    Boolean(binaryStatus?.ffmpeg.updateAvailable) ||
    appUpdateState?.status === 'available' ||
    appUpdateState?.status === 'downloaded';

  return (
    <div className="h-screen w-screen flex flex-col bg-studio-950 text-slate-100 overflow-hidden">
      {/* Custom Windows Titlebar */}
      <header className="h-[38px] bg-studio-900 border-b border-studio-800 flex items-center justify-between px-4 titlebar-drag select-none flex-shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-5 h-5 rounded-md bg-gradient-to-br from-cyan-400 to-violet-500 flex items-center justify-center">
            <Disc3 className="w-3.5 h-3.5 text-slate-950" />
          </div>
          <span className="text-xs font-bold tracking-wide text-slate-100">
            LUENGO MUSIC DOWNLOADER
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-studio-800 text-cyan-300 border border-studio-700">
            v{appUpdateState?.currentVersion || '1.0.0.0'} • by Gustavo Nuñez
          </span>
        </div>

        {/* Engine Status Pill (pr-36 leaves room for Windows native min/max/close overlay buttons) */}
        <div className="flex items-center gap-3 pr-36 titlebar-nodrag">
          <button
            onClick={() => setActiveNav('updates')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-studio-850 hover:bg-studio-800 border border-studio-700 text-[11px] transition"
          >
            {binaryStatus?.busy ? (
              <>
                <Loader2 className="w-3 h-3 text-cyan-400 animate-spin" />
                <span className="text-cyan-300 truncate max-w-[220px]">
                  {binaryStatus.currentAction || 'Instalando motores...'}
                </span>
              </>
            ) : binaryStatus?.ready ? (
              <>
                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                <span className="text-slate-300 font-mono">
                  yt-dlp & FFmpeg listos
                </span>
              </>
            ) : (
              <>
                <Cpu className="w-3 h-3 text-amber-400" />
                <span className="text-amber-300">Configurar Motores</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex min-h-0">
        {/* Left DJ Navigation Sidebar */}
        <aside className="w-60 bg-studio-900 border-r border-studio-800 flex flex-col justify-between p-3.5 flex-shrink-0">
          <nav className="space-y-1.5">
            <button
              onClick={() => setActiveNav('search')}
              className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-3 transition ${
                activeNav === 'search'
                  ? 'bg-gradient-to-r from-cyan-500/20 to-emerald-500/10 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-white hover:bg-studio-850'
              }`}
            >
              <Search className="w-4 h-4" />
              Explorar & Buscar
            </button>

            <button
              onClick={() => setActiveNav('downloads')}
              className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between transition ${
                activeNav === 'downloads'
                  ? 'bg-gradient-to-r from-cyan-500/20 to-emerald-500/10 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-white hover:bg-studio-850'
              }`}
            >
              <span className="flex items-center gap-3">
                <DownloadCloud className="w-4 h-4" />
                Cola de Descargas
              </span>
              {activeDownloadsCount > 0 && (
                <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded-full bg-cyan-500 text-slate-950">
                  {activeDownloadsCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveNav('library')}
              className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between transition ${
                activeNav === 'library'
                  ? 'bg-gradient-to-r from-cyan-500/20 to-emerald-500/10 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-white hover:bg-studio-850'
              }`}
            >
              <span className="flex items-center gap-3">
                <Library className="w-4 h-4" />
                Biblioteca & Historial
              </span>
              {library.length > 0 && (
                <span className="px-2 py-0.5 text-[10px] font-mono rounded-full bg-studio-800 text-slate-300">
                  {library.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveNav('appearance')}
              className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-3 transition ${
                activeNav === 'appearance'
                  ? 'bg-gradient-to-r from-cyan-500/20 to-emerald-500/10 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-white hover:bg-studio-850'
              }`}
            >
              <Palette className="w-4 h-4" />
              Estilos & Vistas
            </button>

            <div className="pt-3 mt-3 border-t border-studio-800 space-y-1.5">
              <button
                onClick={() => setActiveNav('updates')}
                className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between transition ${
                  activeNav === 'updates'
                    ? 'bg-gradient-to-r from-cyan-500/20 to-violet-500/10 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-white hover:bg-studio-850'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Rocket className="w-4 h-4" />
                  Centro Actualizaciones
                </span>
                {hasUpdatesBadge && (
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                )}
              </button>

              <button
                onClick={() => setActiveNav('settings')}
                className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-3 transition ${
                  activeNav === 'settings'
                    ? 'bg-gradient-to-r from-cyan-500/20 to-emerald-500/10 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-white hover:bg-studio-850'
                }`}
              >
                <Settings className="w-4 h-4" />
                Ajustes del Estudio
              </button>
            </div>
          </nav>

          {/* Bottom Engine & Owner Quick Card */}
          <div className="bg-studio-850 border border-studio-800 rounded-xl p-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] pb-1.5 mb-1 border-b border-studio-700/80">
              <span className="text-slate-400">Owner</span>
              <span className="font-semibold text-cyan-300">
                Gustavo Nuñez
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Versión App</span>
              <span className="font-mono text-slate-200">
                v{appUpdateState?.currentVersion || '1.0.0.0'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Canal yt-dlp</span>
              <span className="font-mono uppercase text-cyan-300">
                {settings.ytDlpChannel}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Motor DSP</span>
              <span className="font-mono text-emerald-300">FFT + R128</span>
            </div>
          </div>
        </aside>

        {/* Scrollable Content Viewport */}
        <main className="flex-1 overflow-y-auto p-6">
          {activeNav === 'search' && (
            <SearchView
              settings={settings}
              searchState={searchState}
              searching={searching}
              searchError={searchError}
              onExecuteSearch={handleExecuteSearch}
              onPlayPreview={(pt) => setPlayerTrack(pt)}
              onOpenInspector={(tr) => setInspectorTrack(tr)}
              onQuickDownload={handleQuickDownload}
              onQuickDownloadAlbum={handleQuickDownloadAlbum}
              onOpenSettings={() => setActiveNav('settings')}
            />
          )}

          {activeNav === 'downloads' && (
            <DownloadsView
              tasks={downloads}
              maxConcurrent={settings.maxConcurrentDownloads}
              onCancel={(id) => window.luengoApi.cancelDownload(id)}
              onRetry={(id) => window.luengoApi.retryDownload(id)}
              onRetryWithSource={(id, sourceUrl) =>
                window.luengoApi.retryDownloadWithSource(id, sourceUrl)
              }
              onRemove={(id) => window.luengoApi.removeDownload(id)}
              onClearCompleted={() => window.luengoApi.clearCompletedDownloads()}
              onOpenFolder={(fp) => window.luengoApi.openInFolder(fp)}
            />
          )}

          {activeNav === 'library' && (
            <LibraryView
              items={library}
              onPlayLocal={(pt) => setPlayerTrack(pt)}
              onEditTags={(item) => setRetagItem(item)}
              onOpenFolder={(fp) => window.luengoApi.openInFolder(fp)}
              onRemoveItem={async (id) => {
                await window.luengoApi.removeLibraryItem(id, false);
                const updated = await window.luengoApi.getLibrary();
                setLibrary(updated);
              }}
              onImportLocalFiles={async () => {
                const imported = await window.luengoApi.importLocalAudioFiles();
                if (imported.length > 0) {
                  const updated = await window.luengoApi.getLibrary();
                  setLibrary(updated);
                  showToast(
                    `Se importaron y analizaron ${imported.length} archivos con DSP local`
                  );
                }
              }}
            />
          )}

          {activeNav === 'appearance' && (
            <ThemePresetsView
              currentPreset={settings.uiPreset}
              currentMode={settings.uiThemeMode}
              onApplyPresetAndMode={async (
                uiPreset: UiPresetId,
                uiThemeMode: UiThemeMode
              ) => {
                const next = await window.luengoApi.updateSettings({
                  uiPreset,
                  uiThemeMode,
                });
                setSettings(next);
              }}
            />
          )}

          {(activeNav === 'updates' || activeNav === 'settings') && (
            <UpdatesAndSettingsView
              section={activeNav}
              settings={settings}
              binaryStatus={binaryStatus}
              appUpdateState={appUpdateState}
              onUpdateSettings={async (patch) => {
                const next = await window.luengoApi.updateSettings(patch);
                setSettings(next);
              }}
              onPickDirectory={async () => {
                const picked = await window.luengoApi.pickDownloadDirectory();
                if (picked) {
                  const next = await window.luengoApi.getSettings();
                  setSettings(next);
                }
              }}
              onCheckEngineUpdates={async () => {
                const st = await window.luengoApi.checkEngineUpdates();
                setBinaryStatus(st);
                showToast('Verificación de motores en GitHub Releases completada');
              }}
              onCheckYtDlpUpdate={async () => {
                const st = await window.luengoApi.checkYtDlpUpdate();
                setBinaryStatus(st);
              }}
              onUpdateYtDlp={async () => {
                const st = await window.luengoApi.updateYtDlp();
                setBinaryStatus(st);
                if (!st.lastError) showToast('yt-dlp se actualizó correctamente');
                return st;
              }}
              onInstallOrUpdateEngines={async (force) => {
                const st = await window.luengoApi.installOrUpdateEngines(force);
                setBinaryStatus(st);
                if (st.ready && !st.lastError) {
                  showToast('Motores yt-dlp + FFmpeg instalados y actualizados');
                }
              }}
              onCheckAppUpdates={async () => {
                const st = await window.luengoApi.checkForAppUpdates();
                handleAppUpdateState(st);
              }}
              onDownloadAppUpdate={() => window.luengoApi.downloadAppUpdate()}
              onQuitAndInstallAppUpdate={() =>
                window.luengoApi.quitAndInstallAppUpdate()
              }
            />
          )}
        </main>
      </div>

      {/* Persistent Mini-Player */}
      <MiniPlayer
        track={playerTrack}
        onClose={() => setPlayerTrack(null)}
        onOpenFormatSelector={(tr) => setInspectorTrack(tr)}
      />

      {queueRecovery && (
        <QueueRecoveryModal
          pendingCount={queueRecovery.pendingCount}
          onResume={handleResumePersistedQueue}
          onDiscard={handleDiscardPersistedQueue}
        />
      )}

      {/* Format & Metadata Inspector Modal */}
      {(inspectorTrack || retagItem) && (
        <FormatInspectorModal
          track={inspectorTrack}
          retagLibraryItem={retagItem}
          settings={settings}
          onClose={() => {
            setInspectorTrack(null);
            setRetagItem(null);
          }}
          onConfirmDownload={handleConfirmDownload}
          onPlayStreamPreview={(audioUrl, meta, dsp) =>
            setPlayerTrack({
              title: meta.title,
              artist: meta.artist,
              coverUrl: meta.coverUrl,
              audioUrl,
              isPreview: false,
              bpm: dsp?.bpm || meta.onlineBpm,
              camelot: dsp?.keyCamelot,
              metadata: meta,
              dsp,
              sourceTrack: inspectorTrack || undefined,
            })
          }
          onLibraryItemUpdated={async () => {
            const list = await window.luengoApi.getLibrary();
            setLibrary(list);
            showToast('Etiquetas, DSP y portada guardados en el archivo');
          }}
        />
      )}

      {isUpdateModalOpen && appUpdateState && (
        <AppUpdateModal
          updateState={appUpdateState}
          isOpen={isUpdateModalOpen}
          onClose={() => setIsUpdateModalOpen(false)}
          onDownload={() => window.luengoApi.downloadAppUpdate()}
          onQuitAndInstall={() =>
            window.luengoApi.quitAndInstallAppUpdate()
          }
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-24 right-6 z-50 bg-studio-850 border border-cyan-500/40 text-slate-100 px-4 py-3 rounded-xl shadow-2xl text-xs font-medium flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-cyan-400 flex-shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};
