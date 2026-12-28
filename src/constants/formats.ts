import {
  ConversionPresetId,
  ExportFormatSelection,
  SourcePlatform,
} from '@shared/types';

export interface ConversionPresetDefinition {
  id: ConversionPresetId;
  ext: string;
  title: string;
  subtitle: string;
  badge: string;
  recommendedForDj?: boolean;
}

export const FFMPEG_CONVERSION_PRESETS: ConversionPresetDefinition[] = [
  {
    id: 'mp3_320',
    ext: 'mp3',
    title: 'MP3 320 kbps CBR',
    subtitle: 'Máxima compatibilidad universal + Tags ID3v2 completos (Rekordbox / Serato / CDJ)',
    badge: '320 CBR',
    recommendedForDj: true,
  },
  {
    id: 'flac_lossless',
    ext: 'flac',
    title: 'FLAC Lossless',
    subtitle: 'Compresión sin pérdida + Vorbis Comments + Portada HD embebida',
    badge: 'LOSSLESS',
    recommendedForDj: true,
  },
  {
    id: 'wav_cdj',
    ext: 'wav',
    title: 'WAV 16-bit / 44.1 kHz PCM',
    subtitle: 'Estándar Pioneer CDJ / XDJ sin compresión + Chunk ID3v2 embebido',
    badge: 'CDJ MASTER',
    recommendedForDj: true,
  },
  {
    id: 'mp3_256',
    ext: 'mp3',
    title: 'MP3 256 kbps CBR',
    subtitle: 'Balance óptimo de calidad y tamaño con soporte total ID3',
    badge: '256 CBR',
  },
  {
    id: 'mp3_v0',
    ext: 'mp3',
    title: 'MP3 V0 VBR (~245 kbps)',
    subtitle: 'Bitrate variable transparente LAME V0',
    badge: 'V0 VBR',
  },
  {
    id: 'm4a_256',
    ext: 'm4a',
    title: 'M4A / AAC 256 kbps',
    subtitle: 'Contenedor Apple MP4 con átomos iTunes y portada embebida',
    badge: 'AAC 256',
  },
  {
    id: 'opus_192',
    ext: 'opus',
    title: 'OPUS 192 kbps',
    subtitle: 'Códec moderno de ultra eficiencia + METADATA_BLOCK_PICTURE',
    badge: 'OPUS 192',
  },
  {
    id: 'ogg_q8',
    ext: 'ogg',
    title: 'OGG Vorbis Q8 (~256 kbps)',
    subtitle: 'Audio abierto Ogg Vorbis de alta fidelidad',
    badge: 'VORBIS Q8',
  },
];

export function buildPresetSelection(presetId: ConversionPresetId): ExportFormatSelection {
  if (presetId === 'native_best') {
    return {
      mode: 'native',
      presetId: 'native_best',
      targetExt: 'auto',
      label: 'Mejor Stream Nativo Original (Sin Recodificar)',
    };
  }
  const found =
    FFMPEG_CONVERSION_PRESETS.find((p) => p.id === presetId) ||
    FFMPEG_CONVERSION_PRESETS[0];
  return {
    mode: 'convert',
    presetId: found.id,
    targetExt: found.ext,
    label: `${found.title} (FFmpeg)`,
  };
}

export const PLATFORM_LABELS: Record<
  SourcePlatform,
  { label: string; colorClass: string }
> = {
  deezer: {
    label: 'Deezer',
    colorClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  },
  itunes: {
    label: 'iTunes',
    colorClass: 'bg-pink-500/15 text-pink-300 border-pink-500/30',
  },
  apple_music: {
    label: 'Apple Music',
    colorClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  },
  musicbrainz: {
    label: 'MusicBrainz',
    colorClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  spotify: {
    label: 'Spotify Smart Match',
    colorClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  youtube: {
    label: 'YouTube',
    colorClass: 'bg-red-500/15 text-red-300 border-red-500/30',
  },
  youtube_music: {
    label: 'YT Music',
    colorClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  },
  soundcloud: {
    label: 'SoundCloud',
    colorClass: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  },
  bandcamp: {
    label: 'Bandcamp',
    colorClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  },
  mixcloud: {
    label: 'Mixcloud',
    colorClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  },
  direct_url: {
    label: 'Enlace Directo',
    colorClass: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  },
  local: {
    label: 'Archivo Local',
    colorClass: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
  },
};

export function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0 || !Number.isFinite(seconds)) return '--:--';
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
