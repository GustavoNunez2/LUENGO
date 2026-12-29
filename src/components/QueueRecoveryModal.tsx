import React, { useState } from 'react';
import { DownloadCloud, Loader2 } from 'lucide-react';

interface QueueRecoveryModalProps {
  pendingCount: number;
  onResume: () => Promise<void>;
  onDiscard: () => Promise<void>;
}

export const QueueRecoveryModal: React.FC<QueueRecoveryModalProps> = ({
  pendingCount,
  onResume,
  onDiscard,
}) => {
  const [busy, setBusy] = useState(false);

  const runAction = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="queue-recovery-title"
        className="w-full max-w-md bg-studio-900 border border-studio-700 rounded-2xl shadow-2xl p-6 space-y-5"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300">
            <DownloadCloud className="w-5 h-5" />
          </div>
          <div>
            <h2 id="queue-recovery-title" className="text-base font-bold text-white">
              Descargas de la sesión anterior
            </h2>
            <p className="text-sm text-slate-300 mt-1">
              Tenés {pendingCount} descargas pendientes de la sesión anterior.
              ¿Querés reanudarlas o descartarlas?
            </p>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <button
            onClick={() => void runAction(onDiscard)}
            disabled={busy}
            className="px-4 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-200 border border-studio-700 text-xs font-semibold disabled:opacity-50"
          >
            Descartar
          </button>
          <button
            onClick={() => void runAction(onResume)}
            disabled={busy}
            className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-2 disabled:opacity-50"
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Reanudar descargas
          </button>
        </div>
      </div>
    </div>
  );
};
