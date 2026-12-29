import fs from 'node:fs';
import path from 'node:path';
import { ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { BinaryManager } from './binaryManager';

const execFileAsync = promisify(execFile);
const AUDIO_EXTENSIONS = new Set([
  '.aac',
  '.flac',
  '.m4a',
  '.mp3',
  '.ogg',
  '.opus',
  '.wav',
]);

export class WaveformService {
  private cache = new Map<string, number[]>();

  constructor(private binaryManager: BinaryManager) {}

  public async getWaveform(filePath: string, requestedBars = 100): Promise<number[]> {
    const resolvedPath = path.resolve(filePath);
    if (!AUDIO_EXTENSIONS.has(path.extname(resolvedPath).toLowerCase())) {
      throw new Error('El archivo solicitado no tiene un formato de audio compatible');
    }
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`No existe el archivo de audio: ${resolvedPath}`);
    }
    if (!this.binaryManager.getStatus().ffmpeg.installed) {
      throw new Error('FFmpeg no está instalado para generar la forma de onda');
    }

    const bars = Math.min(120, Math.max(80, Math.floor(requestedBars) || 100));
    const stat = fs.statSync(resolvedPath);
    const cacheKey = `${resolvedPath}:${stat.size}:${stat.mtimeMs}:${bars}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return [...cached];

    const ffprobePath = this.binaryManager.ffprobePath;
    if (!fs.existsSync(ffprobePath)) {
      throw new Error('FFprobe no está instalado para medir el archivo de audio');
    }

    const { stdout } = await execFileAsync(
      ffprobePath,
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        resolvedPath,
      ],
      { windowsHide: true }
    );
    const durationSec = Number(stdout.trim());
    if (!Number.isFinite(durationSec) || durationSec <= 0) {
      throw new Error('No se pudo determinar la duración del archivo de audio');
    }

    const peaks = await this.extractPeaks(resolvedPath, durationSec, bars);
    const maxPeak = Math.max(...peaks);
    const normalized = maxPeak > 0
      ? peaks.map((peak) => peak / maxPeak)
      : peaks;

    this.cache.set(cacheKey, normalized);
    if (this.cache.size > 24) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    return [...normalized];
  }

  private extractPeaks(
    filePath: string,
    durationSec: number,
    bars: number
  ): Promise<number[]> {
    return new Promise((resolve, reject) => {
      const process = spawn(
        this.binaryManager.ffmpegPath,
        [
          '-v',
          'error',
          '-i',
          filePath,
          '-vn',
          '-ac',
          '1',
          '-ar',
          '100',
          '-f',
          'f32le',
          'pipe:1',
        ],
        { windowsHide: true }
      ) as ChildProcessWithoutNullStreams;
      const peaks = Array.from({ length: bars }, () => 0);
      const samplesPerBar = Math.max(1, (durationSec * 100) / bars);
      let sampleIndex = 0;
      let remainder: Buffer<ArrayBufferLike> = Buffer.alloc(0);
      const errors: Buffer[] = [];

      process.stderr.on('data', (chunk: Buffer) => errors.push(chunk));
      process.stdout.on('data', (chunk: Buffer) => {
        const data = remainder.length
          ? Buffer.concat([remainder, chunk])
          : chunk;
        const completeLength = data.length - (data.length % 4);
        for (let offset = 0; offset < completeLength; offset += 4) {
          const sample = Math.abs(data.readFloatLE(offset));
          const barIndex = Math.min(
            bars - 1,
            Math.floor(sampleIndex / samplesPerBar)
          );
          if (Number.isFinite(sample)) {
            peaks[barIndex] = Math.max(peaks[barIndex], sample);
          }
          sampleIndex += 1;
        }
        remainder = data.subarray(completeLength);
      });

      process.once('error', reject);
      process.once('close', (code) => {
        if (code !== 0) {
          const errorMessage = Buffer.concat(errors).toString('utf8').trim();
          reject(new Error(errorMessage || `FFmpeg terminó con código ${code}`));
          return;
        }
        resolve(peaks);
      });
    });
  }
}
