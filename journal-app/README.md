# 小记 · 日记 / 笔记 / 待办 / 复盘

一个只属于你的记录应用：手机、电脑都能写，数据存在**你自己的 GitHub 私有仓库**里（纯 Markdown 文件），
电脑上的 Claude 可以直接读取它，帮你客观复盘。

```
 安卓手机（添加到主屏幕）─┐                          ┌─ 电脑网页版 Claude（读取仓库）
                          ├─▶ 私有仓库 life-log ◀──┤
 Windows 浏览器 ──────────┘    （Markdown 文件）     └─ DeepSeek / WorkBuddy（「复制给 AI」）
```

- **离线可用**：没网照常写，联网后自动同步。
- **两台设备同时改也不怕**：按天分文件，同一文件的修改会自动合并（闪念、待办逐条合并）。
- **数据永远是你的**：Markdown 文件，任何编辑器都能打开，不依赖这个应用。
- **手机端不连接任何 AI**。

## 记什么（每天 1–3 分钟）

| 页面 | 内容 |
|---|---|
| 今天 | 心情 / 精力打分、睡眠时长、闪念速记（自动带时间）、三问（做成了什么 / 卡在哪 / 明天最重要的事）、今天要做的待办 |
| 待办 | 一句话添加，自动识别「明天」「周五」「11/20」「#标签」；自动记下创建和完成日期 |
| 笔记 | Markdown 笔记，支持搜索、`#标签` |
| 复盘 | 心情 / 精力趋势、睡眠、心情日历、自动发现的规律、周复盘草稿、一键复制给 AI |
| 我 | 「关于我」长期页面（目标、价值观、习惯……）、同步设置、导出 |

## 部署（一次性，约 10 分钟）

### 1. 新建数据仓库
GitHub 上新建一个 **Private** 仓库，名字建议 `life-log`，什么都不用勾选。
应用第一次连接时会自动写入目录结构和给 AI 看的说明（`AI_README.md`、`CLAUDE.md`）。

### 2. 部署网页（Cloudflare Pages，免费）
1. 注册 / 登录 <https://dash.cloudflare.com> → 左侧 **Workers & Pages** → **Create** → **Pages** → **Connect to Git**。
2. 选择 `play` 这个仓库，分支选你要发布的分支（合并后选 `main`）。
3. 构建设置：
   - Framework preset：`None`
   - Root directory（根目录）：`journal-app`
   - Build command：`npm run build`
   - Build output directory：`dist`
4. 保存并部署，得到一个 `https://xxx.pages.dev` 网址。以后每次推送代码都会自动重新部署。

> 也可以部署到 Vercel / Netlify / GitHub Pages，应用是纯静态网页，用相对路径打包，放在任何子路径下都能用。

### 3. 生成 Token
打开 <https://github.com/settings/personal-access-tokens/new>：
- Repository access → **Only select repositories** → 选 `life-log`
- Permissions → Repository permissions → **Contents: Read and write**
- 生成后复制（`github_pat_` 开头）

Token 只授权了这一个仓库。只保存在你设备的浏览器里，应用只把它发给 `api.github.com`。

### 4. 手机和电脑上各打开一次
- 打开部署好的网址 → 「我」→「连接 GitHub」→ 粘贴 Token，仓库填 `你的用户名/life-log` → 连接。
- 安卓 Chrome：菜单 →「添加到主屏幕」，之后就像 App 一样打开。
- 电脑 Chrome / Edge：地址栏右侧的「安装」图标，可以装成桌面应用。

## 让 Claude 读取

- **claude.ai 项目**：新建 Project → 知识库添加 GitHub 仓库 `life-log` → 提问「先读 AI_README.md，帮我复盘上周」。
- **Claude Code 网页版**：选择 `life-log` 仓库开会话，会自动读取 `CLAUDE.md`。
- **其他 AI**：「复盘」页 →「复制最近 N 天的记录给 AI」，粘贴即可。

## 数据格式

见 [`templates/data/AI_README.md`](templates/data/AI_README.md)（也就是写进你数据仓库的那份说明）。

## 开发

```bash
npm install
npm run dev        # 本地开发
npm test           # 单元测试（日期解析、Markdown 格式、合并逻辑）
npm run build && node tests/e2e.mjs   # 端到端测试：模拟两台设备 + 内存版 GitHub
```

代码结构：

```
src/lib/github.ts    GitHub Git Data API（一次同步 = 一个 commit）
src/lib/store.ts     本地优先存储（IndexedDB）+ 双向同步 + 冲突处理
src/lib/merge.ts     三方合并（日记按字段/小节，待办按条目）
src/lib/markdown.ts  日记 / 待办 / 笔记的 Markdown 格式
src/lib/stats.ts     复盘统计、周复盘草稿、导出给 AI
src/views/           今天 / 待办 / 笔记 / 复盘 / 我
templates/data/      新数据仓库的初始文件
```
