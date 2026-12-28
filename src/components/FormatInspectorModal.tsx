import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Disc3,
  Download,
  FileAudio,
  FileText,
  Headphones,
  Loader2,
  Music2,
  RefreshCw,
  Save,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { getCamelotColor } from '@shared/camelot';
import {
  AppSettings,
  DspAnalysisResult,
  ExportFormatSelection,
  InspectedMediaFormats,
  LibraryItem,
  LyricsResult,
  NativeStreamFormat,
  StreamSourceCandidate,
  TrackMetadata,
  UnifiedTrackResult,
} from '@shared/types';
import {
  buildPresetSelection,
  FFMPEG_CONVERSION_PRESETS,
  formatBytes,
  formatDuration,
  PLATFORM_LABELS,
} from '../constants/formats';

interface FormatInspectorModalProps {
  track?: UnifiedTrackResult | null;
  retagLibraryItem?: LibraryItem | null;
  settings: AppSettings;
  onClose: () => void;
  onConfirmDownload: (params: {
    track: UnifiedTrackResult;
    selectedSourceUrl?: string;
    format: ExportFormatSelection;
    customMetadata: TrackMetadata;
    lyricsOverride?: LyricsResult;
    embedLyrics: boolean;
    saveLrcSidecar: boolean;
    runLocalDsp: boolean;
  }) => void;
  onPlayStreamPreview?: (audioUrl: string, meta: TrackMetadata, dsp?: DspAnalysisResult) => void;
  onLibraryItemUpdated?: (item: LibraryItem) => void;
}

export const FormatInspectorModal: React.FC<FormatInspectorModalProps> = ({
  track,
  retagLibraryItem,
  settings,
  onClose,
  onConfirmDownload,
  onPlayStreamPreview,
  onLibraryItemUpdated,
}) => {
  const isRetagMode = Boolean(retagLibraryItem);
  const initialMeta = retagLibraryItem?.metadata || track?.metadata;

  const [activeTab, setActiveTab] = useState<'formats' | 'metadata' | 'lyrics'>(
    isRetagMode ? 'metadata' : 'formats'
  );

  const [candidates, setCandidates] = useState<StreamSourceCandidate[]>(
    track?.matchedCandidates || []
  );
  const [selectedSourceUrl, setSelectedSourceUrl] = useState<string>(
    track?.directStreamUrl || track?.matchedCandidates?.[0]?.webpageUrl || ''
  );
  const [resolvingCandidates, setResolvingCandidates] = useState(false);

  const [inspected, setInspected] = useState<InspectedMediaFormats | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);

  const [selectedFormat, setSelectedFormat] = useState<ExportFormatSelection>(() =>
    buildPresetSelection(settings.defaultConversionPreset)
  );

  const [meta, setMeta] = useState<TrackMetadata>(
    initialMeta || { title: '', artist: '' }
  );
  const [enriching, setEnriching] = useState(false);

  const [localDsp, setLocalDsp] = useState<DspAnalysisResult | undefined>(
    retagLibraryItem?.dsp
  );
  const [analyzingLocal, setAnalyzingLocal] = useState(false);

  const [lyrics, setLyrics] = useState<LyricsResult | undefined>(
    retagLibraryItem?.lyrics
  );
  const [loadingLyrics, setLoadingLyrics] = useState(false);

  const [embedLyrics, setEmbedLyrics] = useState(settings.embedLyricsInTags);
  const [saveLrcSidecar, setSaveLrcSidecar] = useState(settings.saveLrcSidecar);
  const [runLocalDsp, setRunLocalDsp] = useState(settings.runLocalDspOnDownload);
  const [savingRetag, setSavingRetag] = useState(false);

  // Step 1: Resolve Smart Match candidates if catalog track doesn't have a directStreamUrl yet
  useEffect(() => {
    if (!track || isRetagMode) return;
    if (track.directStreamUrl) {
      setSelectedSourceUrl(track.directStreamUrl);
      return;
    }
    if (track.matchedCandidates && track.matchedCandidates.length > 0) {
      setCandidates(track.matchedCandidates);
      setSelectedSourceUrl(track.matchedCandidates[0].webpageUrl);
      return;
    }

    let active = true;
    setResolvingCandidates(true);
    window.luengoApi
      .resolveSmartCandidates(track)
      .then((list) => {
        if (!active) return;
        setCandidates(list);
        if (list[0]) setSelectedSourceUrl(list[0].webpageUrl);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setResolvingCandidates(false);
      });

    return () => {
      active = false;
    };
  }, [track, isRetagMode]);

  // Step 2: Inspect real streams via `yt-dlp -J` whenever selectedSourceUrl changes
  useEffect(() => {
    if (!selectedSourceUrl || isRetagMode) return;
    let active = true;
    setInspecting(true);
    setInspectError(null);
    setInspected(null);

    window.luengoApi
      .inspectFormats(selectedSourceUrl)
      .then((res) => {
        if (!active) return;
        setInspected(res);
      })
      .catch((err) => {
        if (!active) return;
        setInspectError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setInspecting(false);
      });

    return () => {
      active = false;
    };
  }, [selectedSourceUrl, isRetagMode]);

  // Step 3: Auto-fetch lyrics from LRCLIB
  useEffect(() => {
    if (lyrics || !meta.title) return;
    let active = true;
    setLoadingLyrics(true);
    window.luengoApi
      .fetchLyrics(meta)
      .then((res) => {
        if (active) setLyrics(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingLyrics(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (!track && !retagLibraryItem) return null;

  const handleSelectNativeFormat = (nf: NativeStreamFormat) => {
    const cleanExt = nf.ext === 'webm' ? 'opus' : nf.ext === 'mp4' ? 'm4a' : nf.ext;
    setSelectedFormat({
      mode: 'native',
      presetId: 'native_specific',
      nativeFormatId: nf.formatId,
      nativeExt: nf.ext,
      targetExt: cleanExt,
      label: `NATIVO ORIGINAL • ${nf.label}`,
    });
  };

  const handleAutoEnrich = async () => {
    setEnriching(true);
    try {
      const enriched = await window.luengoApi.enrichMetadata(meta);
      setMeta(enriched);
    } finally {
      setEnriching(false);
    }
  };

  const handleRefreshLyrics = async () => {
    setLoadingLyrics(true);
    try {
      const res = await window.luengoApi.fetchLyrics(meta);
      setLyrics(res);
    } finally {
      setLoadingLyrics(false);
    }
  };

  const handleAnalyzeLocalDspNow = async () => {
    if (!retagLibraryItem) return;
    setAnalyzingLocal(true);
    try {
      const res = await window.luengoApi.analyzeLocalFile(retagLibraryItem.filePath);
      setLocalDsp(res);
    } finally {
      setAnalyzingLocal(false);
    }
  };

  const handleSaveRetag = async () => {
    if (!retagLibraryItem) return;
    setSavingRetag(true);
    try {
      const updated = await window.luengoApi.retagLocalFile({
        libraryItemId: retagLibraryItem.id,
        filePath: retagLibraryItem.filePath,
        metadata: meta,
        reAnalyzeDsp: !localDsp,
        lyricsOverride: lyrics,
        saveLrcSidecar,
      });
      onLibraryItemUpdated?.(updated);
      onClose();
    } finally {
      setSavingRetag(false);
    }
  };

  const camelotColor = getCamelotColor(localDsp?.keyCamelot);

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-md z-50 flex items-center justify-center p-4">
      <div className="bg-studio-900 border border-studio-700 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-studio-850 border-b border-studio-700 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-xl bg-studio-800 border border-studio-700 overflow-hidden flex-shrink-0 flex items-center justify-center">
              {meta.coverUrl ? (
                <img
                  src={meta.coverUrl}
                  alt={meta.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Disc3 className="w-7 h-7 text-cyan-400" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white truncate">{meta.title}</h2>
                {meta.isrc && (
                  <span className="px-2 py-0.5 text-[10px] font-mono rounded bg-studio-700 text-slate-300">
                    ISRC: {meta.isrc}
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-300 truncate">
                {meta.artist}
                {meta.album ? ` • ${meta.album}` : ''}
                {meta.year ? ` (${meta.year})` : ''}
              </p>
              <div className="flex items-center gap-2 mt-1">
                {(localDsp?.bpm || meta.onlineBpm) && (
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                    {Number(localDsp?.bpm || meta.onlineBpm).toFixed(1)} BPM
                  </span>
                )}
                {localDsp?.keyCamelot && (
                  <span
                    className="text-xs font-mono font-bold px-2 py-0.5 rounded text-slate-950"
                    style={{ backgroundColor: camelotColor }}
                  >
                    {localDsp.keyCamelot} ({localDsp.keyStandard})
                  </span>
                )}
                {inspected?.directPreviewAudioUrl && onPlayStreamPreview && (
                  <button
                    onClick={() =>
                      onPlayStreamPreview(inspected.directPreviewAudioUrl!, meta, localDsp)
                    }
                    className="text-xs px-2.5 py-0.5 rounded bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border border-violet-500/30 flex items-center gap-1 transition"
                  >
                    <Headphones className="w-3 h-3" />
                    Escuchar Stream Completo
                  </button>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-studio-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 bg-studio-900 border-b border-studio-800 flex items-center gap-2">
          {!isRetagMode && (
            <button
              onClick={() => setActiveTab('formats')}
              className={`px-4 py-2.5 text-xs font-semibold rounded-t-xl border-b-2 flex items-center gap-2 transition ${
                activeTab === 'formats'
                  ? 'border-cyan-400 text-cyan-300 bg-studio-850'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileAudio className="w-4 h-4" />
              1. Formatos Reales & Calidades
            </button>
          )}

          <button
            onClick={() => setActiveTab('metadata')}
            className={`px-4 py-2.5 text-xs font-semibold rounded-t-xl border-b-2 flex items-center gap-2 transition ${
              activeTab === 'metadata'
                ? 'border-cyan-400 text-cyan-300 bg-studio-850'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Tag className="w-4 h-4" />
            {isRetagMode ? '1.' : '2.'} Metadata HD, BPM, Key & LUFS
          </button>

          <button
            onClick={() => setActiveTab('lyrics')}
            className={`px-4 py-2.5 text-xs font-semibold rounded-t-xl border-b-2 flex items-center gap-2 transition ${
              activeTab === 'lyrics'
                ? 'border-cyan-400 text-cyan-300 bg-studio-850'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="w-4 h-4" />
            {isRetagMode ? '2.' : '3.'} Letras Sincronizadas (.LRC)
            {lyrics?.found && (
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
            )}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* TAB 1: REAL FORMATS & CONVERSION */}
          {activeTab === 'formats' && !isRetagMode && (
            <div className="space-y-6">
              {/* Source candidate switcher (Smart Match) */}
              {candidates.length > 0 && (
                <div className="bg-studio-850 border border-studio-700 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Fuentes de Audio Encontradas (Smart Match Multi-Extractor)
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Priorizando duración exacta y mayor bitrate
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-36 overflow-y-auto pr-1">
                    {candidates.slice(0, 6).map((cand) => {
                      const active = cand.webpageUrl === selectedSourceUrl;
                      const badge = PLATFORM_LABELS[cand.platform] || PLATFORM_LABELS.direct_url;
                      return (
                        <button
                          key={cand.id}
                          onClick={() => setSelectedSourceUrl(cand.webpageUrl)}
                          className={`text-left p-2.5 rounded-lg border transition flex items-center justify-between gap-2 ${
                            active
                              ? 'bg-cyan-500/10 border-cyan-500/50 text-white'
                              : 'bg-studio-900 border-studio-700/80 text-slate-300 hover:border-studio-600'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${badge.colorClass}`}
                              >
                                {badge.label}
                              </span>
                              <span className="text-xs font-medium truncate">
                                {cand.title}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-400 truncate mt-0.5">
                              {cand.uploader} • {formatDuration(cand.durationSec)}
                              {cand.durationDeltaSec !== undefined &&
                                ` (Δ ${cand.durationDeltaSec}s)`}
                            </p>
                          </div>
                          <span className="text-xs font-mono font-bold text-emerald-400 flex-shrink-0">
                            {cand.matchScore}%
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Section A: Native / Original Streams */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 text-[11px] font-mono font-bold rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      NATIVO DE LA FUENTE
                    </span>
                    <h3 className="text-sm font-semibold text-white">
                      Streams Originales Disponibles (Sin Recodificar)
                    </h3>
                  </div>
                  <span className="text-xs text-slate-400">
                    Inspección en vivo vía <code className="text-cyan-300">yt-dlp -J</code>
                  </span>
                </div>

                {resolvingCandidates || inspecting ? (
                  <div className="bg-studio-850 border border-studio-700 rounded-xl p-6 flex items-center justify-center gap-3 text-slate-300 text-sm">
                    <Loader2 className="w-5 h-5 text-cyan-400 animate-spin" />
                    {resolvingCandidates
                      ? 'Buscando coincidencia exacta de audio en extractores...'
                      : 'Inspeccionando streams, codecs y bitrates reales de la fuente...'}
                  </div>
                ) : inspectError ? (
                  <div className="bg-rose-950/30 border border-rose-500/30 rounded-xl p-4 text-xs text-rose-300">
                    No se pudieron inspeccionar los streams individuales ({inspectError}). Podés descargar igualmente usando cualquiera de los presets automáticos de abajo.
                  </div>
                ) : inspected && inspected.nativeAudioFormats.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {inspected.nativeAudioFormats.map((nf) => {
                      const isSelected =
                        selectedFormat.mode === 'native' &&
                        selectedFormat.nativeFormatId === nf.formatId;
                      return (
                        <button
                          key={nf.formatId}
                          onClick={() => handleSelectNativeFormat(nf)}
                          className={`p-3.5 rounded-xl border text-left transition flex items-center justify-between gap-3 ${
                            isSelected
                              ? 'bg-emerald-500/15 border-emerald-400 shadow-lg shadow-emerald-500/10'
                              : 'bg-studio-850 border-studio-700 hover:border-emerald-500/40'
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-white">
                                {nf.ext.toUpperCase()} / {nf.acodec.split('.')[0].toUpperCase()}
                              </span>
                              <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-emerald-500/20 text-emerald-300">
                                COPIA DIRECTA
                              </span>
                              {nf.isLossless && (
                                <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-amber-500/20 text-amber-300">
                                  LOSSLESS
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-400 mt-1 font-mono">
                              ~{nf.abrKbps} kbps
                              {nf.asrHz ? ` • ${(nf.asrHz / 1000).toFixed(1)} kHz` : ''} • ID #{nf.formatId}
                            </p>
                          </div>
                          <div className="text-right">
                            <span className="text-xs font-mono text-slate-200 block">
                              {formatBytes(nf.filesizeBytes)}
                            </span>
                            {isSelected && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 inline-block mt-1" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="bg-studio-850 border border-studio-700 rounded-xl p-4 text-xs text-slate-400">
                    Seleccioná una fuente para listar sus streams nativos individuales.
                  </div>
                )}
              </div>

              {/* Section B: FFmpeg Conversion & Mastering Presets */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 text-[11px] font-mono font-bold rounded bg-violet-500/20 text-violet-300 border border-violet-500/30">
                      RECODIFICADO VÍA FFMPEG
                    </span>
                    <h3 className="text-sm font-semibold text-white">
                      Conversión & Exportación Master (MP3 320 / FLAC / WAV CDJ)
                    </h3>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {FFMPEG_CONVERSION_PRESETS.map((preset) => {
                    const isSelected =
                      selectedFormat.mode === 'convert' &&
                      selectedFormat.presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        onClick={() => setSelectedFormat(buildPresetSelection(preset.id))}
                        className={`p-3.5 rounded-xl border text-left transition flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'bg-violet-500/15 border-violet-400 shadow-lg shadow-violet-500/10'
                            : 'bg-studio-850 border-studio-700 hover:border-violet-500/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white">
                              {preset.title}
                            </span>
                            <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-violet-500/20 text-violet-300">
                              {preset.badge}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">
                            {preset.subtitle}
                          </p>
                        </div>
                        {isSelected && (
                          <CheckCircle2 className="w-4 h-4 text-violet-400 flex-shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: FULL METADATA & DSP SHEET */}
          {activeTab === 'metadata' && (
            <div className="space-y-6">
              {/* DSP Card */}
              <div className="bg-studio-850 border border-studio-700 rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-cyan-400" />
                    <h3 className="text-sm font-semibold text-white">
                      Análisis Musical & DJ DSP (Doble Respaldo Online + Local)
                    </h3>
                  </div>
                  {isRetagMode ? (
                    <button
                      onClick={handleAnalyzeLocalDspNow}
                      disabled={analyzingLocal}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-xs font-medium flex items-center gap-1.5 transition disabled:opacity-50"
                    >
                      {analyzingLocal ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Activity className="w-3.5 h-3.5" />
                      )}
                      Recalcular DSP Local Ahora
                    </button>
                  ) : (
                    <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={runLocalDsp}
                        onChange={(e) => setRunLocalDsp(e.target.checked)}
                        className="accent-cyan-400 rounded"
                      />
                      Ejecutar Análisis DSP Local 100% al descargar
                    </label>
                  )}
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="bg-studio-900 border border-studio-800 rounded-lg p-3">
                    <span className="text-[11px] text-slate-400 block">Tempo (BPM)</span>
                    <span className="text-base font-mono font-bold text-cyan-300">
                      {localDsp?.bpm
                        ? `${localDsp.bpm.toFixed(1)} BPM`
                        : meta.onlineBpm
                          ? `${Number(meta.onlineBpm).toFixed(1)} BPM (Catálogo)`
                          : 'Auto-DSP al bajar'}
                    </span>
                  </div>
                  <div className="bg-studio-900 border border-studio-800 rounded-lg p-3">
                    <span className="text-[11px] text-slate-400 block">
                      Tonalidad & Camelot
                    </span>
                    {localDsp ? (
                      <div className="flex items-center gap-2 mt-0.5">
                        <span
                          className="text-xs font-mono font-bold px-2 py-0.5 rounded text-slate-950"
                          style={{ backgroundColor: camelotColor }}
                        >
                          {localDsp.keyCamelot}
                        </span>
                        <span className="text-sm font-mono font-semibold text-white">
                          {localDsp.keyStandard}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs font-mono text-slate-300">
                        Cromagrama FFT al bajar
                      </span>
                    )}
                  </div>
                  <div className="bg-studio-900 border border-studio-800 rounded-lg p-3">
                    <span className="text-[11px] text-slate-400 block">
                      Loudness (EBU R128)
                    </span>
                    <span className="text-sm font-mono font-semibold text-emerald-300">
                      {localDsp
                        ? `${localDsp.integratedLufs} LUFS / ${localDsp.truePeakDbtp} dBTP`
                        : meta.onlineGain !== undefined
                          ? `Gain: ${meta.onlineGain} dB`
                          : 'Medición EBU R128'}
                    </span>
                  </div>
                  <div className="bg-studio-900 border border-studio-800 rounded-lg p-3">
                    <span className="text-[11px] text-slate-400 block">
                      Mezcla Armónica Compatible
                    </span>
                    <span className="text-xs font-mono text-violet-300">
                      {localDsp?.compatibleCamelot?.join(' • ') || 'Calculado con Key'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Editable Metadata Grid */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-white">
                    Etiquetas Maestras a Incrustar (ID3v2 / Vorbis / MP4 Atoms)
                  </h3>
                  <button
                    onClick={handleAutoEnrich}
                    disabled={enriching}
                    className="px-3 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 text-violet-300 border border-violet-500/30 text-xs font-medium flex items-center gap-1.5 transition disabled:opacity-50"
                  >
                    {enriching ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    Auto-Completar desde Deezer + iTunes + MusicBrainz
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Título</label>
                    <input
                      type="text"
                      value={meta.title}
                      onChange={(e) => setMeta({ ...meta, title: e.target.value })}
                      className="w-full bg-studio-850 border border-studio-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Artista(s)</label>
                    <input
                      type="text"
                      value={meta.artist}
                      onChange={(e) => setMeta({ ...meta, artist: e.target.value })}
                      className="w-full bg-studio-850 border border-studio-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Álbum</label>
                    <input
                      type="text"
                      value={meta.album || ''}
                      onChange={(e) => setMeta({ ...meta, album: e.target.value })}
                      className="w-full bg-studio-850 border border-studio-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">
                      Artista del Álbum
                    </label>
                    <input
                      type="text"
                      value={meta.albumArtist || ''}
                      onChange={(e) => setMeta({ ...meta, albumArtist: e.target.value })}
                      className="w-full bg-studio-850 border border-studio-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">
                        Fecha Exacta / Año
                      </label>
                      <input
                        type="text"
                        placeholder="YYYY-MM-DD"
                        value={meta.releaseDate || meta.year || ''}
                        onChange={(e) =>
                          setMeta({
                            ...meta,
                            releaseDate: e.target.value,
                            year: e.target.value.slice(0, 4),
                          })
                        }
                        className="w-full bg-studio-850 border border-studio-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">Género</label>
                      <input
                        type="text"
                        value={meta.genre || ''}
                        onChange={(e) => setMeta({ ...meta, genre: e.target.value })}
                        className="w-full bg-studio-850 border border-studio-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">
                        Pista # / Disco #
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          placeholder="Track"
                          value={meta.trackNumber || ''}
                          onChange={(e) =>
                            setMeta({
                              ...meta,
                              trackNumber: e.target.value
                                ? parseInt(e.target.value, 10)
                                : undefined,
                            })
                          }
                          className="w-1/2 bg-studio-850 border border-studio-700 rounded-lg px-2.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                        />
                        <input
                          type="number"
                          placeholder="Disc"
                          value={meta.discNumber || ''}
                          onChange={(e) =>
                            setMeta({
                              ...meta,
                              discNumber: e.target.value
                                ? parseInt(e.target.value, 10)
                                : undefined,
                            })
                          }
                          className="w-1/2 bg-studio-850 border border-studio-700 rounded-lg px-2.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">Código ISRC</label>
                      <input
                        type="text"
                        placeholder="USRC17607839"
                        value={meta.isrc || ''}
                        onChange={(e) => setMeta({ ...meta, isrc: e.target.value })}
                        className="w-full bg-studio-850 border border-studio-700 rounded-lg px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">
                      Sello Discográfico (Label / Publisher)
                    </label>
                    <input
                      type="text"
                      value={meta.label || ''}
                      onChange={(e) => setMeta({ ...meta, label: e.target.value })}
                      className="w-full bg-studio-850 border border-studio-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">
                      URL Portada HD (1000x1000 / 1200x1200)
                    </label>
                    <input
                      type="text"
                      value={meta.coverUrl || ''}
                      onChange={(e) => setMeta({ ...meta, coverUrl: e.target.value })}
                      className="w-full bg-studio-850 border border-studio-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: LYRICS (LRCLIB) */}
          {activeTab === 'lyrics' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-studio-850 border border-studio-700 rounded-xl p-4">
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={embedLyrics}
                      onChange={(e) => setEmbedLyrics(e.target.checked)}
                      className="accent-cyan-400"
                    />
                    Incrustar letras en tags (<code className="text-cyan-300">USLT / SYLT</code>)
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveLrcSidecar}
                      onChange={(e) => setSaveLrcSidecar(e.target.checked)}
                      className="accent-cyan-400"
                    />
                    Guardar archivo <code className="text-cyan-300">.lrc</code> junto al audio
                  </label>
                </div>

                <button
                  onClick={handleRefreshLyrics}
                  disabled={loadingLyrics}
                  className="px-3 py-1.5 rounded-lg bg-studio-800 hover:bg-studio-700 text-slate-200 border border-studio-600 text-xs flex items-center gap-1.5 transition"
                >
                  {loadingLyrics ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Buscar en LRCLIB
                </button>
              </div>

              {loadingLyrics ? (
                <div className="py-12 flex items-center justify-center gap-2 text-slate-400 text-sm">
                  <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
                  Consultando letras sincronizadas en LRCLIB...
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs text-slate-400">
                      {lyrics?.syncedLyrics
                        ? '✅ Letra sincronizada (.LRC con marcas de tiempo) encontrada en LRCLIB'
                        : lyrics?.plainLyrics
                          ? '✅ Letra plana encontrada en LRCLIB'
                          : 'No se encontró letra automática; podés pegar letra plana o formato .LRC manualmente:'}
                    </span>
                  </div>
                  <textarea
                    rows={12}
                    value={lyrics?.syncedLyrics || lyrics?.plainLyrics || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      const hasTimestamps = /\[\d{1,2}:\d{2}/.test(val);
                      setLyrics({
                        found: val.trim().length > 0,
                        provider: 'manual',
                        syncedLyrics: hasTimestamps ? val : undefined,
                        plainLyrics: hasTimestamps ? undefined : val,
                      });
                    }}
                    placeholder="[00:14.20] Pegá o editá aquí letras sincronizadas .lrc o texto plano..."
                    className="w-full bg-studio-950 border border-studio-700 rounded-xl p-4 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-studio-850 border-t border-studio-700 flex items-center justify-between gap-4">
          {!isRetagMode ? (
            <>
              <div className="flex items-center gap-2 text-xs">
                <Music2 className="w-4 h-4 text-cyan-400" />
                <span className="text-slate-400">Formato seleccionado:</span>
                <span
                  className={`px-2 py-0.5 rounded font-mono font-semibold ${
                    selectedFormat.mode === 'native'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-violet-500/20 text-violet-300'
                  }`}
                >
                  {selectedFormat.label}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-studio-800 transition"
                >
                  Cancelar
                </button>
                <button
                  onClick={() => {
                    if (!track) return;
                    onConfirmDownload({
                      track,
                      selectedSourceUrl: selectedSourceUrl || undefined,
                      format: selectedFormat,
                      customMetadata: meta,
                      lyricsOverride: lyrics,
                      embedLyrics,
                      saveLrcSidecar,
                      runLocalDsp,
                    });
                    onClose();
                  }}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-2 shadow-lg shadow-cyan-500/20 transition"
                >
                  <Download className="w-4 h-4" />
                  Agregar a Cola de Descarga
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="text-xs text-slate-400 truncate max-w-md font-mono">
                {retagLibraryItem?.filePath}
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-studio-800 transition"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleSaveRetag}
                  disabled={savingRetag}
                  className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-2 transition disabled:opacity-50"
                >
                  {savingRetag ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  Guardar Tags & Portada en Archivo
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
