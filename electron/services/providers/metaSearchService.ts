import {
  SearchMode,
  SearchResponse,
  SpotifyAlbumDetail,
  SpotifyAlbumPage,
  SpotifyArtist,
  SourcePlatform,
  StreamSourceCandidate,
  TrackMetadata,
  UnifiedTrackResult,
} from '../../../shared/types';
import { fetchJson, fetchText } from '../httpClient';
import { SettingsStore } from '../settingsStore';
import { DeezerProvider } from './deezerProvider';
import { ItunesProvider } from './itunesProvider';
import { MusicBrainzProvider } from './musicBrainzProvider';
import { SpotifyProvider } from './spotifyProvider';
import { detectPlatformFromUrlOrExtractor, YtDlpProvider } from './ytdlpProvider';

export class MetaSearchService {
  private deezer = new DeezerProvider();
  private itunes = new ItunesProvider();
  private musicBrainz = new MusicBrainzProvider();
  private spotify: SpotifyProvider;

  constructor(
    private ytdlp: YtDlpProvider,
    settingsStore: SettingsStore
  ) {
    this.spotify = new SpotifyProvider(settingsStore);
  }

  public async searchUnified(
    rawQuery: string,
    mode: SearchMode = 'unified',
    offset = 0
  ): Promise<SearchResponse> {
    const query = rawQuery.trim();
    const safeOffset = Math.max(0, Math.floor(offset));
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

    const catalogTasks: Array<Promise<{ name: string; items: UnifiedTrackResult[] }>> = [];
    let extractorTask: Promise<{ name: string; items: UnifiedTrackResult[] }> | null = null;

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
        if (name === 'spotify') {
          console.error('[spotify]', err);
        }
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
      if (this.spotify.hasClientCredentials()) {
        catalogTasks.push(
          wrapProvider('spotify', () =>
            this.spotify.searchTracksOfficial(query, 10, safeOffset)
          )
        );
      }
      catalogTasks.push(
        wrapProvider('deezer', () => this.deezer.searchTracks(query, 10, safeOffset))
      );
      if (safeOffset === 0) {
        catalogTasks.push(
          wrapProvider('itunes', () => this.itunes.searchTracks(query, 12))
        );
      }
      catalogTasks.push(
        wrapProvider('musicbrainz', () =>
          this.musicBrainz.searchRecordings(query, 10, safeOffset)
        )
      );
    }

    if (safeOffset === 0 && (mode === 'unified' || mode === 'extractors')) {
      extractorTask = wrapProvider('yt-dlp', () =>
        this.ytdlp.searchMultiExtractors(query, 5)
      );
    }

    const [catalogGroups, extractorGroup] = await Promise.all([
      Promise.all(catalogTasks),
      extractorTask ?? Promise.resolve({ name: 'yt-dlp', items: [] }),
    ]);

    const mergedCatalog = this.deduplicateAndMergeCatalog(
      catalogGroups.flatMap((g) => g.items)
    );

    // Zero-key public Spotify cross-platform enrichment (Songlink / Odesli) when direct Spotify keys aren't set
    if (
      (mode === 'unified' || mode === 'catalog') &&
      !this.spotify.hasClientCredentials() &&
      mergedCatalog.length > 0
    ) {
      const tSp = Date.now();
      const matchedSp = await this.spotify.enrichCatalogResultsWithPublicSpotifyLinks(
        mergedCatalog,
        5
      );
      providerStatus['spotify'] = {
        ok: true,
        count: matchedSp,
        latencyMs: Date.now() - tSp,
      };
    }

    // Cross-link & interleave direct extractor streams (YouTube, SoundCloud, Bandcamp) so all platforms are visible near the top!
    const combinedResults = this.mergeAndInterleaveExtractors(
      mergedCatalog,
      extractorGroup.items
    );

    return {
      query,
      isSmartMatchUrl: false,
      results: combinedResults,
      providerStatus,
      nextOffset: safeOffset + 10,
      hasMoreResults:
        (mode === 'unified' || mode === 'catalog') &&
        catalogGroups.some(
          (group) =>
            ['spotify', 'deezer', 'musicbrainz'].includes(group.name) &&
            group.items.length === 10
        ),
    };
  }

  public searchSpotifyArtists(query: string): Promise<SpotifyArtist[]> {
    return this.spotify.searchArtistsOfficial(query);
  }

  public getSpotifyArtistAlbums(
    artistId: string,
    offset = 0
  ): Promise<SpotifyAlbumPage> {
    return this.spotify.getArtistAlbumsOfficial(artistId, offset);
  }

  public getSpotifyAlbumDetail(albumId: string): Promise<SpotifyAlbumDetail> {
    return this.spotify.getAlbumDetailOfficial(albumId);
  }

  private mergeAndInterleaveExtractors(
    catalogItems: UnifiedTrackResult[],
    extractorItems: UnifiedTrackResult[]
  ): UnifiedTrackResult[] {
    if (catalogItems.length === 0) return extractorItems;
    if (extractorItems.length === 0) return catalogItems;

    const norm = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '');

    const standaloneExtractors: UnifiedTrackResult[] = [];

    for (const extItem of extractorItems) {
      const extArtist = norm(extItem.metadata.artist);
      const extTitle = norm(extItem.metadata.title);

      // Check if this YouTube / Bandcamp / SoundCloud track matches a catalog track
      const matchingCat = catalogItems.find((cat) => {
        const cArtist = norm(cat.metadata.artist);
        const cTitle = norm(cat.metadata.title);
        if (!cArtist || !cTitle) return false;
        const sameTitle =
          extTitle === cTitle ||
          (cTitle.length >= 5 && extTitle.includes(cTitle) && !extTitle.includes('remix'));
        const sameArtist =
          extArtist.includes(cArtist) || cArtist.includes(extArtist);
        return sameTitle && sameArtist;
      });

      if (matchingCat) {
        for (const b of extItem.providerBadges) {
          if (!matchingCat.providerBadges.includes(b)) {
            matchingCat.providerBadges.push(b);
          }
        }
        // Prefer Bandcamp or YouTube as instant pre-linked directStreamUrl over SoundCloud
        if (
          !matchingCat.directStreamUrl ||
          extItem.originPlatform === 'bandcamp' ||
          (extItem.originPlatform === 'youtube' &&
            matchingCat.directStreamUrl.includes('soundcloud.com'))
        ) {
          matchingCat.directStreamUrl = extItem.directStreamUrl;
        }
      }

      // Also keep the direct extractor card itself so users filtering by YouTube / SoundCloud / Bandcamp see all direct streams!
      standaloneExtractors.push(extItem);
    }

    // Interleave: every 2 catalog items, insert 1 direct extractor item so YouTube/SoundCloud/Bandcamp appear on screen immediately
    const finalOut: UnifiedTrackResult[] = [];
    let cIdx = 0;
    let eIdx = 0;

    while (cIdx < catalogItems.length || eIdx < standaloneExtractors.length) {
      if (cIdx < catalogItems.length) finalOut.push(catalogItems[cIdx++]);
      if (cIdx < catalogItems.length) finalOut.push(catalogItems[cIdx++]);
      if (eIdx < standaloneExtractors.length) {
        finalOut.push(standaloneExtractors[eIdx++]);
      }
    }

    return finalOut;
  }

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

      let previewUrl: string | undefined;
      try {
        const dz = await this.deezer.searchTracks(
          `${enriched.artist} ${enriched.title}`,
          2
        );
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
    // 0. If official credentials exist and URL contains /track/{id}, query official API first for exact ISRC + duration!
    const idMatch = /\/track\/([a-zA-Z0-9]+)/.exec(url);
    if (idMatch && this.spotify.hasClientCredentials()) {
      try {
        const official = await this.spotify.getTrackByIdOfficial(idMatch[1]);
        if (official) return official.metadata;
      } catch {
        // fallback to public oEmbed
      }
    }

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

      if (ogDesc) {
        const parts = ogDesc
          .split('·')
          .map((s) => s.trim())
          .filter(Boolean);
        if (parts.length >= 1) {
          artist = parts[0];
        }
      }

      if (!artist) {
        const pageTitleMatch = /<title>([^<]+)<\/title>/i.exec(html);
        if (pageTitleMatch) {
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
      throw new Error(
        'No se pudieron extraer los metadatos públicos del enlace de Spotify'
      );
    }

    return {
      title: this.decodeHtmlEntities(title),
      artist: this.decodeHtmlEntities(artist || 'Unknown Artist'),
      releaseDate,
      year: releaseDate ? releaseDate.slice(0, 4) : undefined,
      coverUrl,
      durationSec,
      sourceUrl: url,
      spotifyUrl: url,
    };
  }

  private async extractAppleMusicPublicMetadata(url: string): Promise<TrackMetadata> {
    const parsed = new URL(url);
    const countryMatch = /^\/([a-z]{2})\//i.exec(parsed.pathname);
    const country = countryMatch ? countryMatch[1] : 'us';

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

    const html = await fetchText(url, { timeoutMs: 8500 });
    const ogTitle =
      this.extractMetaContent(html, 'og:title') || 'Apple Music Track';
    const ogImage = this.extractMetaContent(html, 'og:image');
    const clean = this.decodeHtmlEntities(ogTitle).replace(
      /\s+on\s+Apple\s+Music$/i,
      ''
    );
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

    merged.coverUrl =
      bestIt?.coverUrl || bestDz?.coverUrl || merged.coverUrl || mbPatch?.coverUrl;
    merged.album = merged.album || bestIt?.album || bestDz?.album || mbPatch?.album;
    merged.albumArtist =
      merged.albumArtist ||
      bestIt?.albumArtist ||
      bestDz?.albumArtist ||
      merged.artist;
    merged.genre = merged.genre || bestIt?.genre || mbPatch?.genre;
    merged.releaseDate =
      merged.releaseDate ||
      bestDz?.releaseDate ||
      bestIt?.releaseDate ||
      mbPatch?.releaseDate;
    merged.year =
      merged.year ||
      (merged.releaseDate ? merged.releaseDate.slice(0, 4) : undefined) ||
      bestIt?.year ||
      bestDz?.year;
    merged.trackNumber =
      merged.trackNumber ||
      bestIt?.trackNumber ||
      bestDz?.trackNumber ||
      mbPatch?.trackNumber;
    merged.totalTracks =
      merged.totalTracks || bestIt?.totalTracks || mbPatch?.totalTracks;
    merged.discNumber =
      merged.discNumber ||
      bestIt?.discNumber ||
      bestDz?.discNumber ||
      mbPatch?.discNumber;
    merged.totalDiscs = merged.totalDiscs || bestIt?.totalDiscs;
    merged.isrc = merged.isrc || bestDz?.isrc || mbPatch?.isrc;
    merged.label = merged.label || mbPatch?.label;
    merged.onlineBpm = merged.onlineBpm || bestDz?.onlineBpm;
    merged.onlineGain = merged.onlineGain ?? bestDz?.onlineGain;
    merged.durationSec =
      merged.durationSec ||
      bestDz?.durationSec ||
      bestIt?.durationSec ||
      mbPatch?.durationSec;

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

  private deduplicateAndMergeCatalog(
    items: UnifiedTrackResult[]
  ): UnifiedTrackResult[] {
    const map = new Map<string, UnifiedTrackResult>();

    const makeKey = (
      m: TrackMetadata,
      kind: UnifiedTrackResult['kind'],
      id: string
    ) => {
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
        spotifyUrl: em.spotifyUrl || im.spotifyUrl,
        coverUrl: im.coverUrl?.includes('1200x1200')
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
