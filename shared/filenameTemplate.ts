import { DspAnalysisResult, TrackMetadata } from './types';

const INVALID_WIN_CHARS = /[<>:"/\\|?*\x00-\x1F]/g;
const RESERVED_WIN_NAMES = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;

export function sanitizeWindowsFilenameSegment(input: string): string {
  const cleaned = input
    .replace(INVALID_WIN_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([)\]}])/g, '$1')
    .replace(/([(\[{])\s+/g, '$1')
    .trim()
    .replace(/[. ]+$/g, '');

  if (!cleaned) return 'Unknown';
  if (RESERVED_WIN_NAMES.test(cleaned)) {
    return `_${cleaned}`;
  }
  return cleaned;
}

export interface TemplateContext {
  metadata: TrackMetadata;
  dsp?: DspAnalysisResult;
  ext: string;
}

export function renderFilenameTemplate(template: string, ctx: TemplateContext): string {
  const { metadata, dsp, ext } = ctx;
  const cleanExt = ext.replace(/^\./, '').toLowerCase() || 'mp3';

  const bpmVal = dsp?.bpm
    ? dsp.bpm.toFixed(1)
    : metadata.onlineBpm
      ? Number(metadata.onlineBpm).toFixed(1)
      : '';
  const keyStd = dsp?.keyStandard || '';
  const camelot = dsp?.keyCamelot || '';
  const year =
    metadata.year ||
    (metadata.releaseDate ? metadata.releaseDate.slice(0, 4) : '');
  const trackNum = metadata.trackNumber
    ? String(metadata.trackNumber).padStart(2, '0')
    : '';

  const tokenMap: Record<string, string> = {
    artist: metadata.artist || 'Unknown Artist',
    title: metadata.title || 'Untitled',
    album: metadata.album || '',
    albumArtist: metadata.albumArtist || metadata.artist || '',
    bpm: bpmVal,
    key: keyStd,
    camelot,
    year,
    isrc: metadata.isrc || '',
    label: metadata.label || '',
    genre: metadata.genre || '',
    track: trackNum,
    ext: cleanExt,
  };

  let working = template.trim() || '{artist} - {title}';
  // Strip trailing .{ext} if included in template so we append extension cleanly once
  working = working.replace(/\.\{ext\}$/i, '');

  let rendered = working.replace(/\{([a-zA-Z]+)\}/g, (_full, key: string) => {
    const val = tokenMap[key];
    return val !== undefined ? sanitizeWindowsFilenameSegment(val) : '';
  });

  // Clean empty brackets when optional tokens (like bpm/camelot) weren't available
  rendered = rendered
    .replace(/\[\s*(?:BPM)?\s*[-–/|]*\s*(?:BPM)?\s*\]/gi, '')
    .replace(/\(\s*[-–/|]*\s*\)/g, '')
    .replace(/\[\s*-\s*([^\]]+)\]/g, '[$1]')
    .replace(/\[([^\]]+?)\s*-\s*\]/g, '[$1]')
    .replace(/\s+/g, ' ')
    .trim();

  const safeBase = sanitizeWindowsFilenameSegment(rendered).slice(0, 200);
  return `${safeBase}.${cleanExt}`;
}
