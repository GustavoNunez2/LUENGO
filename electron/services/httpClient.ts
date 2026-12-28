import https from 'node:https';
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { URL } from 'node:url';

export const APP_USER_AGENT =
  'LuengoAudioSuite/1.0.0.0 (Windows NT 10.0; Win64; x64; +https://github.com/GustavoNunez2/luengo-audio-suite)';

export interface HttpFetchOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxRedirects?: number;
}

export async function fetchBuffer(
  rawUrl: string,
  options: HttpFetchOptions = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; buffer: Buffer }> {
  const timeoutMs = options.timeoutMs ?? 15000;
  const maxRedirects = options.maxRedirects ?? 6;

  return new Promise((resolve, reject) => {
    const requestUrl = (targetUrl: string, redirectsLeft: number) => {
      let parsed: URL;
      try {
        parsed = new URL(targetUrl);
      } catch (err) {
        reject(err);
        return;
      }

      const client = parsed.protocol === 'https:' ? https : http;
      const req = client.get(
        parsed,
        {
          headers: {
            'User-Agent': APP_USER_AGENT,
            Accept: '*/*',
            ...options.headers,
          },
          timeout: timeoutMs,
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if (
            status >= 300 &&
            status < 400 &&
            res.headers.location &&
            redirectsLeft > 0
          ) {
            res.resume();
            const nextUrl = new URL(res.headers.location, parsed).toString();
            requestUrl(nextUrl, redirectsLeft - 1);
            return;
          }

          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            resolve({
              status,
              headers: res.headers,
              buffer: Buffer.concat(chunks),
            });
          });
          res.on('error', reject);
        }
      );

      req.on('timeout', () => {
        req.destroy(new Error(`HTTP timeout (${timeoutMs}ms) fetching ${targetUrl}`));
      });
      req.on('error', reject);
    };

    requestUrl(rawUrl, maxRedirects);
  });
}

export async function fetchJson<T = unknown>(
  url: string,
  options: HttpFetchOptions = {}
): Promise<T> {
  const { status, buffer } = await fetchBuffer(url, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...options.headers,
    },
  });

  if (status < 200 || status >= 300) {
    throw new Error(`HTTP ${status} al consultar ${url}: ${buffer.toString('utf8').slice(0, 220)}`);
  }

  return JSON.parse(buffer.toString('utf8')) as T;
}

export async function fetchText(
  url: string,
  options: HttpFetchOptions = {}
): Promise<string> {
  const { status, buffer } = await fetchBuffer(url, options);
  if (status < 200 || status >= 300) {
    throw new Error(`HTTP ${status} al consultar ${url}`);
  }
  return buffer.toString('utf8');
}

export interface DownloadProgressInfo {
  downloadedBytes: number;
  totalBytes?: number;
  percent?: number;
}

export async function downloadFileWithSha256(
  rawUrl: string,
  destPath: string,
  onProgress?: (info: DownloadProgressInfo) => void,
  timeoutMs = 120000
): Promise<{ sha256: string; sizeBytes: number }> {
  const maxRedirects = 8;

  return new Promise((resolve, reject) => {
    const startDownload = (targetUrl: string, redirectsLeft: number) => {
      let parsed: URL;
      try {
        parsed = new URL(targetUrl);
      } catch (err) {
        reject(err);
        return;
      }

      const client = parsed.protocol === 'https:' ? https : http;
      const req = client.get(
        parsed,
        {
          headers: {
            'User-Agent': APP_USER_AGENT,
            Accept: 'application/octet-stream, */*',
          },
          timeout: timeoutMs,
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if (
            status >= 300 &&
            status < 400 &&
            res.headers.location &&
            redirectsLeft > 0
          ) {
            res.resume();
            const nextUrl = new URL(res.headers.location, parsed).toString();
            startDownload(nextUrl, redirectsLeft - 1);
            return;
          }

          if (status < 200 || status >= 300) {
            res.resume();
            reject(new Error(`HTTP ${status} descargando ${targetUrl}`));
            return;
          }

          const totalHeader = res.headers['content-length'];
          const totalBytes = totalHeader ? parseInt(totalHeader, 10) : undefined;
          let downloadedBytes = 0;

          const hash = crypto.createHash('sha256');
          const fileStream = fs.createWriteStream(destPath);

          res.on('data', (chunk: Buffer) => {
            downloadedBytes += chunk.length;
            hash.update(chunk);
            if (onProgress) {
              const percent =
                totalBytes && totalBytes > 0
                  ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
                  : undefined;
              onProgress({ downloadedBytes, totalBytes, percent });
            }
          });

          res.pipe(fileStream);

          fileStream.on('finish', () => {
            fileStream.close(() => {
              resolve({
                sha256: hash.digest('hex').toLowerCase(),
                sizeBytes: downloadedBytes,
              });
            });
          });

          const cleanupErr = (err: Error) => {
            fileStream.destroy();
            fs.unlink(destPath, () => {});
            reject(err);
          };

          res.on('error', cleanupErr);
          fileStream.on('error', cleanupErr);
        }
      );

      req.on('timeout', () => {
        req.destroy(new Error(`Timeout descargando binario desde ${targetUrl}`));
      });
      req.on('error', reject);
    };

    startDownload(rawUrl, maxRedirects);
  });
}
