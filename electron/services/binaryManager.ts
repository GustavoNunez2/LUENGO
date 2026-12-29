import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { app } from 'electron';
import { BinarySuiteStatus, YtDlpChannel } from '../../shared/types';
import { downloadFileWithSha256, fetchJson, fetchText } from './httpClient';
import { atomicReplaceFile, extractMatchingFilesFromZip } from './zipExtractor';
import { SettingsStore } from './settingsStore';

const execFileAsync = promisify(execFile);

interface GithubAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GithubReleaseResponse {
  tag_name: string;
  name: string;
  published_at: string;
  assets: GithubAsset[];
}

interface BinaryMetaRecord {
  ytDlpTag?: string;
  ytDlpChannel?: YtDlpChannel;
  ytDlpSha256Verified?: boolean;
  ffmpegTag?: string;
  ffmpegVersion?: string;
  lastCheckedAt?: string;
}

function getUserDataDir(): string {
  try {
    return app.getPath('userData');
  } catch {
    return path.join(os.homedir(), '.luengo-audio-suite');
  }
}

export class BinaryManager {
  public readonly binDir: string;
  private metaPath: string;
  private meta: BinaryMetaRecord;
  private status: BinarySuiteStatus;
  private listeners: Set<(status: BinarySuiteStatus) => void> = new Set();

  constructor(private settingsStore: SettingsStore) {
    this.binDir = path.join(getUserDataDir(), 'bin');
    fs.mkdirSync(this.binDir, { recursive: true });
    this.metaPath = path.join(this.binDir, 'engines-meta.json');
    this.meta = this.loadMeta();
    this.cleanupOldBackups();

    const channel = this.settingsStore.get().ytDlpChannel;
    this.status = {
      binDir: this.binDir,
      ready: false,
      busy: false,
      ytDlp: {
        name: 'yt-dlp',
        installed: fs.existsSync(this.ytDlpPath),
        executablePath: this.ytDlpPath,
        channel,
        sha256Verified: this.meta.ytDlpSha256Verified,
      },
      ffmpeg: {
        name: 'ffmpeg',
        installed: fs.existsSync(this.ffmpegPath),
        executablePath: this.ffmpegPath,
      },
      ffprobe: {
        name: 'ffprobe',
        installed: fs.existsSync(this.ffprobePath),
        executablePath: this.ffprobePath,
      },
    };
  }

  public get ytDlpPath(): string {
    return path.join(this.binDir, 'yt-dlp.exe');
  }

  public get ffmpegPath(): string {
    return path.join(this.binDir, 'ffmpeg.exe');
  }

  public get ffprobePath(): string {
    return path.join(this.binDir, 'ffprobe.exe');
  }

  public onStatusChange(cb: (status: BinarySuiteStatus) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(): void {
    const snapshot = this.getStatus();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  private loadMeta(): BinaryMetaRecord {
    try {
      if (fs.existsSync(this.metaPath)) {
        return JSON.parse(fs.readFileSync(this.metaPath, 'utf8'));
      }
    } catch {
      // ignore
    }
    return {};
  }

  private saveMeta(): void {
    try {
      fs.writeFileSync(this.metaPath, JSON.stringify(this.meta, null, 2), 'utf8');
    } catch {
      // ignore
    }
  }

  private cleanupOldBackups(): void {
    try {
      const files = fs.readdirSync(this.binDir);
      for (const file of files) {
        if (file.endsWith('.old') || file.endsWith('.tmp')) {
          try {
            fs.unlinkSync(path.join(this.binDir, file));
          } catch {
            // still locked
          }
        }
      }
    } catch {
      // ignore
    }
  }

  public getStatus(): BinarySuiteStatus {
    return JSON.parse(JSON.stringify(this.status));
  }

  public async probeInstalledBinaries(): Promise<BinarySuiteStatus> {
    const channel = this.settingsStore.get().ytDlpChannel;
    this.status.ytDlp.channel = channel;

    // Probe yt-dlp
    if (fs.existsSync(this.ytDlpPath)) {
      try {
        const { stdout } = await execFileAsync(this.ytDlpPath, ['--version'], {
          timeout: 8000,
          windowsHide: true,
        });
        this.status.ytDlp.installed = true;
        this.status.ytDlp.version = stdout.trim();
      } catch {
        this.status.ytDlp.installed = false;
        this.status.ytDlp.version = undefined;
      }
    } else {
      this.status.ytDlp.installed = false;
      this.status.ytDlp.version = undefined;
    }

    // Probe ffmpeg
    if (fs.existsSync(this.ffmpegPath)) {
      try {
        const { stdout } = await execFileAsync(this.ffmpegPath, ['-version'], {
          timeout: 8000,
          windowsHide: true,
        });
        const firstLine = stdout.split(/\r?\n/)[0] || '';
        const verMatch = /ffmpeg version\s+([^\s]+)/i.exec(firstLine);
        this.status.ffmpeg.installed = true;
        this.status.ffmpeg.version = verMatch ? verMatch[1] : firstLine.slice(0, 32);
      } catch {
        this.status.ffmpeg.installed = false;
        this.status.ffmpeg.version = undefined;
      }
    } else {
      this.status.ffmpeg.installed = false;
      this.status.ffmpeg.version = undefined;
    }

    // Probe ffprobe
    if (fs.existsSync(this.ffprobePath)) {
      try {
        const { stdout } = await execFileAsync(this.ffprobePath, ['-version'], {
          timeout: 8000,
          windowsHide: true,
        });
        const firstLine = stdout.split(/\r?\n/)[0] || '';
        const verMatch = /ffprobe version\s+([^\s]+)/i.exec(firstLine);
        this.status.ffprobe.installed = true;
        this.status.ffprobe.version = verMatch ? verMatch[1] : firstLine.slice(0, 32);
      } catch {
        this.status.ffprobe.installed = false;
        this.status.ffprobe.version = undefined;
      }
    } else {
      this.status.ffprobe.installed = false;
      this.status.ffprobe.version = undefined;
    }

    this.status.ready =
      this.status.ytDlp.installed &&
      this.status.ffmpeg.installed &&
      this.status.ffprobe.installed;

    this.emit();
    return this.getStatus();
  }

  private getYtDlpRepoForChannel(channel: YtDlpChannel): string {
    return channel === 'nightly'
      ? 'yt-dlp/yt-dlp-nightly-builds'
      : 'yt-dlp/yt-dlp';
  }

  public async checkRemoteUpdates(): Promise<{
    ytDlpRelease: GithubReleaseResponse;
    ffmpegRelease: GithubReleaseResponse;
    status: BinarySuiteStatus;
  }> {
    await this.probeInstalledBinaries();
    const channel = this.settingsStore.get().ytDlpChannel;
    const ytRepo = this.getYtDlpRepoForChannel(channel);

    const [ytDlpRelease, ffmpegRelease] = await Promise.all([
      fetchJson<GithubReleaseResponse>(
        `https://api.github.com/repos/${ytRepo}/releases/latest`
      ),
      fetchJson<GithubReleaseResponse>(
        'https://api.github.com/repos/BtbN/FFmpeg-Builds/releases/latest'
      ),
    ]);

    const nowIso = new Date().toISOString();
    this.meta.lastCheckedAt = nowIso;

    const latestYtVersion = ytDlpRelease.tag_name.replace(/^v/i, '');
    const currentYtVersion = (this.status.ytDlp.version || '').replace(/^v/i, '');

    this.status.ytDlp.latestVersion = latestYtVersion;
    this.status.ytDlp.lastCheckedAt = nowIso;
    this.status.ytDlp.updateAvailable =
      !this.status.ytDlp.installed ||
      currentYtVersion !== latestYtVersion ||
      this.meta.ytDlpChannel !== channel;

    const ffmpegTag = ffmpegRelease.tag_name;
    this.status.ffmpeg.latestVersion = ffmpegTag;
    this.status.ffmpeg.lastCheckedAt = nowIso;
    this.status.ffprobe.latestVersion = ffmpegTag;
    this.status.ffprobe.lastCheckedAt = nowIso;

    const ffmpegNeedsUpdate =
      !this.status.ffmpeg.installed ||
      !this.status.ffprobe.installed ||
      (Boolean(this.meta.ffmpegTag) && this.meta.ffmpegTag !== ffmpegTag);

    this.status.ffmpeg.updateAvailable = ffmpegNeedsUpdate;
    this.status.ffprobe.updateAvailable = ffmpegNeedsUpdate;

    this.saveMeta();
    this.emit();

    return { ytDlpRelease, ffmpegRelease, status: this.getStatus() };
  }

  public async checkYtDlpUpdate(): Promise<BinarySuiteStatus> {
    if (this.status.busy) {
      throw new Error('No se puede consultar yt-dlp mientras otro motor se actualiza');
    }

    await this.probeInstalledBinaries();
    const channel = this.settingsStore.get().ytDlpChannel;
    const release = await fetchJson<GithubReleaseResponse>(
      `https://api.github.com/repos/${this.getYtDlpRepoForChannel(channel)}/releases/latest`
    );
    const currentVersion = (this.status.ytDlp.version || '').replace(/^v/i, '');
    const latestVersion = release.tag_name.replace(/^v/i, '');
    const nowIso = new Date().toISOString();

    this.status.ytDlp.latestVersion = latestVersion;
    this.status.ytDlp.lastCheckedAt = nowIso;
    this.status.ytDlp.updateAvailable =
      !this.status.ytDlp.installed ||
      currentVersion !== latestVersion ||
      this.meta.ytDlpChannel !== channel;
    this.meta.lastCheckedAt = nowIso;
    this.saveMeta();
    this.emit();
    return this.getStatus();
  }

  public async updateYtDlpOnly(): Promise<BinarySuiteStatus> {
    if (this.status.busy) {
      throw new Error('Otro motor multimedia ya se está actualizando');
    }

    this.status.busy = true;
    this.status.lastError = undefined;
    this.status.currentAction = 'Consultando el release oficial de yt-dlp...';
    this.status.progressPercent = 0;
    this.emit();

    try {
      await this.probeInstalledBinaries();
      const channel = this.settingsStore.get().ytDlpChannel;
      const release = await fetchJson<GithubReleaseResponse>(
        `https://api.github.com/repos/${this.getYtDlpRepoForChannel(channel)}/releases/latest`
      );
      this.status.ytDlp.latestVersion = release.tag_name.replace(/^v/i, '');
      this.status.currentAction = 'Descargando y verificando yt-dlp.exe...';
      this.emit();
      await this.downloadAndVerifyYtDlp(release);
      await this.probeInstalledBinaries();
      this.status.ytDlp.updateAvailable = false;
      this.status.currentAction = undefined;
      this.status.progressPercent = 100;
    } catch (err) {
      this.status.lastError = err instanceof Error ? err.message : String(err);
      this.status.currentAction = undefined;
      throw err;
    } finally {
      this.status.busy = false;
      this.emit();
    }

    return this.getStatus();
  }

  public async ensureInstalledAndUpdated(options: {
    checkUpdates: boolean;
    forceReinstall?: boolean;
  }): Promise<BinarySuiteStatus> {
    if (this.status.busy) {
      return this.getStatus();
    }

    this.status.busy = true;
    this.status.lastError = undefined;
    this.status.currentAction = 'Verificando motores multimedia...';
    this.status.progressPercent = 0;
    this.emit();

    try {
      await this.probeInstalledBinaries();
      const missingAny =
        !this.status.ytDlp.installed ||
        !this.status.ffmpeg.installed ||
        !this.status.ffprobe.installed;

      if (!missingAny && !options.checkUpdates && !options.forceReinstall) {
        this.status.busy = false;
        this.status.currentAction = undefined;
        this.status.progressPercent = 100;
        this.emit();
        return this.getStatus();
      }

      this.status.currentAction = 'Consultando GitHub Releases oficiales...';
      this.emit();

      const { ytDlpRelease, ffmpegRelease } = await this.checkRemoteUpdates();

      const needYtDlp =
        options.forceReinstall ||
        !this.status.ytDlp.installed ||
        Boolean(this.status.ytDlp.updateAvailable);

      const needFfmpeg =
        options.forceReinstall ||
        !this.status.ffmpeg.installed ||
        !this.status.ffprobe.installed ||
        Boolean(this.status.ffmpeg.updateAvailable);

      if (needYtDlp) {
        await this.downloadAndVerifyYtDlp(ytDlpRelease);
      }

      if (needFfmpeg) {
        await this.downloadAndExtractFfmpeg(ffmpegRelease);
      }

      await this.probeInstalledBinaries();

      this.status.ytDlp.updateAvailable = false;
      this.status.ffmpeg.updateAvailable = false;
      this.status.ffprobe.updateAvailable = false;
      this.status.currentAction = undefined;
      this.status.progressPercent = 100;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.status.lastError = msg;
      this.status.currentAction = undefined;
    } finally {
      this.status.busy = false;
      this.emit();
    }

    return this.getStatus();
  }

  private async downloadAndVerifyYtDlp(release: GithubReleaseResponse): Promise<void> {
    const channel = this.settingsStore.get().ytDlpChannel;
    const exeAsset = release.assets.find((a) => a.name === 'yt-dlp.exe');
    if (!exeAsset) {
      throw new Error('No se encontró yt-dlp.exe en el release oficial de GitHub');
    }

    const sumsAsset = release.assets.find((a) => a.name === 'SHA2-256SUMS');
    let expectedSha256: string | undefined;

    if (sumsAsset) {
      try {
        this.status.currentAction = 'Obteniendo firmas criptográficas SHA256 de yt-dlp...';
        this.emit();
        const sumsText = await fetchText(sumsAsset.browser_download_url);
        for (const line of sumsText.split(/\r?\n/)) {
          const match = /^([a-fA-F0-9]{64})\s+\*?yt-dlp\.exe$/i.exec(line.trim());
          if (match) {
            expectedSha256 = match[1].toLowerCase();
            break;
          }
        }
      } catch {
        // Proceed if sums download transiently fails
      }
    }

    const tmpPath = path.join(this.binDir, `yt-dlp.${Date.now()}.tmp`);
    this.status.currentAction = `Descargando yt-dlp (${release.tag_name} - ${channel})...`;
    this.status.progressPercent = 5;
    this.emit();

    const { sha256, sizeBytes } = await downloadFileWithSha256(
      exeAsset.browser_download_url,
      tmpPath,
      (prog) => {
        this.status.progressPercent = prog.percent ?? 50;
        const mb = (prog.downloadedBytes / (1024 * 1024)).toFixed(1);
        this.status.currentAction = `Descargando yt-dlp.exe (${mb} MB)...`;
        this.emit();
      }
    );

    if (sizeBytes < 1024 * 500) {
      fs.unlinkSync(tmpPath);
      throw new Error('El binario descargado de yt-dlp.exe es demasiado pequeño o inválido');
    }

    // Verify Windows PE 'MZ' magic header
    const header = Buffer.alloc(2);
    const fd = fs.openSync(tmpPath, 'r');
    fs.readSync(fd, header, 0, 2, 0);
    fs.closeSync(fd);
    if (header.toString('ascii') !== 'MZ') {
      fs.unlinkSync(tmpPath);
      throw new Error('El archivo yt-dlp.exe descargado no es un ejecutable Windows PE válido');
    }

    if (expectedSha256) {
      if (sha256 !== expectedSha256) {
        fs.unlinkSync(tmpPath);
        throw new Error(
          `Fallo de integridad SHA256 en yt-dlp.exe (esperado ${expectedSha256.slice(0, 12)}..., recibido ${sha256.slice(0, 12)}...)`
        );
      }
      this.meta.ytDlpSha256Verified = true;
      this.status.ytDlp.sha256Verified = true;
    }

    atomicReplaceFile(tmpPath, this.ytDlpPath);
    this.meta.ytDlpTag = release.tag_name;
    this.meta.ytDlpChannel = channel;
    this.saveMeta();
  }

  private async downloadAndExtractFfmpeg(release: GithubReleaseResponse): Promise<void> {
    // Prefer win64-gpl static zip (non-shared) so ffmpeg.exe and ffprobe.exe are standalone
    const zipAsset =
      release.assets.find(
        (a) =>
          a.name.includes('win64-gpl') &&
          !a.name.includes('shared') &&
          a.name.endsWith('.zip')
      ) ||
      release.assets.find(
        (a) => a.name.includes('win64') && !a.name.includes('shared') && a.name.endsWith('.zip')
      );

    if (!zipAsset) {
      throw new Error('No se encontró paquete win64-gpl.zip en BtbN/FFmpeg-Builds');
    }

    // Check optional checksums.sha256 if published by BtbN
    const checksumAsset = release.assets.find((a) => a.name === 'checksums.sha256');
    let expectedZipSha256: string | undefined;
    if (checksumAsset) {
      try {
        const sums = await fetchText(checksumAsset.browser_download_url);
        for (const line of sums.split(/\r?\n/)) {
          if (line.includes(zipAsset.name)) {
            const m = /^([a-fA-F0-9]{64})\s+/.exec(line.trim());
            if (m) {
              expectedZipSha256 = m[1].toLowerCase();
              break;
            }
          }
        }
      } catch {
        // optional
      }
    }

    const tmpZipPath = path.join(this.binDir, `ffmpeg-bundle.${Date.now()}.zip.tmp`);
    this.status.currentAction = 'Descargando motor FFmpeg + FFprobe (win64-gpl)...';
    this.status.progressPercent = 2;
    this.emit();

    const { sha256 } = await downloadFileWithSha256(
      zipAsset.browser_download_url,
      tmpZipPath,
      (prog) => {
        this.status.progressPercent = prog.percent ?? 50;
        const mb = (prog.downloadedBytes / (1024 * 1024)).toFixed(1);
        const totalMb = prog.totalBytes
          ? ` / ${(prog.totalBytes / (1024 * 1024)).toFixed(1)} MB`
          : ' MB';
        this.status.currentAction = `Descargando FFmpeg + FFprobe (${mb}${totalMb})...`;
        this.emit();
      },
      300000
    );

    if (expectedZipSha256 && sha256 !== expectedZipSha256) {
      fs.unlinkSync(tmpZipPath);
      throw new Error('Fallo de verificación SHA256 en el paquete oficial de FFmpeg');
    }

    this.status.currentAction = 'Extrayendo atómicamente ffmpeg.exe y ffprobe.exe...';
    this.status.progressPercent = 95;
    this.emit();

    try {
      const extracted = extractMatchingFilesFromZip(tmpZipPath, (entryName) => {
        const normalized = entryName.replace(/\\/g, '/').toLowerCase();
        if (normalized.endsWith('/bin/ffmpeg.exe') || normalized === 'ffmpeg.exe') {
          return this.ffmpegPath;
        }
        if (normalized.endsWith('/bin/ffprobe.exe') || normalized === 'ffprobe.exe') {
          return this.ffprobePath;
        }
        return null;
      });

      if (extracted.length < 2) {
        throw new Error('No se encontraron ffmpeg.exe y ffprobe.exe dentro del archivo ZIP');
      }

      this.meta.ffmpegTag = release.tag_name;
      this.status.ffmpeg.sha256Verified = Boolean(expectedZipSha256);
      this.status.ffprobe.sha256Verified = Boolean(expectedZipSha256);
      this.saveMeta();
    } finally {
      if (fs.existsSync(tmpZipPath)) {
        try {
          fs.unlinkSync(tmpZipPath);
        } catch {
          // ignore
        }
      }
    }
  }
}
