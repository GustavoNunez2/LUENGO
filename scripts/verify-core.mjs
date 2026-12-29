import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const camelotMod = require('../dist-electron/shared/camelot.js');
const tplMod = require('../dist-electron/shared/filenameTemplate.js');
const dspMod = require('../dist-electron/electron/services/dspWorker.js');
const zipMod = require('../dist-electron/electron/services/zipExtractor.js');

console.log('1) Verificando motor armónico Camelot...');
const am = camelotMod.lookupKey('Am');
assert.equal(am?.camelot, '8A', 'Am debe mapear a 8A');
const csm = camelotMod.lookupKey('C#m');
assert.equal(csm?.camelot, '12A', 'C#m debe mapear a 12A');
const compat8A = camelotMod.getCompatibleCamelotKeys('8A');
assert.deepEqual(compat8A, ['8A', '7A', '9A', '8B']);
console.log('   OK -> Am=8A, C#m=12A, compatibles 8A =', compat8A.join(', '));

console.log('2) Verificando renderizador de plantillas de archivo Windows...');
const rendered = tplMod.renderFilenameTemplate(
  '{artist} - {title} [{bpm} BPM - {camelot}].{ext}',
  {
    metadata: {
      artist: 'Bicep',
      title: 'Glue (Original / Club Mix*)',
    },
    dsp: {
      bpm: 130.0,
      keyCamelot: '5A',
      keyStandard: 'Cm',
    },
    ext: 'flac',
  }
);
assert.equal(rendered, 'Bicep - Glue (Original Club Mix) [130.0 BPM - 5A].flac');
console.log('   OK ->', rendered);

console.log('3) Verificando motor DSP Local (FFT Tempo BPM + Cromagrama Key/Camelot)...');
// Synthesize 24 seconds @ 22050 Hz with 128.0 BPM kick transients + A Minor (A-C-E) harmonic triad
const sr = 22050;
const durationSec = 24;
const totalSamples = sr * durationSec;
const pcm = new Float32Array(totalSamples);
const targetBpm = 128.0;
const beatPeriodSec = 60.0 / targetBpm;

// A minor triad frequencies: A2 (110 Hz), E3 (164.81 Hz), A3 (220 Hz), C4 (261.63 Hz), E4 (329.63 Hz)
const chordFreqs = [110.0, 164.8138, 220.0, 261.6256, 329.6276];
const chordWeights = [0.28, 0.18, 0.25, 0.22, 0.16];

for (let n = 0; n < totalSamples; n++) {
  const t = n / sr;
  const beatPhase = t % beatPeriodSec;

  // Percussive kick + hi-hat transient on every beat (128 BPM)
  let kick = 0;
  if (beatPhase < 0.09) {
    const env = Math.exp(-beatPhase * 42);
    const sweepFreq = 55 + 110 * Math.exp(-beatPhase * 60);
    kick = 0.85 * env * Math.sin(2 * Math.PI * sweepFreq * beatPhase);
  }

  // Sustained harmonic A minor pad
  let pad = 0;
  for (let i = 0; i < chordFreqs.length; i++) {
    pad += chordWeights[i] * Math.sin(2 * Math.PI * chordFreqs[i] * t);
  }

  pcm[n] = Math.max(-1, Math.min(1, kick + 0.35 * pad));
}

const t0 = performance.now();
const dspOut = dspMod.runDspAnalysisOnPcm(pcm, sr);
const elapsedMs = Math.round(performance.now() - t0);

console.log(
  `   DSP Output (${elapsedMs}ms): BPM=${dspOut.bpm} (conf ${dspOut.bpmConfidence}), Key=${dspOut.keyStandard} / Camelot=${dspOut.keyCamelot} (conf ${dspOut.keyConfidence})`
);
assert.ok(
  Math.abs(dspOut.bpm - 128.0) <= 0.6,
  `El BPM detectado (${dspOut.bpm}) debe estar en 128.0 ± 0.6`
);
assert.equal(dspOut.keyStandard, 'Am', `La tonalidad detectada (${dspOut.keyStandard}) debe ser Am`);
assert.equal(dspOut.keyCamelot, '8A', `La clave Camelot detectada (${dspOut.keyCamelot}) debe ser 8A`);

console.log('4) Verificando extractor ZIP puro Node.js (para actualizaciones de FFmpeg)...');
function buildSingleEntryZip(entryName, payloadBuffer) {
  const nameBuf = Buffer.from(entryName, 'utf8');
  const compressed = zlib.deflateRawSync(payloadBuffer);

  // CRC32
  let crc = 0xffffffff;
  for (let i = 0; i < payloadBuffer.length; i++) {
    crc ^= payloadBuffer[i];
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  crc = (crc ^ 0xffffffff) >>> 0;

  const localHeader = Buffer.alloc(30 + nameBuf.length);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(0, 6);
  localHeader.writeUInt16LE(8, 8); // deflate
  localHeader.writeUInt32LE(0, 10);
  localHeader.writeUInt32LE(crc, 14);
  localHeader.writeUInt32LE(compressed.length, 18);
  localHeader.writeUInt32LE(payloadBuffer.length, 22);
  localHeader.writeUInt16LE(nameBuf.length, 26);
  localHeader.writeUInt16LE(0, 28);
  nameBuf.copy(localHeader, 30);

  const cdOffset = localHeader.length + compressed.length;
  const cdHeader = Buffer.alloc(46 + nameBuf.length);
  cdHeader.writeUInt32LE(0x02014b50, 0);
  cdHeader.writeUInt16LE(20, 4);
  cdHeader.writeUInt16LE(20, 6);
  cdHeader.writeUInt16LE(0, 8);
  cdHeader.writeUInt16LE(8, 10);
  cdHeader.writeUInt32LE(0, 12);
  cdHeader.writeUInt32LE(crc, 16);
  cdHeader.writeUInt32LE(compressed.length, 20);
  cdHeader.writeUInt32LE(payloadBuffer.length, 24);
  cdHeader.writeUInt16LE(nameBuf.length, 28);
  cdHeader.writeUInt16LE(0, 30);
  cdHeader.writeUInt16LE(0, 32);
  cdHeader.writeUInt16LE(0, 34);
  cdHeader.writeUInt16LE(0, 36);
  cdHeader.writeUInt32LE(0, 38);
  cdHeader.writeUInt32LE(0, 42);
  nameBuf.copy(cdHeader, 46);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cdHeader.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([localHeader, compressed, cdHeader, eocd]);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'luengo-test-'));
const zipPath = path.join(tmpDir, 'ffmpeg-mock.zip');
const outExe = path.join(tmpDir, 'ffmpeg.exe');
const expectedPayload = Buffer.from('MZ-MOCK-FFMPEG-BINARY-PAYLOAD-1234567890');
fs.writeFileSync(zipPath, buildSingleEntryZip('ffmpeg-n7.1-win64-gpl/bin/ffmpeg.exe', expectedPayload));

const extractedFiles = zipMod.extractMatchingFilesFromZip(zipPath, (entry) =>
  entry.endsWith('/bin/ffmpeg.exe') ? outExe : null
);
assert.equal(extractedFiles.length, 1);
assert.deepEqual(fs.readFileSync(outExe), expectedPayload);
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('   OK -> Extracción atómica desde ZIP verificada');

console.log('5) Verificando recursos de ícono Windows NSIS (build/icon.ico & build/icon.png)...');
const icoBuf = fs.readFileSync(path.resolve('build/icon.ico'));
assert.equal(icoBuf.readUInt16LE(0), 0);
assert.equal(icoBuf.readUInt16LE(2), 1); // ICO type 1
assert.equal(icoBuf.readUInt16LE(4), 4); // 4 icon resolutions embedded
console.log('   OK -> build/icon.ico válido con 4 resoluciones embebidas');

console.log('6) Verificando mutex de concurrencia en DownloadManager.pumpQueue() (anti-race condition)...');
const { DownloadManager } = require('../dist-electron/electron/services/downloadManager.js');
const mockSettings = {
  get: () => ({ maxConcurrentDownloads: 3, downloadDir: os.tmpdir() }),
};
const dm = new DownloadManager(mockSettings, {}, {}, {}, {}, {}, {});
let executeCalls = 0;
dm.executeJob = async () => {
  executeCalls++;
  await new Promise((r) => setTimeout(r, 60));
};
const singleQueueTask = dm.enqueue({
  track: {
    id: 'deezer:123',
    kind: 'catalog',
    originPlatform: 'deezer',
    metadata: { title: 'One More Time', artist: 'Daft Punk' },
    providerBadges: ['deezer'],
  },
  format: { mode: 'convert', presetId: 'flac_lossless', targetExt: 'flac', label: 'FLAC Lossless' },
});
assert.equal(executeCalls, 1, `Un único job en cola debe disparar executeJob exactamente 1 vez (recibido: ${executeCalls})`);
console.log('   OK -> pumpQueue() disparó exactamente 1 worker para 1 tarea con concurrencia=3');

console.log('7) Verificando carpeta de destino aislada para álbumes...');
const albumOutputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'luengo-album-output-'));
const albumDm = new DownloadManager(
  { get: () => ({ maxConcurrentDownloads: 1, downloadDir: albumOutputRoot }) },
  {},
  {},
  {},
  {},
  {},
  {}
);
albumDm.executeJob = async () => {};
const albumRequest = {
  track: {
    id: 'spotify:album-track-1',
    kind: 'catalog',
    originPlatform: 'spotify',
    metadata: { title: 'Track One', artist: 'Artist Name' },
    providerBadges: ['spotify'],
  },
  outputSubdir: 'Album: Name.  - Artist/Name  .',
  format: { mode: 'convert', presetId: 'flac_lossless', targetExt: 'flac', label: 'FLAC Lossless' },
};
const albumTaskOne = albumDm.enqueue(albumRequest);
const sanitizedAlbumDir = path.join(albumOutputRoot, 'Album_ Name. - Artist_Name');
assert.ok(fs.existsSync(sanitizedAlbumDir), 'La carpeta sanitizada del álbum debe crearse al encolar');
const albumTaskTwo = albumDm.enqueue({
  ...albumRequest,
  track: { ...albumRequest.track, id: 'spotify:album-track-2' },
});
assert.equal(fs.readdirSync(albumOutputRoot).length, 1, 'Las canciones del álbum deben compartir subcarpeta');
const individualTask = albumDm.enqueue({
  ...albumRequest,
  outputSubdir: undefined,
  track: { ...albumRequest.track, id: 'spotify:individual-track' },
});
assert.equal(fs.readdirSync(albumOutputRoot).length, 1, 'Una descarga individual no debe crear subcarpeta');
dm.remove(singleQueueTask.id);
dm.flushQueueState();
for (const task of [albumTaskOne, albumTaskTwo, individualTask]) {
  albumDm.remove(task.id);
}
albumDm.flushQueueState();
fs.rmSync(albumOutputRoot, { recursive: true, force: true });
console.log('   OK -> Nombre Windows sanitizado, destino compartido por álbum e individual sin subcarpeta');

console.log('8) Verificando recuperación de cola y reintento con destino de álbum...');
const retryOutputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'luengo-retry-output-'));
const retryDm = new DownloadManager(
  { get: () => ({ maxConcurrentDownloads: 1, downloadDir: retryOutputRoot }) },
  {},
  {},
  {},
  {},
  {},
  {}
);
retryDm.executeJob = async (job) => {
  job.task.stage = 'failed';
  job.task.error = 'Fallo simulado';
};
const retryTask = retryDm.enqueue({
  track: {
    id: 'spotify:retry-track',
    kind: 'catalog',
    originPlatform: 'spotify',
    metadata: { title: 'Retry Track', artist: 'Retry Artist' },
    providerBadges: ['spotify'],
  },
  outputSubdir: 'Retry Album - Retry Artist',
  albumContext: {
    batchId: 'retry-album-batch',
    albumName: 'Retry Album',
    artist: 'Retry Artist',
    totalTracks: 1,
  },
  format: { mode: 'convert', presetId: 'mp3_320', targetExt: 'mp3', label: 'MP3 320' },
});
await new Promise((resolve) => setTimeout(resolve, 0));
retryDm.setQueuePaused(true);
retryDm.retryWithSource(retryTask.id, 'https://www.youtube.com/watch?v=chosen-source');
const retriedTask = retryDm.getTasks().find((task) => task.id === retryTask.id);
assert.equal(retriedTask?.sourceUrl, 'https://www.youtube.com/watch?v=chosen-source');
assert.equal(retriedTask?.targetFolder, path.join(retryOutputRoot, 'Retry Album - Retry Artist'));
assert.equal(retriedTask?.albumContext?.batchId, 'retry-album-batch');
retryDm.remove(retryTask.id);
retryDm.setQueuePaused(false);
retryDm.flushQueueState();

const recoveryDm = new DownloadManager(
  { get: () => ({ maxConcurrentDownloads: 1, downloadDir: retryOutputRoot }) },
  {},
  {},
  {},
  {},
  {},
  {}
);
recoveryDm.setQueuePaused(true);
const persistedTask = recoveryDm.enqueue({
  track: {
    id: 'spotify:recovery-track',
    kind: 'catalog',
    originPlatform: 'spotify',
    metadata: { title: 'Recovery Track', artist: 'Recovery Artist' },
    providerBadges: ['spotify'],
  },
  outputSubdir: 'Recovery Album - Recovery Artist',
  format: { mode: 'convert', presetId: 'mp3_320', targetExt: 'mp3', label: 'MP3 320' },
});
recoveryDm.flushQueueState();
const restoredDm = new DownloadManager(
  { get: () => ({ maxConcurrentDownloads: 1, downloadDir: retryOutputRoot }) },
  {},
  {},
  {},
  {},
  {},
  {}
);
assert.equal(restoredDm.getQueueRecoveryStatus().pendingCount, 1);
assert.equal(
  restoredDm.getTasks()[0].targetFolder,
  path.join(retryOutputRoot, 'Recovery Album - Recovery Artist')
);
restoredDm.discardPersistedQueue();
restoredDm.flushQueueState();
recoveryDm.remove(persistedTask.id);
recoveryDm.setQueuePaused(false);
recoveryDm.flushQueueState();
fs.rmSync(retryOutputRoot, { recursive: true, force: true });
console.log('   OK -> Reintento conserva fuente/álbum/destino y la cola recupera trabajos interrumpidos');

console.log('\n✅ TODAS LAS PRUEBAS CORE PASARON EXITOSAMENTE.');
