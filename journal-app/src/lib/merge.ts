// 两台设备同时修改同一个文件时的合并策略（三方合并：base = 上次同步时的版本）。
import {
  parseJournal,
  serializeJournal,
  parseTasks,
  serializeTasks,
  parseFlashes,
  formatFlashes,
  SECTION_FLASH,
  TASKS_PATH,
  taskLine,
  type JournalDay,
  type Task,
} from './markdown';

export function merge(path: string, base: string, local: string, remote: string): string {
  if (local === remote) return local;
  if (local === base) return remote;
  if (remote === base) return local;
  if (path === TASKS_PATH) return mergeTasks(base, local, remote);
  const jm = path.match(/^journal\/\d{4}\/(\d{4}-\d{2}-\d{2})\.md$/);
  if (jm) return mergeJournal(jm[1], base, local, remote);
  return conflictText(local, remote);
}

function conflictText(local: string, remote: string): string {
  return `${local.trimEnd()}\n\n---\n\n> ⚠️ 同步冲突：下面是另一台设备上的版本，请手动整理后删除这段。\n\n${remote.trim()}\n`;
}

export function mergeTasks(base: string, local: string, remote: string): string {
  const b = new Map(parseTasks(base).map((t) => [t.id, t]));
  const l = new Map(parseTasks(local).map((t) => [t.id, t]));
  const r = new Map(parseTasks(remote).map((t) => [t.id, t]));
  const same = (x?: Task, y?: Task) => !!x && !!y && taskLine(x) === taskLine(y);
  const out: Task[] = [];
  for (const id of new Set([...l.keys(), ...r.keys()])) {
    const lt = l.get(id);
    const rt = r.get(id);
    const bt = b.get(id);
    if (lt && rt) out.push(same(lt, bt) ? rt : lt);
    else if (lt) {
      // 远端删了：本地没改过就跟着删
      if (!bt || !same(lt, bt)) out.push(lt);
    } else if (rt) {
      if (!bt || !same(rt, bt)) out.push(rt);
    }
  }
  return serializeTasks(out);
}

export function mergeJournal(date: string, base: string, local: string, remote: string): string {
  const b = parseJournal(date, base);
  const l = parseJournal(date, local);
  const r = parseJournal(date, remote);
  const pick = <T,>(lv: T, rv: T, bv: T): T => (lv === bv ? rv : lv);
  const out: JournalDay = {
    date,
    mood: pick(l.mood, r.mood, b.mood),
    energy: pick(l.energy, r.energy, b.energy),
    sleep: pick(l.sleep, r.sleep, b.sleep),
    extraFm: { ...r.extraFm, ...l.extraFm },
    pre: mergeText(b.pre, l.pre, r.pre),
    sections: [],
  };
  const titles = new Set([...l.sections, ...r.sections].map((s) => s.title));
  const get = (d: JournalDay, t: string) => d.sections.find((s) => s.title === t)?.text ?? '';
  for (const title of titles) {
    const bt = get(b, title);
    const lt = get(l, title);
    const rt = get(r, title);
    let text: string;
    if (title === SECTION_FLASH) {
      const seen = new Set<string>();
      const items = [...parseFlashes(lt), ...parseFlashes(rt)]
        .filter((f) => {
          const k = f.time + f.text;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        })
        .sort((a, c) => a.time.localeCompare(c.time));
      text = formatFlashes(items);
    } else text = mergeText(bt, lt, rt);
    out.sections.push({ title, text });
  }
  return serializeJournal(out);
}

function mergeText(base: string, local: string, remote: string): string {
  if (local === remote || remote === base) return local;
  if (local === base) return remote;
  if (local.includes(remote)) return local;
  if (remote.includes(local)) return remote;
  return `${local}\n\n（另一台设备）${remote}`;
}
