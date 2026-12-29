import { TrackMetadata, UnifiedTrackResult } from '../../../shared/types';
import { fetchJson } from '../httpClient';

interface DeezerTrackSummary {
  id: number;
  title: string;
  title_short?: string;
  duration: number;
  preview?: string;
  link?: string;
  artist: {
    id: number;
    name: string;
  };
  album: {
    id: number;
    title: string;
    cover_xl?: string;
    cover_big?: string;
    cover_medium?: string;
  };
}

interface DeezerTrackFull extends DeezerTrackSummary {
  isrc?: string;
  release_date?: string;
  track_position?: number;
  disk_number?: number;
  bpm?: number;
  gain?: number;
  contributors?: Array<{ name: string }>;
}

export class DeezerProvider {
  public readonly name = 'deezer' as const;

  public async searchTracks(
    query: string,
    limit = 12,
    offset = 0
  ): Promise<UnifiedTrackResult[]> {
    const encoded = encodeURIComponent(query.trim());
    const data = await fetchJson<{ data?: DeezerTrackSummary[]; error?: { message: string } }>(
      `https://api.deezer.com/search?q=${encoded}&limit=${limit}&index=${Math.max(0, offset)}`,
      { timeoutMs: 9000 }
    );

    if (data.error) {
      throw new Error(`Deezer API: ${data.error.message}`);
    }

    const items = data.data ?? [];
    // Enrich top 5 results in parallel with /track/{id} to pull BPM, Gain, ISRC & Release Date immediately
    const topIds = items.slice(0, 5).map((t) => t.id);
    const fullMap = new Map<number, DeezerTrackFull>();

    await Promise.all(
      topIds.map(async (id) => {
        try {
          const detail = await this.getTrackById(String(id));
          if (detail) fullMap.set(id, detail);
        } catch {
          // keep summary fallback
        }
      })
    );

    return items.map((item) => {
      const detail = fullMap.get(item.id);
      const coverUrl =
        detail?.album?.cover_xl ||
        item.album?.cover_xl ||
        item.album?.cover_big ||
        item.album?.cover_medium;

      const releaseDate = detail?.release_date;
      const onlineBpm = detail?.bpm && detail.bpm > 30 ? Number(detail.bpm) : undefined;
      const onlineGain =
        detail?.gain !== undefined && detail.gain !== 0 ? Number(detail.gain) : undefined;

      const metadata: TrackMetadata = {
        title: item.title,
        artist: item.artist?.name || 'Unknown Artist',
        artists: detail?.contributors?.map((c) => c.name) || [item.artist?.name].filter(Boolean),
        album: item.album?.title,
        albumArtist: item.artist?.name,
        releaseDate,
        year: releaseDate ? releaseDate.slice(0, 4) : undefined,
        trackNumber: detail?.track_position || undefined,
        discNumber: detail?.disk_number || undefined,
        isrc: detail?.isrc || undefined,
        coverUrl,
        onlineBpm,
        onlineGain,
        durationSec: item.duration,
        sourceUrl: item.link || `https://www.deezer.com/track/${item.id}`,
      };

      return {
        id: `deezer:${item.id}`,
        kind: 'catalog',
        originPlatform: 'deezer',
        metadata,
        previewUrl: item.preview || undefined,
        providerBadges: ['deezer'],
      };
    });
  }

  public async getTrackById(trackId: string): Promise<DeezerTrackFull | null> {
    const detail = await fetchJson<DeezerTrackFull & { error?: { message: string } }>(
      `https://api.deezer.com/track/${encodeURIComponent(trackId)}`,
      { timeoutMs: 7000 }
    );
    if (detail.error || !detail.id) return null;
    return detail;
  }

  public async lookupByIsrc(isrc: string): Promise<TrackMetadata | null> {
    try {
      const detail = await fetchJson<DeezerTrackFull & { error?: { message: string } }>(
        `https://api.deezer.com/track/isrc:${encodeURIComponent(isrc.trim())}`,
        { timeoutMs: 7000 }
      );
      if (detail.error || !detail.id) return null;
      return {
        title: detail.title,
        artist: detail.artist?.name || 'Unknown Artist',
        artists: detail.contributors?.map((c) => c.name),
        album: detail.album?.title,
        albumArtist: detail.artist?.name,
        releaseDate: detail.release_date,
        year: detail.release_date ? detail.release_date.slice(0, 4) : undefined,
        trackNumber: detail.track_position || undefined,
        discNumber: detail.disk_number || undefined,
        isrc: detail.isrc || isrc,
        coverUrl: detail.album?.cover_xl || detail.album?.cover_big,
        onlineBpm: detail.bpm && detail.bpm > 30 ? Number(detail.bpm) : undefined,
        onlineGain: detail.gain !== undefined ? Number(detail.gain) : undefined,
        durationSec: detail.duration,
      };
    } catch {
      return null;
    }
  }
}
