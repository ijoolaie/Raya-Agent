import { randomBytes } from 'node:crypto';
import { lstat, open, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';

export class SingleInstanceLock {
  #handle;
  #token;
  #released = false;

  constructor({ filePath, handle, token }) {
    this.filePath = filePath;
    this.#handle = handle;
    this.#token = token;
  }

  static async acquire(filePath) {
    if (typeof filePath !== 'string' || !filePath.trim()) throw new TypeError('An explicit lock file path is required');
    const resolved = path.resolve(filePath);
    const token = randomBytes(32).toString('hex');
    const record = {
      version: 1,
      pid: process.pid,
      token,
      createdAt: new Date().toISOString(),
      cwd: process.cwd()
    };
    let handle;
    try {
      handle = await open(resolved, 'wx', 0o600);
    } catch (error) {
      if (error.code === 'EEXIST') {
        const conflict = new Error('Another Raya Agent instance may be active; lock exists at ' + resolved + '. Stale locks require manual inspection and removal.');
        conflict.code = 'RAYA_INSTANCE_LOCKED';
        throw conflict;
      }
      throw error;
    }
    try {
      await handle.writeFile(JSON.stringify(record) + '\n', 'utf8');
      await handle.sync();
      return new SingleInstanceLock({ filePath: resolved, handle, token });
    } catch (error) {
      await handle.close().catch(() => {});
      await unlink(resolved).catch(() => {});
      throw error;
    }
  }

  async release() {
    if (this.#released) return false;
    const info = await lstat(this.filePath);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error('Instance lock path was replaced; refusing to remove it');
    const content = await readFile(this.filePath, 'utf8');
    let record;
    try { record = JSON.parse(content); } catch { throw new Error('Instance lock is malformed; refusing to remove it'); }
    if (record?.token !== this.#token || record?.pid !== process.pid) throw new Error('Instance lock ownership changed; refusing to remove it');
    await this.#handle.close();
    await unlink(this.filePath);
    this.#released = true;
    return true;
  }
}
