import {
  SearchMode,
  SearchResponse,
  SourcePlatform,
  StreamSourceCandidate,
  TrackMetadata,
  UnifiedTrackResult,
} from '../../../shared/types';
import { fetchJson, fetchText } from '../httpClient';
import { DeezerProvider } from './deezerProvider';
import { ItunesProvider } from './itunesProvider';
import { MusicBrainzProvider } from './musicBrainzProvider';
import { detectPlatformFromUrlOrExtractor, YtDlpProvider } from './ytdlpProvider';

export class MetaSearchService {
  private deezer = new DeezerProvider();
  private itunes = new ItunesProvider();
  private musicBrainz = new MusicBrainzProvider();

  constructor(private ytdlp: YtDlpProvider) {}

  public async searchUnified(
    rawQuery: string,
    mode: SearchMode = 'unified'
  ): Promise<SearchResponse> {
    const query = rawQuery.trim();
    const providerStatus: SearchResponse['providerStatus'] = {};

    if (!query) {
      return {
        query,
        isSmartMatchUrl: false,
        results: [],
        providerStatus,
      };
    }

    if (this.isHttpUrl(query)) {
      return this.resolveUrlQuery(query, providerStatus);
    }

    // Parallel multi-provider search with decoupled fault tolerance
    const tasks: Array<Promise<{ name: string; items: UnifiedTrackResult[] }>> = [];

    const wrapProvider = async (
      name: string,
      fn: () => Promise<UnifiedTrackResult[]>
    ): Promise<{ name: string; items: UnifiedTrackResult[] }> => {
      const t0 = Date.now();
      try {
        const items = await fn();
        providerStatus[name] = {
          ok: true,
          count: items.length,
          latencyMs: Date.now() - t0,
        };
        return { name, items };
      } catch (err) {
        providerStatus[name] = {
          ok: false,
          count: 0,
          latencyMs: Date.now() - t0,
          error: err instanceof Error ? err.message : String(err),
        };
        return { name, items: [] };
      }
    };

    if (mode === 'unified' || mode === 'catalog') {
      tasks.push(wrapProvider('deezer', () => this.deezer.searchTracks(query, 12)));
      tasks.push(wrapProvider('itunes', () => this.itunes.searchTracks(query, 12)));
      tasks.push(wrapProvider('musicbrainz', () => this.musicBrainz.searchRecordings(query, 6)));
    }

    if (mode === 'unified' || mode === 'extractors') {
      tasks.push(
        wrapProvider('yt-dlp', () => this.ytdlp.searchMultiExtractors(query, 5))
      );
    }

    const groups = await Promise.all(tasks);
    const merged = this.deduplicateAndMergeCatalog(groups.flatMap((g) => g.items));

    return {
      query,
      isSmartMatchUrl: false,
      results: merged,
      providerStatus,
    };
  }

  /**
   * Resolves pasted URLs:
   * - Closed streaming URLs (Spotify, Apple Music, Deezer): extracts public metadata, enriches ISRC/BPM/Cover, and runs Smart Match across downloadable audio sources.
   * - Direct downloadable URLs (YouTube, YT Music, SoundCloud, Bandcamp, Mixcloud, etc.): extracts exact metadata via yt-dlp + optional catalog metadata enrichment.
   */
  private async resolveUrlQuery(
    url: string,
    providerStatus: SearchResponse['providerStatus']
  ): Promise<SearchResponse> {
    const platform = detectPlatformFromUrlOrExtractor(url);
    const isClosedCatalog =
      platform === 'spotify' || platform === 'apple_music' || platform === 'deezer';

    if (isClosedCatalog) {
      const t0 = Date.now();
      const baseMeta = await this.extractClosedPlatformMetadata(url, platform);
      const enriched = await this.enrichMetadata(baseMeta);
      const candidates = await this.ytdlp.findSmartMatchCandidates(enriched);

      providerStatus[platform] = {
        ok: true,
        count: 1,
        latencyMs: Date.now() - t0,
      };
      providerStatus['smart_match'] = {
        ok: true,
        count: candidates.length,
        latencyMs: Date.now() - t0,
      };

      // Lookup preview URL from Deezer/iTunes if closed link didn't provide one
      let previewUrl: string | undefined;
      try {
        const dz = await this.deezer.searchTracks(`${enriched.artist} ${enriched.title}`, 2);
        previewUrl = dz[0]?.previewUrl;
      } catch {
        // optional
      }

      const primaryResult: UnifiedTrackResult = {
        id: `smart:${platform}:${Date.now()}`,
        kind: 'smart_match',
        originPlatform: platform,
        metadata: enriched,
        previewUrl,
        directStreamUrl: candidates[0]?.webpageUrl,
        matchedCandidates: candidates,
        providerBadges: [
          platform,
          ...Array.from(new Set(candidates.slice(0, 3).map((c) => c.platform))),
        ],
      };

      return {
        query: url,
        detectedUrlPlatform: platform,
        isSmartMatchUrl: true,
        resolvedTarget: enriched,
        results: [primaryResult],
        providerStatus,
      };
    }

    // Direct downloadable URL (YouTube, YT Music, SoundCloud, Bandcamp, Mixcloud, etc.)
    const t0 = Date.now();
    const directTrack = await this.ytdlp.resolveDirectUrl(url);
    directTrack.metadata = await this.enrichMetadata(directTrack.metadata);

    providerStatus['yt-dlp'] = {
      ok: true,
      count: 1,
      latencyMs: Date.now() - t0,
    };

    return {
      query: url,
      detectedUrlPlatform: directTrack.originPlatform,
      isSmartMatchUrl: false,
      resolvedTarget: directTrack.metadata,
      results: [directTrack],
      providerStatus,
    };
  }

  private async extractClosedPlatformMetadata(
    url: string,
    platform: SourcePlatform
  ): Promise<TrackMetadata> {
    if (platform === 'spotify') {
      return this.extractSpotifyPublicMetadata(url);
    }
    if (platform === 'apple_music') {
      return this.extractAppleMusicPublicMetadata(url);
    }
    if (platform === 'deezer') {
      return this.extractDeezerPublicMetadata(url);
    }
    throw new Error(`Plataforma no soportada para Smart Match: ${platform}`);
  }

  private async extractSpotifyPublicMetadata(url: string): Promise<TrackMetadata> {
    // 1. Public Spotify oEmbed endpoint (no API key needed)
    let title = '';
    let artist = '';
    let coverUrl: string | undefined;
    let durationSec: number | undefined;
    let releaseDate: string | undefined;

    try {
      const oembed = await fetchJson<{
        title?: string;
        thumbnail_url?: string;
      }>(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`, {
        timeoutMs: 8000,
      });
      if (oembed.title) title = oembed.title;
      if (oembed.thumbnail_url) coverUrl = oembed.thumbnail_url;
    } catch {
      // continue to OpenGraph fallback
    }

    // 2. Public OpenGraph meta tags on track page for artist, duration & release date
    try {
      const html = await fetchText(url, { timeoutMs: 8500 });
      const ogTitle = this.extractMetaContent(html, 'og:title');
      const ogDesc = this.extractMetaContent(html, 'og:description');
      const ogImage = this.extractMetaContent(html, 'og:image');
      const musicDuration = this.extractMetaContent(html, 'music:duration');
      const releaseMeta = this.extractMetaContent(html, 'music:release_date');

      if (ogTitle && !title) title = ogTitle;
      if (ogImage) coverUrl = ogImage;
      if (musicDuration && /^\d+$/.test(musicDuration)) {
        durationSec = parseInt(musicDuration, 10);
      }
      if (releaseMeta) {
        releaseDate = releaseMeta.slice(0, 10);
      }

      // Spotify og:description typically formats as: "Artist · Song · 2023" or "Artist · Album · Song · 2023"
      if (ogDesc) {
        const parts = ogDesc.split('·').map((s) => s.trim()).filter(Boolean);
        if (parts.length >= 1) {
          artist = parts[0];
        }
      }

      if (!artist) {
        const pageTitleMatch = /<title>([^<]+)<\/title>/i.exec(html);
        if (pageTitleMatch) {
          // e.g. "Track Name - song and lyrics by Artist Name | Spotify"
          const byMatch = /-\s*song(?:\s+and\s+lyrics)?\s+by\s+([^|]+)\|/i.exec(
            pageTitleMatch[1]
          );
          if (byMatch) artist = byMatch[1].trim();
        }
      }
    } catch {
      // ignore if HTML blocked
    }

    if (!title) {
      throw new Error('No se pudieron extraer los metadatos públicos del enlace de Spotify');
    }

    return {
      title: this.decodeHtmlEntities(title),
      artist: this.decodeHtmlEntities(artist || 'Unknown Artist'),
      releaseDate,
      year: releaseDate ? releaseDate.slice(0, 4) : undefined,
      coverUrl,
      durationSec,
      sourceUrl: url,
    };
  }

  private async extractAppleMusicPublicMetadata(url: string): Promise<TrackMetadata> {
    const parsed = new URL(url);
    const countryMatch = /^\/([a-z]{2})\//i.exec(parsed.pathname);
    const country = countryMatch ? countryMatch[1] : 'us';

    // Track ID is either ?i=123456789 (inside album URL) or last numeric segment of /song/.../123456789
    const queryTrackId = parsed.searchParams.get('i');
    const pathIdMatch = /\/(\d{6,})(?:$|\?)/.exec(parsed.pathname);
    const trackId = queryTrackId || (pathIdMatch ? pathIdMatch[1] : null);

    if (trackId) {
      const lookedUp = await this.itunes.lookupByTrackId(trackId, country);
      if (lookedUp) {
        return {
          ...lookedUp.metadata,
          sourceUrl: url,
        };
      }
    }

    // Fallback to OpenGraph tags on Apple Music web page
    const html = await fetchText(url, { timeoutMs: 8500 });
    const ogTitle = this.extractMetaContent(html, 'og:title') || 'Apple Music Track';
    const ogImage = this.extractMetaContent(html, 'og:image');
    // Often "Song Title by Artist Name on Apple Music"
    const clean = this.decodeHtmlEntities(ogTitle).replace(/\s+on\s+Apple\s+Music$/i, '');
    const byParts = clean.split(/\s+by\s+/i);

    return {
      title: byParts[0]?.trim() || clean,
      artist: byParts[1]?.trim() || 'Unknown Artist',
      coverUrl: ogImage,
      sourceUrl: url,
    };
  }

  private async extractDeezerPublicMetadata(url: string): Promise<TrackMetadata> {
    let targetUrl = url;
    if (url.includes('deezer.page.link')) {
      const html = await fetchText(url, { timeoutMs: 8000 });
      const ogUrl = this.extractMetaContent(html, 'og:url');
      if (ogUrl) targetUrl = ogUrl;
    }

    const idMatch = /\/track\/(\d+)/i.exec(targetUrl);
    if (!idMatch) {
      throw new Error('No se encontró un ID de canción válido en la URL de Deezer');
    }

    const detail = await this.deezer.getTrackById(idMatch[1]);
    if (!detail) {
      throw new Error('No se pudo obtener la pista desde Deezer Public API');
    }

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
      isrc: detail.isrc || undefined,
      coverUrl: detail.album?.cover_xl || detail.album?.cover_big,
      onlineBpm: detail.bpm && detail.bpm > 30 ? Number(detail.bpm) : undefined,
      onlineGain: detail.gain !== undefined ? Number(detail.gain) : undefined,
      durationSec: detail.duration,
      sourceUrl: url,
    };
  }

  public async enrichMetadata(partial: TrackMetadata): Promise<TrackMetadata> {
    const merged: TrackMetadata = { ...partial };
    const q = `${partial.artist} ${partial.title}`.trim();
    if (!q || partial.artist === 'Unknown Artist') return merged;

    const [dzResults, itResults, mbPatch] = await Promise.all([
      this.deezer.searchTracks(q, 3).catch(() => []),
      this.itunes.searchTracks(q, 3).catch(() => []),
      this.musicBrainz
        .enrichTrack(partial.title, partial.artist, partial.isrc)
        .catch(() => null),
    ]);

    const bestDz = dzResults[0]?.metadata;
    const bestIt = itResults[0]?.metadata;

    // Prefer highest-res cover (iTunes 1200x1200 or Deezer XL 1000x1000)
    merged.coverUrl =
      bestIt?.coverUrl || bestDz?.coverUrl || merged.coverUrl || mbPatch?.coverUrl;
    merged.album = merged.album || bestIt?.album || bestDz?.album || mbPatch?.album;
    merged.albumArtist =
      merged.albumArtist || bestIt?.albumArtist || bestDz?.albumArtist || merged.artist;
    merged.genre = merged.genre || bestIt?.genre || mbPatch?.genre;
    merged.releaseDate =
      merged.releaseDate || bestDz?.releaseDate || bestIt?.releaseDate || mbPatch?.releaseDate;
    merged.year =
      merged.year ||
      (merged.releaseDate ? merged.releaseDate.slice(0, 4) : undefined) ||
      bestIt?.year ||
      bestDz?.year;
    merged.trackNumber =
      merged.trackNumber || bestIt?.trackNumber || bestDz?.trackNumber || mbPatch?.trackNumber;
    merged.totalTracks = merged.totalTracks || bestIt?.totalTracks || mbPatch?.totalTracks;
    merged.discNumber =
      merged.discNumber || bestIt?.discNumber || bestDz?.discNumber || mbPatch?.discNumber;
    merged.totalDiscs = merged.totalDiscs || bestIt?.totalDiscs;
    merged.isrc = merged.isrc || bestDz?.isrc || mbPatch?.isrc;
    merged.label = merged.label || mbPatch?.label;
    merged.onlineBpm = merged.onlineBpm || bestDz?.onlineBpm;
    merged.onlineGain = merged.onlineGain ?? bestDz?.onlineGain;
    merged.durationSec =
      merged.durationSec || bestDz?.durationSec || bestIt?.durationSec || mbPatch?.durationSec;

    return merged;
  }

  public async resolveCandidatesForTrack(
    track: UnifiedTrackResult
  ): Promise<StreamSourceCandidate[]> {
    if (track.matchedCandidates && track.matchedCandidates.length > 0) {
      return track.matchedCandidates;
    }
    return this.ytdlp.findSmartMatchCandidates(track.metadata);
  }

  private deduplicateAndMergeCatalog(items: UnifiedTrackResult[]): UnifiedTrackResult[] {
    const map = new Map<string, UnifiedTrackResult>();

    const makeKey = (m: TrackMetadata, kind: UnifiedTrackResult['kind'], id: string) => {
      if (kind === 'direct_stream') return `direct:${id}`;
      if (m.isrc) return `isrc:${m.isrc.toUpperCase()}`;
      const norm = (s: string) =>
        s
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]/g, '');
      return `cat:${norm(m.artist).slice(0, 24)}:${norm(m.title).slice(0, 32)}`;
    };

    for (const item of items) {
      const key = makeKey(item.metadata, item.kind, item.id);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, item);
        continue;
      }

      // Merge richer fields from secondary catalog providers
      const em = existing.metadata;
      const im = item.metadata;

      existing.metadata = {
        ...em,
        album: em.album || im.album,
        albumArtist: em.albumArtist || im.albumArtist,
        year: em.year || im.year,
        releaseDate: em.releaseDate || im.releaseDate,
        genre: em.genre || im.genre,
        trackNumber: em.trackNumber || im.trackNumber,
        totalTracks: em.totalTracks || im.totalTracks,
        discNumber: em.discNumber || im.discNumber,
        totalDiscs: em.totalDiscs || im.totalDiscs,
        label: em.label || im.label,
        isrc: em.isrc || im.isrc,
        // Prefer 1200x1200 iTunes cover if available
        coverUrl:
          im.coverUrl?.includes('1200x1200')
            ? im.coverUrl
            : em.coverUrl || im.coverUrl,
        onlineBpm: em.onlineBpm || im.onlineBpm,
        onlineGain: em.onlineGain ?? im.onlineGain,
        durationSec: em.durationSec || im.durationSec,
      };

      existing.previewUrl = existing.previewUrl || item.previewUrl;
      for (const badge of item.providerBadges) {
        if (!existing.providerBadges.includes(badge)) {
          existing.providerBadges.push(badge);
        }
      }
    }

    return Array.from(map.values());
  }

  private isHttpUrl(input: string): boolean {
    return /^https?:\/\/[^\s]+$/i.test(input);
  }

  private extractMetaContent(html: string, property: string): string | undefined {
    const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
      'i'
    );
    const m1 = regex1.exec(html);
    if (m1) return m1[1];

    const regex2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
      'i'
    );
    const m2 = regex2.exec(html);
    return m2 ? m2[1] : undefined;
  }

  private decodeHtmlEntities(str: string): string {
    return str
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&#x27;/gi, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');
  }
}
