import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { Worker } from 'node:worker_threads';
import { DspAnalysisResult } from '../../shared/types';
import { BinaryManager } from './binaryManager';
import { runDspAnalysisOnPcm, WorkerDspOutput } from './dspWorker';

const execFileAsync = promisify(execFile);

interface FfprobeJson {
  streams?: Array<{
    codec_type?: string;
    codec_name?: string;
    sample_rate?: string;
    channels?: number;
    bit_rate?: string;
    duration?: string;
    tags?: Record<string, string>;
  }>;
  format?: {
    duration?: string;
    bit_rate?: string;
    format_name?: string;
    tags?: Record<string, string>;
  };
}

export class DspAnalyzer {
  constructor(private binaryManager: BinaryManager) {}

  public async analyzeAudioFile(
    filePath: string,
    hintBpm?: number
  ): Promise<DspAnalysisResult> {
    const status = await this.binaryManager.probeInstalledBinaries();
    if (!status.ffmpeg.installed || !status.ffprobe.installed) {
      await this.binaryManager.ensureInstalledAndUpdated({ checkUpdates: false });
    }

    // 1. Run ffprobe for exact stream specs
    const probeInfo = await this.probeAudioSpecs(filePath);

    // 2. Run EBU R128 loudness & True Peak analysis AND PCM decode in parallel
    const startSec =
      probeInfo.durationSec > 130
        ? Math.min(35, Math.floor(probeInfo.durationSec * 0.2))
        : 0;
    const windowSec = 90;

    const [loudness, pcmBuffer] = await Promise.all([
      this.measureEbuR128(filePath),
      this.decodeMonoPcmWindow(filePath, 22050, startSec, windowSec),
    ]);

    // 3. Run FFT Tempo (BPM) & Chromagram Key/Camelot analysis in Worker thread
    const workerOut = await this.runWorkerDsp(pcmBuffer, 22050, hintBpm);

    return {
      bpm: workerOut.bpm,
      bpmConfidence: workerOut.bpmConfidence,
      keyStandard: workerOut.keyStandard,
      keyCamelot: workerOut.keyCamelot,
      keyConfidence: workerOut.keyConfidence,
      compatibleCamelot: workerOut.compatibleCamelot,
      integratedLufs: loudness.integratedLufs,
      loudnessRangeLu: loudness.loudnessRangeLu,
      truePeakDbtp: loudness.truePeakDbtp,
      verifiedDurationSec: probeInfo.durationSec,
      sampleRateHz: probeInfo.sampleRateHz,
      bitrateKbps: probeInfo.bitrateKbps,
      channels: probeInfo.channels,
      codec: probeInfo.codec,
      analyzedAt: new Date().toISOString(),
    };
  }

  public async probeAudioSpecs(filePath: string): Promise<{
    durationSec: number;
    sampleRateHz: number;
    bitrateKbps: number;
    channels: number;
    codec: string;
    existingTags: Record<string, string>;
  }> {
    const { stdout } = await execFileAsync(
      this.binaryManager.ffprobePath,
      [
        '-v',
        'quiet',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      { timeout: 15000, windowsHide: true }
    );

    const parsed = JSON.parse(stdout) as FfprobeJson & {
      format?: { tags?: Record<string, string> };
      streams?: Array<{ tags?: Record<string, string> }>;
    };

    const audioStream =
      parsed.streams?.find((s) => s.codec_type === 'audio') || parsed.streams?.[0];

    const durationSec = Number(
      parseFloat(parsed.format?.duration || audioStream?.duration || '0').toFixed(2)
    );
    const sampleRateHz = parseInt(audioStream?.sample_rate || '44100', 10);
    const rawBitrate = parseInt(
      audioStream?.bit_rate || parsed.format?.bit_rate || '0',
      10
    );
    const bitrateKbps = rawBitrate > 0 ? Math.round(rawBitrate / 1000) : 0;
    const channels = audioStream?.channels || 2;
    const codec = (audioStream?.codec_name || 'unknown').toUpperCase();

    const existingTags: Record<string, string> = {};
    const rawTags = {
      ...(audioStream?.tags || {}),
      ...(parsed.format?.tags || {}),
    };
    for (const [k, v] of Object.entries(rawTags)) {
      if (typeof v === 'string') {
        existingTags[k.toLowerCase()] = v;
      }
    }

    return {
      durationSec,
      sampleRateHz,
      bitrateKbps,
      channels,
      codec,
      existingTags,
    };
  }

  private async measureEbuR128(filePath: string): Promise<{
    integratedLufs: number;
    loudnessRangeLu: number;
    truePeakDbtp: number;
  }> {
    return new Promise((resolve) => {
      const proc = spawn(
        this.binaryManager.ffmpegPath,
        [
          '-nostats',
          '-hide_banner',
          '-i',
          filePath,
          '-filter_complex',
          'ebur128=peak=true',
          '-f',
          'null',
          '-',
        ],
        { windowsHide: true }
      );

      let stderr = '';
      proc.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });

      proc.on('close', () => {
        // Parse summary section at the end of ebur128 output
        const summaryIdx = stderr.lastIndexOf('Summary:');
        const tail = summaryIdx >= 0 ? stderr.slice(summaryIdx) : stderr;

        const iMatch = /I:\s*([-+]?\d+(?:\.\d+)?)\s*LUFS/i.exec(tail);
        const lraMatch = /LRA:\s*([-+]?\d+(?:\.\d+)?)\s*LU/i.exec(tail);
        const tpMatch = /Peak:\s*([-+]?\d+(?:\.\d+)?)\s*dBFS/i.exec(tail);

        resolve({
          integratedLufs: iMatch ? Number(parseFloat(iMatch[1]).toFixed(1)) : -14.0,
          loudnessRangeLu: lraMatch ? Number(parseFloat(lraMatch[1]).toFixed(1)) : 6.0,
          truePeakDbtp: tpMatch ? Number(parseFloat(tpMatch[1]).toFixed(1)) : -0.5,
        });
      });

      proc.on('error', () => {
        resolve({
          integratedLufs: -14.0,
          loudnessRangeLu: 6.0,
          truePeakDbtp: -0.5,
        });
      });
    });
  }

  private async decodeMonoPcmWindow(
    filePath: string,
    targetSampleRate: number,
    startSec: number,
    durationSec: number
  ): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
      const args: string[] = ['-hide_banner', '-loglevel', 'error'];
      if (startSec > 0) {
        args.push('-ss', String(startSec));
      }
      args.push(
        '-t',
        String(durationSec),
        '-i',
        filePath,
        '-vn',
        '-ac',
        '1',
        '-ar',
        String(targetSampleRate),
        '-f',
        'f32le',
        'pipe:1'
      );

      const proc = spawn(this.binaryManager.ffmpegPath, args, {
        windowsHide: true,
      });

      const chunks: Buffer[] = [];
      proc.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));

      let errOut = '';
      proc.stderr.on('data', (d: Buffer) => {
        errOut += d.toString('utf8');
      });

      proc.on('close', (code) => {
        if (code !== 0 && chunks.length === 0) {
          reject(new Error(`Error decodificando PCM para DSP: ${errOut.slice(0, 200)}`));
          return;
        }
        const combined = Buffer.concat(chunks);
        // Ensure byte length is multiple of 4 (Float32)
        const alignedLen = combined.byteLength - (combined.byteLength % 4);
        const ab = new ArrayBuffer(alignedLen);
        new Uint8Array(ab).set(combined.subarray(0, alignedLen));
        resolve(ab);
      });

      proc.on('error', reject);
    });
  }

  private async runWorkerDsp(
    pcmBuffer: ArrayBuffer,
    sampleRate: number,
    hintBpm?: number
  ): Promise<WorkerDspOutput> {
    const workerJsPath = path.join(__dirname, 'dspWorker.js');
    return new Promise((resolve) => {
      try {
        const worker = new Worker(workerJsPath, {
          workerData: {
            pcmBuffer,
            sampleRate,
            hintBpm,
          },
          transferList: [pcmBuffer],
        });

        worker.once('message', (msg: WorkerDspOutput) => {
          resolve(msg);
        });

        worker.once('error', () => {
          const fallbackSamples = new Float32Array(0);
          resolve(runDspAnalysisOnPcm(fallbackSamples, sampleRate, hintBpm));
        });
      } catch {
        const floatSamples = new Float32Array(pcmBuffer);
        resolve(runDspAnalysisOnPcm(floatSamples, sampleRate, hintBpm));
      }
    });
  }
}
