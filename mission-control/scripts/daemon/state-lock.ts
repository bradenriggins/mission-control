import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "fs";
import path from "path";

const DEFAULT_DATA_DIR = path.resolve(__dirname, "../../data");
const LOCK_RETRY_DELAY_MS = 25;
const LOCK_TIMEOUT_MS = 30_000;
let lockDepth = 0;

export interface StateWriteLockOptions {
  dataDir?: string;
  lockPath?: string;
  timeoutMs?: number;
  retryDelayMs?: number;
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function unlinkIfExists(filePath: string): void {
  try {
    unlinkSync(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

function removeStaleLock(lockPath: string): void {
  try {
    const raw = readFileSync(lockPath, "utf-8");
    const payload = JSON.parse(raw) as { pid?: unknown };
    if (typeof payload.pid === "number" && !isProcessAlive(payload.pid)) {
      unlinkIfExists(lockPath);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      // Another process may still be writing lock metadata. Retry normally.
    }
  }
}

function syncDirectory(dir: string): void {
  try {
    const fd = openSync(dir, "r");
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch {
    // Directory fsync is best-effort across platforms and filesystems.
  }
}

export function getDataWriteLockPath(dataDir = DEFAULT_DATA_DIR): string {
  return path.join(dataDir, ".locks", "data-write.lock");
}

export function withDataWriteLock<T>(targetPath: string, fn: () => T, options: StateWriteLockOptions = {}): T {
  if (lockDepth > 0) {
    return fn();
  }

  const dataDir = options.dataDir ?? DEFAULT_DATA_DIR;
  const lockPath = options.lockPath ?? getDataWriteLockPath(dataDir);
  const timeoutMs = options.timeoutMs ?? LOCK_TIMEOUT_MS;
  const retryDelayMs = options.retryDelayMs ?? LOCK_RETRY_DELAY_MS;
  const locksDir = path.dirname(lockPath);
  mkdirSync(locksDir, { recursive: true });

  const startedAt = Date.now();
  const payload = JSON.stringify({
    pid: process.pid,
    acquiredAt: new Date().toISOString(),
    target: path.relative(dataDir, targetPath),
  }, null, 2);

  let acquired = false;
  while (!acquired) {
    let fd: number | null = null;
    try {
      fd = openSync(lockPath, "wx");
      writeFileSync(fd, payload, "utf-8");
      closeSync(fd);
      fd = null;
      acquired = true;
    } catch (error) {
      if (fd !== null) closeSync(fd);
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      removeStaleLock(lockPath);
      if (Date.now() - startedAt > timeoutMs) {
        throw new Error(`Timed out waiting for Mission Control data write lock: ${path.relative(dataDir, targetPath)}`);
      }
      sleepSync(retryDelayMs);
    }
  }

  lockDepth += 1;
  try {
    return fn();
  } finally {
    lockDepth -= 1;
    unlinkIfExists(lockPath);
  }
}

export function writeJsonAtomicLocked(filepath: string, data: unknown, options: StateWriteLockOptions = {}): void {
  withDataWriteLock(filepath, () => {
    const dir = path.dirname(filepath);
    mkdirSync(dir, { recursive: true });
    const tmpPath = path.join(dir, `.${path.basename(filepath)}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`);
    let fd: number | null = null;

    try {
      fd = openSync(tmpPath, "wx");
      writeFileSync(fd, JSON.stringify(data, null, 2), "utf-8");
      fsyncSync(fd);
      closeSync(fd);
      fd = null;
      renameSync(tmpPath, filepath);
      syncDirectory(dir);
    } catch (error) {
      if (fd !== null) closeSync(fd);
      rmSync(tmpPath, { force: true });
      throw error;
    }
  }, options);
}

function cloneFallback<T>(fallback: T): T {
  if (fallback === null || typeof fallback !== "object") return fallback;
  return JSON.parse(JSON.stringify(fallback)) as T;
}

export function readJsonFile<T>(filepath: string, fallback: T): T {
  try {
    if (!existsSync(filepath)) return cloneFallback(fallback);
    return JSON.parse(readFileSync(filepath, "utf-8")) as T;
  } catch {
    return cloneFallback(fallback);
  }
}

export function mutateJsonFileLocked<T, R>(
  filepath: string,
  fallback: T,
  mutator: (data: T) => R,
  options: StateWriteLockOptions = {},
): R {
  return withDataWriteLock(filepath, () => {
    const data = readJsonFile(filepath, fallback);
    const result = mutator(data);
    writeJsonAtomicLocked(filepath, data, options);
    return result;
  }, options);
}
