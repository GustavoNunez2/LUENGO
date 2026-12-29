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
      autoCheckYtDlpUpdatesOnStartup: false,
      autoCheckAppUpdatesOnStartup: true,
      embedLyricsInTags: true,
      saveLrcSidecar: true,
      runLocalDspOnDownload: true,
      writeCamelotToKeyTag: true,
      githubOwner: 'GustavoNunez2',
      githubRepo: 'LUENGO',
      spotifyClientId: '',
      spotifyClientSecret: '',
      notifyOnAlbumComplete: true,
      minimizeToTrayMode: 'never',
      uiPreset: 'pixel',
      uiThemeMode: 'dark',
    };
  }

  private load(): AppSettings {
    const defaults = this.getDefaults();
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        const storedPreset = String(raw.uiPreset ?? '');
        const legacyPresets: Record<string, AppSettings['uiPreset']> = {
          studio: 'glassmorphism',
          brutalist: 'brutalism',
          terminal: 'retro-os',
          hardware: 'neumorphism',
          acid: 'brutalism',
          cyberpunk: 'glassmorphism',
          vinyl: 'neumorphism',
        };
        const validPresets: AppSettings['uiPreset'][] = [
          'pixel',
          'brutalism',
          'glassmorphism',
          'retro-os',
          'neumorphism',
        ];
        const validTrayModes: AppSettings['minimizeToTrayMode'][] = [
          'never',
          'when-active',
          'always',
        ];
        const merged: AppSettings = {
          ...defaults,
          ...raw,
          uiPreset: validPresets.includes(storedPreset as AppSettings['uiPreset'])
            ? (storedPreset as AppSettings['uiPreset'])
            : legacyPresets[storedPreset] || defaults.uiPreset,
          uiThemeMode: raw.uiThemeMode === 'light' ? 'light' : 'dark',
          autoCheckYtDlpUpdatesOnStartup:
            raw.autoCheckYtDlpUpdatesOnStartup === undefined
              ? defaults.autoCheckYtDlpUpdatesOnStartup
              : Boolean(raw.autoCheckYtDlpUpdatesOnStartup),
          notifyOnAlbumComplete:
            raw.notifyOnAlbumComplete === undefined
              ? defaults.notifyOnAlbumComplete
              : Boolean(raw.notifyOnAlbumComplete),
          minimizeToTrayMode: validTrayModes.includes(raw.minimizeToTrayMode)
            ? raw.minimizeToTrayMode
            : defaults.minimizeToTrayMode,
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
    updated.notifyOnAlbumComplete = Boolean(updated.notifyOnAlbumComplete);
    if (
      updated.minimizeToTrayMode !== 'never' &&
      updated.minimizeToTrayMode !== 'when-active' &&
      updated.minimizeToTrayMode !== 'always'
    ) {
      updated.minimizeToTrayMode = this.getDefaults().minimizeToTrayMode;
    }
    if (updated.downloadDir) {
      fs.mkdirSync(updated.downloadDir, { recursive: true });
    }
    this.settings = updated;
    this.saveToDisk(updated);
    return this.get();
  }
}
