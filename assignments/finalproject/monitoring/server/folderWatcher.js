import { watch } from "node:fs";
import { lstat, readdir, realpath } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { homedir } from "node:os";

const ignoredDirectories = new Set([
  "node_modules", "bower_components", "__pycache__", "vendor", "dist", "build",
  "out", "coverage", "target", "tmp", "temp", "deriveddata"
]);
const ignoredFile = /(?:~$|^~\$|^#.*#$|\.(?:tmp|temp|swp|swo|bak|part|partial|download|crdownload|lock)$)/i;
const settleMs = 750;
const maxWaitMs = 2500;

function excluded(name) {
  return name.startsWith(".") || ignoredFile.test(name);
}

export async function watchFolder(path, onChanges, onError) {
  const expanded = path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
  if (!isAbsolute(expanded)) throw new Error("Enter the absolute path to a folder.");
  const root = await realpath(expanded);
  if (!(await lstat(root)).isDirectory()) throw new Error("Choose a folder.");
  const watchers = new Map();
  let previousFiles = new Map();
  let closed = false;
  let ready = false;
  let dirty = false;
  let scanning = false;
  let timer;
  let queuedAt;

  function close() {
    closed = true;
    clearTimeout(timer);
    for (const { watcher } of watchers.values()) watcher.close();
    watchers.clear();
  }

  function fail(error) {
    if (closed) return;
    close();
    onError(error);
  }

  function schedule() {
    if (closed) return;
    dirty = true;
    queuedAt ??= Date.now();
    if (!ready || scanning) return;
    clearTimeout(timer);
    const delay = Math.max(0, Math.min(settleMs, maxWaitMs - (Date.now() - queuedAt)));
    timer = setTimeout(reconcile, delay);
  }

  async function snapshot() {
    const directories = new Set();
    const files = new Map();

    async function scan(directory) {
      if (closed) return;
      try {
        // Skip symlinked directories, including a directory replaced during a scan.
        if (await realpath(directory) !== directory) {
          if (directory === root) throw new Error("The selected folder moved.");
          return;
        }
        if (closed) return;
        const info = await lstat(directory, { bigint: true });
        if (!info.isDirectory()) {
          if (directory === root) throw new Error("The selected folder moved.");
          return;
        }
        if (closed) return;
        const identity = `${info.dev}:${info.ino}`;
        const existing = watchers.get(directory);
        if (existing?.identity !== identity) {
          existing?.watcher.close();
          const watcher = watch(directory, (_type, name) => {
            if (!name || !excluded(name)) schedule();
          });
          watcher.on("error", fail);
          watchers.set(directory, { watcher, identity });
        }
        directories.add(directory);
        for (const entry of await readdir(directory, { withFileTypes: true })) {
          if (closed) return;
          if (excluded(entry.name)) continue;
          const path = join(directory, entry.name);
          if (entry.isDirectory()) {
            if (!ignoredDirectories.has(entry.name.toLowerCase())) await scan(path);
          } else if (entry.isFile()) {
            try {
              const stat = await lstat(path, { bigint: true });
              if (stat.isFile()) files.set(path, `${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`);
            } catch (error) {
              if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
            }
          }
        }
      } catch (error) {
        if (directory === root || (error.code !== "ENOENT" && error.code !== "ENOTDIR")) throw error;
        directories.delete(directory);
      }
    }

    await scan(root);
    for (const [directory, { watcher }] of watchers) {
      if (directories.has(directory)) continue;
      watcher.close();
      watchers.delete(directory);
    }
    return files;
  }

  async function reconcile() {
    scanning = true;
    dirty = false;
    queuedAt = undefined;
    try {
      const files = await snapshot();
      if (closed) return;
      const changes = [];
      for (const [path, fingerprint] of files) {
        if (!previousFiles.has(path)) changes.push({ type: "create", path });
        else if (previousFiles.get(path) !== fingerprint) changes.push({ type: "update", path });
      }
      for (const path of previousFiles.keys()) {
        if (!files.has(path)) changes.push({ type: "delete", path });
      }
      previousFiles = files;
      if (changes.length) onChanges(changes);
    } catch (error) {
      fail(error);
    } finally {
      scanning = false;
      if (dirty) schedule();
    }
  }

  try {
    previousFiles = await snapshot();
    if (closed) throw new Error("Monitoring could not start.");
    ready = true;
    if (dirty) schedule();
    return { root, close };
  } catch (error) {
    close();
    throw error;
  }
}
