// 端到端测试：两个独立浏览器上下文（模拟手机和电脑）+ 内存版 GitHub API。
// 用法：npm run build && node tests/e2e.mjs [截图目录]
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright'); // 使用全局安装的 Playwright
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';

const SHOTS = process.argv[2];
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PORT = 4179;
const URL = `http://localhost:${PORT}/`;

/* ---------- 内存版 GitHub ---------- */
const blobSha = (s) => {
  const b = Buffer.from(s, 'utf8');
  return createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])).digest('hex');
};
const rand = () => createHash('sha1').update(Math.random() + '').digest('hex');
const repo = { head: null, commits: new Map(), trees: new Map(), blobs: new Map(), log: [] };
const snapshot = () => (repo.head ? repo.trees.get(repo.commits.get(repo.head).tree) : new Map());
function makeTree(map) {
  const sha = rand();
  repo.trees.set(sha, map);
  for (const c of map.values()) repo.blobs.set(blobSha(c), c);
  return sha;
}
async function handle(route) {
  const req = route.request();
  const u = new globalThis.URL(req.url());
  const p = u.pathname;
  const m = req.method();
  const body = req.postData() ? JSON.parse(req.postData()) : null;
  const json = (status, data) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  if (p === '/user') return json(200, { login: 'me' });
  if (p === '/repos/me/life-log') return json(200, { private: true, default_branch: 'main' });
  if (p === '/repos/me/life-log/branches') return json(200, repo.head ? [{ name: 'main' }] : []);
  if (p === '/repos/me/life-log/git/ref/heads/main') return repo.head ? json(200, { object: { sha: repo.head } }) : json(404, { message: 'Not Found' });
  let mm;
  if ((mm = p.match(/^\/repos\/me\/life-log\/contents\/(.+)$/)) && m === 'PUT') {
    const map = new Map(snapshot());
    map.set(decodeURI(mm[1]), Buffer.from(body.content, 'base64').toString('utf8'));
    const c = rand();
    repo.commits.set(c, { tree: makeTree(map), parents: repo.head ? [repo.head] : [] });
    repo.head = c;
    repo.log.push(body.message);
    return json(201, {});
  }
  if ((mm = p.match(/^\/repos\/me\/life-log\/git\/commits\/(\w+)$/))) return json(200, { tree: { sha: repo.commits.get(mm[1]).tree } });
  if ((mm = p.match(/^\/repos\/me\/life-log\/git\/trees\/(\w+)$/))) {
    const t = repo.trees.get(mm[1]);
    return json(200, { truncated: false, tree: [...t].map(([path, c]) => ({ path, type: 'blob', sha: blobSha(c) })) });
  }
  if ((mm = p.match(/^\/repos\/me\/life-log\/git\/blobs\/(\w+)$/)))
    return json(200, { encoding: 'base64', content: Buffer.from(repo.blobs.get(mm[1]), 'utf8').toString('base64') });
  if (p === '/repos/me/life-log/git/trees' && m === 'POST') {
    const map = new Map(repo.trees.get(body.base_tree));
    for (const e of body.tree) e.sha === null ? map.delete(e.path) : map.set(e.path, e.content);
    return json(201, { sha: makeTree(map) });
  }
  if (p === '/repos/me/life-log/git/commits' && m === 'POST') {
    const c = rand();
    repo.commits.set(c, { tree: body.tree, parents: body.parents });
    repo.log.push(body.message);
    return json(201, { sha: c });
  }
  if (p === '/repos/me/life-log/git/refs/heads/main' && m === 'PATCH') {
    const c = repo.commits.get(body.sha);
    if (c.parents[0] !== repo.head) return json(422, { message: 'Update is not a fast forward' });
    repo.head = body.sha;
    return json(200, {});
  }
  return json(404, { message: `mock: ${m} ${p}` });
}

/* ---------- 测试 ---------- */
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1500));
const browser = await chromium.launch();
const today = (() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();
const journal = `journal/${today.slice(0, 4)}/${today}.md`;

async function device(name, colorScheme = 'light') {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], colorScheme, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.route('https://api.github.com/**', handle);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error(`[${name}] pageerror`, e));
  await page.goto(URL);
  return { ctx, page };
}
async function connect(page) {
  await page.goto(URL + '#/settings');
  await page.fill('input[type=password]', 'github_pat_test');
  await page.fill('input[placeholder="你的用户名/life-log"]', 'me/life-log');
  await page.click('button:has-text("连接")');
  await page.waitForSelector('text=连接成功', { timeout: 10000 });
}
const waitSynced = (page) => page.waitForSelector('.sync:has-text("已同步")', { timeout: 15000 });
const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });

try {
  // 手机：先离线写一点，再连接
  const A = await device('手机');
  await A.page.click('button[aria-label="不错"]');
  await connect(A.page);
  assert.ok(snapshot().has('AI_README.md'), '仓库已初始化');
  assert.ok(snapshot().has('about-me/goals.md'), '模板已上传');
  await waitSynced(A.page);
  assert.match(snapshot().get(journal), /mood: 4/, '连接前的本地记录已上传');

  // 写记录
  await A.page.goto(URL + '#/today');
  await A.page.click('.energy button:nth-child(3)');
  await A.page.fill('input[placeholder="一句话就够…"]', '散步时想到新点子');
  await A.page.keyboard.press('Enter');
  await A.page.fill('.q:nth-of-type(1) textarea', '把方案初稿写完了');
  await A.page.locator('.q:nth-of-type(1) textarea').blur();
  await A.page.fill('input[placeholder="加一件今天要做的事"]', '回复邮件 #工作');
  await A.page.keyboard.press('Enter');
  await A.page.goto(URL + '#/tasks');
  await A.page.fill('input[placeholder^="例："]', '周五 交报告 #工作');
  await A.page.keyboard.press('Enter');
  await A.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await A.page.waitForFunction(() => document.querySelector('.sync')?.textContent?.includes('已同步'), null, { timeout: 15000 });
  const j = snapshot().get(journal);
  assert.match(j, /energy: 3/);
  assert.match(j, /## 做成了什么\n\n把方案初稿写完了/);
  assert.match(j, /- \d\d:\d\d 散步时想到新点子/);
  const tasks = snapshot().get('tasks/tasks.md');
  assert.match(tasks, /- \[ \] 回复邮件 #工作 @due\(\d{4}-\d\d-\d\d\)/);
  assert.match(tasks, /- \[ \] 交报告 #工作 @due/);
  console.log('✓ 手机写入并同步');

  // 电脑：连接后能看到手机的内容
  const B = await device('电脑', 'dark');
  await connect(B.page);
  await B.page.goto(URL + '#/today');
  await B.page.waitForSelector('text=散步时想到新点子');
  assert.equal(await B.page.locator('.scale button.on').first().getAttribute('aria-label'), '不错');
  console.log('✓ 电脑拉取到手机的记录');

  // 冲突：电脑离线写闪念，同时手机也写，电脑恢复联网后合并
  await B.ctx.setOffline(true);
  await B.page.fill('input[placeholder="一句话就够…"]', '电脑离线时写的');
  await B.page.keyboard.press('Enter');
  await A.page.goto(URL + '#/today');
  await A.page.fill('input[placeholder="一句话就够…"]', '手机同时写的');
  await A.page.keyboard.press('Enter');
  await A.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await A.page.waitForFunction(() => document.querySelector('.sync')?.textContent?.includes('已同步'), null, { timeout: 15000 });
  await B.ctx.setOffline(false);
  await B.page.evaluate(() => window.dispatchEvent(new Event('online')));
  await B.page.waitForFunction(() => document.querySelector('.sync')?.textContent?.includes('已同步'), null, { timeout: 15000 });
  const merged = snapshot().get(journal);
  assert.match(merged, /电脑离线时写的/);
  assert.match(merged, /手机同时写的/);
  assert.match(merged, /散步时想到新点子/);
  console.log('✓ 离线 + 并发修改自动合并');

  // 截图
  if (SHOTS) {
    await A.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await A.page.waitForSelector('text=电脑离线时写的', { timeout: 15000 });
    await A.page.goto(URL + '#/notes');
    await A.page.click('button:has-text("新建")');
    await A.page.fill('.title-input', '读书笔记：深度工作');
    await A.page.fill('textarea', '## 要点\n\n- 每天固定 2 小时不被打扰的时间\n- 关掉通知 #方法论');
    await A.page.click('button[aria-label="预览"]');
    await shot(A.page, '3-note');
    await A.page.goto(URL + '#/today');
    await A.page.waitForTimeout(300);
    await shot(A.page, '1-today');
    await A.page.goto(URL + '#/tasks');
    await shot(A.page, '2-tasks');
    await A.page.goto(URL + '#/review');
    await shot(A.page, '4-review');
    await A.page.goto(URL + '#/me');
    await shot(A.page, '5-me');
    await B.page.goto(URL + '#/today');
    await B.page.waitForTimeout(300);
    await shot(B.page, '6-today-dark');
  }
  console.log(`✓ 共 ${repo.log.length} 次提交：`, repo.log.slice(-4));
  console.log('全部通过');
} finally {
  await browser.close();
  server.kill();
}
