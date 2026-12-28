import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { app } from 'electron';
import { AppSettings } from '../../shared/types';

function getUserDataDir(): string {
  try {
    return app.getPath('userData');
  } catch {
    return path.join(os.homedir(), '.luengo-audio-suite');
  }
}

function getDefaultMusicDir(): string {
  try {
    return path.join(app.getPath('music'), 'Luengo Audio');
  } catch {
    return path.join(os.homedir(), 'Music', 'Luengo Audio');
  }
}

export class SettingsStore {
  private filePath: string;
  private settings: AppSettings;

  constructor() {
    const configDir = path.join(getUserDataDir(), 'config');
    fs.mkdirSync(configDir, { recursive: true });
    this.filePath = path.join(configDir, 'settings.json');
    this.settings = this.load();
  }

  private getDefaults(): AppSettings {
    return {
      downloadDir: getDefaultMusicDir(),
      maxConcurrentDownloads: 3,
      filenameTemplate: '{artist} - {title} [{bpm} BPM - {camelot}].{ext}',
      defaultConversionPreset: 'mp3_320',
      ytDlpChannel: 'stable',
      autoCheckEngineUpdatesOnStartup: true,
      autoCheckAppUpdatesOnStartup: true,
      embedLyricsInTags: true,
      saveLrcSidecar: true,
      runLocalDspOnDownload: true,
      writeCamelotToKeyTag: true,
      githubOwner: 'GustavoNunez2',
      githubRepo: 'luengo-audio-suite',
      spotifyClientId: '',
      spotifyClientSecret: '',
    };
  }

  private load(): AppSettings {
    const defaults = this.getDefaults();
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        const merged: AppSettings = {
          ...defaults,
          ...raw,
          maxConcurrentDownloads: Math.min(
            5,
            Math.max(1, Number(raw.maxConcurrentDownloads ?? defaults.maxConcurrentDownloads))
          ),
        };
        fs.mkdirSync(merged.downloadDir, { recursive: true });
        return merged;
      }
    } catch {
      // Fall back to defaults on corrupted file
    }
    fs.mkdirSync(defaults.downloadDir, { recursive: true });
    this.saveToDisk(defaults);
    return defaults;
  }

  private saveToDisk(data: AppSettings): void {
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  public get(): AppSettings {
    return { ...this.settings };
  }

  public update(patch: Partial<AppSettings>): AppSettings {
    const updated: AppSettings = {
      ...this.settings,
      ...patch,
    };
    updated.maxConcurrentDownloads = Math.min(
      5,
      Math.max(1, Math.round(Number(updated.maxConcurrentDownloads) || 3))
    );
    if (updated.downloadDir) {
      fs.mkdirSync(updated.downloadDir, { recursive: true });
    }
    this.settings = updated;
    this.saveToDisk(updated);
    return this.get();
  }
}
