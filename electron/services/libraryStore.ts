import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { app } from 'electron';
import { LibraryItem } from '../../shared/types';

function getUserDataDir(): string {
  try {
    return app.getPath('userData');
  } catch {
    return path.join(os.homedir(), '.luengo-audio-suite');
  }
}

export class LibraryStore {
  private filePath: string;
  private items: LibraryItem[];

  constructor() {
    const dataDir = path.join(getUserDataDir(), 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, 'library.json');
    this.items = this.load();
  }

  private load(): LibraryItem[] {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // ignore corrupted library store
    }
    return [];
  }

  private persist(): void {
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.items, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  public getAll(): LibraryItem[] {
    return [...this.items];
  }

  public getById(id: string): LibraryItem | undefined {
    return this.items.find((item) => item.id === id);
  }

  public upsert(item: LibraryItem): LibraryItem {
    const existingIdx = this.items.findIndex(
      (i) => i.id === item.id || i.filePath.toLowerCase() === item.filePath.toLowerCase()
    );
    if (existingIdx >= 0) {
      this.items[existingIdx] = item;
    } else {
      this.items.unshift(item);
    }
    this.persist();
    return item;
  }

  public remove(id: string, deleteFromDisk = false): void {
    const found = this.items.find((i) => i.id === id);
    this.items = this.items.filter((i) => i.id !== id);
    this.persist();

    if (deleteFromDisk && found) {
      try {
        if (fs.existsSync(found.filePath)) {
          fs.unlinkSync(found.filePath);
        }
        if (found.lrcFilePath && fs.existsSync(found.lrcFilePath)) {
          fs.unlinkSync(found.lrcFilePath);
        }
      } catch {
        // Ignore deletion errors
      }
    }
  }
}
