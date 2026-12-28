import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  InspectedMediaFormats,
  NativeStreamFormat,
  SourcePlatform,
  StreamSourceCandidate,
  TrackMetadata,
  UnifiedTrackResult,
} from '../../../shared/types';
import { BinaryManager } from '../binaryManager';
import { fetchText } from '../httpClient';

const execFileAsync = promisify(execFile);

interface YtDlpRawFormat {
  format_id: string;
  ext?: string;
  acodec?: string;
  vcodec?: string;
  abr?: number;
  tbr?: number;
  asr?: number;
  filesize?: number;
  filesize_approx?: number;
  format_note?: string;
  url?: string;
  protocol?: string;
}

interface YtDlpRawEntry {
  id?: string;
  title?: string;
  track?: string;
  artist?: string;
  creator?: string;
  uploader?: string;
  channel?: string;
  album?: string;
  release_year?: number;
  release_date?: string;
  duration?: number;
  webpage_url?: string;
  original_url?: string;
  url?: string;
  thumbnail?: string;
  thumbnails?: Array<{ url: string; width?: number; height?: number }>;
  extractor_key?: string;
  extractor?: string;
  abr?: number;
  acodec?: string;
  ext?: string;
  formats?: YtDlpRawFormat[];
}

const LOSSLESS_CODECS = ['flac', 'alac', 'pcm', 'wav', 'aiff'];

export function detectPlatformFromUrlOrExtractor(
  url: string,
  extractor = ''
): SourcePlatform {
  const lowerUrl = url.toLowerCase();
  const lowerExt = extractor.toLowerCase();

  if (lowerUrl.includes('music.youtube.com')) return 'youtube_music';
  if (
    lowerUrl.includes('youtube.com') ||
    lowerUrl.includes('youtu.be') ||
    lowerExt.includes('youtube')
  ) {
    return 'youtube';
  }
  if (lowerUrl.includes('soundcloud.com') || lowerExt.includes('soundcloud')) {
    return 'soundcloud';
  }
  if (lowerUrl.includes('bandcamp.com') || lowerExt.includes('bandcamp')) {
    return 'bandcamp';
  }
  if (lowerUrl.includes('mixcloud.com') || lowerExt.includes('mixcloud')) {
    return 'mixcloud';
  }
  if (lowerUrl.includes('spotify.com')) return 'spotify';
  if (lowerUrl.includes('music.apple.com') || lowerUrl.includes('itunes.apple.com')) {
    return 'apple_music';
  }
  if (lowerUrl.includes('deezer.com') || lowerUrl.includes('deezer.page.link')) {
    return 'deezer';
  }
  return 'direct_url';
}

function normalizeEntryWebpageUrl(
  entry: YtDlpRawEntry,
  fallbackUrl?: string
): string {
  const rawUrl =
    entry.webpage_url || entry.url || entry.original_url || fallbackUrl || '';
  if (/^https?:\/\//i.test(rawUrl)) {
    return rawUrl;
  }
  const ext = (entry.extractor_key || entry.extractor || '').toLowerCase();
  const id = entry.id || rawUrl;
  if (id && (ext.includes('youtube') || /^[a-zA-Z0-9_-]{11}$/.test(id))) {
    return `https://www.youtube.com/watch?v=${id}`;
  }
  return rawUrl;
}

export class YtDlpProvider {
  constructor(private binaryManager: BinaryManager) {}

  private async ensureYtDlpReady(): Promise<string> {
    const status = await this.binaryManager.probeInstalledBinaries();
    if (!status.ytDlp.installed) {
      await this.binaryManager.ensureInstalledAndUpdated({ checkUpdates: false });
    }
    return this.binaryManager.ytDlpPath;
  }

  /**
   * Multi-extractor search across YouTube/YouTube Music, SoundCloud and Bandcamp
   */
  public async searchMultiExtractors(
    query: string,
    perSourceLimit = 5
  ): Promise<UnifiedTrackResult[]> {
    const clean = query.trim();
    if (!clean) return [];

    const [ytEntries, scEntries, bcEntries] = await Promise.all([
      this.runExtractorSearch(`ytsearch${perSourceLimit}:${clean}`).catch(() => []),
      this.runExtractorSearch(`scsearch${Math.min(4, perSourceLimit)}:${clean}`).catch(
        () => []
      ),
      this.searchBandcampPublic(clean, Math.min(3, perSourceLimit)).catch(() => []),
    ]);

    // Interleave results across YouTube, SoundCloud, and Bandcamp so all platforms appear visibly
    const interleaved: YtDlpRawEntry[] = [];
    const maxLen = Math.max(ytEntries.length, scEntries.length, bcEntries.length);
    for (let i = 0; i < maxLen; i++) {
      if (ytEntries[i]) interleaved.push(ytEntries[i]);
      if (bcEntries[i]) interleaved.push(bcEntries[i]);
      if (scEntries[i]) interleaved.push(scEntries[i]);
    }

    return interleaved.map((entry, idx) => this.mapEntryToUnified(entry, idx));
  }

  /**
   * Searches downloadable stream candidates and scores them against target TrackMetadata (Smart Match).
   * Prioritizes Bandcamp (lossless) & YouTube Official Audio / Topic over SoundCloud Go+ preview stubs.
   */
  public async findSmartMatchCandidates(
    target: TrackMetadata
  ): Promise<StreamSourceCandidate[]> {
    const queryBase = `${target.artist} - ${target.title}`.trim();
    const topicQuery = `${target.artist} - ${target.title} official audio`.trim();

    const [ytAudio, bcResults, scResults] = await Promise.all([
      this.runExtractorSearch(`ytsearch6:${topicQuery}`).catch(() => []),
      this.searchBandcampPublic(queryBase, 3).catch(() => []),
      this.runExtractorSearch(`scsearch4:${queryBase}`).catch(() => []),
    ]);

    // Order Bandcamp & YouTube FIRST before SoundCloud so ties favor reliable full-length streams
    const rawAll = [...bcResults, ...ytAudio, ...scResults];
    const seenUrls = new Set<string>();
    const candidates: StreamSourceCandidate[] = [];

    for (const entry of rawAll) {
      const webpageUrl = normalizeEntryWebpageUrl(entry);
      if (!webpageUrl || !/^https?:\/\//i.test(webpageUrl) || seenUrls.has(webpageUrl)) {
        continue;
      }
      seenUrls.add(webpageUrl);

      const platform = detectPlatformFromUrlOrExtractor(
        webpageUrl,
        entry.extractor_key || entry.extractor || ''
      );
      const durationSec = Math.round(entry.duration || 0);

      // Filter out 30-second SoundCloud Go+ / preview stubs when target song is > 55s
      if (
        (target.durationSec ?? 180) > 55 &&
        durationSec > 0 &&
        durationSec <= 36
      ) {
        continue;
      }

      const title = entry.track || entry.title || 'Unknown Title';
      const uploader =
        entry.artist || entry.creator || entry.uploader || entry.channel || '';

      const score = this.computeSmartMatchScore(target, {
        title,
        uploader,
        durationSec,
        platform,
        abrKbps: entry.abr,
      });

      const durationDeltaSec =
        target.durationSec && durationSec > 0
          ? Math.abs(durationSec - target.durationSec)
          : undefined;

      candidates.push({
        id: `${platform}:${entry.id || Buffer.from(webpageUrl).toString('base64url').slice(0, 14)}`,
        platform,
        title,
        uploader,
        url: webpageUrl,
        webpageUrl,
        durationSec,
        thumbnailUrl: this.pickBestThumbnail(entry),
        abrKbps: entry.abr ? Math.round(entry.abr) : undefined,
        acodec: entry.acodec,
        ext: entry.ext,
        matchScore: score,
        durationDeltaSec,
        isLosslessSource: platform === 'bandcamp',
      });
    }

    return candidates.sort((a, b) => b.matchScore - a.matchScore);
  }

  /**
   * Inspects exact formats and bitrates offered by a direct URL via `yt-dlp -J`
   */
  public async inspectFormats(sourceUrl: string): Promise<InspectedMediaFormats> {
    const ytDlp = await this.ensureYtDlpReady();
    const { stdout } = await execFileAsync(
      ytDlp,
      ['-J', '--no-playlist', '--no-warnings', sourceUrl],
      {
        timeout: 35000,
        maxBuffer: 25 * 1024 * 1024,
        windowsHide: true,
      }
    );

    const info = JSON.parse(stdout) as YtDlpRawEntry;
    const rawFormats = info.formats ?? [];
    const durationSec = Math.round(info.duration || 0);

    const nativeAudioFormats: NativeStreamFormat[] = [];
    let bestPreviewAudioUrl: string | undefined;
    let bestPreviewBitrate = -1;

    for (const f of rawFormats) {
      const hasAudio = f.acodec && f.acodec !== 'none';
      if (!hasAudio) continue;

      const isAudioOnly = !f.vcodec || f.vcodec === 'none';
      const ext = (f.ext || 'audio').toLowerCase();
      const acodec = (f.acodec || ext).toLowerCase();
      const isLossless =
        LOSSLESS_CODECS.some((c) => acodec.includes(c)) ||
        LOSSLESS_CODECS.includes(ext);

      if (
        !isAudioOnly &&
        !isLossless &&
        rawFormats.some(
          (rf) =>
            (!rf.vcodec || rf.vcodec === 'none') &&
            rf.acodec &&
            rf.acodec !== 'none'
        )
      ) {
        continue;
      }

      const abrKbps = Math.round(f.abr || f.tbr || (isLossless ? 950 : 128));
      const filesizeBytes =
        f.filesize ||
        f.filesize_approx ||
        (durationSec > 0 && abrKbps > 0
          ? Math.round((abrKbps * 1000 * durationSec) / 8)
          : undefined);

      if (
        f.url &&
        /^https?:\/\//i.test(f.url) &&
        !f.protocol?.includes('m3u8') &&
        !f.protocol?.includes('dash') &&
        abrKbps > bestPreviewBitrate
      ) {
        bestPreviewBitrate = abrKbps;
        bestPreviewAudioUrl = f.url;
      }

      const codecDisplay = acodec.split('.')[0].toUpperCase();
      const srDisplay = f.asr ? ` • ${(f.asr / 1000).toFixed(1)} kHz` : '';
      const losslessBadge = isLossless ? ' [LOSSLESS NATIVO]' : '';

      nativeAudioFormats.push({
        formatId: f.format_id,
        ext,
        acodec,
        vcodec: f.vcodec || 'none',
        abrKbps,
        asrHz: f.asr,
        filesizeBytes,
        formatNote: f.format_note,
        isAudioOnly,
        isLossless,
        label: `${ext.toUpperCase()} / ${codecDisplay} ~${abrKbps} kbps${srDisplay}${losslessBadge}`,
      });
    }

    nativeAudioFormats.sort((a, b) => {
      if (a.isLossless !== b.isLossless) return a.isLossless ? -1 : 1;
      return b.abrKbps - a.abrKbps;
    });

    return {
      sourceUrl: info.webpage_url || sourceUrl,
      extractor: info.extractor_key || info.extractor || 'generic',
      title: info.track || info.title || 'Audio Stream',
      uploader: info.artist || info.creator || info.uploader || info.channel,
      durationSec,
      thumbnailUrl: this.pickBestThumbnail(info),
      directPreviewAudioUrl: bestPreviewAudioUrl,
      nativeAudioFormats,
    };
  }

  public async resolveDirectUrl(url: string): Promise<UnifiedTrackResult> {
    const ytDlp = await this.ensureYtDlpReady();
    const { stdout } = await execFileAsync(
      ytDlp,
      ['-J', '--no-playlist', '--no-warnings', url],
      {
        timeout: 30000,
        maxBuffer: 25 * 1024 * 1024,
        windowsHide: true,
      }
    );
    const entry = JSON.parse(stdout) as YtDlpRawEntry;
    return this.mapEntryToUnified(entry, 0, url);
  }

  private async runExtractorSearch(searchSpec: string): Promise<YtDlpRawEntry[]> {
    const ytDlp = await this.ensureYtDlpReady();
    const { stdout } = await execFileAsync(
      ytDlp,
      ['--dump-json', '--flat-playlist', '--no-warnings', searchSpec],
      {
        timeout: 22000,
        maxBuffer: 15 * 1024 * 1024,
        windowsHide: true,
      }
    );

    const results: YtDlpRawEntry[] = [];
    for (const line of stdout.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        results.push(JSON.parse(trimmed));
      } catch {
        // skip malformed line
      }
    }
    return results;
  }

  private async searchBandcampPublic(
    query: string,
    limit = 3
  ): Promise<YtDlpRawEntry[]> {
    const html = await fetchText(
      `https://bandcamp.com/search?q=${encodeURIComponent(query)}&item_type=t`,
      { timeoutMs: 8500 }
    );

    const entries: YtDlpRawEntry[] = [];
    const resultBlocks = html
      .split('<li class="searchresult data-search"')
      .slice(1, limit + 1);

    for (const block of resultBlocks) {
      const urlMatch =
        /href="(https:\/\/[^"?]+\.bandcamp\.com\/track\/[^"?]+)/i.exec(block);
      if (!urlMatch) continue;

      const trackUrl = urlMatch[1];
      const headingMatch =
        /<div class="heading">\s*<a[^>]*>([\s\S]*?)<\/a>/i.exec(block);
      const subheadMatch = /<div class="subhead">\s*([\s\S]*?)<\/div>/i.exec(
        block
      );
      const imgMatch = /<img[^>]+src="([^"]+)"/i.exec(block);

      const rawTitle = headingMatch
        ? headingMatch[1].replace(/<[^>]+>/g, '').trim()
        : 'Bandcamp Track';
      const rawSub = subheadMatch
        ? subheadMatch[1]
            .replace(/<[^>]+>/g, '')
            .replace(/^by\s+/i, '')
            .trim()
        : 'Bandcamp Artist';

      entries.push({
        id: Buffer.from(trackUrl).toString('base64url').slice(0, 16),
        title: rawTitle,
        track: rawTitle,
        artist: rawSub,
        uploader: rawSub,
        webpage_url: trackUrl,
        url: trackUrl,
        thumbnail: imgMatch
          ? imgMatch[1].replace(/_\d+\.(jpg|png)$/i, '_10.jpg')
          : undefined,
        extractor_key: 'Bandcamp',
      });
    }

    return entries;
  }

  private mapEntryToUnified(
    entry: YtDlpRawEntry,
    idx: number,
    fallbackUrl?: string
  ): UnifiedTrackResult {
    const webpageUrl = normalizeEntryWebpageUrl(entry, fallbackUrl);
    const platform = detectPlatformFromUrlOrExtractor(
      webpageUrl,
      entry.extractor_key || entry.extractor || ''
    );

    const parsedPair = this.splitArtistTitle(
      entry.track || entry.title || 'Untitled',
      entry.artist ||
        entry.creator ||
        entry.uploader ||
        entry.channel ||
        'Unknown Artist'
    );

    const releaseDate =
      entry.release_date && entry.release_date.length === 8
        ? `${entry.release_date.slice(0, 4)}-${entry.release_date.slice(4, 6)}-${entry.release_date.slice(6, 8)}`
        : undefined;

    const year = entry.release_year
      ? String(entry.release_year)
      : releaseDate
        ? releaseDate.slice(0, 4)
        : undefined;

    const metadata: TrackMetadata = {
      title: parsedPair.title,
      artist: parsedPair.artist,
      album: entry.album,
      year,
      releaseDate,
      coverUrl: this.pickBestThumbnail(entry),
      durationSec: entry.duration ? Math.round(entry.duration) : undefined,
      sourceUrl: webpageUrl,
    };

    return {
      id: `${platform}:${entry.id || idx}`,
      kind: 'direct_stream',
      originPlatform: platform,
      metadata,
      directStreamUrl: webpageUrl,
      providerBadges: [platform],
    };
  }

  private splitArtistTitle(
    rawTitle: string,
    fallbackArtist: string
  ): { artist: string; title: string } {
    const cleanFallback = fallbackArtist.replace(/\s*-\s*Topic$/i, '').trim();
    if (rawTitle.includes(' - ')) {
      const [left, ...rest] = rawTitle.split(' - ');
      const right = rest.join(' - ').trim();
      if (left.trim().length > 1 && right.length > 1) {
        return {
          artist: left.trim(),
          title: right,
        };
      }
    }
    return {
      artist: cleanFallback || 'Unknown Artist',
      title: rawTitle.trim(),
    };
  }

  private pickBestThumbnail(entry: YtDlpRawEntry): string | undefined {
    if (Array.isArray(entry.thumbnails) && entry.thumbnails.length > 0) {
      const sorted = [...entry.thumbnails]
        .filter((t) => Boolean(t.url))
        .sort(
          (a, b) =>
            (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0)
        );
      if (sorted[0]?.url) return sorted[0].url;
    }
    return entry.thumbnail;
  }

  private computeSmartMatchScore(
    target: TrackMetadata,
    cand: {
      title: string;
      uploader: string;
      durationSec: number;
      platform: SourcePlatform;
      abrKbps?: number;
    }
  ): number {
    let score = 50;

    const norm = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const targetTitle = norm(target.title);
    const targetArtist = norm(target.artist);
    const candFull = norm(`${cand.uploader} ${cand.title}`);

    const titleTokens = targetTitle.split(' ').filter((t) => t.length > 1);
    const artistTokens = targetArtist.split(' ').filter((t) => t.length > 1);

    const matchedTitle = titleTokens.filter((t) => candFull.includes(t)).length;
    const matchedArtist = artistTokens.filter((t) => candFull.includes(t)).length;

    if (titleTokens.length > 0) {
      score += (matchedTitle / titleTokens.length) * 24;
    }
    if (artistTokens.length > 0) {
      score += (matchedArtist / artistTokens.length) * 16;
    }

    if (target.durationSec && target.durationSec > 0 && cand.durationSec > 0) {
      const delta = Math.abs(cand.durationSec - target.durationSec);
      if (delta <= 2) score += 18;
      else if (delta <= 5) score += 12;
      else if (delta <= 12) score += 4;
      else if (delta > 30) score -= 28;
      else score -= 10;
    }

    const unwantedModifiers = [
      'karaoke',
      'cover',
      '8d audio',
      'nightcore',
      'slowed',
      'sped up',
      'live at',
      'preview',
      'snippet',
    ];
    for (const mod of unwantedModifiers) {
      if (candFull.includes(mod) && !targetTitle.includes(mod)) {
        score -= 24;
      }
    }

    // Platform reliability & quality priority for Smart Match:
    // Bandcamp offers genuine lossless; YouTube Topic/Official Audio offers full 160k Opus / AAC without 30s Go+ stubs
    if (cand.platform === 'bandcamp' && matchedArtist > 0 && matchedTitle > 0) {
      score += 10;
    } else if (cand.platform === 'youtube' || cand.platform === 'youtube_music') {
      score += 6;
    } else if (cand.platform === 'soundcloud') {
      // Slightly lower default priority than YouTube/Bandcamp because major-label SoundCloud tracks can be Go+ HLS previews
      score -= 4;
    }

    if (cand.uploader.toLowerCase().includes('- topic')) score += 9;
    if (candFull.includes('official audio')) score += 6;

    return Math.max(5, Math.min(99, Math.round(score)));
  }
}
