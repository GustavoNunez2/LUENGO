import { parentPort, workerData } from 'node:worker_threads';
import { getCamelotFromPitchClass, getCompatibleCamelotKeys } from '../../shared/camelot';

interface WorkerInput {
  pcmBuffer: ArrayBuffer;
  sampleRate: number;
  hintBpm?: number;
}

export interface WorkerDspOutput {
  bpm: number;
  bpmConfidence: number;
  keyStandard: string;
  keyCamelot: string;
  keyConfidence: number;
  compatibleCamelot: string[];
}

/**
 * In-place Radix-2 Cooley-Tukey FFT
 */
function fftInPlace(real: Float64Array, imag: Float64Array): void {
  const n = real.length;
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const angleStep = (-2 * Math.PI) / size;
    const wStepR = Math.cos(angleStep);
    const wStepI = Math.sin(angleStep);

    for (let start = 0; start < n; start += size) {
      let wr = 1.0;
      let wi = 0.0;
      for (let k = 0; k < half; k++) {
        const evenIdx = start + k;
        const oddIdx = evenIdx + half;

        const tr = wr * real[oddIdx] - wi * imag[oddIdx];
        const ti = wr * imag[oddIdx] + wi * real[oddIdx];

        real[oddIdx] = real[evenIdx] - tr;
        imag[oddIdx] = imag[evenIdx] - ti;
        real[evenIdx] += tr;
        imag[evenIdx] += ti;

        const nextWr = wr * wStepR - wi * wStepI;
        wi = wr * wStepI + wi * wStepR;
        wr = nextWr;
      }
    }
  }
}

function buildHannWindow(size: number): Float64Array {
  const win = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  return win;
}

function detectBpm(
  samples: Float32Array,
  sampleRate: number,
  hintBpm?: number
): { bpm: number; confidence: number } {
  const fftSize = 1024;
  const hopSize = 256;
  const envRate = sampleRate / hopSize; // ~86.1328 Hz at 22050 Hz
  const numFrames = Math.floor((samples.length - fftSize) / hopSize);

  if (numFrames < 120) {
    return { bpm: hintBpm || 120.0, confidence: 0.25 };
  }

  const hann = buildHannWindow(fftSize);
  const real = new Float64Array(fftSize);
  const imag = new Float64Array(fftSize);
  const prevMag = new Float64Array(fftSize >> 1);
  const onsetEnv = new Float64Array(numFrames);

  const binHz = sampleRate / fftSize;
  const lowEndBin = Math.max(2, Math.round(180 / binHz));
  const midEndBin = Math.min(fftSize >> 1, Math.round(2200 / binHz));
  const highEndBin = Math.min(fftSize >> 1, Math.round(8000 / binHz));

  for (let f = 0; f < numFrames; f++) {
    const offset = f * hopSize;
    for (let i = 0; i < fftSize; i++) {
      real[i] = samples[offset + i] * hann[i];
      imag[i] = 0;
    }
    fftInPlace(real, imag);

    let fluxLow = 0;
    let fluxMid = 0;
    let fluxHigh = 0;

    for (let b = 1; b < highEndBin; b++) {
      const mag = Math.log1p(25 * Math.hypot(real[b], imag[b]));
      const diff = mag - prevMag[b];
      prevMag[b] = mag;
      if (diff > 0) {
        if (b <= lowEndBin) fluxLow += diff;
        else if (b <= midEndBin) fluxMid += diff;
        else fluxHigh += diff;
      }
    }

    onsetEnv[f] = fluxLow * 1.65 + fluxMid * 1.1 + fluxHigh * 0.75;
  }

  // Adaptive local mean subtraction + normalization
  const novelty = new Float64Array(numFrames);
  const halfWin = 16;
  let maxVal = 1e-9;

  for (let i = 0; i < numFrames; i++) {
    const s = Math.max(0, i - halfWin);
    const e = Math.min(numFrames - 1, i + halfWin);
    let sum = 0;
    for (let k = s; k <= e; k++) sum += onsetEnv[k];
    const localMean = sum / (e - s + 1);
    const rect = Math.max(0, onsetEnv[i] - localMean);
    novelty[i] = rect;
    if (rect > maxVal) maxVal = rect;
  }

  for (let i = 0; i < numFrames; i++) {
    novelty[i] /= maxVal;
  }

  // Autocorrelation & harmonic comb filter across 65..195 BPM
  const minBpm = 65;
  const maxBpm = 195;
  const minLag = Math.max(10, Math.floor((60 * envRate) / maxBpm));
  const maxLag = Math.min(Math.floor(numFrames / 3), Math.ceil((60 * envRate) / minBpm));

  const acf = new Float64Array(maxLag * 4 + 4);
  const maxComputeLag = Math.min(numFrames - 1, maxLag * 4);

  for (let lag = minLag; lag <= maxComputeLag; lag++) {
    let sum = 0;
    const limit = numFrames - lag;
    for (let i = 0; i < limit; i++) {
      sum += novelty[i] * novelty[i + lag];
    }
    acf[lag] = sum / limit;
  }

  let bestBpm = 120.0;
  let bestScore = -1;
  let totalScore = 0;
  let scoreCount = 0;

  const readAcfInterp = (floatLag: number): number => {
    const idx = Math.floor(floatLag);
    if (idx < minLag || idx + 1 > maxComputeLag) return 0;
    const frac = floatLag - idx;
    return acf[idx] * (1 - frac) + acf[idx + 1] * frac;
  };

  // Evaluate continuous 0.1-BPM grid (65.0 .. 195.0) with sub-frame interpolated harmonic comb
  for (let bpmTenths = minBpm * 10; bpmTenths <= maxBpm * 10; bpmTenths++) {
    const bpmCandidate = bpmTenths / 10;
    const exactPeriod = (60 * envRate) / bpmCandidate;

    let comb = readAcfInterp(exactPeriod);
    comb += 0.55 * readAcfInterp(exactPeriod * 2);
    comb += 0.30 * readAcfInterp(exactPeriod * 3);
    comb += 0.38 * readAcfInterp(exactPeriod * 4);

    // Gentle perceptual log-Gaussian tempo prior centered around 124 BPM
    const logRatio = Math.log2(bpmCandidate / 124.0);
    const prior = Math.exp(-0.5 * Math.pow(logRatio / 0.52, 2));

    // Optional soft catalog hint reinforcement if within ±2.5 BPM
    let hintBoost = 1.0;
    if (hintBpm && hintBpm > 45 && hintBpm < 220) {
      if (Math.abs(bpmCandidate - hintBpm) < 2.5) hintBoost = 1.12;
    }

    const score = comb * (0.72 + 0.28 * prior) * hintBoost;
    totalScore += score;
    scoreCount++;

    if (score > bestScore) {
      bestScore = score;
      bestBpm = bpmCandidate;
    }
  }

  const nearestInt = Math.round(bestBpm);
  const finalBpm = Math.abs(bestBpm - nearestInt) <= 0.11 ? nearestInt : bestBpm;

  const meanScore = scoreCount > 0 ? totalScore / scoreCount : 1;
  const confidence = Math.max(0.35, Math.min(0.99, (bestScore / (meanScore + 1e-9) - 1) / 1.4));

  return {
    bpm: Number(finalBpm.toFixed(1)),
    confidence: Number(confidence.toFixed(2)),
  };
}

// Blended Krumhansl-Kessler + Sha'ath EDM/Pop tonal key profiles (C=0 .. B=11)
const MAJOR_PROFILE = [6.48, 2.28, 3.52, 2.31, 4.65, 4.18, 2.46, 5.45, 2.38, 3.74, 2.32, 3.05];
const MINOR_PROFILE = [6.42, 2.62, 3.54, 5.58, 2.56, 3.62, 2.51, 5.12, 4.12, 2.68, 3.68, 3.12];

function pearsonCorrelation(a: number[], b: number[]): number {
  const n = a.length;
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < n; i++) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= n;
  meanB /= n;

  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const denom = Math.sqrt(denA * denB);
  return denom > 1e-12 ? num / denom : 0;
}

function detectMusicalKey(
  samples: Float32Array,
  sampleRate: number
): {
  keyStandard: string;
  keyCamelot: string;
  compatibleCamelot: string[];
  confidence: number;
} {
  const fftSize = 4096;
  const hopSize = 2048;
  const numFrames = Math.floor((samples.length - fftSize) / hopSize);

  if (numFrames < 8) {
    const fallback = getCamelotFromPitchClass(9, 'minor');
    return {
      keyStandard: fallback.standard,
      keyCamelot: fallback.camelot,
      compatibleCamelot: getCompatibleCamelotKeys(fallback.camelot),
      confidence: 0.3,
    };
  }

  const hann = buildHannWindow(fftSize);
  const real = new Float64Array(fftSize);
  const imag = new Float64Array(fftSize);
  const chroma = new Float64Array(12);

  const binHz = sampleRate / fftSize;
  const minBin = Math.max(2, Math.floor(55 / binHz)); // A1 = 55 Hz
  const maxBin = Math.min((fftSize >> 1) - 2, Math.ceil(2100 / binHz)); // C7 ~ 2093 Hz
  const mags = new Float64Array((fftSize >> 1) + 1);

  for (let f = 0; f < numFrames; f++) {
    const offset = f * hopSize;
    for (let i = 0; i < fftSize; i++) {
      real[i] = samples[offset + i] * hann[i];
      imag[i] = 0;
    }
    fftInPlace(real, imag);

    for (let b = minBin - 1; b <= maxBin + 1; b++) {
      mags[b] = Math.hypot(real[b], imag[b]);
    }

    // Spectral peak picking for clean harmonic pitch-class accumulation (suppresses broad percussive noise!)
    for (let b = minBin; b <= maxBin; b++) {
      const m = mags[b];
      if (m > mags[b - 1] && m > mags[b + 1] && m > 1e-4) {
        // Parabolic peak frequency interpolation
        const y1 = mags[b - 1];
        const y2 = m;
        const y3 = mags[b + 1];
        const denom = y1 - 2 * y2 + y3;
        const delta = Math.abs(denom) > 1e-12 ? (0.5 * (y1 - y3)) / denom : 0;
        const freq = (b + delta) * binHz;
        if (freq < 55 || freq > 2100) continue;

        // MIDI note number (69 = A4 440Hz; C4 = 60 -> 60 % 12 = 0)
        const midiFloat = 69 + 12 * Math.log2(freq / 440.0);
        const nearestMidi = Math.round(midiFloat);
        const detune = Math.abs(midiFloat - nearestMidi);
        const pitchWeight = Math.exp(-0.5 * Math.pow(detune / 0.35, 2));
        // Mid-bass & mid-range tonal registers carry strongest chord root weight
        const registerWeight = freq < 350 ? 1.25 : freq < 1100 ? 1.0 : 0.65;
        const pc = ((nearestMidi % 12) + 12) % 12;

        chroma[pc] += Math.log1p(30 * m) * pitchWeight * registerWeight;
      }
    }
  }

  // Normalize chroma vector
  let norm = 0;
  for (let i = 0; i < 12; i++) norm += chroma[i] * chroma[i];
  norm = Math.sqrt(norm) || 1;
  const chromaVec: number[] = [];
  for (let i = 0; i < 12; i++) chromaVec.push(chroma[i] / norm);

  let bestPitchClass = 9;
  let bestMode: 'major' | 'minor' = 'minor';
  let bestCorr = -2;
  let secondBestCorr = -2;

  for (let root = 0; root < 12; root++) {
    // Rotate profile so index `root` aligns with tonic
    const majRotated: number[] = new Array(12);
    const minRotated: number[] = new Array(12);
    for (let i = 0; i < 12; i++) {
      majRotated[(root + i) % 12] = MAJOR_PROFILE[i];
      minRotated[(root + i) % 12] = MINOR_PROFILE[i];
    }

    const corrMaj = pearsonCorrelation(chromaVec, majRotated);
    if (corrMaj > bestCorr) {
      secondBestCorr = bestCorr;
      bestCorr = corrMaj;
      bestPitchClass = root;
      bestMode = 'major';
    } else if (corrMaj > secondBestCorr) {
      secondBestCorr = corrMaj;
    }

    const corrMin = pearsonCorrelation(chromaVec, minRotated);
    if (corrMin > bestCorr) {
      secondBestCorr = bestCorr;
      bestCorr = corrMin;
      bestPitchClass = root;
      bestMode = 'minor';
    } else if (corrMin > secondBestCorr) {
      secondBestCorr = corrMin;
    }
  }

  const camelotEntry = getCamelotFromPitchClass(bestPitchClass, bestMode);
  const margin = Math.max(0, bestCorr - secondBestCorr);
  const confidence = Math.max(
    0.35,
    Math.min(0.99, Number((0.5 * Math.max(0, bestCorr) + 1.8 * margin).toFixed(2)))
  );

  return {
    keyStandard: camelotEntry.standard,
    keyCamelot: camelotEntry.camelot,
    compatibleCamelot: getCompatibleCamelotKeys(camelotEntry.camelot),
    confidence,
  };
}

export function runDspAnalysisOnPcm(
  samples: Float32Array,
  sampleRate: number,
  hintBpm?: number
): WorkerDspOutput {
  const bpmRes = detectBpm(samples, sampleRate, hintBpm);
  const keyRes = detectMusicalKey(samples, sampleRate);

  return {
    bpm: bpmRes.bpm,
    bpmConfidence: bpmRes.confidence,
    keyStandard: keyRes.keyStandard,
    keyCamelot: keyRes.keyCamelot,
    keyConfidence: keyRes.confidence,
    compatibleCamelot: keyRes.compatibleCamelot,
  };
}

if (parentPort && workerData) {
  const input = workerData as WorkerInput;
  const floatSamples = new Float32Array(input.pcmBuffer);
  const output = runDspAnalysisOnPcm(floatSamples, input.sampleRate, input.hintBpm);
  parentPort.postMessage(output);
}
