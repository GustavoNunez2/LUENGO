import { TrackMetadata, UnifiedTrackResult } from '../../../shared/types';
import { fetchJson } from '../httpClient';

interface ItunesTrackItem {
  trackId: number;
  trackName: string;
  artistName: string;
  collectionName?: string;
  collectionArtistName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackViewUrl?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  trackNumber?: number;
  trackCount?: number;
  discNumber?: number;
  discCount?: number;
  trackTimeMillis?: number;
}

function upgradeItunesArtwork(url?: string): string | undefined {
  if (!url) return undefined;
  return url.replace(/\/\d+x\d+bb\.(jpg|png)$/i, '/1200x1200bb.jpg');
}

export class ItunesProvider {
  public readonly name = 'itunes' as const;

  public async searchTracks(query: string, limit = 12): Promise<UnifiedTrackResult[]> {
    const encoded = encodeURIComponent(query.trim());
    const data = await fetchJson<{ resultCount: number; results: ItunesTrackItem[] }>(
      `https://itunes.apple.com/search?term=${encoded}&entity=song&limit=${limit}`,
      { timeoutMs: 9000 }
    );

    return (data.results ?? []).map((item) => this.mapItemToUnified(item));
  }

  public async lookupByTrackId(trackId: string, country = 'us'): Promise<UnifiedTrackResult | null> {
    const data = await fetchJson<{ resultCount: number; results: ItunesTrackItem[] }>(
      `https://itunes.apple.com/lookup?id=${encodeURIComponent(trackId)}&country=${encodeURIComponent(country)}&entity=song`,
      { timeoutMs: 8000 }
    );

    const song = (data.results ?? []).find((r) => r.trackId && r.trackName);
    if (!song) return null;
    return this.mapItemToUnified(song);
  }

  private mapItemToUnified(item: ItunesTrackItem): UnifiedTrackResult {
    const releaseIso = item.releaseDate ? item.releaseDate.slice(0, 10) : undefined;
    const durationSec = item.trackTimeMillis
      ? Math.round(item.trackTimeMillis / 1000)
      : undefined;

    const metadata: TrackMetadata = {
      title: item.trackName,
      artist: item.artistName,
      album: item.collectionName,
      albumArtist: item.collectionArtistName || item.artistName,
      releaseDate: releaseIso,
      year: releaseIso ? releaseIso.slice(0, 4) : undefined,
      genre: item.primaryGenreName,
      trackNumber: item.trackNumber,
      totalTracks: item.trackCount,
      discNumber: item.discNumber,
      totalDiscs: item.discCount,
      coverUrl: upgradeItunesArtwork(item.artworkUrl100),
      durationSec,
      sourceUrl: item.trackViewUrl,
    };

    return {
      id: `itunes:${item.trackId}`,
      kind: 'catalog',
      originPlatform: 'itunes',
      metadata,
      previewUrl: item.previewUrl,
      providerBadges: ['itunes'],
    };
  }
}
