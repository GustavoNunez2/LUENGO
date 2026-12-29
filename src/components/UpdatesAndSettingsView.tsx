import React, { useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Cpu,
  Download,
  FolderOpen,
  Github,
  Loader2,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Sliders,
  Wrench,
} from 'lucide-react';
import { renderFilenameTemplate } from '@shared/filenameTemplate';
import {
  AppSettings,
  AppUpdateState,
  BinarySuiteStatus,
  ConversionPresetId,
  MinimizeToTrayMode,
  YtDlpChannel,
} from '@shared/types';
import { FFMPEG_CONVERSION_PRESETS } from '../constants/formats';

interface UpdatesAndSettingsViewProps {
  section: 'updates' | 'settings';
  settings: AppSettings;
  binaryStatus: BinarySuiteStatus | null;
  appUpdateState: AppUpdateState | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onPickDirectory: () => Promise<void>;
  onCheckEngineUpdates: () => Promise<void>;
  onCheckYtDlpUpdate: () => Promise<void>;
  onUpdateYtDlp: () => Promise<BinarySuiteStatus>;
  onInstallOrUpdateEngines: (force?: boolean) => Promise<void>;
  onCheckAppUpdates: () => Promise<void>;
  onDownloadAppUpdate: () => Promise<void>;
  onQuitAndInstallAppUpdate: () => Promise<void>;
}

const TEMPLATE_TOKENS = [
  '{artist}',
  '{title}',
  '{album}',
  '{bpm}',
  '{camelot}',
  '{key}',
  '{year}',
  '{isrc}',
  '{label}',
  '{track}',
];

export const UpdatesAndSettingsView: React.FC<UpdatesAndSettingsViewProps> = ({
  section,
  settings,
  binaryStatus,
  appUpdateState,
  onUpdateSettings,
  onPickDirectory,
  onCheckEngineUpdates,
  onCheckYtDlpUpdate,
  onUpdateYtDlp,
  onInstallOrUpdateEngines,
  onCheckAppUpdates,
  onDownloadAppUpdate,
  onQuitAndInstallAppUpdate,
}) => {
  const [checkingYtDlp, setCheckingYtDlp] = useState(false);
  const [updatingYtDlp, setUpdatingYtDlp] = useState(false);
  const [ytDlpActionError, setYtDlpActionError] = useState<string | null>(null);

  const checkYtDlp = async () => {
    setCheckingYtDlp(true);
    setYtDlpActionError(null);
    try {
      await onCheckYtDlpUpdate();
    } catch (error) {
      setYtDlpActionError(
        error instanceof Error ? error.message : 'No se pudo consultar la versión de yt-dlp.'
      );
    } finally {
      setCheckingYtDlp(false);
    }
  };

  const updateYtDlp = async () => {
    setUpdatingYtDlp(true);
    setYtDlpActionError(null);
    try {
      await onUpdateYtDlp();
    } catch (error) {
      setYtDlpActionError(
        error instanceof Error ? error.message : 'No se pudo actualizar yt-dlp.'
      );
    } finally {
      setUpdatingYtDlp(false);
    }
  };

  const previewFilename = useMemo(() => {
    const ext =
      settings.defaultConversionPreset === 'native_best'
        ? 'm4a'
        : FFMPEG_CONVERSION_PRESETS.find(
            (p) => p.id === settings.defaultConversionPreset
          )?.ext || 'mp3';

    return renderFilenameTemplate(settings.filenameTemplate, {
      metadata: {
        artist: 'Daft Punk',
        title: 'One More Time',
        album: 'Discovery',
        year: '2001',
        isrc: 'GBDUW0000053',
        label: 'Virgin Records',
        trackNumber: 1,
      },
      dsp: {
        bpm: 123.0,
        bpmConfidence: 0.96,
        keyStandard: 'D',
        keyCamelot: '10B',
        keyConfidence: 0.93,
        compatibleCamelot: ['10B', '9B', '11B', '10A'],
        integratedLufs: -8.4,
        loudnessRangeLu: 5.2,
        truePeakDbtp: -0.1,
        verifiedDurationSec: 320,
        sampleRateHz: 44100,
        bitrateKbps: 320,
        channels: 2,
        codec: 'MP3',
        analyzedAt: '',
      },
      ext,
    });
  }, [settings.filenameTemplate, settings.defaultConversionPreset]);

  if (section === 'updates') {
    const anyEngineUpdate =
      Boolean(binaryStatus?.ytDlp.updateAvailable) ||
      Boolean(binaryStatus?.ffmpeg.updateAvailable) ||
      !binaryStatus?.ready;

    return (
      <div className="space-y-6">
        {/* Header */}
        <div className="bg-gradient-to-r from-studio-850 via-studio-900 to-studio-850 border border-studio-700 rounded-2xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-lg font-bold text-white flex items-center gap-2">
                <Rocket className="w-5 h-5 text-cyan-400" />
                Centro Perpetuo de Auto-Actualización (App + Motores Sidecar)
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                Mantiene los extractores (<code className="text-cyan-300">yt-dlp</code> Stable/Nightly), <code className="text-cyan-300">FFmpeg/FFprobe</code> y el ejecutable principal (<code className="text-cyan-300">.exe</code>) siempre al día desde GitHub Releases sin depender de Python ni PATH.
              </p>
            </div>
          </div>
        </div>

        <div className="bg-studio-900 border border-studio-800 rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-white">Actualizador de yt-dlp</h2>
              <p className="text-xs text-slate-400 mt-1">
                Descarga únicamente el ejecutable oficial del canal seleccionado, lo valida y lo reemplaza cuando no hay descargas activas.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => void checkYtDlp()}
                disabled={Boolean(binaryStatus?.busy) || checkingYtDlp || updatingYtDlp}
                className="px-3.5 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-200 border border-studio-700 text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingYtDlp ? 'animate-spin' : ''}`} />
                Verificar versión
              </button>
              <button
                onClick={() => void updateYtDlp()}
                disabled={Boolean(binaryStatus?.busy) || checkingYtDlp || updatingYtDlp}
                className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                {updatingYtDlp ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                Actualizar yt-dlp
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-studio-850 border border-studio-700 rounded-xl p-3">
              <span className="text-slate-400">Instalada</span>
              <p className="font-mono text-cyan-300 mt-1">
                {binaryStatus?.ytDlp.version || 'No instalada'}
              </p>
            </div>
            <div className="bg-studio-850 border border-studio-700 rounded-xl p-3">
              <span className="text-slate-400">Última versión oficial</span>
              <p className="font-mono text-emerald-300 mt-1">
                {binaryStatus?.ytDlp.latestVersion || 'Sin verificar'}
              </p>
            </div>
            <div className="bg-studio-850 border border-studio-700 rounded-xl p-3">
              <span className="text-slate-400">Canal</span>
              <p className="font-mono text-slate-200 mt-1">
                {settings.ytDlpChannel}
              </p>
            </div>
          </div>

          {binaryStatus?.busy && binaryStatus.currentAction?.toLowerCase().includes('yt-dlp') && (
            <div className="space-y-2">
              <div className="flex justify-between text-xs text-slate-300">
                <span>{binaryStatus.currentAction}</span>
                <span className="font-mono">{binaryStatus.progressPercent ?? 0}%</span>
              </div>
              <div className="w-full bg-studio-950 h-2 rounded-full overflow-hidden">
                <div
                  className="h-full transition-all"
                  style={{
                    width: `${binaryStatus.progressPercent ?? 0}%`,
                    backgroundColor: 'var(--theme-accent)',
                  }}
                />
              </div>
            </div>
          )}

          {binaryStatus?.ytDlp.updateAvailable && (
            <p className="text-xs text-amber-300">Hay una versión nueva disponible.</p>
          )}
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoCheckYtDlpUpdatesOnStartup}
              onChange={(event) =>
                onUpdateSettings({
                  autoCheckYtDlpUpdatesOnStartup: event.target.checked,
                })
              }
              style={{ accentColor: 'var(--theme-accent)' }}
            />
            Verificar nuevas versiones de yt-dlp silenciosamente al iniciar
          </label>
          {ytDlpActionError && (
            <p className="text-xs text-rose-300 bg-rose-950/30 border border-rose-500/30 rounded-lg px-3 py-2">
              {ytDlpActionError}
            </p>
          )}
        </div>

        {/* Card 1: Managed Sidecar Multimedia Engines (yt-dlp + FFmpeg) */}
        <div className="bg-studio-900 border border-studio-800 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <Cpu className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  Motores Multimedia Gestionados (Sidecars Portables)
                </h2>
                <p className="text-xs text-slate-400 font-mono">
                  Carpeta aislada: {binaryStatus?.binDir || 'userData/bin'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={settings.ytDlpChannel}
                onChange={(e) =>
                  onUpdateSettings({ ytDlpChannel: e.target.value as YtDlpChannel })
                }
                disabled={binaryStatus?.busy}
                className="bg-studio-850 border border-studio-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
              >
                <option value="stable">Canal yt-dlp: Stable (Oficial)</option>
                <option value="nightly">
                  Canal yt-dlp: Nightly (Fixes urgentes de APIs)
                </option>
              </select>

              <button
                onClick={onCheckEngineUpdates}
                disabled={binaryStatus?.busy}
                className="px-3.5 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-200 border border-studio-700 text-xs font-medium flex items-center gap-1.5 transition disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${binaryStatus?.busy ? 'animate-spin' : ''}`}
                />
                Buscar actualizaciones de motores y extractores
              </button>

              <button
                onClick={() => onInstallOrUpdateEngines(!anyEngineUpdate)}
                disabled={binaryStatus?.busy}
                className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                {anyEngineUpdate ? 'Instalar / Actualizar Ahora' : 'Reinstalar Motores'}
              </button>
            </div>
          </div>

          {/* Live Progress Banner */}
          {binaryStatus?.busy && (
            <div className="bg-studio-850 border border-cyan-500/30 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-cyan-300 flex items-center gap-2 font-medium">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {binaryStatus.currentAction || 'Actualizando binarios...'}
                </span>
                <span className="font-mono text-slate-300">
                  {binaryStatus.progressPercent ?? 0}%
                </span>
              </div>
              <div className="w-full bg-studio-950 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-gradient-to-r from-cyan-400 to-emerald-400 h-full transition-all duration-300"
                  style={{ width: `${binaryStatus.progressPercent ?? 20}%` }}
                />
              </div>
            </div>
          )}

          {binaryStatus?.lastError && (
            <div className="bg-rose-950/30 border border-rose-500/30 rounded-xl p-3.5 text-xs text-rose-300">
              Error en motor: {binaryStatus.lastError}
            </div>
          )}

          {/* Individual Binaries Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {[binaryStatus?.ytDlp, binaryStatus?.ffmpeg, binaryStatus?.ffprobe].map(
              (bin, idx) => {
                if (!bin) return null;
                return (
                  <div
                    key={bin.name || idx}
                    className="bg-studio-850 border border-studio-700 rounded-xl p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-white font-mono">
                        {bin.name}.exe
                      </span>
                      {bin.installed ? (
                        <span className="px-2 py-0.5 text-[10px] font-mono rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          ACTIVO
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-[10px] font-mono rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          PENDIENTE
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-300 space-y-1 font-mono">
                      <p>
                        Instalada:{' '}
                        <span className="text-cyan-300">
                          {bin.version || 'No instalado'}
                        </span>
                      </p>
                      {bin.latestVersion && (
                        <p>
                          Última GitHub:{' '}
                          <span className="text-emerald-300">
                            {bin.latestVersion}
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {bin.sha256Verified && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" />
                          SHA256 Verificado
                        </span>
                      )}
                      {bin.updateAvailable && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold">
                          Nueva versión disponible
                        </span>
                      )}
                    </div>
                  </div>
                );
              }
            )}
          </div>
        </div>

        {/* Card 2: Principal App Auto-Updater (.exe via GitHub Releases) */}
        <div className="bg-studio-900 border border-studio-800 rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-300">
                <Github className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  Luengo Music Downloader — Programa Principal (.exe NSIS)
                </h2>
                <p className="text-xs text-slate-400">
                  Owner:{' '}
                  <span className="font-semibold text-white">Gustavo Nuñez</span>{' '}
                  • Versión instalada:{' '}
                  <span className="font-mono text-cyan-300">
                    v{appUpdateState?.currentVersion || '1.0.0.0'}
                  </span>{' '}
                  • Repo:{' '}
                  <span className="font-mono text-slate-300">
                    {settings.githubOwner}/{settings.githubRepo}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={onCheckAppUpdates}
                disabled={
                  appUpdateState?.status === 'checking' ||
                  appUpdateState?.status === 'downloading'
                }
                className="px-4 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-200 border border-studio-700 text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    appUpdateState?.status === 'checking' ? 'animate-spin' : ''
                  }`}
                />
                Buscar actualización de la App
              </button>

              {appUpdateState?.status === 'available' && (
                <button
                  onClick={onDownloadAppUpdate}
                  className="px-4 py-2 rounded-xl bg-violet-500 hover:bg-violet-400 text-white font-bold text-xs flex items-center gap-1.5 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descargar v{appUpdateState.latestVersion}
                </button>
              )}

              {appUpdateState?.status === 'downloaded' && (
                <button
                  onClick={onQuitAndInstallAppUpdate}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition"
                >
                  <Rocket className="w-3.5 h-3.5" />
                  Reiniciar e instalar v{appUpdateState.latestVersion}
                </button>
              )}
            </div>
          </div>

          {appUpdateState?.status === 'not-available' && (
            <div className="bg-emerald-950/25 border border-emerald-500/30 rounded-xl p-3.5 text-xs text-emerald-300">
              ✅ Ya tenés instalada la última versión publicada de Luengo Music Downloader.
            </div>
          )}

          {appUpdateState?.status === 'downloading' && (
            <div className="bg-studio-850 border border-violet-500/30 rounded-xl p-4 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-violet-300">
                  Descargando instalador v{appUpdateState.latestVersion}...
                </span>
                <span className="font-mono text-slate-300">
                  {appUpdateState.downloadPercent ?? 0}%
                </span>
              </div>
              <div className="w-full bg-studio-950 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-violet-400 h-full transition-all"
                  style={{ width: `${appUpdateState.downloadPercent ?? 0}%` }}
                />
              </div>
            </div>
          )}

          {appUpdateState?.releaseNotes && (
            <div className="bg-studio-950 border border-studio-800 rounded-xl p-4 space-y-1.5">
              <span className="text-xs font-semibold text-violet-300">
                Novedades de la versión v{appUpdateState.latestVersion}:
              </span>
              <pre className="text-xs text-slate-300 whitespace-pre-wrap font-sans">
                {appUpdateState.releaseNotes}
              </pre>
            </div>
          )}

          {appUpdateState?.error && (
            <div className="bg-studio-850 border border-studio-700 rounded-xl p-3.5 text-xs text-slate-300">
              ℹ️ {appUpdateState.error}
            </div>
          )}
        </div>
      </div>
    );
  }

  // SETTINGS SECTION
  return (
    <div className="space-y-6">
      <div className="bg-studio-900 border border-studio-800 rounded-2xl p-6 space-y-6">
        <div className="flex items-center gap-2.5 border-b border-studio-800 pb-4">
          <Sliders className="w-5 h-5 text-cyan-400" />
          <div>
            <h1 className="text-lg font-bold text-white">
              Ajustes de Descarga, Organización DJ & Metadata
            </h1>
            <p className="text-xs text-slate-400">
              Todos los cambios se guardan automáticamente de forma persistente.
            </p>
          </div>
        </div>

        {/* Download Folder & Concurrency */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1.5">
              Carpeta de Destino de Descargas
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={settings.downloadDir}
                className="flex-1 bg-studio-950 border border-studio-700 rounded-xl px-3.5 py-2.5 text-xs font-mono text-slate-200"
              />
              <button
                onClick={onPickDirectory}
                className="px-4 py-2.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-cyan-300 border border-studio-700 text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <FolderOpen className="w-4 h-4" />
                Elegir
              </button>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1.5">
              Descargas Simultáneas en Cola:{' '}
              <span className="text-cyan-300 font-mono">
                {settings.maxConcurrentDownloads}
              </span>
            </label>
            <input
              type="range"
              min={1}
              max={5}
              step={1}
              value={settings.maxConcurrentDownloads}
              onChange={(e) =>
                onUpdateSettings({
                  maxConcurrentDownloads: parseInt(e.target.value, 10),
                })
              }
              className="w-full accent-cyan-400 mt-2 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-500 mt-1">
              <span>1 (Secuencial)</span>
              <span>3 (Recomendado)</span>
              <span>5 (Máximo Turbo)</span>
            </div>
          </div>
        </div>

        {/* Default Format Preset */}
        <div>
          <label className="text-xs font-semibold text-slate-300 block mb-1.5">
            Formato Rápido Predeterminado
          </label>
          <select
            value={settings.defaultConversionPreset}
            onChange={(e) =>
              onUpdateSettings({
                defaultConversionPreset: e.target.value as ConversionPresetId,
              })
            }
            className="w-full md:w-96 bg-studio-950 border border-studio-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-cyan-400"
          >
            <option value="native_best">
              Mejor Stream Nativo Original (Sin Recodificar)
            </option>
            {FFMPEG_CONVERSION_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} — {p.badge}
              </option>
            ))}
          </select>
        </div>

        <div className="bg-studio-850 border border-studio-700 rounded-xl p-4 space-y-4">
          <div className="flex items-start gap-3">
            <Bell className="w-4 h-4 text-slate-300 mt-0.5" />
            <div className="space-y-3 flex-1">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.notifyOnAlbumComplete}
                  onChange={(event) =>
                    onUpdateSettings({ notifyOnAlbumComplete: event.target.checked })
                  }
                  style={{ accentColor: 'var(--theme-accent)' }}
                />
                <span>
                  <span className="text-xs font-semibold text-white block">
                    Notificaciones de Windows al completar álbumes
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Activado por defecto; aparece cuando terminan todos los temas encolados de un álbum.
                  </span>
                </span>
              </label>

              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.minimizeToTrayMode !== 'never'}
                  onChange={(event) =>
                    onUpdateSettings({
                      minimizeToTrayMode: event.target.checked ? 'when-active' : 'never',
                    })
                  }
                  style={{ accentColor: 'var(--theme-accent)' }}
                />
                <span>
                  <span className="text-xs font-semibold text-white block">
                    Minimizar a la bandeja del sistema al cerrar
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Desactivado por defecto. Podés minimizar siempre o solo si quedan descargas activas.
                  </span>
                </span>
              </label>
              <div className="flex flex-wrap items-center gap-3 pl-7">
                <span className="text-[11px] text-slate-400">Comportamiento</span>
                <select
                  value={settings.minimizeToTrayMode === 'always' ? 'always' : 'when-active'}
                  disabled={settings.minimizeToTrayMode === 'never'}
                  onChange={(event) =>
                    onUpdateSettings({
                      minimizeToTrayMode: event.target.value as MinimizeToTrayMode,
                    })
                  }
                  className="bg-studio-950 border border-studio-700 rounded-lg px-3 py-1.5 text-xs text-white disabled:opacity-50"
                >
                  <option value="when-active">Solo si hay descargas activas</option>
                  <option value="always">Siempre</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Filename Template Editor */}
        <div className="bg-studio-850 border border-studio-700 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-white">
              Plantilla Personalizable de Nombre de Archivo
            </label>
            <button
              onClick={() =>
                onUpdateSettings({
                  filenameTemplate:
                    '{artist} - {title} [{bpm} BPM - {camelot}].{ext}',
                })
              }
              className="text-[11px] text-cyan-400 hover:underline"
            >
              Restaurar plantilla DJ
            </button>
          </div>

          <input
            type="text"
            value={settings.filenameTemplate}
            onChange={(e) =>
              onUpdateSettings({ filenameTemplate: e.target.value })
            }
            className="w-full bg-studio-950 border border-studio-700 rounded-xl px-3.5 py-2.5 text-xs font-mono text-cyan-200 focus:outline-none focus:border-cyan-400"
          />

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400 mr-1">
              Insertar variable:
            </span>
            {TEMPLATE_TOKENS.map((tok) => (
              <button
                key={tok}
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    filenameTemplate: `${settings.filenameTemplate.replace(/\.\{ext\}$/i, '')} ${tok}.{ext}`,
                  })
                }
                className="px-2 py-0.5 rounded bg-studio-800 hover:bg-studio-700 text-[11px] font-mono text-slate-300 border border-studio-700 transition"
              >
                {tok}
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-400 pt-1">
            Vista previa resultante:{' '}
            <span className="font-mono text-emerald-300">{previewFilename}</span>
          </div>
        </div>

        {/* DSP & Tagging Checkboxes */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <label className="flex items-center gap-3 bg-studio-850 border border-studio-700 rounded-xl p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.runLocalDspOnDownload}
              onChange={(e) =>
                onUpdateSettings({ runLocalDspOnDownload: e.target.checked })
              }
              className="accent-cyan-400"
            />
            <div>
              <span className="text-xs font-semibold text-white block">
                Análisis DSP Local Automático (BPM + Key + LUFS)
              </span>
              <span className="text-[11px] text-slate-400">
                Analiza cada descarga con FFT + EBU R128 antes de escribir los tags
              </span>
            </div>
          </label>

          <label className="flex items-center gap-3 bg-studio-850 border border-studio-700 rounded-xl p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.writeCamelotToKeyTag}
              onChange={(e) =>
                onUpdateSettings({ writeCamelotToKeyTag: e.target.checked })
              }
              className="accent-cyan-400"
            />
            <div>
              <span className="text-xs font-semibold text-white block">
                Escribir Notación Camelot en etiqueta TKEY / INITIALKEY
              </span>
              <span className="text-[11px] text-slate-400">
                Guarda ej. "8A" en TKEY para ordenamiento armónico inmediato en Rekordbox/Serato
              </span>
            </div>
          </label>

          <label className="flex items-center gap-3 bg-studio-850 border border-studio-700 rounded-xl p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.embedLyricsInTags}
              onChange={(e) =>
                onUpdateSettings({ embedLyricsInTags: e.target.checked })
              }
              className="accent-cyan-400"
            />
            <div>
              <span className="text-xs font-semibold text-white block">
                Incrustar Letras LRCLIB en Tags (USLT / SYLT)
              </span>
              <span className="text-[11px] text-slate-400">
                Embebe letras planas y sincronizadas por milisegundos dentro del audio
              </span>
            </div>
          </label>

          <label className="flex items-center gap-3 bg-studio-850 border border-studio-700 rounded-xl p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.saveLrcSidecar}
              onChange={(e) =>
                onUpdateSettings({ saveLrcSidecar: e.target.checked })
              }
              className="accent-cyan-400"
            />
            <div>
              <span className="text-xs font-semibold text-white block">
                Guardar archivo .LRC sincronizado al lado del audio
              </span>
              <span className="text-[11px] text-slate-400">
                Ideal para reproductores externos con karaoke/letras sincronizadas
              </span>
            </div>
          </label>
        </div>

        {/* Optional Official Spotify Developer API Credentials */}
        <div className="bg-studio-850 border border-emerald-500/25 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-emerald-300">
                Spotify Web API Oficial (Opcional — Para Búsqueda Directa de Catálogo Spotify)
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Sin configurar esto ya podés pegar cualquier URL de Spotify y ver enlaces cruzados vía Songlink. Si agregás un Client ID y Secret gratuitos de developer.spotify.com, las búsquedas por texto consultarán directamente el catálogo completo de Spotify en ~180ms.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                window.luengoApi.openExternalUrl(
                  'https://developer.spotify.com/dashboard'
                )
              }
              className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold transition"
            >
              Abrir Spotify Dashboard
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">
                Spotify Client ID
              </label>
              <input
                type="text"
                value={settings.spotifyClientId || ''}
                onChange={(e) =>
                  onUpdateSettings({ spotifyClientId: e.target.value })
                }
                placeholder="ej: a1b2c3d4e5f6..."
                className="w-full bg-studio-950 border border-studio-700 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-emerald-400"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">
                Spotify Client Secret
              </label>
              <input
                type="password"
                value={settings.spotifyClientSecret || ''}
                onChange={(e) =>
                  onUpdateSettings({ spotifyClientSecret: e.target.value })
                }
                placeholder="••••••••••••••••••••"
                className="w-full bg-studio-950 border border-studio-700 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-emerald-400"
              />
            </div>
          </div>
        </div>

        {/* GitHub Repository Config for Auto-Updater */}
        <div className="bg-studio-850 border border-studio-700 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-violet-400" />
            <h3 className="text-xs font-semibold text-white">
              Repositorio GitHub para Auto-Actualización del .EXE (electron-updater)
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">
                Usuario u Organización (GitHub Owner)
              </label>
              <input
                type="text"
                value={settings.githubOwner}
                onChange={(e) =>
                  onUpdateSettings({ githubOwner: e.target.value })
                }
                placeholder="ej: tu-usuario"
                className="w-full bg-studio-950 border border-studio-700 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">
                Nombre del Repositorio (GitHub Repo)
              </label>
              <input
                type="text"
                value={settings.githubRepo}
                onChange={(e) =>
                  onUpdateSettings({ githubRepo: e.target.value })
                }
                placeholder="LUENGO"
                className="w-full bg-studio-950 border border-studio-700 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
