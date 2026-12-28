import { app } from 'electron';
import { autoUpdater, UpdateInfo } from 'electron-updater';
import { AppUpdateState } from '../../shared/types';
import { SettingsStore } from './settingsStore';

export class AppUpdaterService {
  private state: AppUpdateState;
  private listeners: Set<(state: AppUpdateState) => void> = new Set();

  constructor(private settingsStore: SettingsStore) {
    this.state = {
      currentVersion: app.getVersion(),
      isPackaged: app.isPackaged,
      status: app.isPackaged ? 'idle' : 'dev-mode',
    };

    this.configureAutoUpdater();
  }

  private configureAutoUpdater(): void {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
      this.updateState({
        status: 'checking',
        error: undefined,
        lastCheckedAt: new Date().toISOString(),
      });
    });

    autoUpdater.on('update-available', (info: UpdateInfo) => {
      this.updateState({
        status: 'available',
        latestVersion: info.version,
        releaseDate: info.releaseDate,
        releaseNotes: this.normalizeReleaseNotes(info.releaseNotes),
      });
    });

    autoUpdater.on('update-not-available', (info: UpdateInfo) => {
      this.updateState({
        status: 'not-available',
        latestVersion: info.version,
        lastCheckedAt: new Date().toISOString(),
      });
    });

    autoUpdater.on('download-progress', (prog) => {
      this.updateState({
        status: 'downloading',
        downloadPercent: Math.round(prog.percent),
        bytesPerSecond: Math.round(prog.bytesPerSecond),
      });
    });

    autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
      this.updateState({
        status: 'downloaded',
        latestVersion: info.version,
        downloadPercent: 100,
      });
    });

    autoUpdater.on('error', (err: Error) => {
      this.updateState({
        status: 'error',
        error: err.message,
      });
    });
  }

  private applyDynamicGithubRepoConfig(): void {
    const { githubOwner, githubRepo } = this.settingsStore.get();
    if (
      githubOwner &&
      githubRepo &&
      githubOwner !== 'TU_USUARIO_GITHUB' &&
      githubOwner.trim().length > 1
    ) {
      autoUpdater.setFeedURL({
        provider: 'github',
        owner: githubOwner.trim(),
        repo: githubRepo.trim(),
      });
    }
  }

  private normalizeReleaseNotes(
    notes?: string | Array<{ version: string; note: string | null }> | null
  ): string | undefined {
    if (!notes) return undefined;
    if (typeof notes === 'string') return notes;
    if (Array.isArray(notes)) {
      return notes
        .map((n) => `### v${n.version}\n${n.note || ''}`)
        .join('\n\n');
    }
    return undefined;
  }

  public onStateChange(cb: (state: AppUpdateState) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private updateState(patch: Partial<AppUpdateState>): void {
    this.state = {
      ...this.state,
      ...patch,
    };
    const snap = this.getState();
    for (const cb of this.listeners) {
      cb(snap);
    }
  }

  public getState(): AppUpdateState {
    return { ...this.state };
  }

  public async checkForUpdates(): Promise<AppUpdateState> {
    if (!app.isPackaged) {
      this.updateState({
        status: 'dev-mode',
        lastCheckedAt: new Date().toISOString(),
        error:
          'Modo desarrollo activo: compilá el instalador .exe con "npm run dist:win" para activar actualizaciones incrementales vía GitHub Releases.',
      });
      return this.getState();
    }

    const { githubOwner } = this.settingsStore.get();
    if (!githubOwner || githubOwner === 'TU_USUARIO_GITHUB') {
      this.updateState({
        status: 'error',
        lastCheckedAt: new Date().toISOString(),
        error:
          'Configurá tu usuario y repositorio de GitHub en Ajustes (o en electron-builder.yml) para consultar Releases.',
      });
      return this.getState();
    }

    try {
      this.applyDynamicGithubRepoConfig();
      await autoUpdater.checkForUpdates();
    } catch (err) {
      this.updateState({
        status: 'error',
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return this.getState();
  }

  public async downloadUpdate(): Promise<void> {
    if (!app.isPackaged) return;
    this.applyDynamicGithubRepoConfig();
    await autoUpdater.downloadUpdate();
  }

  public quitAndInstall(): void {
    if (!app.isPackaged) return;
    autoUpdater.quitAndInstall(false, true);
  }
}
