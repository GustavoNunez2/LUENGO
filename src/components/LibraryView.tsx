import React, { useMemo, useState } from 'react';
import {
  Disc3,
  Edit3,
  FilePlus2,
  FolderOpen,
  Loader2,
  Play,
  Search,
  Trash2,
} from 'lucide-react';
import { getCamelotColor } from '@shared/camelot';
import { LibraryItem } from '@shared/types';
import { formatBytes, formatDuration } from '../constants/formats';
import { ActivePlayerTrack } from './MiniPlayer';

interface LibraryViewProps {
  items: LibraryItem[];
  onPlayLocal: (track: ActivePlayerTrack) => void;
  onEditTags: (item: LibraryItem) => void;
  onOpenFolder: (filePath: string) => void;
  onRemoveItem: (id: string) => void;
  onImportLocalFiles: () => Promise<void>;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  items,
  onPlayLocal,
  onEditTags,
  onOpenFolder,
  onRemoveItem,
  onImportLocalFiles,
}) => {
  const [filter, setFilter] = useState('');
  const [importing, setImporting] = useState(false);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const m = item.metadata;
      const hay = [
        m.title,
        m.artist,
        m.album,
        m.genre,
        m.isrc,
        m.label,
        item.dsp?.keyCamelot,
        item.dsp?.keyStandard,
        item.dsp?.bpm ? String(item.dsp.bpm) : '',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, filter]);

  const handleImport = async () => {
    setImporting(true);
    try {
      await onImportLocalFiles();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-studio-900 border border-studio-800 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-white">
            Biblioteca Musical & Historial Masterizado ({items.length})
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Filtrá tus pistas por artista, canción, ISRC, BPM o tonalidad Camelot (ej. 8A, 12A) o re-etiquetá archivos locales.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filtrar biblioteca / Camelot..."
              className="w-full bg-studio-950 border border-studio-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          <button
            onClick={handleImport}
            disabled={importing}
            className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
          >
            {importing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FilePlus2 className="w-4 h-4" />
            )}
            Importar & Analizar Audio Local
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-studio-900 border border-studio-800 rounded-2xl p-14 text-center text-slate-400 text-sm">
          {items.length === 0
            ? 'Tu biblioteca está vacía. Las canciones descargadas o importadas aparecerán aquí con su ficha técnica completa.'
            : 'Ninguna pista de tu biblioteca coincide con el filtro.'}
        </div>
      ) : (
        <div className="bg-studio-900 border border-studio-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-studio-850 border-b border-studio-800 text-[11px] font-mono uppercase text-slate-400">
                  <th className="py-3 px-4">Pista</th>
                  <th className="py-3 px-3">BPM</th>
                  <th className="py-3 px-3">Key / Camelot</th>
                  <th className="py-3 px-3">Loudness</th>
                  <th className="py-3 px-3">Formato</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-studio-800/70 text-xs">
                {filtered.map((item) => {
                  const m = item.metadata;
                  const dsp = item.dsp;
                  const mediaUrl = `luengo-media://local?path=${encodeURIComponent(
                    item.filePath
                  )}`;

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-studio-850/70 transition group"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="relative w-11 h-11 rounded-lg bg-studio-800 border border-studio-700 overflow-hidden flex-shrink-0 flex items-center justify-center">
                            {m.coverUrl ? (
                              <img
                                src={m.coverUrl}
                                alt={m.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Disc3 className="w-5 h-5 text-slate-500" />
                            )}
                            <button
                              onClick={() =>
                                onPlayLocal({
                                  title: m.title,
                                  artist: m.artist,
                                  coverUrl: m.coverUrl,
                                  audioUrl: mediaUrl,
                                  isPreview: false,
                                  bpm: dsp?.bpm || m.onlineBpm,
                                  camelot: dsp?.keyCamelot,
                                  metadata: m,
                                  dsp,
                                })
                              }
                              className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-cyan-300 transition"
                              title="Reproducir archivo local completo"
                            >
                              <Play className="w-4 h-4 fill-current" />
                            </button>
                          </div>
                          <div className="min-w-0 max-w-xs">
                            <p className="font-bold text-white truncate">{m.title}</p>
                            <p className="text-slate-400 truncate">
                              {m.artist}
                              {m.album ? ` • ${m.album}` : ''}
                            </p>
                            <span className="text-[10px] font-mono text-slate-500">
                              {formatDuration(dsp?.verifiedDurationSec || m.durationSec)} •{' '}
                              {formatBytes(item.fileSizeBytes)}
                              {item.lrcFilePath ? ' • .LRC' : ''}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 font-mono font-semibold text-cyan-300">
                        {dsp?.bpm
                          ? dsp.bpm.toFixed(1)
                          : m.onlineBpm
                            ? Number(m.onlineBpm).toFixed(1)
                            : '—'}
                      </td>

                      <td className="py-3 px-3">
                        {dsp ? (
                          <div className="flex items-center gap-1.5">
                            <span
                              className="px-2 py-0.5 rounded font-mono font-bold text-[11px] text-slate-950"
                              style={{
                                backgroundColor: getCamelotColor(dsp.keyCamelot),
                              }}
                            >
                              {dsp.keyCamelot}
                            </span>
                            <span className="font-mono text-slate-300">
                              {dsp.keyStandard}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>

                      <td className="py-3 px-3 font-mono text-emerald-300">
                        {dsp ? (
                          <div>
                            <span>{dsp.integratedLufs} LUFS</span>
                            <span className="block text-[10px] text-slate-400">
                              Peak {dsp.truePeakDbtp} dBTP
                            </span>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-[10px] ${
                            item.isNativeStream
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-violet-500/15 text-violet-300'
                          }`}
                        >
                          {item.formatLabel}
                        </span>
                        {dsp && (
                          <span className="block text-[10px] font-mono text-slate-400 mt-0.5">
                            {(dsp.sampleRateHz / 1000).toFixed(1)} kHz • {dsp.codec}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => onEditTags(item)}
                            className="px-2.5 py-1.5 rounded-lg bg-studio-800 hover:bg-studio-700 text-cyan-300 border border-studio-700 flex items-center gap-1 transition"
                            title="Re-etiquetar o re-analizar DSP"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Re-Tag / DSP
                          </button>
                          <button
                            onClick={() => onOpenFolder(item.filePath)}
                            className="p-1.5 rounded-lg bg-studio-800 hover:bg-studio-700 text-slate-200 border border-studio-700 transition"
                            title="Mostrar en Explorador de Windows"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onRemoveItem(item.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                            title="Quitar del historial"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
