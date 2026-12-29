import React from 'react';
import {
  ArrowRight,
  Download,
  Loader2,
  Rocket,
  Sparkles,
  X,
} from 'lucide-react';
import { AppUpdateState } from '@shared/types';

interface AppUpdateModalProps {
  updateState: AppUpdateState;
  isOpen: boolean;
  onClose: () => void;
  onDownload: () => void;
  onQuitAndInstall: () => void;
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({
  updateState,
  isOpen,
  onClose,
  onDownload,
  onQuitAndInstall,
}) => {
  if (!isOpen) return null;

  const isDownloading = updateState.status === 'downloading';
  const isDownloaded = updateState.status === 'downloaded';
  const latestVer = updateState.latestVersion || '1.1.0.0';

  const speedText =
    updateState.bytesPerSecond && updateState.bytesPerSecond > 0
      ? updateState.bytesPerSecond > 1024 * 1024
        ? `${(updateState.bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`
        : `${Math.round(updateState.bytesPerSecond / 1024)} KB/s`
      : null;

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-md z-50 flex items-center justify-center p-4">
      <div className="bg-studio-900 border border-cyan-500/40 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Top Accent Banner */}
        <div className="bg-gradient-to-r from-cyan-500/20 via-violet-500/20 to-emerald-500/20 border-b border-studio-700 px-6 py-5 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300 flex-shrink-0">
              <Rocket className="w-6 h-6" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                <Sparkles className="w-3 h-3" />
                NUEVA ACTUALIZACIÓN OFICIAL
              </span>
              <h2 className="text-base font-bold text-white mt-1">
                ¡Nueva versión de Luengo Music Downloader!
              </h2>
              <p className="text-xs text-slate-300">
                Publicada por <span className="font-semibold text-white">Gustavo Nuñez</span>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition"
            title="Recordarme más tarde"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {/* Version Comparison */}
          <div className="bg-studio-850 border border-studio-700 rounded-xl p-3.5 flex items-center justify-around">
            <div className="text-center">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                Tu versión actual
              </span>
              <span className="text-sm font-mono font-semibold text-slate-300">
                v{updateState.currentVersion}
              </span>
            </div>
            <ArrowRight className="w-5 h-5 text-cyan-400" />
            <div className="text-center">
              <span className="text-[10px] font-mono uppercase text-emerald-400 block">
                Nueva versión lista
              </span>
              <span className="text-base font-mono font-bold text-emerald-300">
                v{latestVer}
              </span>
            </div>
          </div>

          {/* Release Notes / Changelog */}
          <div className="bg-studio-950 border border-studio-800 rounded-xl p-4 max-h-44 overflow-y-auto space-y-1.5">
            <span className="text-xs font-semibold text-cyan-300 block">
              Novedades y mejoras incluidas:
            </span>
            <pre className="text-xs text-slate-300 whitespace-pre-wrap font-sans leading-relaxed">
              {updateState.releaseNotes ||
                '• Mejoras de rendimiento, interfaz y estabilidad general.\n• Tu biblioteca musical, historial, presets visuales y motores se conservan intactos.'}
            </pre>
          </div>

          {/* Live Download Progress */}
          {isDownloading && (
            <div className="bg-studio-850 border border-cyan-500/30 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-cyan-300 font-medium flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Descargando actualización...
                </span>
                <span className="font-mono text-slate-200">
                  {updateState.downloadPercent ?? 0}%
                  {speedText ? ` (${speedText})` : ''}
                </span>
              </div>
              <div className="w-full bg-studio-950 h-2.5 rounded-full overflow-hidden border border-studio-700">
                <div
                  className="bg-gradient-to-r from-cyan-400 to-emerald-400 h-full transition-all duration-200"
                  style={{ width: `${updateState.downloadPercent ?? 10}%` }}
                />
              </div>
            </div>
          )}

          {isDownloaded && (
            <div className="bg-emerald-950/30 border border-emerald-500/40 rounded-xl p-3.5 text-xs text-emerald-300 font-medium">
              ✅ Descarga completada al 100%. Pulsá "Reiniciar e Instalar Ahora" para aplicar la nueva versión en segundos.
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-studio-850 border-t border-studio-700 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-studio-800 transition"
          >
            Más tarde
          </button>

          {isDownloaded ? (
            <button
              onClick={onQuitAndInstall}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-2 shadow-lg shadow-emerald-500/20 transition"
            >
              <Rocket className="w-4 h-4" />
              Reiniciar e Instalar v{latestVer}
            </button>
          ) : (
            <button
              onClick={onDownload}
              disabled={isDownloading}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-2 shadow-lg shadow-cyan-500/20 transition disabled:opacity-60"
            >
              {isDownloading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Descargando ({updateState.downloadPercent ?? 0}%)...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Descargar e Instalar Ahora
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
