import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  Loader2,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { getCamelotColor } from '@shared/camelot';
import { DownloadStage, DownloadTask } from '@shared/types';
import { PLATFORM_LABELS } from '../constants/formats';

interface DownloadsViewProps {
  tasks: DownloadTask[];
  maxConcurrent: number;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
  onClearCompleted: () => void;
  onOpenFolder: (filePath: string) => void;
}

const STAGE_BADGES: Record<
  DownloadStage,
  { label: string; color: string }
> = {
  queued: { label: 'En Cola', color: 'bg-slate-700 text-slate-200' },
  resolving: { label: 'Smart Match', color: 'bg-cyan-500/20 text-cyan-300' },
  downloading: { label: 'Descargando', color: 'bg-blue-500/20 text-blue-300' },
  converting: { label: 'FFmpeg Audio', color: 'bg-violet-500/20 text-violet-300' },
  analyzing: { label: 'DSP BPM/Key/LUFS', color: 'bg-amber-500/20 text-amber-300' },
  tagging: { label: 'Tags HD & .LRC', color: 'bg-pink-500/20 text-pink-300' },
  completed: { label: 'Completado', color: 'bg-emerald-500/20 text-emerald-300' },
  failed: { label: 'Error', color: 'bg-rose-500/20 text-rose-300' },
  cancelled: { label: 'Cancelado', color: 'bg-slate-700 text-slate-400' },
};

export const DownloadsView: React.FC<DownloadsViewProps> = ({
  tasks,
  maxConcurrent,
  onCancel,
  onRetry,
  onRemove,
  onClearCompleted,
  onOpenFolder,
}) => {
  const activeCount = tasks.filter(
    (t) =>
      t.stage !== 'completed' &&
      t.stage !== 'failed' &&
      t.stage !== 'cancelled' &&
      t.stage !== 'queued'
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-studio-900 border border-studio-800 rounded-2xl p-5">
        <div>
          <h1 className="text-lg font-bold text-white">
            Cola de Descargas, Conversión & Pipeline DSP
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Ejecutando {activeCount} tareas activas (máximo simultáneo configurado: {maxConcurrent})
          </p>
        </div>

        {tasks.some(
          (t) =>
            t.stage === 'completed' ||
            t.stage === 'cancelled' ||
            t.stage === 'failed'
        ) && (
          <button
            onClick={onClearCompleted}
            className="px-3.5 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-200 border border-studio-700 text-xs font-medium flex items-center gap-1.5 transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Limpiar Finalizadas
          </button>
        )}
      </div>

      {tasks.length === 0 ? (
        <div className="bg-studio-900 border border-studio-800 rounded-2xl p-14 text-center text-slate-400 text-sm">
          No hay descargas en curso. Buscá una canción o pegá un link en Explorar para iniciar.
        </div>
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => {
            const st = STAGE_BADGES[task.stage];
            const plat =
              PLATFORM_LABELS[task.sourcePlatform] || PLATFORM_LABELS.direct_url;
            const isWorking =
              task.stage !== 'completed' &&
              task.stage !== 'failed' &&
              task.stage !== 'cancelled';

            return (
              <div
                key={task.id}
                className="bg-studio-900 border border-studio-800 rounded-xl p-4 space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {task.metadata.coverUrl && (
                      <img
                        src={task.metadata.coverUrl}
                        alt={task.metadata.title}
                        className="w-12 h-12 rounded-lg object-cover border border-studio-700 flex-shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-white truncate">
                          {task.metadata.artist} — {task.metadata.title}
                        </h3>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${plat.colorClass}`}
                        >
                          {plat.label}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded font-mono font-semibold ${
                            task.format.mode === 'native'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-violet-500/15 text-violet-300'
                          }`}
                        >
                          {task.format.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded font-semibold ${st.color}`}
                        >
                          {st.label}
                        </span>
                        <span className="text-xs text-slate-400 truncate">
                          {task.stageDetail}
                        </span>
                        {task.speedText && (
                          <span className="text-xs font-mono text-cyan-300">
                            • {task.speedText}
                          </span>
                        )}
                        {task.etaText && (
                          <span className="text-xs font-mono text-slate-400">
                            (ETA {task.etaText})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right badges & controls */}
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {task.dsp && (
                      <div className="flex items-center gap-1.5 mr-2">
                        <span className="text-xs font-mono px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                          {task.dsp.bpm.toFixed(1)} BPM
                        </span>
                        <span
                          className="text-xs font-mono font-bold px-2 py-0.5 rounded text-slate-950"
                          style={{
                            backgroundColor: getCamelotColor(task.dsp.keyCamelot),
                          }}
                        >
                          {task.dsp.keyCamelot}
                        </span>
                        <span className="text-[11px] font-mono text-emerald-300">
                          {task.dsp.integratedLufs} LUFS
                        </span>
                      </div>
                    )}

                    {task.stage === 'completed' && task.outputFilePath && (
                      <button
                        onClick={() => onOpenFolder(task.outputFilePath!)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium flex items-center gap-1.5 transition"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        Abrir en carpeta
                      </button>
                    )}

                    {(task.stage === 'failed' || task.stage === 'cancelled') && (
                      <button
                        onClick={() => onRetry(task.id)}
                        className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-xs font-medium flex items-center gap-1.5 transition"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reintentar
                      </button>
                    )}

                    {isWorking ? (
                      <button
                        onClick={() => onCancel(task.id)}
                        className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 transition"
                        title="Cancelar descarga"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        onClick={() => onRemove(task.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition"
                        title="Quitar de la lista"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full bg-studio-950 h-2 rounded-full overflow-hidden border border-studio-800">
                  <div
                    className={`h-full transition-all duration-300 ${
                      task.stage === 'completed'
                        ? 'bg-emerald-400'
                        : task.stage === 'failed'
                          ? 'bg-rose-500'
                          : 'bg-gradient-to-r from-cyan-400 via-violet-400 to-emerald-400'
                    }`}
                    style={{ width: `${task.progressPercent}%` }}
                  />
                </div>

                {task.error && (
                  <div className="flex items-center gap-2 text-xs text-rose-300 bg-rose-950/30 border border-rose-500/30 rounded-lg px-3 py-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span className="truncate">{task.error}</span>
                  </div>
                )}

                {task.stage === 'completed' && task.outputFilePath && (
                  <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                    <span className="truncate">{task.outputFilePath}</span>
                    {task.lrcFilePath && (
                      <span className="px-1.5 py-0.2 rounded bg-cyan-500/15 text-cyan-300">
                        + .LRC
                      </span>
                    )}
                  </div>
                )}

                {isWorking && task.stage === 'analyzing' && (
                  <div className="flex items-center gap-2 text-xs text-amber-300">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Procesando FFT de tempo, cromagrama tonal Camelot y sonoridad integrada EBU R128...
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
