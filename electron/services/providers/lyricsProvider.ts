import { LyricsResult, TrackMetadata } from '../../../shared/types';
import { fetchJson } from '../httpClient';

interface LrcLibItem {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string;
  syncedLyrics?: string;
}

export class LyricsProvider {
  public async fetchLyrics(meta: TrackMetadata): Promise<LyricsResult> {
    const cleanTitle = this.cleanTrackTitle(meta.title);
    const cleanArtist = (meta.artist || '').split(/[,&]|feat\.|ft\./i)[0].trim();

    // 1. Exact /api/get attempt if artist + title exist
    if (cleanTitle && cleanArtist) {
      try {
        const params = new URLSearchParams({
          track_name: cleanTitle,
          artist_name: cleanArtist,
        });
        if (meta.album) params.set('album_name', meta.album);
        if (meta.durationSec && meta.durationSec > 0) {
          params.set('duration', String(Math.round(meta.durationSec)));
        }

        const exact = await fetchJson<LrcLibItem>(
          `https://lrclib.net/api/get?${params.toString()}`,
          { timeoutMs: 7500 }
        );
        if (exact && (exact.syncedLyrics || exact.plainLyrics || exact.instrumental)) {
          return {
            found: true,
            provider: 'lrclib',
            trackName: exact.trackName,
            artistName: exact.artistName,
            plainLyrics: exact.plainLyrics || undefined,
            syncedLyrics: exact.syncedLyrics || undefined,
            instrumental: Boolean(exact.instrumental),
          };
        }
      } catch {
        // Fallback to /api/search
      }
    }

    // 2. Fallback search endpoint
    try {
      const searchQ = encodeURIComponent(`${cleanArtist} ${cleanTitle}`.trim());
      const candidates = await fetchJson<LrcLibItem[]>(
        `https://lrclib.net/api/search?q=${searchQ}`,
        { timeoutMs: 8000 }
      );

      if (Array.isArray(candidates) && candidates.length > 0) {
        // Rank candidates prioritizing syncedLyrics and closest duration
        const scored = candidates
          .filter((c) => c.syncedLyrics || c.plainLyrics || c.instrumental)
          .sort((a, b) => {
            const syncDiff = (b.syncedLyrics ? 1 : 0) - (a.syncedLyrics ? 1 : 0);
            if (syncDiff !== 0) return syncDiff;
            if (meta.durationSec && a.duration && b.duration) {
              return (
                Math.abs(a.duration - meta.durationSec) -
                Math.abs(b.duration - meta.durationSec)
              );
            }
            return 0;
          });

        const best = scored[0];
        if (best) {
          return {
            found: true,
            provider: 'lrclib',
            trackName: best.trackName,
            artistName: best.artistName,
            plainLyrics: best.plainLyrics || undefined,
            syncedLyrics: best.syncedLyrics || undefined,
            instrumental: Boolean(best.instrumental),
          };
        }
      }
    } catch {
      // ignore network failure
    }

    return {
      found: false,
      provider: 'lrclib',
    };
  }

  private cleanTrackTitle(title: string): string {
    return title
      .replace(/\(official\s*(music\s*)?video\)/gi, '')
      .replace(/\(official\s*audio\)/gi, '')
      .replace(/\[official\s*(music\s*)?video\]/gi, '')
      .replace(/\(lyric\s*video\)/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
}
