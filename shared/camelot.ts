export interface CamelotEntry {
  standard: string;
  aliases: string[];
  camelot: string;
  openKey: string;
  pitchClass: number; // 0 = C, 1 = C#, ..., 11 = B
  mode: 'major' | 'minor';
  colorHex: string;
}

export const CAMELOT_WHEEL: CamelotEntry[] = [
  // Minor keys (A)
  { standard: 'Abm', aliases: ['G#m', 'Ab minor', 'G# minor'], camelot: '1A', openKey: '6m', pitchClass: 8, mode: 'minor', colorHex: '#14b8a6' },
  { standard: 'Ebm', aliases: ['D#m', 'Eb minor', 'D# minor'], camelot: '2A', openKey: '7m', pitchClass: 3, mode: 'minor', colorHex: '#10b981' },
  { standard: 'Bbm', aliases: ['A#m', 'Bb minor', 'A# minor'], camelot: '3A', openKey: '8m', pitchClass: 10, mode: 'minor', colorHex: '#22c55e' },
  { standard: 'Fm', aliases: ['F minor'], camelot: '4A', openKey: '9m', pitchClass: 5, mode: 'minor', colorHex: '#84cc16' },
  { standard: 'Cm', aliases: ['C minor'], camelot: '5A', openKey: '10m', pitchClass: 0, mode: 'minor', colorHex: '#eab308' },
  { standard: 'Gm', aliases: ['G minor'], camelot: '6A', openKey: '11m', pitchClass: 7, mode: 'minor', colorHex: '#f59e0b' },
  { standard: 'Dm', aliases: ['D minor'], camelot: '7A', openKey: '12m', pitchClass: 2, mode: 'minor', colorHex: '#f97316' },
  { standard: 'Am', aliases: ['A minor'], camelot: '8A', openKey: '1m', pitchClass: 9, mode: 'minor', colorHex: '#ef4444' },
  { standard: 'Em', aliases: ['E minor'], camelot: '9A', openKey: '2m', pitchClass: 4, mode: 'minor', colorHex: '#ec4899' },
  { standard: 'Bm', aliases: ['B minor'], camelot: '10A', openKey: '3m', pitchClass: 11, mode: 'minor', colorHex: '#d946ef' },
  { standard: 'F#m', aliases: ['Gbm', 'F# minor', 'Gb minor'], camelot: '11A', openKey: '4m', pitchClass: 6, mode: 'minor', colorHex: '#8b5cf6' },
  { standard: 'C#m', aliases: ['Dbm', 'C# minor', 'Db minor'], camelot: '12A', openKey: '5m', pitchClass: 1, mode: 'minor', colorHex: '#06b6d4' },

  // Major keys (B)
  { standard: 'B', aliases: ['Cb', 'B major', 'BM'], camelot: '1B', openKey: '6d', pitchClass: 11, mode: 'major', colorHex: '#14b8a6' },
  { standard: 'F#', aliases: ['Gb', 'F# major', 'Gb major'], camelot: '2B', openKey: '7d', pitchClass: 6, mode: 'major', colorHex: '#10b981' },
  { standard: 'Db', aliases: ['C#', 'Db major', 'C# major'], camelot: '3B', openKey: '8d', pitchClass: 1, mode: 'major', colorHex: '#22c55e' },
  { standard: 'Ab', aliases: ['G#', 'Ab major', 'G# major'], camelot: '4B', openKey: '9d', pitchClass: 8, mode: 'major', colorHex: '#84cc16' },
  { standard: 'Eb', aliases: ['D#', 'Eb major', 'D# major'], camelot: '5B', openKey: '10d', pitchClass: 3, mode: 'major', colorHex: '#eab308' },
  { standard: 'Bb', aliases: ['A#', 'Bb major', 'A# major'], camelot: '6B', openKey: '11d', pitchClass: 10, mode: 'major', colorHex: '#f59e0b' },
  { standard: 'F', aliases: ['F major', 'FM'], camelot: '7B', openKey: '12d', pitchClass: 5, mode: 'major', colorHex: '#f97316' },
  { standard: 'C', aliases: ['C major', 'CM'], camelot: '8B', openKey: '1d', pitchClass: 0, mode: 'major', colorHex: '#ef4444' },
  { standard: 'G', aliases: ['G major', 'GM'], camelot: '9B', openKey: '2d', pitchClass: 7, mode: 'major', colorHex: '#ec4899' },
  { standard: 'D', aliases: ['D major', 'DM'], camelot: '10B', openKey: '3d', pitchClass: 2, mode: 'major', colorHex: '#d946ef' },
  { standard: 'A', aliases: ['A major', 'AM'], camelot: '11B', openKey: '4d', pitchClass: 9, mode: 'major', colorHex: '#8b5cf6' },
  { standard: 'E', aliases: ['E major', 'EM'], camelot: '12B', openKey: '5d', pitchClass: 4, mode: 'major', colorHex: '#06b6d4' },
];

export function getCamelotFromPitchClass(pitchClass: number, mode: 'major' | 'minor'): CamelotEntry {
  const normalized = ((pitchClass % 12) + 12) % 12;
  const found = CAMELOT_WHEEL.find((e) => e.pitchClass === normalized && e.mode === mode);
  return found ?? CAMELOT_WHEEL[7]; // fallback Am (8A)
}

export function lookupKey(keyOrCamelot: string): CamelotEntry | undefined {
  const clean = keyOrCamelot.trim().toLowerCase();
  return CAMELOT_WHEEL.find(
    (entry) =>
      entry.standard.toLowerCase() === clean ||
      entry.camelot.toLowerCase() === clean ||
      entry.aliases.some((a) => a.toLowerCase() === clean)
  );
}

export function getCompatibleCamelotKeys(camelot: string): string[] {
  const match = /^(\d{1,2})([AB])$/i.exec(camelot.trim());
  if (!match) return [];
  const num = parseInt(match[1], 10);
  const letter = match[2].toUpperCase() as 'A' | 'B';
  if (num < 1 || num > 12) return [];

  const prev = num === 1 ? 12 : num - 1;
  const next = num === 12 ? 1 : num + 1;
  const siblingLetter = letter === 'A' ? 'B' : 'A';

  return [`${num}${letter}`, `${prev}${letter}`, `${next}${letter}`, `${num}${siblingLetter}`];
}

export function getCamelotColor(camelot?: string): string {
  if (!camelot) return '#64748b';
  const entry = lookupKey(camelot);
  return entry?.colorHex ?? '#06b6d4';
}
