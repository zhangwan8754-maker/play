# play

这个仓库里有两个项目：

- **双语视频字幕 Chrome 扩展**（下文）
- **[小记](journal-app/)**：日记 / 笔记 / 待办 / 复盘的网页应用，数据存在自己的 GitHub 私有仓库，手机电脑互通，Claude 可读取。见 [`journal-app/README.md`](journal-app/README.md)。

---

# 双语视频字幕（英 → 中）

一个 Chrome 扩展。给**只有英文语音、没有字幕**的网页视频，实时生成**中英双语悬浮字幕**。
内置了 Objective Personality 课程的术语表，专门解决 Ni / Se / Savior / Demon / Single Decider
这类行话被听错、翻乱的问题。

工作方式：

```
抓取当前标签页的声音  →  按停顿切句  →  语音识别成英文  →  翻译成中文  →  字幕浮在页面上
                                                                    ↘  可导出 SRT / 双语文本
```

不依赖视频网站提供字幕，也不需要下载视频 —— 只要浏览器里在出声就能用，Vimeo、Wistia、
自建播放器、会员课程都一样。

---

## 安装

1. 下载这个仓库到本地（`git clone` 或直接下载 zip 解压）。
2. Chrome 打开 `chrome://extensions/`。
3. 右上角打开「**开发者模式**」。
4. 点「**加载已解压的扩展程序**」，选中这个文件夹（含 `manifest.json` 的那一层）。
5. 建议点一下扩展栏的图钉，把它固定在工具栏上。

需要 Chrome 116 或更新的版本。Edge 等基于 Chromium 的浏览器同理。

---

## 配置（第一次必须做）

点扩展图标 → 「设置」。**至少要填语音识别的 API Key**，翻译可以选免费的端侧方案。

### 1. 语音识别（必填）

推荐 **Groq**：免费额度大、速度快，一节课基本不花钱。

- 到 <https://console.groq.com/keys> 注册并新建一个 Key（`gsk_` 开头）
- 设置页 → 服务选 **Groq**，把 Key 粘进去即可（地址和模型会自动填好）
- 语音语言填 `en`

也可以用 OpenAI，或任何暴露了 OpenAI 兼容 `/audio/transcriptions` 接口的服务
（比如本机跑的 faster-whisper / whisper.cpp），选「自定义」填地址就行。

### 2. 翻译（四选一）

| 方式 | 需要 Key | 质量 | 说明 |
|---|---|---|---|
| **Claude**（默认） | 要 | 最好 | 会严格遵守术语表，长句和口语处理得最自然。Key 在 <https://console.anthropic.com/> 申请 |
| **DeepSeek / OpenAI 兼容** | 要 | 好 | 性价比最高。面板里有 DeepSeek / OpenAI / 硅基流动 快捷预设，选完只需粘 Key |
| DeepL | 要 | 好 | 但**不认术语表**，OP 行话会被直译 |
| Chrome 内置端侧翻译 | 不要 | 一般 | 完全免费、不联网、Chrome 138+。同样不认术语表 |

想先零成本试试，就选 Chrome 内置；想省钱又要质量选 DeepSeek；要最好的术语一致性选 Claude。

> 注意：**语音识别和翻译是两件事**。DeepSeek 只提供文本模型，没有语音转写接口，
> 所以即使翻译用 DeepSeek，「1. 语音识别」那一栏还是得填 Groq（免费）或别的 whisper 服务。

---

## 使用

1. 打开课程页面，让视频开始播放（有声音）。
2. 点扩展图标 → 「**开始识别当前标签页**」。
3. 字幕会浮在页面上。鼠标移上去会出现工具条：
   - `⋮⋮` 拖动字幕位置
   - `双语 / 中文 / 英文` 切换显示
   - `A− / A+` 调字号
   - `×` 临时隐藏（不会停止识别）
4. 全屏播放时字幕会自动跟进全屏画面。
5. 看完点「停止」，然后可以「导出 SRT」或「导出双语文本」存下逐字稿。

导出的 SRT 时间轴会自动对齐到**开始识别时视频的播放进度**，所以从头开始识别的话，
SRT 可以直接配合原视频使用。

---

## 几个要知道的事

**字幕会滞后 2～6 秒。** 这是原理决定的：必须等一句话讲完（检测到停顿）才能送去识别，
再等识别和翻译返回。想缩短延迟，可以在设置里把「单句最长」调到 6～8 秒，代价是句子会切得更碎。
建议的用法是：**边听边看字幕理解大意，听不懂的地方往回拖进度条重听**。

**声音会正常播放。** 采集期间扩展会把音频接回扬声器，页面不会变哑。

**费用。** Groq 的 Whisper 免费额度对个人看课基本够用。翻译按句调用，一小时课程大约
400～700 句；用 Claude 的话是很小的一笔输入输出 token 消耗，可以在设置里换成 Chrome 内置翻译来完全免费。

**隐私。** 所有 API Key 只存在你本机浏览器的 `chrome.storage.local` 里，扩展不会把它们
发到除你自己填的接口以外的任何地方。音频片段会发给你配置的识别服务，文本会发给你配置的
翻译服务 —— 如果这一点不能接受，就把识别服务换成本机跑的 whisper，翻译换成 Chrome 内置端侧模型，
这样全程不出本机。

**识别不准怎么办。** 先确认视频音量够大；然后到设置 → 「灵敏度」调大一点。
课程里反复出现但总被听错的专有名词，加到设置 → 「术语表」里，格式 `English = 中文`，
它会同时喂给语音识别和翻译。

---

## 内置的 OP 术语表

已经收录了课程里的常见行话，包括：

- 八个功能 `Ni / Ne / Si / Se / Ti / Te / Fi / Fe`
- 分组 `Observer / Decider`、`Oi / Oe / Di / De`、`Sensory`
- 结构 `Savior / Demon`、`Four Sides of the Mind`、`Self / Tribe`
- 硬币与动物 `Single Decider / Double Observer`、`Sleep / Play / Blast / Consume`、`Energy / Info`
- `Masculine / Feminine`、`MF / FM`、`Responsible`、`Gather / Organize`
- 以及 `typing / mistype / coin / flip / Dave / Shan` 等

这些词既用来给 Whisper 当提示（避免 "Demon Fe" 被听成 "Damon Fee"），
也用来约束翻译，保证同一个概念每次翻出来都一样。

---

## 常见问题

**点开始后提示「需要先点一下扩展图标授权当前标签页」**
先点一次扩展图标再点开始；如果还不行，刷新页面重来。

**提示「这个标签页已经在被采集了」**
同一个标签页只能被采集一次。先点停止，或关掉别的正在录制/共享这个标签页的工具。

**在 `chrome://` 开头的页面上不能用**
浏览器不允许扩展在内部页面上工作，切到普通网页即可。

**字幕不见了**
可能是点了 `×` 隐藏，或者播放器重建了页面结构。停止再开始一次就会回来。

**iframe 里的播放器全屏后字幕跟丢了**
扩展会跟随全屏元素所在的 frame 渲染。如果个别站点仍有问题，退出全屏看字幕即可。

---

## 项目结构

```
manifest.json
src/
  background/service-worker.js   启停控制、消息路由、逐字稿、决定哪个 frame 画字幕
  offscreen/
    offscreen.js                 采集主流程：tabCapture → 断句 → 识别 → 翻译
    pcm-worklet.js               音频线程上收 PCM
    segmenter.js                 重采样到 16k + VAD 断句
    asr.js                       OpenAI 兼容的语音识别客户端
    translate.js                 Claude / OpenAI / DeepL / Chrome 端侧 四种翻译后端
  content/overlay.js             页面上的字幕层（Shadow DOM，可拖动，支持全屏）
  popup/                         工具栏弹窗：启停、显示模式、字号、导出
  options/                       设置页：Key、断句参数、外观、术语表、导出
  common/                        设置存取、术语表、WAV 编码、SRT 导出
```
