import { useState } from 'preact/hooks';
import { filesVersion, config, saveConfig, syncState, sync, allFiles, hasPendingChanges, TEMPLATE_FILES } from '../lib/store';
import { ABOUT_PAGES, readFile } from '../lib/data';
import { getLogin, getRepoInfo } from '../lib/github';
import { TopBar, toast } from '../components/ui';
import { IconDownload, IconLeft, IconRight, IconSync } from '../components/icons';
import { back, navigate } from '../router';
import { today } from '../lib/dates';

export function Me() {
  filesVersion.value;
  const cfg = config.value;
  const st = syncState.value;
  return (
    <>
      <TopBar title="我" />
      <div class="page">
        {!cfg && (
          <div class="banner warn">
            <span>现在数据只存在这台设备上。连接 GitHub 私有仓库后，手机和电脑就能互通，Claude 也能读取。</span>
            <button class="btn small primary" onClick={() => navigate('#/settings')}>
              去连接
            </button>
          </div>
        )}
        <div class="section-label">关于我 · 写给未来的自己和 AI</div>
        <section class="card" style="padding:4px 14px">
          <div class="list">
            {ABOUT_PAGES.map((p) => {
              const filled = isFilled(p.path);
              return (
                <button class="list-item" onClick={() => navigate('#/page/' + p.path)}>
                  <span class="ico">{p.icon}</span>
                  <span>
                    <div class="t">
                      {p.title} {!filled && <span class="small muted">· 未填写</span>}
                    </div>
                    <div class="d">{p.hint}</div>
                  </span>
                  <span class="chev">
                    <IconRight />
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <div class="section-label">同步与数据</div>
        <section class="card">
          <div class="list">
            <button class="list-item" onClick={() => navigate('#/settings')}>
              <span class="ico">☁️</span>
              <span>
                <div class="t">{cfg ? `${cfg.owner}/${cfg.repo}` : '未连接 GitHub'}</div>
                <div class="d">
                  {cfg
                    ? st.status === 'error'
                      ? st.message
                      : st.lastSync
                        ? `上次同步 ${new Date(st.lastSync).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}${st.pending ? ` · ${st.pending} 项待同步` : ''}`
                        : '尚未同步'
                    : '点这里设置'}
                </div>
              </span>
              <span class="chev">
                <IconRight />
              </span>
            </button>
            {cfg && (
              <button class="list-item" onClick={() => void sync().then(() => toast(syncState.value.status === 'idle' ? '同步完成' : syncState.value.message ?? '同步未完成'))}>
                <span class="ico" style="color:var(--accent)">
                  <span style="width:20px;height:20px;display:inline-flex">
                    <IconSync />
                  </span>
                </span>
                <span class="t">立即同步</span>
              </button>
            )}
            <button class="list-item" onClick={() => navigate('#/claude')}>
              <span class="ico">🤖</span>
              <span>
                <div class="t">让 Claude 读取我的记录</div>
                <div class="d">在电脑网页版 Claude 里怎么用</div>
              </span>
              <span class="chev">
                <IconRight />
              </span>
            </button>
            <button class="list-item" onClick={exportAll}>
              <span class="ico">
                <span style="width:20px;height:20px;display:inline-flex">
                  <IconDownload />
                </span>
              </span>
              <span>
                <div class="t">导出全部</div>
                <div class="d">下载一个包含所有记录的 Markdown 文件</div>
              </span>
            </button>
          </div>
        </section>
        <p class="small muted" style="text-align:center">小记 · 数据只存在你的设备和你自己的 GitHub 仓库里</p>
      </div>
    </>
  );
}

function isFilled(path: string): boolean {
  const src = readFile(path);
  if (!src) return false;
  const strip = (s: string) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/[#\-\s:：/（）()、，。…]+/g, '');
  return strip(src) !== strip(TEMPLATE_FILES[path] ?? '');
}

function exportAll() {
  const files = allFiles().sort((a, b) => a.path.localeCompare(b.path));
  const text = files.map((f) => `<!-- ===== ${f.path} ===== -->\n\n${f.content}`).join('\n\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  a.download = `小记导出-${today()}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------------- 设置 / 连接 GitHub ---------------- */

export function Settings() {
  const cfg = config.value;
  const [token, setToken] = useState(cfg?.token ?? '');
  const [repo, setRepo] = useState(cfg ? `${cfg.owner}/${cfg.repo}` : '');
  const [branch, setBranch] = useState(cfg?.branch ?? 'main');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const fillOwner = async () => {
    if (!token.trim() || repo.includes('/')) return;
    try {
      const login = await getLogin(token.trim());
      setRepo(`${login}/${repo.trim() || 'life-log'}`);
    } catch {
      /* 留给“连接”按钮报错 */
    }
  };

  const connect = async () => {
    setMsg(null);
    let [owner, name] = repo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').split('/');
    if (!token.trim()) return setMsg({ ok: false, text: '请填写 Token' });
    setBusy(true);
    try {
      if (!name) {
        name = owner || 'life-log';
        owner = await getLogin(token.trim());
      }
      const next = { token: token.trim(), owner, repo: name, branch: branch.trim() || 'main' };
      const info = await getRepoInfo(next);
      if (!info.private && !confirm('⚠️ 这个仓库是「公开」的，任何人都能看到你的日记！\n强烈建议在 GitHub 上改成 Private。仍然继续吗？')) {
        setBusy(false);
        return;
      }
      const switching = cfg && (cfg.owner !== owner || cfg.repo !== name || cfg.branch !== next.branch);
      if (switching && hasPendingChanges() && !confirm('切换仓库会丢弃本机尚未同步的修改，继续吗？')) {
        setBusy(false);
        return;
      }
      await saveConfig(next);
      setRepo(`${owner}/${name}`);
      await sync();
      const st = syncState.value;
      setMsg(st.status === 'idle' ? { ok: true, text: '连接成功，已完成同步 ✓' } : { ok: false, text: st.message ?? '同步未完成' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message || '连接失败，请检查网络' });
    }
    setBusy(false);
  };

  return (
    <>
      <TopBar
        title="连接 GitHub"
        left={
          <button class="icon-btn" aria-label="返回" onClick={() => back('#/me')}>
            <IconLeft />
          </button>
        }
      />
      <div class="page">
        <section class="card">
          <h2 class="card-title">一次性设置（约 3 分钟）</h2>
          <ol class="steps">
            <li>
              <b>新建私有仓库</b>：打开{' '}
              <a href="https://github.com/new?name=life-log&visibility=private&description=%E5%B0%8F%E8%AE%B0%E6%95%B0%E6%8D%AE" target="_blank" rel="noreferrer">
                github.com/new
              </a>
              ，名字填 <code>life-log</code>，选 <b>Private</b>，直接创建（不用勾选任何初始化选项）。
            </li>
            <li>
              <b>生成 Token</b>：打开{' '}
              <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
                Fine-grained token 页面
              </a>
              ：
              <br />· Expiration 选一个较长的期限（或 No expiration）
              <br />· Repository access 选 <b>Only select repositories</b> → 选 <code>life-log</code>
              <br />· Permissions → Repository permissions → <b>Contents</b> 设为 <b>Read and write</b>
              <br />· 生成后复制（以 <code>github_pat_</code> 开头）
            </li>
            <li>
              <b>粘贴到下面</b>，点「连接」。手机和电脑各做一次这一步即可。
            </li>
          </ol>
        </section>

        <section class="card" style="display:flex;flex-direction:column;gap:14px">
          <div class="field">
            <label>Token</label>
            <input class="input" type="password" autoComplete="off" value={token} placeholder="github_pat_…" onInput={(e) => setToken((e.target as HTMLInputElement).value)} onBlur={fillOwner} />
            <span class="help">只保存在这台设备的浏览器里，不会发送到 GitHub 以外的任何地方。</span>
          </div>
          <div class="field">
            <label>仓库</label>
            <input class="input" value={repo} placeholder="你的用户名/life-log" onInput={(e) => setRepo((e.target as HTMLInputElement).value)} />
          </div>
          <details>
            <summary class="small muted">高级</summary>
            <div class="field" style="margin-top:8px">
              <label>分支</label>
              <input class="input" value={branch} onInput={(e) => setBranch((e.target as HTMLInputElement).value)} />
            </div>
          </details>
          {msg && <div class={`banner ${msg.ok ? '' : 'warn'}`}>{msg.text}</div>}
          <button class="btn primary block" disabled={busy} onClick={connect}>
            {busy ? '连接中…' : cfg ? '保存并同步' : '连接'}
          </button>
          {cfg && (
            <button
              class="btn ghost block danger"
              onClick={async () => {
                if (!confirm('断开后这台设备上的本地数据会被清除（GitHub 上的数据不受影响）。继续吗？')) return;
                if (hasPendingChanges() && !confirm('还有修改没同步到 GitHub，断开会丢失它们。确定吗？')) return;
                await saveConfig(null);
                setToken('');
                setRepo('');
                toast('已断开');
              }}
            >
              断开并清除本机数据
            </button>
          )}
        </section>
        <p class="small muted" style="padding:0 4px">
          安全提示：Token 只授权了 life-log 这一个仓库。手机丢失时，到 GitHub 的 Token 页面删除它即可。
        </p>
      </div>
    </>
  );
}

/* ---------------- 让 Claude 读取 ---------------- */

export function ClaudeGuide() {
  const cfg = config.value;
  const repo = cfg ? `${cfg.owner}/${cfg.repo}` : '你的用户名/life-log';
  const prompts = ['帮我复盘上周：做得好的、反复出现的问题、下周建议', '最近一个月我的心情和睡眠有什么规律？', '我一直拖着没做的事有哪些？为什么可能会拖？', '对照我的目标，最近的时间花得值吗？'];
  return (
    <>
      <TopBar
        title="让 Claude 读取"
        left={
          <button class="icon-btn" aria-label="返回" onClick={() => back('#/me')}>
            <IconLeft />
          </button>
        }
      />
      <div class="page">
        <section class="card">
          <h2 class="card-title">方式一：Claude 项目（推荐，最省事）</h2>
          <ol class="steps">
            <li>电脑打开 claude.ai → 左侧「Projects」→ 新建项目，比如叫「我的复盘」。</li>
            <li>
              项目知识库里点「+」→ <b>GitHub</b>，授权后选择仓库 <code>{repo}</code>（可以全选，也可只选 journal、about-me、reviews）。
            </li>
            <li>在项目说明里写一句：「先读 AI_README.md，再基于事实帮我复盘。」</li>
            <li>之后在这个项目里提问即可。新写的内容需要在知识库里点一下同步刷新。</li>
          </ol>
        </section>
        <section class="card">
          <h2 class="card-title">方式二：Claude Code 网页版</h2>
          <p class="small muted" style="margin:0">
            在 claude.ai/code 里选择仓库 <code>{repo}</code> 开一个会话。它会自动读取仓库里的 CLAUDE.md 和 AI_README.md，能直接查找、统计，甚至按约定帮你整理笔记。
          </p>
        </section>
        <section class="card">
          <h2 class="card-title">可以这样问</h2>
          <ul class="insights">
            {prompts.map((p) => (
              <li>{p}</li>
            ))}
          </ul>
        </section>
        <p class="small muted" style="padding:0 4px">
          隐私：只有你主动把仓库接入 Claude 时，内容才会被读取。手机端的小记不连接任何 AI。
        </p>
      </div>
    </>
  );
}
