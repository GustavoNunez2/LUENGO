import https from 'node:https';
import {
  SpotifyAlbum,
  SpotifyAlbumDetail,
  SpotifyAlbumPage,
  SpotifyAlbumType,
  SpotifyArtist,
  TrackMetadata,
  UnifiedTrackResult,
} from '../../../shared/types';
import { APP_USER_AGENT, fetchJson } from '../httpClient';
import { SettingsStore } from '../settingsStore';

interface SpotifyTokenCache {
  accessToken: string;
  expiresAtMs: number;
  cacheKey: string;
}

interface SpotifyApiTrack {
  id: string;
  name: string;
  duration_ms: number;
  preview_url?: string | null;
  external_ids?: { isrc?: string };
  external_urls?: { spotify?: string };
  track_number?: number;
  disc_number?: number;
  artists: Array<{ id: string; name: string }>;
  album: {
    id: string;
    name: string;
    release_date?: string;
    total_tracks?: number;
    images?: Array<{ url: string; width?: number; height?: number }>;
    artists?: Array<{ name: string }>;
  };
}

interface SpotifyApiArtist {
  id: string;
  name: string;
  followers?: { total?: number };
  genres?: string[];
  images?: Array<{ url: string; width?: number; height?: number }>;
  external_urls?: { spotify?: string };
}

interface SpotifyApiAlbum {
  id: string;
  name: string;
  album_type?: string;
  release_date?: string;
  total_tracks?: number;
  images?: Array<{ url: string; width?: number; height?: number }>;
  artists?: Array<{ id?: string; name: string }>;
  external_urls?: { spotify?: string };
}

interface SpotifyAlbumTracksPage {
  items?: Array<Omit<SpotifyApiTrack, 'album'> & { album?: SpotifyApiTrack['album'] }>;
  total?: number;
}

interface SonglinkResponse {
  linksByPlatform?: {
    spotify?: {
      url?: string;
      entityUniqueId?: string;
    };
    youtubeMusic?: {
      url?: string;
    };
    youtube?: {
      url?: string;
    };
    soundcloud?: {
      url?: string;
    };
    bandcamp?: {
      url?: string;
    };
  };
  entitiesByUniqueId?: Record<
    string,
    {
      id?: string;
      title?: string;
      artistName?: string;
      thumbnailUrl?: string;
    }
  >;
}

export class SpotifyProvider {
  public readonly name = 'spotify' as const;
  private tokenCache: SpotifyTokenCache | null = null;

  constructor(private settingsStore: SettingsStore) {}

  public hasClientCredentials(): boolean {
    const { spotifyClientId, spotifyClientSecret } = this.settingsStore.get();
    return Boolean(spotifyClientId?.trim() && spotifyClientSecret?.trim());
  }

  /**
   * Official Spotify Web API Search (when Client ID & Client Secret are configured in Settings)
   */
  public async searchTracksOfficial(
    query: string,
    limit = 12,
    offset = 0
  ): Promise<UnifiedTrackResult[]> {
    const token = await this.getAccessToken();
    const encoded = encodeURIComponent(query.trim());
    const spotifyLimit = Math.min(Math.max(1, Math.floor(limit)), 10);
    const data = await fetchJson<{
      tracks?: { items?: SpotifyApiTrack[] };
    }>(
      `https://api.spotify.com/v1/search?q=${encoded}&type=track&limit=${spotifyLimit}&offset=${Math.max(0, Math.floor(offset))}`,
      {
        timeoutMs: 8500,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const items = data.tracks?.items ?? [];
    return items.map((t) => this.mapSpotifyTrack(t));
  }

  public async searchArtistsOfficial(query: string): Promise<SpotifyArtist[]> {
    const token = await this.getAccessToken();
    const encoded = encodeURIComponent(query.trim());
    const data = await fetchJson<{ artists?: { items?: SpotifyApiArtist[] } }>(
      `https://api.spotify.com/v1/search?q=${encoded}&type=artist&limit=10`,
      {
        timeoutMs: 8500,
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    return (data.artists?.items ?? []).map((artist) => ({
      id: artist.id,
      name: artist.name,
      followers: artist.followers?.total ?? 0,
      genres: artist.genres ?? [],
      imageUrl: [...(artist.images ?? [])].sort(
        (a, b) => (b.width || 0) - (a.width || 0)
      )[0]?.url,
      spotifyUrl:
        artist.external_urls?.spotify || `https://open.spotify.com/artist/${artist.id}`,
    }));
  }

  public async getArtistAlbumsOfficial(
    artistId: string,
    offset = 0
  ): Promise<SpotifyAlbumPage> {
    const token = await this.getAccessToken();
    const safeOffset = Math.max(0, Math.floor(offset));
    const data = await fetchJson<{
      items?: SpotifyApiAlbum[];
      next?: string | null;
      total?: number;
    }>(
      `https://api.spotify.com/v1/artists/${encodeURIComponent(artistId)}/albums?include_groups=album%2Csingle%2Ccompilation&limit=10&offset=${safeOffset}`,
      {
        timeoutMs: 8500,
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const items = data.items ?? [];

    return {
      items: items.map((album) => this.mapSpotifyAlbum(album)),
      nextOffset: safeOffset + items.length,
      hasMore: Boolean(data.next) || safeOffset + items.length < (data.total ?? 0),
    };
  }

  public async getAlbumDetailOfficial(albumId: string): Promise<SpotifyAlbumDetail> {
    const token = await this.getAccessToken();
    const album = await fetchJson<SpotifyApiAlbum>(
      `https://api.spotify.com/v1/albums/${encodeURIComponent(albumId)}`,
      {
        timeoutMs: 8500,
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    const tracks: UnifiedTrackResult[] = [];
    let offset = 0;
    while (true) {
      const page: SpotifyAlbumTracksPage = await fetchJson<SpotifyAlbumTracksPage>(
        `https://api.spotify.com/v1/albums/${encodeURIComponent(albumId)}/tracks?limit=10&offset=${offset}`,
        {
          timeoutMs: 8500,
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const pageItems = page.items ?? [];
      for (const track of pageItems) {
        tracks.push(
          this.mapSpotifyTrack({
            ...track,
            album: {
              id: album.id,
              name: album.name,
              release_date: album.release_date,
              total_tracks: album.total_tracks,
              images: album.images,
              artists: album.artists,
            },
          })
        );
      }
      offset += pageItems.length;
      if (
        pageItems.length === 0 ||
        (page.total !== undefined && offset >= page.total) ||
        (page.total === undefined && pageItems.length < 10)
      ) {
        break;
      }
    }

    return {
      ...this.mapSpotifyAlbum(album),
      artistNames: (album.artists ?? []).map((artist) => artist.name).filter(Boolean),
      tracks,
    };
  }

  public async getTrackByIdOfficial(trackId: string): Promise<UnifiedTrackResult | null> {
    if (!this.hasClientCredentials()) return null;
    const token = await this.getAccessToken();
    const track = await fetchJson<SpotifyApiTrack>(
      `https://api.spotify.com/v1/tracks/${encodeURIComponent(trackId)}`,
      {
        timeoutMs: 8000,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
    if (!track?.id) return null;
    return this.mapSpotifyTrack(track);
  }

  /**
   * Zero-key public cross-platform enrichment via Songlink / Odesli Public API.
   * Resolves top catalog tracks (Deezer / iTunes) to official Spotify URLs + YouTube/Bandcamp direct links!
   */
  public async enrichCatalogResultsWithPublicSpotifyLinks(
    results: UnifiedTrackResult[],
    maxToEnrich = 5
  ): Promise<number> {
    const candidates = results
      .filter(
        (r) =>
          (r.originPlatform === 'deezer' || r.originPlatform === 'itunes') &&
          Boolean(r.metadata.sourceUrl) &&
          !r.providerBadges.includes('spotify')
      )
      .slice(0, maxToEnrich);

    let matchedCount = 0;

    await Promise.all(
      candidates.map(async (item) => {
        try {
          const sourceUrl = item.metadata.sourceUrl!;
          const sl = await fetchJson<SonglinkResponse>(
            `https://api.song.link/v1-alpha.1/links?url=${encodeURIComponent(sourceUrl)}&userCountry=US`,
            { timeoutMs: 4200 }
          );

          const spLink = sl.linksByPlatform?.spotify?.url;
          if (spLink) {
            item.metadata.spotifyUrl = spLink;
            if (!item.providerBadges.includes('spotify')) {
              item.providerBadges.push('spotify');
            }
            const entityId = sl.linksByPlatform?.spotify?.entityUniqueId;
            const entity = entityId ? sl.entitiesByUniqueId?.[entityId] : undefined;
            if (!item.metadata.coverUrl && entity?.thumbnailUrl) {
              item.metadata.coverUrl = entity.thumbnailUrl;
            }
            matchedCount++;
          }

          // Bonus: if Songlink also knows the exact official Bandcamp or YouTube Music URL, store it as a direct high-confidence stream!
          const directUrl =
            sl.linksByPlatform?.bandcamp?.url ||
            sl.linksByPlatform?.youtubeMusic?.url ||
            sl.linksByPlatform?.youtube?.url;

          if (directUrl && !item.directStreamUrl) {
            item.directStreamUrl = directUrl;
          }
        } catch {
          // Songlink rate-limit or timeout is non-fatal
        }
      })
    );

    return matchedCount;
  }

  private mapSpotifyTrack(t: SpotifyApiTrack): UnifiedTrackResult {
    const artistNames = (t.artists ?? []).map((a) => a.name).filter(Boolean);
    const primaryArtist = artistNames[0] || 'Unknown Artist';
    const bestImg = [...(t.album?.images ?? [])].sort(
      (a, b) => (b.width || 0) - (a.width || 0)
    )[0]?.url;

    const releaseDate = t.album?.release_date;
    const spotifyUrl =
      t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`;

    const metadata: TrackMetadata = {
      title: t.name,
      artist: primaryArtist,
      artists: artistNames,
      album: t.album?.name,
      albumArtist: t.album?.artists?.[0]?.name || primaryArtist,
      releaseDate,
      year: releaseDate ? releaseDate.slice(0, 4) : undefined,
      trackNumber: t.track_number,
      totalTracks: t.album?.total_tracks,
      discNumber: t.disc_number,
      isrc: t.external_ids?.isrc,
      coverUrl: bestImg,
      durationSec: t.duration_ms ? Math.round(t.duration_ms / 1000) : undefined,
      sourceUrl: spotifyUrl,
      spotifyUrl,
    };

    return {
      id: `spotify:${t.id}`,
      kind: 'catalog',
      originPlatform: 'spotify',
      metadata,
      previewUrl: t.preview_url || undefined,
      providerBadges: ['spotify'],
    };
  }

  private mapSpotifyAlbum(album: SpotifyApiAlbum): SpotifyAlbum {
    const type: SpotifyAlbumType =
      album.album_type === 'single' || album.album_type === 'compilation'
        ? album.album_type
        : 'album';
    return {
      id: album.id,
      name: album.name,
      type,
      releaseDate: album.release_date,
      totalTracks: album.total_tracks ?? 0,
      imageUrl: [...(album.images ?? [])].sort(
        (a, b) => (b.width || 0) - (a.width || 0)
      )[0]?.url,
      spotifyUrl:
        album.external_urls?.spotify || `https://open.spotify.com/album/${album.id}`,
    };
  }

  private async getAccessToken(): Promise<string> {
    const { spotifyClientId, spotifyClientSecret } = this.settingsStore.get();
    const cid = spotifyClientId.trim();
    const secret = spotifyClientSecret.trim();
    if (!cid || !secret) {
      throw new Error('Credenciales Spotify Client ID / Secret no configuradas');
    }

    const cacheKey = `${cid}:${secret}`;
    if (this.tokenCache && this.tokenCache.cacheKey !== cacheKey) {
      this.tokenCache = null;
    }
    if (
      this.tokenCache &&
      this.tokenCache.cacheKey === cacheKey &&
      Date.now() < this.tokenCache.expiresAtMs - 30000
    ) {
      return this.tokenCache.accessToken;
    }

    const basicAuth = Buffer.from(`${cid}:${secret}`).toString('base64');
    const body = 'grant_type=client_credentials';

    const tokenResp = await new Promise<{ access_token: string; expires_in: number }>(
      (resolve, reject) => {
        const req = https.request(
          'https://accounts.spotify.com/api/token',
          {
            method: 'POST',
            timeout: 8000,
            headers: {
              'User-Agent': APP_USER_AGENT,
              Authorization: `Basic ${basicAuth}`,
              'Content-Type': 'application/x-www-form-urlencoded',
              'Content-Length': Buffer.byteLength(body),
            },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (c: Buffer) => chunks.push(c));
            res.on('end', () => {
              const text = Buffer.concat(chunks).toString('utf8');
              if ((res.statusCode ?? 0) < 200 || (res.statusCode ?? 0) >= 300) {
                reject(new Error(`Spotify Auth HTTP ${res.statusCode}: ${text}`));
                return;
              }
              try {
                resolve(JSON.parse(text));
              } catch (err) {
                reject(err);
              }
            });
            res.on('error', reject);
          }
        );
        req.on('timeout', () => req.destroy(new Error('Timeout autenticando con Spotify')));
        req.on('error', reject);
        req.write(body);
        req.end();
      }
    );

    this.tokenCache = {
      accessToken: tokenResp.access_token,
      expiresAtMs: Date.now() + (tokenResp.expires_in || 3600) * 1000,
      cacheKey,
    };

    return tokenResp.access_token;
  }
}
