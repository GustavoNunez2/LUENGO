import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/**
 * Pure Node.js ZIP Central Directory extractor supporting Store (0) & Deflate (8)
 * including ZIP64 / data-descriptor archives such as BtbN/FFmpeg-Builds.
 */
export function extractMatchingFilesFromZip(
  zipFilePath: string,
  predicate: (entryName: string) => string | null // returns destination file path if should extract
): string[] {
  const buf = fs.readFileSync(zipFilePath);
  const extracted: string[] = [];

  // Locate End of Central Directory (EOCD) signature 0x06054b50 scanning backwards
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65558);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new Error('Archivo ZIP inválido: no se encontró cabecera EOCD');
  }

  let totalEntries = buf.readUInt16LE(eocdOffset + 10);
  let cdSize = buf.readUInt32LE(eocdOffset + 12);
  let cdOffset = buf.readUInt32LE(eocdOffset + 16);

  // Check for ZIP64 EOCD Locator (0x07064b50) right before EOCD (20 bytes)
  if (
    (cdOffset === 0xffffffff || totalEntries === 0xffff || cdSize === 0xffffffff) &&
    eocdOffset >= 20 &&
    buf.readUInt32LE(eocdOffset - 20) === 0x07064b50
  ) {
    const zip64EocdOffset = Number(buf.readBigUInt64LE(eocdOffset - 12));
    if (buf.readUInt32LE(zip64EocdOffset) === 0x06064b50) {
      totalEntries = Number(buf.readBigUInt64LE(zip64EocdOffset + 32));
      cdSize = Number(buf.readBigUInt64LE(zip64EocdOffset + 40));
      cdOffset = Number(buf.readBigUInt64LE(zip64EocdOffset + 48));
    }
  }

  let ptr = cdOffset;
  const endCd = cdOffset + cdSize;

  for (let idx = 0; idx < totalEntries && ptr < endCd; idx++) {
    const sig = buf.readUInt32LE(ptr);
    if (sig !== 0x02014b50) {
      throw new Error(`Entrada de directorio central ZIP corrupta en offset ${ptr}`);
    }

    const compressionMethod = buf.readUInt16LE(ptr + 10);
    let compressedSize = buf.readUInt32LE(ptr + 20);
    let uncompressedSize = buf.readUInt32LE(ptr + 24);
    const fileNameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    let localHeaderOffset = buf.readUInt32LE(ptr + 42);

    const entryName = buf.toString('utf8', ptr + 46, ptr + 46 + fileNameLen);

    // Parse ZIP64 Extra Field (0x0001) if any 32-bit field is 0xFFFFFFFF
    if (
      uncompressedSize === 0xffffffff ||
      compressedSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff
    ) {
      let extraPtr = ptr + 46 + fileNameLen;
      const extraEnd = extraPtr + extraLen;
      while (extraPtr + 4 <= extraEnd) {
        const headerId = buf.readUInt16LE(extraPtr);
        const dataSize = buf.readUInt16LE(extraPtr + 2);
        if (headerId === 0x0001) {
          let fieldPtr = extraPtr + 4;
          if (uncompressedSize === 0xffffffff && fieldPtr + 8 <= extraPtr + 4 + dataSize) {
            uncompressedSize = Number(buf.readBigUInt64LE(fieldPtr));
            fieldPtr += 8;
          }
          if (compressedSize === 0xffffffff && fieldPtr + 8 <= extraPtr + 4 + dataSize) {
            compressedSize = Number(buf.readBigUInt64LE(fieldPtr));
            fieldPtr += 8;
          }
          if (localHeaderOffset === 0xffffffff && fieldPtr + 8 <= extraPtr + 4 + dataSize) {
            localHeaderOffset = Number(buf.readBigUInt64LE(fieldPtr));
            fieldPtr += 8;
          }
          break;
        }
        extraPtr += 4 + dataSize;
      }
    }

    ptr += 46 + fileNameLen + extraLen + commentLen;

    const destPath = predicate(entryName);
    if (!destPath) continue;

    // Read Local File Header (0x04034b50)
    if (buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Local file header inválido para ${entryName}`);
    }
    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = buf.subarray(dataStart, dataStart + compressedSize);

    let outputData: Buffer;
    if (compressionMethod === 0) {
      outputData = rawSlice;
    } else if (compressionMethod === 8) {
      outputData = zlib.inflateRawSync(rawSlice);
    } else {
      throw new Error(`Método de compresión ZIP no soportado (${compressionMethod}) en ${entryName}`);
    }

    if (uncompressedSize > 0 && outputData.length !== uncompressedSize) {
      throw new Error(
        `Tamaño descomprimido no coincide para ${entryName}: esperado ${uncompressedSize}, real ${outputData.length}`
      );
    }

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    const tmpDest = `${destPath}.extract.tmp`;
    fs.writeFileSync(tmpDest, outputData);
    atomicReplaceFile(tmpDest, destPath);
    extracted.push(destPath);
  }

  return extracted;
}

export function atomicReplaceFile(tmpPath: string, targetPath: string): void {
  const backupPath = `${targetPath}.old`;
  try {
    if (fs.existsSync(backupPath)) {
      try {
        fs.unlinkSync(backupPath);
      } catch {
        // Ignore if old backup still locked
      }
    }
    if (fs.existsSync(targetPath)) {
      try {
        fs.unlinkSync(targetPath);
      } catch {
        // On Windows, a running .exe cannot be unlinked, but CAN often be renamed!
        fs.renameSync(targetPath, backupPath);
      }
    }
    fs.renameSync(tmpPath, targetPath);
    if (fs.existsSync(backupPath)) {
      try {
        fs.unlinkSync(backupPath);
      } catch {
        // Will be cleaned up on next startup
      }
    }
  } catch (err) {
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
    }
    throw err;
  }
}
