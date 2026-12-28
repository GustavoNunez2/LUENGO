import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { ChildProcess, execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { app } from 'electron';
import { renderFilenameTemplate } from '../../shared/filenameTemplate';
import {
  DownloadRequest,
  DownloadStage,
  DownloadTask,
  ExportFormatSelection,
  LibraryItem,
} from '../../shared/types';
import { BinaryManager } from './binaryManager';
import { DspAnalyzer } from './dspAnalyzer';
import { LibraryStore } from './libraryStore';
import { LyricsProvider } from './providers/lyricsProvider';
import { MetaSearchService } from './providers/metaSearchService';
import { detectPlatformFromUrlOrExtractor } from './providers/ytdlpProvider';
import { SettingsStore } from './settingsStore';
import { AudioTagger } from './tagger';

const execFileAsync = promisify(execFile);

function getStagingDir(): string {
  try {
    return path.join(app.getPath('userData'), 'staging');
  } catch {
    return path.join(os.tmpdir(), 'luengo-staging');
  }
}

interface InternalJob {
  task: DownloadTask;
  request: DownloadRequest;
  activeProcess?: ChildProcess;
  cancelled?: boolean;
}

export class DownloadManager {
  private jobs: InternalJob[] = [];
  private runningCount = 0;
  private stagingDir: string;
  private listeners: Set<(tasks: DownloadTask[]) => void> = new Set();

  constructor(
    private settingsStore: SettingsStore,
    private binaryManager: BinaryManager,
    private metaSearch: MetaSearchService,
    private lyricsProvider: LyricsProvider,
    private dspAnalyzer: DspAnalyzer,
    private tagger: AudioTagger,
    private libraryStore: LibraryStore
  ) {
    this.stagingDir = getStagingDir();
    fs.mkdirSync(this.stagingDir, { recursive: true });
  }

  public onTasksUpdated(cb: (tasks: DownloadTask[]) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(): void {
    const snapshot = this.getTasks();
    for (const cb of this.listeners) {
      cb(snapshot);
    }
  }

  public getTasks(): DownloadTask[] {
    return this.jobs.map((j) => JSON.parse(JSON.stringify(j.task)));
  }

  public enqueue(req: DownloadRequest): DownloadTask {
    const id = crypto.randomUUID();
    const mergedMeta = {
      ...req.track.metadata,
      ...(req.customMetadata || {}),
    };

    const initialSourceUrl =
      req.selectedSourceUrl ||
      req.track.directStreamUrl ||
      req.track.matchedCandidates?.[0]?.webpageUrl ||
      '';

    const sourcePlatform = initialSourceUrl
      ? detectPlatformFromUrlOrExtractor(initialSourceUrl)
      : req.track.originPlatform;

    const task: DownloadTask = {
      id,
      createdAt: new Date().toISOString(),
      stage: 'queued',
      stageDetail: 'En cola de descarga...',
      progressPercent: 0,
      sourceUrl: initialSourceUrl,
      sourcePlatform,
      format: req.format,
      metadata: mergedMeta,
      lyrics: req.lyricsOverride,
    };

    this.jobs.unshift({ task, request: req });
    this.emit();
    this.pumpQueue();
    return JSON.parse(JSON.stringify(task));
  }

  public cancel(taskId: string): void {
    const job = this.jobs.find((j) => j.task.id === taskId);
    if (!job) return;
    if (
      job.task.stage === 'completed' ||
      job.task.stage === 'failed' ||
      job.task.stage === 'cancelled'
    ) {
      return;
    }

    job.cancelled = true;
    if (job.activeProcess && job.activeProcess.pid) {
      this.killProcessTree(job.activeProcess.pid);
    }
    job.task.stage = 'cancelled';
    job.task.stageDetail = 'Cancelado por el usuario';
    job.task.speedText = undefined;
    job.task.etaText = undefined;
    this.emit();
  }

  public retry(taskId: string): void {
    const job = this.jobs.find((j) => j.task.id === taskId);
    if (!job) return;
    if (job.task.stage !== 'failed' && job.task.stage !== 'cancelled') return;

    job.cancelled = false;
    job.task.error = undefined;
    job.task.stage = 'queued';
    job.task.stageDetail = 'Reintentando en cola...';
    job.task.progressPercent = 0;
    this.emit();
    this.pumpQueue();
  }

  public remove(taskId: string): void {
    const job = this.jobs.find((j) => j.task.id === taskId);
    if (job && job.activeProcess?.pid) {
      job.cancelled = true;
      this.killProcessTree(job.activeProcess.pid);
    }
    this.jobs = this.jobs.filter((j) => j.task.id !== taskId);
    this.emit();
  }

  public clearCompleted(): void {
    this.jobs = this.jobs.filter(
      (j) =>
        j.task.stage !== 'completed' &&
        j.task.stage !== 'cancelled' &&
        j.task.stage !== 'failed'
    );
    this.emit();
  }

  public pumpQueue(): void {
    const maxConc = this.settingsStore.get().maxConcurrentDownloads;
    while (this.runningCount < maxConc) {
      // Pick oldest queued job (FIFO execution)
      const nextJob = [...this.jobs]
        .reverse()
        .find((j) => j.task.stage === 'queued' && !j.cancelled);
      if (!nextJob) break;

      this.runningCount++;
      this.executeJob(nextJob).finally(() => {
        this.runningCount = Math.max(0, this.runningCount - 1);
        this.pumpQueue();
      });
    }
  }

  private updateStage(
    job: InternalJob,
    stage: DownloadStage,
    detail: string,
    progress?: number
  ): void {
    job.task.stage = stage;
    job.task.stageDetail = detail;
    if (progress !== undefined) {
      job.task.progressPercent = Math.max(0, Math.min(100, Math.round(progress)));
    }
    this.emit();
  }

  private async executeJob(job: InternalJob): Promise<void> {
    const jobTempDir = path.join(this.stagingDir, job.task.id);
    fs.mkdirSync(jobTempDir, { recursive: true });

    try {
      const settings = this.settingsStore.get();

      // Ensure yt-dlp + ffmpeg binaries are ready
      const binStatus = await this.binaryManager.probeInstalledBinaries();
      if (!binStatus.ready) {
        this.updateStage(
          job,
          'resolving',
          'Instalando motores multimedia (yt-dlp + FFmpeg)...',
          2
        );
        await this.binaryManager.ensureInstalledAndUpdated({ checkUpdates: false });
      }

      if (job.cancelled) return;

      // Stage 1: Resolve stream & enrich metadata
      this.updateStage(job, 'resolving', 'Resolviendo mejor fuente de audio y metadatos...', 5);

      if (!job.task.sourceUrl) {
        const candidates = await this.metaSearch.resolveCandidatesForTrack(
          job.request.track
        );
        if (!candidates.length) {
          throw new Error(
            `No se encontraron fuentes de audio descargables para "${job.task.metadata.artist} - ${job.task.metadata.title}"`
          );
        }
        job.task.sourceUrl = candidates[0].webpageUrl;
        job.task.sourcePlatform = candidates[0].platform;
      }

      // Enrich catalog fields if missing album/cover/isrc/label
      if (!job.task.metadata.album || !job.task.metadata.isrc || !job.task.metadata.coverUrl) {
        try {
          const enriched = await this.metaSearch.enrichMetadata(job.task.metadata);
          job.task.metadata = {
            ...enriched,
            ...(job.request.customMetadata || {}),
          };
        } catch {
          // non-fatal
        }
      }

      if (!job.task.metadata.sourceUrl) {
        job.task.metadata.sourceUrl = job.task.sourceUrl;
      }

      if (job.cancelled) return;

      // Stage 2: Download stream with yt-dlp
      this.updateStage(job, 'downloading', 'Iniciando descarga del stream...', 10);
      const rawDownloadedFile = await this.downloadRawStream(job, jobTempDir);

      if (job.cancelled) return;

      // Stage 3: Format Remux (Native) or FFmpeg Conversion
      this.updateStage(
        job,
        'converting',
        job.task.format.mode === 'native'
          ? 'Empaquetando stream nativo original (sin recodificar)...'
          : `Convirtiendo audio con FFmpeg (${job.task.format.label})...`,
        72
      );
      const convertedTempPath = await this.prepareTargetAudioContainer(
        rawDownloadedFile,
        job.task.format,
        jobTempDir
      );

      if (job.cancelled) return;

      // Stage 4: Local DSP Analysis (BPM + Key/Camelot + EBU R128 LUFS) & LRCLIB Lyrics
      const shouldRunDsp =
        job.request.runLocalDsp ?? settings.runLocalDspOnDownload;
      const shouldEmbedLyrics =
        job.request.embedLyrics ?? settings.embedLyricsInTags;
      const shouldSaveLrc =
        job.request.saveLrcSidecar ?? settings.saveLrcSidecar;

      this.updateStage(
        job,
        'analyzing',
        'Analizando BPM exacto, Tonalidad Camelot, LUFS y Letras...',
        84
      );

      const [dspResult, lyricsResult] = await Promise.all([
        shouldRunDsp
          ? this.dspAnalyzer.analyzeAudioFile(
              convertedTempPath,
              job.task.metadata.onlineBpm
            )
          : Promise.resolve(undefined),
        job.task.lyrics
          ? Promise.resolve(job.task.lyrics)
          : shouldEmbedLyrics || shouldSaveLrc
            ? this.lyricsProvider.fetchLyrics(job.task.metadata)
            : Promise.resolve(undefined),
      ]);

      if (dspResult) {
        job.task.dsp = dspResult;
        job.task.metadata.durationSec = Math.round(dspResult.verifiedDurationSec);
      }
      if (lyricsResult) {
        job.task.lyrics = lyricsResult;
      }

      if (job.cancelled) return;

      // Stage 5: Render Filename Template, Move to Download Folder & Write Master Tags + HD Artwork
      this.updateStage(
        job,
        'tagging',
        'Incrustando portada HD, tags ID3/Vorbis/MP4, BPM, Key y letras...',
        94
      );

      const finalExt = path.extname(convertedTempPath).replace(/^\./, '').toLowerCase();
      const targetFileName = renderFilenameTemplate(settings.filenameTemplate, {
        metadata: job.task.metadata,
        dsp: job.task.dsp,
        ext: finalExt,
      });

      fs.mkdirSync(settings.downloadDir, { recursive: true });
      const finalFilePath = this.resolveUniqueFilePath(
        path.join(settings.downloadDir, targetFileName)
      );

      fs.copyFileSync(convertedTempPath, finalFilePath);

      const { lrcFilePath } = await this.tagger.writeTagsAndArtwork({
        filePath: finalFilePath,
        metadata: job.task.metadata,
        dsp: job.task.dsp,
        lyrics: job.task.lyrics,
        embedLyrics: shouldEmbedLyrics,
        saveLrcSidecar: shouldSaveLrc,
        writeCamelotToKeyTag: settings.writeCamelotToKeyTag,
      });

      const stat = fs.statSync(finalFilePath);
      job.task.outputFilePath = finalFilePath;
      job.task.lrcFilePath = lrcFilePath;
      job.task.completedAt = new Date().toISOString();
      job.task.speedText = undefined;
      job.task.etaText = undefined;

      const libItem: LibraryItem = {
        id: job.task.id,
        addedAt: job.task.completedAt,
        filePath: finalFilePath,
        lrcFilePath,
        fileSizeBytes: stat.size,
        formatLabel: job.task.format.label,
        isNativeStream: job.task.format.mode === 'native',
        sourcePlatform: job.task.sourcePlatform,
        sourceUrl: job.task.sourceUrl,
        metadata: job.task.metadata,
        dsp: job.task.dsp,
        lyrics: job.task.lyrics,
      };
      this.libraryStore.upsert(libItem);

      this.updateStage(job, 'completed', 'Completado y etiquetado con éxito', 100);
    } catch (err) {
      if (job.cancelled) return;
      const msg = err instanceof Error ? err.message : String(err);
      job.task.stage = 'failed';
      job.task.error = msg;
      job.task.stageDetail = `Error: ${msg.slice(0, 140)}`;
      job.task.speedText = undefined;
      job.task.etaText = undefined;
      this.emit();
    } finally {
      job.activeProcess = undefined;
      try {
        fs.rmSync(jobTempDir, { recursive: true, force: true });
      } catch {
        // ignore temp cleanup error
      }
    }
  }

  private async downloadRawStream(
    job: InternalJob,
    tempDir: string
  ): Promise<string> {
    const outTemplate = path.join(tempDir, 'raw_stream.%(ext)s');
    const formatSelector =
      job.task.format.mode === 'native' && job.task.format.nativeFormatId
        ? job.task.format.nativeFormatId
        : 'bestaudio/best';

    const args = [
      '--newline',
      '--no-playlist',
      '--no-warnings',
      '--ffmpeg-location',
      this.binaryManager.binDir,
      '-f',
      formatSelector,
      '-o',
      outTemplate,
      job.task.sourceUrl,
    ];

    return new Promise((resolve, reject) => {
      const proc = spawn(this.binaryManager.ytDlpPath, args, {
        windowsHide: true,
      });
      job.activeProcess = proc;

      let stderrLog = '';

      const parseProgressLine = (line: string) => {
        // e.g. [download]  45.3% of   4.21MiB at    2.15MiB/s ETA 00:01
        const m =
          /\[download\]\s+(\d+(?:\.\d+)?)%\s+of\s+~?([\d.]+\s*[KMG]i?B)(?:\s+at\s+([^\s]+))?(?:\s+ETA\s+([^\s]+))?/i.exec(
            line
          );
        if (m) {
          const pct = parseFloat(m[1]);
          // Map 0..100% of yt-dlp download onto 10..70% overall task progress
          job.task.progressPercent = Math.round(10 + pct * 0.6);
          job.task.speedText = m[3] && m[3] !== 'Unknown' ? m[3] : undefined;
          job.task.etaText = m[4] && m[4] !== 'Unknown' ? m[4] : undefined;
          job.task.stageDetail = `Descargando audio (${pct.toFixed(1)}% de ${m[2]})`;
          this.emit();
        }
      };

      proc.stdout.on('data', (chunk: Buffer) => {
        for (const line of chunk.toString('utf8').split(/\r?\n/)) {
          if (line.includes('[download]')) parseProgressLine(line);
        }
      });

      proc.stderr.on('data', (chunk: Buffer) => {
        stderrLog += chunk.toString('utf8');
      });

      proc.on('close', (code) => {
        if (job.cancelled) {
          reject(new Error('Cancelado'));
          return;
        }
        if (code !== 0) {
          reject(
            new Error(
              `yt-dlp finalizó con código ${code}: ${stderrLog.trim().slice(-240)}`
            )
          );
          return;
        }

        const files = fs
          .readdirSync(tempDir)
          .filter((f) => f.startsWith('raw_stream.') && !f.endsWith('.part'));
        if (!files.length) {
          reject(new Error('No se encontró el archivo descargado por yt-dlp'));
          return;
        }
        resolve(path.join(tempDir, files[0]));
      });

      proc.on('error', reject);
    });
  }

  private async prepareTargetAudioContainer(
    rawFile: string,
    format: ExportFormatSelection,
    tempDir: string
  ): Promise<string> {
    const rawExt = path.extname(rawFile).replace(/^\./, '').toLowerCase();

    if (format.mode === 'native') {
      // If yt-dlp downloaded opus inside .webm, cleanly remux audio stream without re-encoding to .opus!
      if (rawExt === 'webm') {
        const outOpus = path.join(tempDir, 'master_native.opus');
        await execFileAsync(
          this.binaryManager.ffmpegPath,
          ['-y', '-hide_banner', '-loglevel', 'error', '-i', rawFile, '-vn', '-c:a', 'copy', outOpus],
          { timeout: 60000, windowsHide: true }
        );
        return outOpus;
      }
      // If audio inside mp4, cleanly remux without re-encoding to .m4a
      if (rawExt === 'mp4') {
        const outM4a = path.join(tempDir, 'master_native.m4a');
        await execFileAsync(
          this.binaryManager.ffmpegPath,
          ['-y', '-hide_banner', '-loglevel', 'error', '-i', rawFile, '-vn', '-c:a', 'copy', outM4a],
          { timeout: 60000, windowsHide: true }
        );
        return outM4a;
      }
      return rawFile;
    }

    // FFmpeg Conversion Presets
    let outExt = format.targetExt.replace(/^\./, '').toLowerCase();
    let codecArgs: string[] = [];

    switch (format.presetId) {
      case 'mp3_320':
        outExt = 'mp3';
        codecArgs = ['-c:a', 'libmp3lame', '-b:a', '320k'];
        break;
      case 'mp3_256':
        outExt = 'mp3';
        codecArgs = ['-c:a', 'libmp3lame', '-b:a', '256k'];
        break;
      case 'mp3_v0':
        outExt = 'mp3';
        codecArgs = ['-c:a', 'libmp3lame', '-q:a', '0'];
        break;
      case 'flac_lossless':
        outExt = 'flac';
        codecArgs = ['-c:a', 'flac', '-compression_level', '8'];
        break;
      case 'wav_cdj':
        outExt = 'wav';
        codecArgs = ['-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2'];
        break;
      case 'm4a_256':
        outExt = 'm4a';
        codecArgs = ['-c:a', 'aac', '-b:a', '256k'];
        break;
      case 'opus_192':
        outExt = 'opus';
        codecArgs = ['-c:a', 'libopus', '-b:a', '192k'];
        break;
      case 'ogg_q8':
        outExt = 'ogg';
        codecArgs = ['-c:a', 'libvorbis', '-q:a', '8'];
        break;
      default:
        outExt = 'mp3';
        codecArgs = ['-c:a', 'libmp3lame', '-b:a', '320k'];
        break;
    }

    const outPath = path.join(tempDir, `master_converted.${outExt}`);
    await execFileAsync(
      this.binaryManager.ffmpegPath,
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        rawFile,
        '-vn',
        ...codecArgs,
        outPath,
      ],
      { timeout: 180000, windowsHide: true }
    );

    return outPath;
  }

  private resolveUniqueFilePath(desiredPath: string): string {
    if (!fs.existsSync(desiredPath)) return desiredPath;
    const parsed = path.parse(desiredPath);
    let counter = 1;
    while (counter < 999) {
      const candidate = path.join(
        parsed.dir,
        `${parsed.name} (${counter})${parsed.ext}`
      );
      if (!fs.existsSync(candidate)) return candidate;
      counter++;
    }
    return desiredPath;
  }

  private killProcessTree(pid: number): void {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true });
    } else {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        // ignore
      }
    }
  }
}
