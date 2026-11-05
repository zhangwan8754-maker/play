import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractDue, isoWeek, weekKey } from '../src/lib/dates';
import {
  parseJournal, serializeJournal, setSection, getSection, parseTasks, serializeTasks,
  splitFrontmatter, parseFlashes, extractTags, SECTION_FLASH, SECTION_DONE,
} from '../src/lib/markdown';
import { merge } from '../src/lib/merge';

const base = '2026-11-05'; // 周四

test('自然语言日期', () => {
  assert.deepEqual(extractDue('明天 交报告', base), { due: '2026-11-06', rest: '交报告' });
  assert.equal(extractDue('周五开会', base).due, '2026-11-06');
  assert.equal(extractDue('周一开会', base).due, '2026-11-09');
  assert.equal(extractDue('下周一开会', base).due, '2026-11-09');
  assert.equal(extractDue('本周二', base).due, '2026-11-03');
  assert.equal(extractDue('11月20日 体检', base).due, '2026-11-20');
  assert.equal(extractDue('1/3 续费', base).due, '2027-01-03');
  assert.equal(extractDue('3天后 回电话', base).due, '2026-11-08');
  assert.equal(extractDue('买牛奶', base).due, undefined);
});

test('ISO 周', () => {
  assert.deepEqual(isoWeek('2026-11-05'), { year: 2026, week: 45 });
  assert.equal(weekKey('2027-01-01'), '2026-W53');
  assert.equal(weekKey('2025-12-29'), '2026-W01');
});

test('日记往返', () => {
  let d = parseJournal(base, undefined);
  d = { ...d, mood: 4, energy: 3, sleep: 7.5 };
  d = setSection(d, SECTION_DONE, '写完方案');
  d = setSection(d, SECTION_FLASH, '- 09:12 一个想法');
  const text = serializeJournal(d);
  assert.match(text, /^---\ndate: 2026-11-05\nmood: 4\nenergy: 3\nsleep: 7.5\n---/);
  const back = parseJournal(base, text);
  assert.equal(back.mood, 4);
  assert.equal(getSection(back, SECTION_DONE), '写完方案');
  assert.deepEqual(parseFlashes(getSection(back, SECTION_FLASH)), [{ time: '09:12', text: '一个想法' }]);
  assert.equal(serializeJournal(back), text);
});

test('未知字段与小节被保留', () => {
  const src = '---\ndate: 2026-11-05\nweather: 晴\n---\n\n开头的话\n\n## 自定义\n\n内容\n';
  const out = serializeJournal(parseJournal(base, src));
  assert.match(out, /weather: 晴/);
  assert.match(out, /开头的话/);
  assert.match(out, /## 自定义\n\n内容/);
});

test('待办往返', () => {
  const src = serializeTasks([
    { id: 'a1', text: '写周报', done: false, due: '2026-11-07', created: base, tags: ['工作'] },
    { id: 'b2', text: '交房租', done: true, created: '2026-11-01', doneAt: '2026-11-03', tags: [], note: '记得要收据' },
  ]);
  const tasks = parseTasks(src);
  assert.equal(tasks.length, 2);
  assert.deepEqual(tasks[0], { id: 'a1', text: '写周报', done: false, due: '2026-11-07', created: base, doneAt: undefined, tags: ['工作'] });
  assert.equal(tasks[1].note, '记得要收据');
  assert.equal(serializeTasks(tasks), src);
});

test('标签提取', () => {
  assert.deepEqual(extractTags('周五 交报告 #工作 #急'), { tags: ['工作', '急'], rest: '周五 交报告' });
});

test('frontmatter 数组', () => {
  assert.deepEqual(splitFrontmatter('---\ntags: [a, b]\n---\nx').fm, { tags: ['a', 'b'] });
});

test('合并：待办两端各自新增/完成', () => {
  const t = (id: string, text: string, done = false) => ({ id, text, done, created: base, tags: [], doneAt: done ? base : undefined });
  const b = serializeTasks([t('a', 'A'), t('b', 'B')]);
  const l = serializeTasks([t('a', 'A', true), t('b', 'B'), t('c', 'C 手机')]);
  const r = serializeTasks([t('a', 'A'), t('d', 'D 电脑')]); // 电脑删了 B、加了 D
  const m = parseTasks(merge('tasks/tasks.md', b, l, r));
  const byId = Object.fromEntries(m.map((x) => [x.id, x]));
  assert.equal(byId.a.done, true);
  assert.equal(byId.b, undefined);
  assert.ok(byId.c && byId.d);
});

test('合并：日记两端都写了闪念和不同字段', () => {
  const b = serializeJournal(parseJournal(base, ''));
  const l = serializeJournal(setSection({ ...parseJournal(base, ''), mood: 4 }, SECTION_FLASH, '- 09:00 手机上'));
  const r = serializeJournal(setSection({ ...parseJournal(base, ''), sleep: 6 }, SECTION_FLASH, '- 08:00 电脑上'));
  const m = parseJournal(base, merge('journal/2026/2026-11-05.md', b, l, r));
  assert.equal(m.mood, 4);
  assert.equal(m.sleep, 6);
  assert.deepEqual(parseFlashes(getSection(m, SECTION_FLASH)).map((f) => f.text), ['电脑上', '手机上']);
});

test('合并：普通文件冲突保留两份', () => {
  const m = merge('notes/x.md', '原文', '手机改', '电脑改');
  assert.match(m, /手机改/);
  assert.match(m, /电脑改/);
  assert.equal(merge('notes/x.md', '原文', '原文', '电脑改'), '电脑改');
});
