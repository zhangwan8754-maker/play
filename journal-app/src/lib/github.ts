// GitHub REST API 的最小封装。使用 Git Data API，一次同步只产生一个 commit。

export interface RepoConfig {
  token: string;
  owner: string;
  repo: string;
  branch: string;
}

export class GitHubError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export class EmptyRepoError extends Error {}

const API = 'https://api.github.com';

async function gh<T>(cfg: RepoConfig, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cfg.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      msg = (await res.json()).message ?? msg;
    } catch {
      /* ignore */
    }
    if (res.status === 409 && /empty/i.test(msg)) throw new EmptyRepoError(msg);
    throw new GitHubError(res.status, humanize(res.status, msg));
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

function humanize(status: number, msg: string): string {
  if (status === 401) return 'Token 无效或已过期，请到「我 → 设置」重新填写';
  if (status === 403) return `没有权限（${msg}）。请确认 Token 对该仓库有 Contents 读写权限`;
  if (status === 404) return '找不到仓库或分支。请检查仓库名，并确认 Token 授权了这个仓库';
  return `GitHub ${status}：${msg}`;
}

const r = (cfg: RepoConfig) => `/repos/${cfg.owner}/${cfg.repo}`;

export async function getLogin(token: string): Promise<string> {
  const u = await gh<{ login: string }>({ token, owner: '', repo: '', branch: '' }, '/user');
  return u.login;
}

export async function getRepoInfo(cfg: RepoConfig): Promise<{ private: boolean; default_branch: string }> {
  return gh(cfg, r(cfg));
}

export async function getHead(cfg: RepoConfig): Promise<{ commit: string; tree: string }> {
  try {
    const ref = await gh<{ object: { sha: string } }>(cfg, `${r(cfg)}/git/ref/heads/${cfg.branch}`);
    const commit = await gh<{ tree: { sha: string } }>(cfg, `${r(cfg)}/git/commits/${ref.object.sha}`);
    return { commit: ref.object.sha, tree: commit.tree.sha };
  } catch (e) {
    // 空仓库：ref 不存在（404）或 409
    if (e instanceof GitHubError && e.status === 404) {
      const info = await getRepoInfo(cfg); // 仓库本身不存在会在这里抛错
      const branches = await gh<unknown[]>(cfg, `${r(cfg)}/branches?per_page=1`);
      if (branches.length === 0) throw new EmptyRepoError('empty');
      throw new GitHubError(404, `分支 ${cfg.branch} 不存在（默认分支是 ${info.default_branch}）`);
    }
    throw e;
  }
}

export async function getTree(cfg: RepoConfig, treeSha: string): Promise<Map<string, string>> {
  const t = await gh<{ tree: { path: string; type: string; sha: string }[]; truncated: boolean }>(
    cfg,
    `${r(cfg)}/git/trees/${treeSha}?recursive=1`,
  );
  const map = new Map<string, string>();
  for (const e of t.tree) if (e.type === 'blob' && e.path.endsWith('.md')) map.set(e.path, e.sha);
  return map;
}

export async function getBlob(cfg: RepoConfig, sha: string): Promise<string> {
  const b = await gh<{ content: string; encoding: string }>(cfg, `${r(cfg)}/git/blobs/${sha}`);
  return b64decode(b.content);
}

/** 在空仓库里创建第一个文件（Git Data API 不能用于空仓库） */
export async function putFile(cfg: RepoConfig, path: string, content: string, message: string): Promise<void> {
  await gh(cfg, `${r(cfg)}/contents/${encodeURI(path)}`, {
    method: 'PUT',
    body: JSON.stringify({ message, content: b64encode(content), branch: cfg.branch }),
  });
}

export interface Change {
  path: string;
  content: string | null; // null = 删除
}

/** 把一批修改做成一个 commit。返回 false 表示远端已前进（需要重新拉取后再试） */
export async function commitChanges(
  cfg: RepoConfig,
  head: { commit: string; tree: string },
  changes: Change[],
  message: string,
): Promise<boolean> {
  const tree = await gh<{ sha: string }>(cfg, `${r(cfg)}/git/trees`, {
    method: 'POST',
    body: JSON.stringify({
      base_tree: head.tree,
      tree: changes.map((c) =>
        c.content === null
          ? { path: c.path, mode: '100644', type: 'blob', sha: null }
          : { path: c.path, mode: '100644', type: 'blob', content: c.content },
      ),
    }),
  });
  const commit = await gh<{ sha: string }>(cfg, `${r(cfg)}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({ message, tree: tree.sha, parents: [head.commit] }),
  });
  try {
    await gh(cfg, `${r(cfg)}/git/refs/heads/${cfg.branch}`, {
      method: 'PATCH',
      body: JSON.stringify({ sha: commit.sha, force: false }),
    });
    return true;
  } catch (e) {
    if (e instanceof GitHubError && e.status === 422) return false;
    throw e;
  }
}

/* ---------- 编码工具 ---------- */

export function b64encode(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function b64decode(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** 计算 git blob 的 sha1，用来在本地判断文件是否与远端一致 */
export async function gitBlobSha(content: string): Promise<string> {
  const body = new TextEncoder().encode(content);
  const header = new TextEncoder().encode(`blob ${body.length}\0`);
  const buf = new Uint8Array(header.length + body.length);
  buf.set(header);
  buf.set(body, header.length);
  const hash = await crypto.subtle.digest('SHA-1', buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
