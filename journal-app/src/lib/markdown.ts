// Markdown 数据格式：frontmatter、日记、待办、笔记的解析与序列化。
// 所有格式都刻意保持“人能直接读、AI 能直接读”。

export type FMValue = string | number | string[];
export type Frontmatter = Record<string, FMValue>;

/* ---------------- frontmatter ---------------- */

export function splitFrontmatter(src: string): { fm: Frontmatter; body: string } {
  const text = src.replace(/\r\n/g, '\n');
  if (!text.startsWith('---\n')) return { fm: {}, body: text };
  const end = text.indexOf('\n---', 4);
  if (end < 0) return { fm: {}, body: text };
  const raw = text.slice(4, end);
  let body = text.slice(end + 4);
  if (body.startsWith('\n')) body = body.slice(1);
  const fm: Frontmatter = {};
  for (const line of raw.split('\n')) {
    const m = line.match(/^([\w-]+):\s*(.*)$/);
    if (!m) continue;
    fm[m[1]] = parseScalar(m[2].trim());
  }
  return { fm, body };
}

function parseScalar(v: string): FMValue {
  if (v.startsWith('[') && v.endsWith(']')) {
    return v
      .slice(1, -1)
      .split(',')
      .map((s) => unquote(s.trim()))
      .filter(Boolean);
  }
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return unquote(v);
}

function unquote(s: string): string {
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) return s.slice(1, -1);
  return s;
}

function fmtScalar(v: FMValue): string {
  if (Array.isArray(v)) return `[${v.join(', ')}]`;
  if (typeof v === 'number') return String(v);
  return /[:#\[\]{},]|^\s|\s$/.test(v) ? JSON.stringify(v) : v;
}

export function joinFrontmatter(fm: Frontmatter, body: string): string {
  const keys = Object.keys(fm).filter((k) => {
    const v = fm[k];
    return v !== '' && v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0);
  });
  const head = keys.length ? `---\n${keys.map((k) => `${k}: ${fmtScalar(fm[k])}`).join('\n')}\n---\n\n` : '';
  return head + body.trim() + '\n';
}

/* ---------------- 日记 ---------------- */

export const SECTION_DONE = '做成了什么';
export const SECTION_STUCK = '卡在哪';
export const SECTION_NEXT = '明天最重要的事';
export const SECTION_FREE = '随笔';
export const SECTION_FLASH = '闪念';
export const JOURNAL_SECTIONS = [SECTION_DONE, SECTION_STUCK, SECTION_NEXT, SECTION_FREE, SECTION_FLASH];

export interface JournalDay {
  date: string;
  mood?: number;
  energy?: number;
  sleep?: number;
  extraFm: Frontmatter; // 未识别的 frontmatter 字段原样保留
  pre: string; // 第一个二级标题前的文字
  sections: { title: string; text: string }[];
}

export function journalPath(date: string): string {
  return `journal/${date.slice(0, 4)}/${date}.md`;
}

export function parseSections(body: string): { pre: string; sections: { title: string; text: string }[] } {
  const sections: { title: string; text: string }[] = [];
  const pre: string[] = [];
  let cur: { title: string; lines: string[] } | null = null;
  const flush = () => cur && sections.push({ title: cur.title, text: cur.lines.join('\n').trim() });
  for (const line of body.split('\n')) {
    const m = line.match(/^##\s+(.+?)\s*$/);
    if (m) {
      flush();
      cur = { title: m[1], lines: [] };
    } else if (cur) cur.lines.push(line);
    else pre.push(line);
  }
  flush();
  return { pre: pre.join('\n').trim(), sections };
}

export function parseJournal(date: string, src: string | undefined): JournalDay {
  const day: JournalDay = { date, extraFm: {}, pre: '', sections: [] };
  if (!src) return day;
  const { fm, body } = splitFrontmatter(src);
  for (const [k, v] of Object.entries(fm)) {
    if (k === 'mood' || k === 'energy' || k === 'sleep') {
      const n = Number(v);
      if (!Number.isNaN(n)) day[k] = n;
    } else if (k !== 'date') day.extraFm[k] = v;
  }
  const { pre, sections } = parseSections(body);
  day.pre = pre;
  day.sections = sections;
  return day;
}

export function serializeJournal(day: JournalDay): string {
  const fm: Frontmatter = { date: day.date };
  if (day.mood) fm.mood = day.mood;
  if (day.energy) fm.energy = day.energy;
  if (day.sleep) fm.sleep = day.sleep;
  Object.assign(fm, day.extraFm);
  const ordered = [...day.sections].sort((a, b) => order(a.title) - order(b.title));
  const parts: string[] = [];
  if (day.pre) parts.push(day.pre);
  for (const s of ordered) if (s.text.trim()) parts.push(`## ${s.title}\n\n${s.text.trim()}`);
  return joinFrontmatter(fm, parts.join('\n\n'));
}

function order(title: string): number {
  const i = JOURNAL_SECTIONS.indexOf(title);
  return i < 0 ? 50 : i;
}

export function getSection(day: JournalDay, title: string): string {
  return day.sections.find((s) => s.title === title)?.text ?? '';
}

export function setSection(day: JournalDay, title: string, text: string): JournalDay {
  const sections = day.sections.filter((s) => s.title !== title);
  sections.push({ title, text });
  return { ...day, sections };
}

export function isJournalEmpty(day: JournalDay): boolean {
  return !day.mood && !day.energy && !day.sleep && !day.pre && day.sections.every((s) => !s.text.trim());
}

/** 闪念：每行 "- HH:MM 内容" */
export function parseFlashes(text: string): { time: string; text: string }[] {
  return text
    .split('\n')
    .map((l) => l.match(/^-\s+(\d{1,2}:\d{2})\s+(.*)$/) ?? l.match(/^-\s+()(.*)$/))
    .filter((m): m is RegExpMatchArray => !!m && !!m[2].trim())
    .map((m) => ({ time: m[1], text: m[2].trim() }));
}

export function formatFlashes(items: { time: string; text: string }[]): string {
  return items.map((f) => `- ${f.time ? f.time + ' ' : ''}${f.text}`).join('\n');
}

/* ---------------- 待办 ---------------- */

export const TASKS_PATH = 'tasks/tasks.md';

export interface Task {
  id: string;
  text: string;
  done: boolean;
  due?: string;
  created: string;
  doneAt?: string;
  tags: string[];
  note?: string; // 缩进的补充说明
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 8);
}

export function parseTasks(src: string | undefined): Task[] {
  if (!src) return [];
  const tasks: Task[] = [];
  const { body } = splitFrontmatter(src);
  for (const line of body.split('\n')) {
    const m = line.match(/^- \[( |x|X)\]\s+(.*)$/);
    if (m) {
      let rest = m[2];
      const take = (re: RegExp) => {
        const mm = rest.match(re);
        if (mm) rest = rest.replace(mm[0], '');
        return mm?.[1];
      };
      const id = take(/\s*@id\(([^)]+)\)/) ?? newId();
      const due = take(/\s*@due\((\d{4}-\d{2}-\d{2})\)/);
      const created = take(/\s*@created\((\d{4}-\d{2}-\d{2})\)/) ?? '';
      const doneAt = take(/\s*@done\((\d{4}-\d{2}-\d{2})\)/);
      const tags: string[] = [];
      rest = rest.replace(/(^|\s)#([^\s#]+)/g, (_, _sp, t) => {
        tags.push(t);
        return '';
      });
      tasks.push({ id, text: rest.trim(), done: m[1] !== ' ', due, created, doneAt, tags });
    } else if (/^\s{2,}\S/.test(line) && tasks.length) {
      const t = tasks[tasks.length - 1];
      t.note = (t.note ? t.note + '\n' : '') + line.trim();
    }
  }
  return tasks;
}

export function taskLine(t: Task): string {
  const parts = [`- [${t.done ? 'x' : ' '}] ${t.text}`];
  for (const tag of t.tags) parts.push(`#${tag}`);
  if (t.due) parts.push(`@due(${t.due})`);
  if (t.created) parts.push(`@created(${t.created})`);
  if (t.doneAt) parts.push(`@done(${t.doneAt})`);
  parts.push(`@id(${t.id})`);
  let s = parts.join(' ');
  if (t.note) s += '\n' + t.note.split('\n').map((l) => '  ' + l).join('\n');
  return s;
}

export function serializeTasks(tasks: Task[]): string {
  const open = tasks.filter((t) => !t.done).sort(byDueThenCreated);
  const done = tasks.filter((t) => t.done).sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''));
  return [
    '# 待办',
    '',
    '<!-- 格式：- [ ] 内容 #标签 @due(截止日) @created(创建日) @done(完成日) @id(唯一编号) -->',
    '',
    '## 进行中',
    '',
    ...open.map(taskLine),
    '',
    '## 已完成',
    '',
    ...done.map(taskLine),
    '',
  ].join('\n');
}

function byDueThenCreated(a: Task, b: Task): number {
  if (a.due && b.due) return a.due.localeCompare(b.due);
  if (a.due) return -1;
  if (b.due) return 1;
  return a.created.localeCompare(b.created);
}

/** 从输入里提取 #标签 */
export function extractTags(text: string): { tags: string[]; rest: string } {
  const tags: string[] = [];
  const rest = text
    .replace(/(^|\s)#([^\s#]+)/g, (_, _sp, t) => {
      tags.push(t);
      return ' ';
    })
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { tags, rest };
}

/* ---------------- 笔记 / 关于我 / 复盘 ---------------- */

export interface Note {
  path: string;
  title: string;
  created: string;
  updated: string;
  tags: string[];
  body: string;
}

export function parseNote(path: string, src: string): Note {
  const { fm, body } = splitFrontmatter(src);
  const heading = body.match(/^#\s+(.+)$/m)?.[1];
  const fileTitle = path.split('/').pop()!.replace(/\.md$/, '').replace(/^\d{4}-\d{2}-\d{2}-/, '');
  const fmTags = Array.isArray(fm.tags) ? fm.tags : fm.tags ? [String(fm.tags)] : [];
  const inline = [...body.matchAll(/(^|\s)#([^\s#]+)/g)].map((m) => m[2]);
  return {
    path,
    title: String(fm.title ?? heading ?? fileTitle),
    created: String(fm.created ?? ''),
    updated: String(fm.updated ?? fm.created ?? ''),
    tags: [...new Set([...fmTags, ...inline])],
    body,
  };
}

export function serializeNote(n: Note): string {
  return joinFrontmatter({ title: n.title, created: n.created, updated: n.updated }, n.body);
}

export function slugify(s: string): string {
  return (
    s
      .trim()
      .replace(/[\\/:*?"<>|#^\[\]\s]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || '笔记'
  );
}
