// 面向界面的数据访问层：把文件读写包装成日记 / 待办 / 笔记的操作。
import { readFile, writeFile, listFiles, deleteFile } from './store';
import {
  journalPath,
  parseJournal,
  serializeJournal,
  isJournalEmpty,
  parseTasks,
  serializeTasks,
  newId,
  TASKS_PATH,
  parseNote,
  serializeNote,
  slugify,
  type JournalDay,
  type Task,
  type Note,
} from './markdown';
import { today } from './dates';

/* ---------- 日记 ---------- */

export function getJournal(date: string): JournalDay {
  return parseJournal(date, readFile(journalPath(date)));
}

export function saveJournal(day: JournalDay) {
  const path = journalPath(day.date);
  if (isJournalEmpty(day)) {
    if (readFile(path) !== undefined) deleteFile(path);
    return;
  }
  writeFile(path, serializeJournal(day));
}

export function journalDates(): string[] {
  return listFiles('journal/')
    .map((p) => p.match(/(\d{4}-\d{2}-\d{2})\.md$/)?.[1])
    .filter((d): d is string => !!d);
}

/* ---------- 待办 ---------- */

export function getTasks(): Task[] {
  return parseTasks(readFile(TASKS_PATH));
}

export function saveTasks(tasks: Task[]) {
  writeFile(TASKS_PATH, serializeTasks(tasks));
}

export function addTask(t: Omit<Task, 'id' | 'created' | 'done'>) {
  saveTasks([...getTasks(), { ...t, id: newId(), created: today(), done: false }]);
}

export function updateTask(id: string, patch: Partial<Task>) {
  saveTasks(getTasks().map((t) => (t.id === id ? { ...t, ...patch } : t)));
}

export function toggleTask(id: string) {
  saveTasks(
    getTasks().map((t) => (t.id === id ? { ...t, done: !t.done, doneAt: t.done ? undefined : today() } : t)),
  );
}

export function removeTask(id: string) {
  saveTasks(getTasks().filter((t) => t.id !== id));
}

/* ---------- 笔记 ---------- */

export function getNotes(): Note[] {
  return listFiles('notes/')
    .map((p) => parseNote(p, readFile(p)!))
    .sort((a, b) => (b.updated || '').localeCompare(a.updated || '') || b.path.localeCompare(a.path));
}

export function getNote(path: string): Note | undefined {
  const src = readFile(path);
  return src === undefined ? undefined : parseNote(path, src);
}

export function createNote(title = ''): string {
  const d = today();
  let path = `notes/${d}-${slugify(title || '新笔记')}.md`;
  for (let i = 2; readFile(path) !== undefined; i++) path = `notes/${d}-${slugify(title || '新笔记')}-${i}.md`;
  writeFile(path, serializeNote({ path, title: title || '新笔记', created: d, updated: d, tags: [], body: '' }));
  return path;
}

export function saveNote(n: Note) {
  writeFile(n.path, serializeNote({ ...n, updated: today() }));
}

/* ---------- 关于我 / 复盘 ---------- */

export const ABOUT_PAGES: { path: string; title: string; hint: string; icon: string }[] = [
  { path: 'about-me/profile.md', title: '基本信息', hint: '我是谁、在做什么、所处阶段', icon: '🪪' },
  { path: 'about-me/goals.md', title: '目标', hint: '今年 / 这个季度想达成什么', icon: '🎯' },
  { path: 'about-me/values.md', title: '价值观与原则', hint: '我看重什么、做决定的准则', icon: '🧭' },
  { path: 'about-me/strengths.md', title: '优势与课题', hint: '擅长的、反复踩的坑', icon: '⚖️' },
  { path: 'about-me/preferences.md', title: '习惯与偏好', hint: '作息、工作方式、喜好', icon: '☕' },
  { path: 'about-me/health.md', title: '健康', hint: '身体状况、运动、睡眠规律', icon: '🌿' },
  { path: 'about-me/people.md', title: '重要的人', hint: '家人朋友、需要记住的事', icon: '🤝' },
];

export function reviewPaths(): string[] {
  return listFiles('reviews/').reverse();
}

export { readFile, writeFile, deleteFile };
