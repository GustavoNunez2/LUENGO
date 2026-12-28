import React, { useEffect, useRef, useState } from 'react';
import {
  Disc3,
  Download,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getCamelotColor } from '@shared/camelot';
import { DspAnalysisResult, TrackMetadata, UnifiedTrackResult } from '@shared/types';
import { formatDuration } from '../constants/formats';

export interface ActivePlayerTrack {
  title: string;
  artist: string;
  coverUrl?: string;
  audioUrl: string;
  isPreview?: boolean;
  bpm?: number;
  camelot?: string;
  metadata?: TrackMetadata;
  dsp?: DspAnalysisResult;
  sourceTrack?: UnifiedTrackResult;
}

interface MiniPlayerProps {
  track: ActivePlayerTrack | null;
  onClose: () => void;
  onOpenFormatSelector?: (track: UnifiedTrackResult) => void;
}

export const MiniPlayer: React.FC<MiniPlayerProps> = ({
  track,
  onClose,
  onOpenFormatSelector,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!track || !audioRef.current) return;
    setLoadError(null);
    setCurrentTime(0);
    setDuration(0);
    audioRef.current.src = track.audioUrl;
    audioRef.current.volume = muted ? 0 : volume;
    audioRef.current
      .play()
      .then(() => setPlaying(true))
      .catch(() => {
        setPlaying(false);
        setLoadError('No se pudo reproducir este stream de previsualización');
      });
  }, [track]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = muted ? 0 : volume;
    }
  }, [volume, muted]);

  if (!track) return null;

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (playing) {
      audioRef.current.pause();
      setPlaying(false);
    } else {
      audioRef.current
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = parseFloat(e.target.value);
    setCurrentTime(next);
    if (audioRef.current) {
      audioRef.current.currentTime = next;
    }
  };

  const camelotColor = getCamelotColor(track.camelot);

  return (
    <div className="h-20 bg-studio-900/95 backdrop-blur-xl border-t border-studio-700 px-5 flex items-center justify-between gap-6 z-30">
      <audio
        ref={audioRef}
        onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime || 0)}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
        onEnded={() => setPlaying(false)}
        onError={() => setLoadError('Stream de audio no disponible')}
      />

      {/* Track Info */}
      <div className="flex items-center gap-3.5 min-w-[250px] max-w-[340px]">
        <div className="w-12 h-12 rounded-lg bg-studio-800 border border-studio-700 overflow-hidden flex-shrink-0 flex items-center justify-center">
          {track.coverUrl ? (
            <img
              src={track.coverUrl}
              alt={track.title}
              className="w-full h-full object-cover"
            />
          ) : (
            <Disc3 className="w-6 h-6 text-cyan-400 animate-spin" />
          )}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-white truncate">{track.title}</p>
            {track.isPreview && (
              <span className="px-1.5 py-0.5 text-[10px] font-mono uppercase rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                Preview
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 truncate">{track.artist}</p>
          <div className="flex items-center gap-2 mt-0.5">
            {track.bpm && (
              <span className="text-[11px] font-mono text-cyan-300">
                {Number(track.bpm).toFixed(1)} BPM
              </span>
            )}
            {track.camelot && (
              <span
                className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded text-slate-950"
                style={{ backgroundColor: camelotColor }}
              >
                {track.camelot}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Transport & Timeline */}
      <div className="flex-1 max-w-xl flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-4">
          <button
            onClick={togglePlay}
            className="w-9 h-9 rounded-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 flex items-center justify-center transition shadow-lg shadow-cyan-500/20"
            title={playing ? 'Pausar' : 'Reproducir'}
          >
            {playing ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
        </div>

        {loadError ? (
          <span className="text-xs text-rose-400">{loadError}</span>
        ) : (
          <div className="w-full flex items-center gap-3">
            <span className="text-[11px] font-mono text-slate-400 w-10 text-right">
              {formatDuration(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 30}
              step={0.1}
              value={currentTime}
              onChange={handleSeek}
              className="flex-1 accent-cyan-400 h-1.5 bg-studio-700 rounded-lg cursor-pointer"
            />
            <span className="text-[11px] font-mono text-slate-400 w-10">
              {formatDuration(duration)}
            </span>
          </div>
        )}
      </div>

      {/* Volume & Quick Download */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => setMuted(!muted)}
          className="text-slate-400 hover:text-white transition"
        >
          {muted || volume === 0 ? (
            <VolumeX className="w-4 h-4" />
          ) : (
            <Volume2 className="w-4 h-4" />
          )}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.02}
          value={muted ? 0 : volume}
          onChange={(e) => {
            setMuted(false);
            setVolume(parseFloat(e.target.value));
          }}
          className="w-20 accent-cyan-400 h-1 bg-studio-700 rounded-lg cursor-pointer"
        />

        {track.sourceTrack && onOpenFormatSelector && (
          <button
            onClick={() => onOpenFormatSelector(track.sourceTrack!)}
            className="ml-2 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            Formatos / Descargar
          </button>
        )}

        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition"
          title="Cerrar reproductor"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
