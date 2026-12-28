import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const buildDir = path.resolve('build');
fs.mkdirSync(buildDir, { recursive: true });

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createStudioPng(size = 256) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const cx = size / 2;
  const cy = size / 2;

  for (let y = 0; y < size; y++) {
    const rowOffset = y * (size * 4 + 1);
    raw[rowOffset] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const px = rowOffset + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const maxR = size * 0.46;

      // Rounded square mask
      const nx = Math.abs(dx) / (size * 0.45);
      const ny = Math.abs(dy) / (size * 0.45);
      const superEllipse = Math.pow(nx, 5) + Math.pow(ny, 5);

      if (superEllipse > 1.0) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      // Dark obsidian background
      let r = 11;
      let g = 15;
      let b = 26;

      // Vinyl / Sonic rings
      if (dist < maxR * 0.85 && dist > maxR * 0.76) {
        // Outer cyan-violet ring
        const angle = (Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI);
        r = Math.round(6 + angle * 133);
        g = Math.round(182 - angle * 90);
        b = Math.round(212 + angle * 34);
      } else if (dist < maxR * 0.62 && dist > maxR * 0.57) {
        r = 16;
        g = 185;
        b = 129;
      } else if (dist < maxR * 0.22) {
        // Center vinyl label
        r = 6;
        g = 182;
        b = 212;
        if (dist < maxR * 0.07) {
          r = 11;
          g = 15;
          b = 26;
        }
      } else if (dist < maxR * 0.75) {
        // Subtle groove sheen
        const sheen = Math.max(0, Math.cos(Math.atan2(dy, dx) * 2 + 0.8)) * 18;
        r = Math.min(255, r + Math.round(sheen));
        g = Math.min(255, g + Math.round(sheen * 1.2));
        b = Math.min(255, b + Math.round(sheen * 1.6));
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createMultiSizeIco(pngBuffers) {
  // ICONDIR (6 bytes) + N * ICONDIRENTRY (16 bytes) + PNG payloads
  const count = pngBuffers.length;
  const header = Buffer.alloc(6 + count * 16);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(count, 4);

  let dataOffset = 6 + count * 16;
  const payloads = [];

  pngBuffers.forEach(({ size, buffer }, idx) => {
    const entryOffset = 6 + idx * 16;
    header[entryOffset] = size >= 256 ? 0 : size;
    header[entryOffset + 1] = size >= 256 ? 0 : size;
    header[entryOffset + 2] = 0; // palette
    header[entryOffset + 3] = 0; // reserved
    header.writeUInt16LE(1, entryOffset + 4); // color planes
    header.writeUInt16LE(32, entryOffset + 6); // bpp
    header.writeUInt32LE(buffer.length, entryOffset + 8);
    header.writeUInt32LE(dataOffset, entryOffset + 12);
    dataOffset += buffer.length;
    payloads.push(buffer);
  });

  return Buffer.concat([header, ...payloads]);
}

const png256 = createStudioPng(256);
const png64 = createStudioPng(64);
const png32 = createStudioPng(32);
const png16 = createStudioPng(16);

fs.writeFileSync(path.join(buildDir, 'icon.png'), png256);
fs.writeFileSync(
  path.join(buildDir, 'icon.ico'),
  createMultiSizeIco([
    { size: 256, buffer: png256 },
    { size: 64, buffer: png64 },
    { size: 32, buffer: png32 },
    { size: 16, buffer: png16 },
  ])
);

console.log('Generated build/icon.png and build/icon.ico successfully.');
