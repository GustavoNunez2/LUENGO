import { TrackMetadata, UnifiedTrackResult } from '../../../shared/types';
import { fetchJson } from '../httpClient';

interface MbRecording {
  id: string;
  title: string;
  length?: number;
  isrcs?: string[];
  'first-release-date'?: string;
  'artist-credit'?: Array<{
    name?: string;
    artist?: { name: string };
  }>;
  releases?: Array<{
    id: string;
    title: string;
    date?: string;
    'label-info'?: Array<{
      label?: { name?: string };
    }>;
    media?: Array<{
      position?: number;
      'track-count'?: number;
      track?: Array<{ number?: string; position?: number }>;
    }>;
  }>;
  tags?: Array<{ count: number; name: string }>;
}

export class MusicBrainzProvider {
  public readonly name = 'musicbrainz' as const;

  public async searchRecordings(
    query: string,
    limit = 8,
    offset = 0
  ): Promise<UnifiedTrackResult[]> {
    const encoded = encodeURIComponent(query.trim());
    const data = await fetchJson<{ recordings?: MbRecording[] }>(
      `https://musicbrainz.org/ws/2/recording/?query=${encoded}&fmt=json&limit=${limit}&offset=${Math.max(0, offset)}`,
      { timeoutMs: 10000 }
    );

    return (data.recordings ?? []).map((rec) => {
      const meta = this.mapRecordingToMeta(rec);
      return {
        id: `mb:${rec.id}`,
        kind: 'catalog',
        originPlatform: 'musicbrainz',
        metadata: meta,
        providerBadges: ['musicbrainz'],
      };
    });
  }

  public async enrichTrack(title: string, artist: string, isrc?: string): Promise<Partial<TrackMetadata> | null> {
    try {
      const lucene = isrc
        ? `isrc:${isrc}`
        : `recording:"${title.replace(/"/g, '')}" AND artist:"${artist.replace(/"/g, '')}"`;
      const encoded = encodeURIComponent(lucene);
      const data = await fetchJson<{ recordings?: MbRecording[] }>(
        `https://musicbrainz.org/ws/2/recording/?query=${encoded}&fmt=json&limit=3`,
        { timeoutMs: 8500 }
      );
      const best = data.recordings?.[0];
      if (!best) return null;

      // Optionally query release detail for record label if missing in search summary
      const mapped = this.mapRecordingToMeta(best);
      if (!mapped.label && best.releases?.[0]?.id) {
        try {
          const rel = await fetchJson<{
            'label-info'?: Array<{ label?: { name?: string } }>;
          }>(
            `https://musicbrainz.org/ws/2/release/${best.releases[0].id}?inc=labels&fmt=json`,
            { timeoutMs: 6000 }
          );
          const lbl = rel['label-info']?.find((l) => l.label?.name)?.label?.name;
          if (lbl) mapped.label = lbl;
        } catch {
          // optional label lookup
        }
      }
      return mapped;
    } catch {
      return null;
    }
  }

  private mapRecordingToMeta(rec: MbRecording): TrackMetadata {
    const artistNames = (rec['artist-credit'] ?? [])
      .map((ac) => ac.name || ac.artist?.name || '')
      .filter(Boolean);
    const primaryArtist = artistNames[0] || 'Unknown Artist';

    const rel = rec.releases?.[0];
    const releaseDate = rel?.date || rec['first-release-date'];
    const label = rel?.['label-info']?.find((li) => li.label?.name)?.label?.name;
    const media = rel?.media?.[0];
    const trackPos = media?.track?.[0]?.position;
    const totalTracks = media?.['track-count'];

    const sortedTags = [...(rec.tags ?? [])].sort((a, b) => b.count - a.count);
    const topGenre = sortedTags[0]?.name
      ? sortedTags[0].name.replace(/\b\w/g, (c) => c.toUpperCase())
      : undefined;

    const coverUrl = rel?.id
      ? `https://coverartarchive.org/release/${rel.id}/front-500`
      : undefined;

    return {
      title: rec.title,
      artist: primaryArtist,
      artists: artistNames.length > 0 ? artistNames : [primaryArtist],
      album: rel?.title,
      albumArtist: primaryArtist,
      releaseDate,
      year: releaseDate ? releaseDate.slice(0, 4) : undefined,
      genre: topGenre,
      label,
      trackNumber: trackPos,
      totalTracks,
      discNumber: media?.position,
      isrc: rec.isrcs?.[0],
      coverUrl,
      durationSec: rec.length ? Math.round(rec.length / 1000) : undefined,
      sourceUrl: `https://musicbrainz.org/recording/${rec.id}`,
    };
  }
}
