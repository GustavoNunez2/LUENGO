import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import NodeID3 from 'node-id3';
import { DspAnalysisResult, LyricsResult, TrackMetadata } from '../../shared/types';
import { BinaryManager } from './binaryManager';
import { fetchBuffer } from './httpClient';
import { atomicReplaceFile } from './zipExtractor';

const execFileAsync = promisify(execFile);

export interface TagWriteOptions {
  filePath: string;
  metadata: TrackMetadata;
  dsp?: DspAnalysisResult;
  lyrics?: LyricsResult;
  embedLyrics: boolean;
  saveLrcSidecar: boolean;
  writeCamelotToKeyTag: boolean;
}

export class AudioTagger {
  constructor(private binaryManager: BinaryManager) {}

  public async writeTagsAndArtwork(
    opts: TagWriteOptions
  ): Promise<{ lrcFilePath?: string }> {
    const ext = path.extname(opts.filePath).replace(/^\./, '').toLowerCase();
    let tempCoverJpg: string | undefined;

    try {
      if (opts.metadata.coverUrl) {
        tempCoverJpg = await this.downloadAndNormalizeHdCover(opts.metadata.coverUrl);
      }

      if (ext === 'mp3') {
        await this.writeMp3Id3Tags(opts, tempCoverJpg);
      } else {
        await this.writeFfmpegContainerTags(opts, ext, tempCoverJpg);
      }

      let lrcFilePath: string | undefined;
      if (
        opts.saveLrcSidecar &&
        opts.lyrics?.found &&
        (opts.lyrics.syncedLyrics || opts.lyrics.plainLyrics)
      ) {
        const parsed = path.parse(opts.filePath);
        lrcFilePath = path.join(parsed.dir, `${parsed.name}.lrc`);
        const content = opts.lyrics.syncedLyrics || opts.lyrics.plainLyrics || '';
        fs.writeFileSync(lrcFilePath, content, 'utf8');
      }

      return { lrcFilePath };
    } finally {
      if (tempCoverJpg && fs.existsSync(tempCoverJpg)) {
        try {
          fs.unlinkSync(tempCoverJpg);
        } catch {
          // ignore
        }
      }
    }
  }

  /**
   * Downloads remote cover artwork and normalizes it via FFmpeg into clean baseline RGB JPEG
   * so all DJ hardware (CDJ/Rekordbox/Serato/Traktor) & Windows Explorer render it properly.
   */
  private async downloadAndNormalizeHdCover(coverUrl: string): Promise<string | undefined> {
    try {
      const { status, buffer } = await fetchBuffer(coverUrl, { timeoutMs: 12000 });
      if (status < 200 || status >= 300 || buffer.length < 512) return undefined;

      const tmpRaw = path.join(
        os.tmpdir(),
        `luengo-cover-raw-${Date.now()}-${Math.random().toString(36).slice(2)}`
      );
      const tmpJpg = `${tmpRaw}.jpg`;
      fs.writeFileSync(tmpRaw, buffer);

      try {
        await execFileAsync(
          this.binaryManager.ffmpegPath,
          [
            '-y',
            '-hide_banner',
            '-loglevel',
            'error',
            '-i',
            tmpRaw,
            '-vf',
            "scale='min(1200,iw)':'min(1200,ih)':force_original_aspect_ratio=decrease",
            '-pix_fmt',
            'yuvj420p',
            '-q:v',
            '2',
            tmpJpg,
          ],
          { timeout: 12000, windowsHide: true }
        );
        return fs.existsSync(tmpJpg) ? tmpJpg : undefined;
      } finally {
        if (fs.existsSync(tmpRaw)) {
          try {
            fs.unlinkSync(tmpRaw);
          } catch {
            // ignore
          }
        }
      }
    } catch {
      return undefined;
    }
  }

  private async writeMp3Id3Tags(
    opts: TagWriteOptions,
    coverJpgPath?: string
  ): Promise<void> {
    const { metadata: m, dsp, lyrics } = opts;
    const bpmVal = dsp?.bpm ?? m.onlineBpm;
    const keyVal = dsp
      ? opts.writeCamelotToKeyTag
        ? dsp.keyCamelot
        : dsp.keyStandard
      : undefined;

    const djCommentParts: string[] = [];
    if (dsp?.keyCamelot) djCommentParts.push(`Camelot: ${dsp.keyCamelot} (${dsp.keyStandard})`);
    if (bpmVal) djCommentParts.push(`BPM: ${Number(bpmVal).toFixed(1)}`);
    if (dsp?.integratedLufs !== undefined) {
      djCommentParts.push(`Loudness: ${dsp.integratedLufs} LUFS (${dsp.truePeakDbtp} dBTP)`);
    }
    if (m.isrc) djCommentParts.push(`ISRC: ${m.isrc}`);

    const trackNumberTag = m.trackNumber
      ? m.totalTracks
        ? `${m.trackNumber}/${m.totalTracks}`
        : String(m.trackNumber)
      : undefined;

    const discNumberTag = m.discNumber
      ? m.totalDiscs
        ? `${m.discNumber}/${m.totalDiscs}`
        : String(m.discNumber)
      : undefined;

    const tags: NodeID3.Tags = {
      title: m.title,
      artist: m.artists && m.artists.length > 1 ? m.artists.join(', ') : m.artist,
      album: m.album,
      performerInfo: m.albumArtist || m.artist,
      year: m.year || (m.releaseDate ? m.releaseDate.slice(0, 4) : undefined),
      recordingTime: m.releaseDate,
      genre: m.genre,
      trackNumber: trackNumberTag,
      partOfSet: discNumberTag,
      publisher: m.label,
      ISRC: m.isrc,
      audioSourceUrl: m.sourceUrl,
      bpm: bpmVal ? String(Math.round(Number(bpmVal))) : undefined,
      initialKey: keyVal,
      comment: {
        language: 'eng',
        text: djCommentParts.join(' | ') || 'Tagged with Luengo Audio Suite',
      },
    };

    if (coverJpgPath && fs.existsSync(coverJpgPath)) {
      tags.image = {
        mime: 'image/jpeg',
        type: { id: 3, name: 'front cover' },
        description: 'Cover',
        imageBuffer: fs.readFileSync(coverJpgPath),
      };
    }

    if (opts.embedLyrics && lyrics?.found) {
      const plain =
        lyrics.plainLyrics ||
        (lyrics.syncedLyrics ? this.stripLrcTimestamps(lyrics.syncedLyrics) : undefined);

      if (plain) {
        tags.unsynchronisedLyrics = {
          language: 'eng',
          text: plain,
        };
      }

      if (lyrics.syncedLyrics) {
        const syltEntries = this.parseLrcToSylt(lyrics.syncedLyrics);
        if (syltEntries.length > 0) {
          tags.synchronisedLyrics = [
            {
              language: 'eng',
              timeStampFormat: NodeID3.TagConstants.TimeStampFormat.MILLISECONDS,
              contentType: NodeID3.TagConstants.SynchronisedLyrics.ContentType.LYRICS,
              shortText: 'Synced Lyrics',
              synchronisedText: syltEntries,
            },
          ];
        }
      }
    }

    const ok = NodeID3.write(tags, opts.filePath);
    if (ok !== true) {
      throw new Error(`Error escribiendo etiquetas ID3 en MP3: ${String(ok)}`);
    }
  }

  private async writeFfmpegContainerTags(
    opts: TagWriteOptions,
    ext: string,
    coverJpgPath?: string
  ): Promise<void> {
    const { metadata: m, dsp, lyrics } = opts;
    const bpmVal = dsp?.bpm ?? m.onlineBpm;
    const keyVal = dsp
      ? opts.writeCamelotToKeyTag
        ? dsp.keyCamelot
        : dsp.keyStandard
      : undefined;

    const djSummary: string[] = [];
    if (dsp?.keyCamelot) djSummary.push(`Camelot: ${dsp.keyCamelot} (${dsp.keyStandard})`);
    if (bpmVal) djSummary.push(`BPM: ${Number(bpmVal).toFixed(1)}`);
    if (dsp?.integratedLufs !== undefined) {
      djSummary.push(`LUFS: ${dsp.integratedLufs} (${dsp.truePeakDbtp} dBTP)`);
    }

    const tmpOut = `${opts.filePath}.tag.${ext}`;
    const args: string[] = ['-y', '-hide_banner', '-loglevel', 'error', '-i', opts.filePath];

    const canAttachStreamPic = (ext === 'flac' || ext === 'm4a') && Boolean(coverJpgPath);
    if (canAttachStreamPic && coverJpgPath) {
      args.push('-i', coverJpgPath);
      args.push('-map', '0:a:0', '-map', '1:v:0');
      args.push('-c:a', 'copy', '-c:v', 'mjpeg');
      args.push('-disposition:v:0', 'attached_pic');
    } else {
      args.push('-map', '0:a:0', '-c:a', 'copy');
    }

    if (ext === 'wav') {
      args.push('-write_id3v2', '1', '-id3v2_version', '3');
    }

    const addMeta = (k: string, v?: string | number) => {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        args.push('-metadata', `${k}=${String(v).trim()}`);
      }
    };

    addMeta('title', m.title);
    addMeta('artist', m.artists && m.artists.length > 1 ? m.artists.join(', ') : m.artist);
    addMeta('album', m.album);
    addMeta('album_artist', m.albumArtist || m.artist);
    addMeta('date', m.releaseDate || m.year);
    addMeta('year', m.year || (m.releaseDate ? m.releaseDate.slice(0, 4) : undefined));
    addMeta('genre', m.genre);
    if (m.trackNumber) {
      addMeta('track', m.totalTracks ? `${m.trackNumber}/${m.totalTracks}` : m.trackNumber);
    }
    if (m.discNumber) {
      addMeta('disc', m.totalDiscs ? `${m.discNumber}/${m.totalDiscs}` : m.discNumber);
    }
    addMeta('publisher', m.label);
    addMeta('organization', m.label);
    addMeta('isrc', m.isrc);
    addMeta('source_url', m.sourceUrl);

    if (bpmVal) {
      addMeta('bpm', Number(bpmVal).toFixed(1));
      addMeta('tbpm', Math.round(Number(bpmVal)));
      addMeta('tmpo', Math.round(Number(bpmVal)));
    }
    if (keyVal) {
      addMeta('initialkey', keyVal);
      addMeta('key', dsp?.keyStandard || keyVal);
      addMeta('camelot', dsp?.keyCamelot);
    }
    if (dsp?.integratedLufs !== undefined) {
      addMeta('loudness_lufs', `${dsp.integratedLufs} LUFS`);
      addMeta('true_peak_dbtp', `${dsp.truePeakDbtp} dBTP`);
    }
    addMeta('comment', djSummary.join(' | '));

    if (opts.embedLyrics && lyrics?.found) {
      const lyricBody = lyrics.syncedLyrics || lyrics.plainLyrics;
      if (lyricBody) {
        addMeta('lyrics', lyricBody);
        addMeta('unsyncedlyrics', lyrics.plainLyrics || this.stripLrcTimestamps(lyricBody));
      }
    }

    // For OGG/OPUS Vorbis Comments, embed RFC-compliant METADATA_BLOCK_PICTURE base64 if cover exists
    if ((ext === 'opus' || ext === 'ogg') && coverJpgPath && fs.existsSync(coverJpgPath)) {
      const picBlockB64 = this.buildFlacPictureBlockBase64(fs.readFileSync(coverJpgPath));
      args.push('-metadata:s:a:0', `METADATA_BLOCK_PICTURE=${picBlockB64}`);
    }

    args.push(tmpOut);

    await execFileAsync(this.binaryManager.ffmpegPath, args, {
      timeout: 60000,
      windowsHide: true,
    });

    atomicReplaceFile(tmpOut, opts.filePath);
  }

  private buildFlacPictureBlockBase64(jpegBuf: Buffer): string {
    const mime = Buffer.from('image/jpeg', 'ascii');
    const desc = Buffer.from('Front Cover', 'utf8');
    const header = Buffer.alloc(32 + mime.length + desc.length);
    let offset = 0;
    header.writeUInt32BE(3, offset); // Type 3 = Cover (front)
    offset += 4;
    header.writeUInt32BE(mime.length, offset);
    offset += 4;
    mime.copy(header, offset);
    offset += mime.length;
    header.writeUInt32BE(desc.length, offset);
    offset += 4;
    desc.copy(header, offset);
    offset += desc.length;
    header.writeUInt32BE(0, offset); // width (0 = auto)
    offset += 4;
    header.writeUInt32BE(0, offset); // height
    offset += 4;
    header.writeUInt32BE(24, offset); // color depth
    offset += 4;
    header.writeUInt32BE(0, offset); // indexed colors
    offset += 4;
    header.writeUInt32BE(jpegBuf.length, offset);

    return Buffer.concat([header, jpegBuf]).toString('base64');
  }

  private parseLrcToSylt(lrc: string): Array<{ text: string; timeStamp: number }> {
    const out: Array<{ text: string; timeStamp: number }> = [];
    const lineRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/;

    for (const rawLine of lrc.split(/\r?\n/)) {
      const m = lineRegex.exec(rawLine.trim());
      if (!m) continue;
      const mins = parseInt(m[1], 10);
      const secs = parseInt(m[2], 10);
      const fracStr = (m[3] || '0').padEnd(3, '0').slice(0, 3);
      const ms = mins * 60000 + secs * 1000 + parseInt(fracStr, 10);
      const text = m[4].trim();
      out.push({ text, timeStamp: ms });
    }
    return out;
  }

  private stripLrcTimestamps(lrc: string): string {
    return lrc
      .split(/\r?\n/)
      .map((line) => line.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '').trim())
      .filter((line) => !/^\[(ar|ti|al|by|offset|length):/i.test(line))
      .join('\n')
      .trim();
  }
}
