import https from 'node:https';
import { TrackMetadata, UnifiedTrackResult } from '../../../shared/types';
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
    limit = 12
  ): Promise<UnifiedTrackResult[]> {
    const token = await this.getAccessToken();
    const encoded = encodeURIComponent(query.trim());
    const data = await fetchJson<{
      tracks?: { items?: SpotifyApiTrack[] };
    }>(
      `https://api.spotify.com/v1/search?q=${encoded}&type=track&limit=${limit}`,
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

  private async getAccessToken(): Promise<string> {
    const { spotifyClientId, spotifyClientSecret } = this.settingsStore.get();
    const cid = spotifyClientId.trim();
    const secret = spotifyClientSecret.trim();
    if (!cid || !secret) {
      throw new Error('Credenciales Spotify Client ID / Secret no configuradas');
    }

    const cacheKey = `${cid}:${secret}`;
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
                reject(
                  new Error(`Spotify Auth HTTP ${res.statusCode}: ${text.slice(0, 160)}`)
                );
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
