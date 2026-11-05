// 本地优先的文件存储：内存 + IndexedDB，后台与 GitHub 私有仓库双向同步。
import { signal } from '@preact/signals';
import {
  commitChanges,
  EmptyRepoError,
  getBlob,
  getHead,
  getTree,
  gitBlobSha,
  putFile,
  type Change,
  type RepoConfig,
} from './github';
import { merge } from './merge';

interface FileRec {
  path: string;
  content: string;
  base: string | null; // 上次同步时的内容（三方合并用）
  baseSha: string | null; // 上次同步时远端 blob sha
  dirty: boolean;
  deleted: boolean;
  updatedAt: number;
}

/* ---------------- 配置 ---------------- */

const CFG_KEY = 'xiaoji.config';

export function loadConfig(): RepoConfig | null {
  try {
    const c = JSON.parse(localStorage.getItem(CFG_KEY) || 'null');
    return c && c.token && c.owner && c.repo ? c : null;
  } catch {
    return null;
  }
}

export const config = signal<RepoConfig | null>(loadConfig());

export async function saveConfig(c: RepoConfig | null) {
  const prev = config.value;
  // 从“仅本机”首次连接时保留本地数据（会合并上传）；切换仓库或断开时清空本地
  const changedRepo = !!prev && (!c || prev.owner !== c.owner || prev.repo !== c.repo || prev.branch !== c.branch);
  if (c) localStorage.setItem(CFG_KEY, JSON.stringify(c));
  else localStorage.removeItem(CFG_KEY);
  if (changedRepo) await resetLocal();
  config.value = c;
  if (c) void sync();
}

/* ---------------- 状态信号 ---------------- */

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error' | 'unconfigured';
export const syncState = signal<{ status: SyncStatus; message?: string; lastSync?: number; pending: number }>({
  status: config.value ? 'idle' : 'unconfigured',
  pending: 0,
});
/** 文件内容变化时递增，组件读取它即可自动刷新 */
export const filesVersion = signal(0);
export const ready = signal(false);

/* ---------------- IndexedDB ---------------- */

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open('xiaoji', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('files', { keyPath: 'path' });
        req.result.createObjectStore('meta');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req ? req.result : (undefined as T));
    t.onerror = () => reject(t.error);
  });
}

const idbPut = (rec: FileRec) => tx('files', 'readwrite', (s) => s.put(rec));
const idbDel = (path: string) => tx('files', 'readwrite', (s) => s.delete(path));
const metaGet = <T,>(k: string) => tx<T>('meta', 'readonly', (s) => s.get(k));
const metaSet = (k: string, v: unknown) => tx('meta', 'readwrite', (s) => s.put(v, k));

/* ---------------- 内存索引 ---------------- */

const files = new Map<string, FileRec>();

export async function initStore() {
  try {
    const all = await tx<FileRec[]>('files', 'readonly', (s) => s.getAll());
    for (const r of all) files.set(r.path, r);
  } catch (e) {
    console.warn('IndexedDB 不可用，数据只保存在内存里', e);
  }
  if (!config.value && files.size === 0) {
    // 仅本机模式的首次启动：放入“关于我”等模板
    for (const [path, content] of Object.entries(TEMPLATE_FILES)) writeFile(path, content);
  }
  ready.value = true;
  updatePending();
  filesVersion.value++;
  if (config.value) void sync();
  setupAutoSync();
}

async function resetLocal() {
  files.clear();
  try {
    await tx('files', 'readwrite', (s) => s.clear());
    await tx('meta', 'readwrite', (s) => s.clear());
  } catch {
    /* ignore */
  }
  filesVersion.value++;
  updatePending();
}

export function readFile(path: string): string | undefined {
  const r = files.get(path);
  return r && !r.deleted ? r.content : undefined;
}

export function listFiles(prefix: string): string[] {
  const out: string[] = [];
  for (const r of files.values()) if (!r.deleted && r.path.startsWith(prefix)) out.push(r.path);
  return out.sort();
}

export function hasPendingChanges(): boolean {
  for (const r of files.values()) if (r.dirty) return true;
  return false;
}

const persistTimers = new Map<string, number>();

export function writeFile(path: string, content: string) {
  const prev = files.get(path);
  if (prev && !prev.deleted && prev.content === content) return;
  const rec: FileRec = {
    path,
    content,
    base: prev?.base ?? null,
    baseSha: prev?.baseSha ?? null,
    dirty: true,
    deleted: false,
    updatedAt: Date.now(),
  };
  if (rec.base !== null && rec.base === content) rec.dirty = false;
  files.set(path, rec);
  filesVersion.value++;
  updatePending();
  clearTimeout(persistTimers.get(path));
  persistTimers.set(path, window.setTimeout(() => void idbPut(files.get(path)!).catch(() => {}), 250));
  scheduleSync();
}

export function deleteFile(path: string) {
  const prev = files.get(path);
  if (!prev) return;
  if (prev.baseSha === null) {
    files.delete(path);
    void idbDel(path).catch(() => {});
  } else {
    const rec = { ...prev, deleted: true, dirty: true, updatedAt: Date.now() };
    files.set(path, rec);
    void idbPut(rec).catch(() => {});
  }
  filesVersion.value++;
  updatePending();
  scheduleSync();
}

function updatePending() {
  let n = 0;
  for (const r of files.values()) if (r.dirty) n++;
  syncState.value = { ...syncState.value, pending: n };
}

/* ---------------- 同步 ---------------- */

const templates = import.meta.glob('../../templates/data/**/*.md', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>;
export const TEMPLATE_FILES: Record<string, string> = Object.fromEntries(
  Object.entries(templates).map(([k, v]) => [k.replace(/^.*templates\/data\//, ''), v]),
);

let syncTimer = 0;
let syncing: Promise<void> | null = null;
let again = false;

export function scheduleSync(delay = 4000) {
  clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => void sync(), delay);
}

export function sync(): Promise<void> {
  if (syncing) {
    again = true;
    return syncing;
  }
  syncing = (async () => {
    try {
      do {
        again = false;
        await syncOnce();
      } while (again);
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

async function syncOnce(attempt = 0): Promise<void> {
  const cfg = config.value;
  if (!cfg) {
    syncState.value = { ...syncState.value, status: 'unconfigured' };
    return;
  }
  if (!navigator.onLine) {
    syncState.value = { ...syncState.value, status: 'offline', message: '离线中，联网后自动同步' };
    return;
  }
  syncState.value = { ...syncState.value, status: 'syncing', message: undefined };
  try {
    let head;
    try {
      head = await getHead(cfg);
    } catch (e) {
      if (!(e instanceof EmptyRepoError)) throw e;
      await putFile(cfg, 'AI_README.md', TEMPLATE_FILES['AI_README.md'] ?? '# 小记\n', '初始化小记数据仓库');
      head = await getHead(cfg);
    }
    const remote = await getTree(cfg, head.tree);
    let changed = false;

    // 1) 拉取远端变化
    const toFetch: [string, string][] = [];
    for (const [path, sha] of remote) {
      const local = files.get(path);
      if (!local || local.baseSha !== sha) toFetch.push([path, sha]);
    }
    await pool(toFetch, 6, async ([path, sha]) => {
      const content = await getBlob(cfg, sha);
      const local = files.get(path);
      let rec: FileRec;
      if (!local || !local.dirty) {
        rec = { path, content, base: content, baseSha: sha, dirty: false, deleted: false, updatedAt: Date.now() };
      } else if (local.deleted) {
        // 本地删了、远端改了：保留远端（不丢数据）
        rec = { path, content, base: content, baseSha: sha, dirty: false, deleted: false, updatedAt: Date.now() };
      } else {
        const merged = merge(path, local.base ?? '', local.content, content);
        rec = { ...local, content: merged, base: content, baseSha: sha, dirty: merged !== content };
      }
      files.set(path, rec);
      await idbPut(rec);
      changed = true;
    });
    // 远端已删除、本地未修改 → 本地也删除
    for (const rec of [...files.values()]) {
      if (rec.baseSha && !remote.has(rec.path)) {
        if (!rec.dirty || rec.deleted) {
          files.delete(rec.path);
          await idbDel(rec.path);
          changed = true;
        } else {
          rec.baseSha = null;
          rec.base = null;
        }
      }
    }
    if (changed) filesVersion.value++;

    // 首次连接：补齐模板文件
    const initKey = `init:${cfg.owner}/${cfg.repo}`;
    if (!(await metaGet<boolean>(initKey))) {
      for (const [path, content] of Object.entries(TEMPLATE_FILES)) if (!files.has(path)) writeFile(path, content);
      await metaSet(initKey, true);
    }

    // 2) 推送本地修改
    const dirty = [...files.values()].filter((r) => r.dirty);
    if (dirty.length) {
      const snapshot = dirty.map((r) => ({ path: r.path, content: r.deleted ? null : r.content }));
      const ok = await commitChanges(cfg, head, snapshot as Change[], commitMessage(snapshot));
      if (!ok) {
        if (attempt < 3) return syncOnce(attempt + 1);
        throw new Error('远端在同步过程中被修改，稍后会自动重试');
      }
      for (const s of snapshot) {
        const cur = files.get(s.path);
        if (!cur) continue;
        if (s.content === null) {
          if (cur.deleted) {
            files.delete(s.path);
            await idbDel(s.path);
          }
          continue;
        }
        const sha = await gitBlobSha(s.content);
        const next = { ...cur, base: s.content, baseSha: sha, dirty: cur.content !== s.content };
        files.set(s.path, next);
        await idbPut(next);
      }
    }
    updatePending();
    syncState.value = { status: 'idle', lastSync: Date.now(), pending: syncState.value.pending };
  } catch (e) {
    console.error(e);
    updatePending();
    const offline = !navigator.onLine || e instanceof TypeError; // fetch 网络错误是 TypeError
    syncState.value = {
      ...syncState.value,
      status: offline ? 'offline' : 'error',
      message: offline ? '网络不通，稍后自动重试' : (e as Error).message,
    };
  }
}

function commitMessage(changes: { path: string; content: string | null }[]): string {
  const names = changes.map((c) => c.path.split('/').pop()!.replace(/\.md$/, ''));
  const head = names.slice(0, 3).join('、') + (names.length > 3 ? ` 等 ${names.length} 个文件` : '');
  return `小记：更新 ${head}`;
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }),
  );
}

function setupAutoSync() {
  window.addEventListener('online', () => void sync());
  window.addEventListener('offline', () => (syncState.value = { ...syncState.value, status: 'offline', message: '离线中，联网后自动同步' }));
  document.addEventListener('visibilitychange', () => {
    // 切到后台时立即推送；回到前台时拉取另一台设备的修改
    if (config.value) void sync();
  });
  window.setInterval(() => {
    if (document.visibilityState === 'visible' && config.value) void sync();
  }, 90_000);
}

/* ---------------- 导出 ---------------- */

export function allFiles(): { path: string; content: string }[] {
  return [...files.values()].filter((r) => !r.deleted).map((r) => ({ path: r.path, content: r.content }));
}
