// 复盘统计：只计算真正有参考价值的指标。
import { addDays, diffDays, range, today, weekdayName, weekKey, weekStart } from './dates';
import { getJournal, getTasks, ABOUT_PAGES, readFile, reviewPaths } from './data';
import { getSection, SECTION_STUCK, journalPath } from './markdown';
import type { JournalDay, Task } from './markdown';

export interface Stats {
  from: string;
  to: string;
  days: JournalDay[];
  loggedDays: number;
  totalDays: number;
  avgMood?: number;
  avgEnergy?: number;
  avgSleep?: number;
  created: number;
  completed: number;
  overdue: Task[];
  avgLeadDays?: number; // 完成一件事平均用了几天
  slowTags: { tag: string; avgDays: number; count: number }[];
  sleepMoodNote?: string;
  bestDay?: JournalDay;
  worstDay?: JournalDay;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

export function computeStats(from: string, to: string): Stats {
  const dates = range(from, to);
  const days = dates.map(getJournal);
  const logged = days.filter((d) => d.mood || d.energy || d.sections.some((s) => s.text.trim()));
  const moods = days.filter((d) => d.mood).map((d) => d.mood!);
  const tasks = getTasks();
  const inRange = (s?: string) => !!s && s >= from && s <= to;
  const completedTasks = tasks.filter((t) => t.done && inRange(t.doneAt));
  const leads = completedTasks.filter((t) => t.created).map((t) => diffDays(t.doneAt!, t.created));

  const tagMap = new Map<string, number[]>();
  for (const t of completedTasks) for (const tag of t.tags) {
    if (!t.created) continue;
    tagMap.set(tag, [...(tagMap.get(tag) ?? []), diffDays(t.doneAt!, t.created)]);
  }
  const slowTags = [...tagMap.entries()]
    .map(([tag, ds]) => ({ tag, avgDays: avg(ds)!, count: ds.length }))
    .filter((x) => x.count >= 2)
    .sort((a, b) => b.avgDays - a.avgDays)
    .slice(0, 3);

  // 睡眠与心情：睡得多(>=7h)和睡得少的日子心情对比
  const withBoth = days.filter((d) => d.sleep && d.mood);
  let sleepMoodNote: string | undefined;
  const good = avg(withBoth.filter((d) => d.sleep! >= 7).map((d) => d.mood!));
  const bad = avg(withBoth.filter((d) => d.sleep! < 7).map((d) => d.mood!));
  if (good !== undefined && bad !== undefined && withBoth.length >= 5) {
    sleepMoodNote = `睡够 7 小时的日子平均心情 ${good.toFixed(1)}，没睡够的日子 ${bad.toFixed(1)}`;
  }

  const scored = days.filter((d) => d.mood);
  const t = today();
  return {
    from,
    to,
    days,
    loggedDays: logged.length,
    totalDays: dates.filter((d) => d <= t).length,
    avgMood: avg(moods),
    avgEnergy: avg(days.filter((d) => d.energy).map((d) => d.energy!)),
    avgSleep: avg(days.filter((d) => d.sleep).map((d) => d.sleep!)),
    created: tasks.filter((x) => inRange(x.created)).length,
    completed: completedTasks.length,
    overdue: tasks.filter((x) => !x.done && x.due && x.due < t),
    avgLeadDays: avg(leads),
    slowTags,
    sleepMoodNote,
    bestDay: scored.length ? scored.reduce((a, b) => (b.mood! > a.mood! ? b : a)) : undefined,
    worstDay: scored.length ? scored.reduce((a, b) => (b.mood! < a.mood! ? b : a)) : undefined,
  };
}

const f1 = (n?: number) => (n === undefined ? '—' : n.toFixed(1));

export function statsSummary(s: Stats): string[] {
  const lines = [
    `记录天数：${s.loggedDays} / ${s.totalDays}`,
    `平均心情 ${f1(s.avgMood)} · 平均精力 ${f1(s.avgEnergy)} · 平均睡眠 ${s.avgSleep ? s.avgSleep.toFixed(1) + ' 小时' : '—'}`,
    `完成待办 ${s.completed} 项（新建 ${s.created} 项）· 当前逾期 ${s.overdue.length} 项`,
  ];
  if (s.avgLeadDays !== undefined) lines.push(`从记下到完成平均 ${s.avgLeadDays.toFixed(1)} 天`);
  if (s.slowTags.length) lines.push(`最慢完成的类别：${s.slowTags.map((x) => `#${x.tag}（${x.avgDays.toFixed(1)} 天）`).join('、')}`);
  if (s.bestDay && s.worstDay && s.bestDay !== s.worstDay)
    lines.push(`心情最好：${s.bestDay.date} ${weekdayName(s.bestDay.date)}；最低：${s.worstDay.date} ${weekdayName(s.worstDay.date)}`);
  if (s.sleepMoodNote) lines.push(s.sleepMoodNote);
  return lines;
}

/** 本周复盘草稿 */
export function weeklyReviewDraft(date = today()): { path: string; content: string } {
  const from = weekStart(date);
  const to = addDays(from, 6);
  const key = weekKey(date);
  const s = computeStats(from, to);
  const stuck = s.days.map((d) => getSection(d, SECTION_STUCK)).filter(Boolean);
  const content = `---
week: ${key}
range: ${from} ~ ${to}
---

# ${key} 周复盘

## 数据摘要（自动生成）

${statsSummary(s).map((l) => '- ' + l).join('\n')}
${stuck.length ? `\n本周记录的卡点：\n${stuck.map((x) => '- ' + x.replace(/\n+/g, ' ')).join('\n')}\n` : ''}
## 这周最满意的一件事



## 什么在消耗我 / 想改变什么



## 下周最重要的三件事

1.
2.
3.
`;
  return { path: `reviews/${key}.md`, content };
}

/** 打包成一段文本，方便粘贴给 DeepSeek / WorkBuddy 等 AI */
export function exportForAI(days: number): string {
  const to = today();
  const from = addDays(to, -(days - 1));
  const s = computeStats(from, to);
  const parts: string[] = [];
  parts.push(
    `以下是我的个人记录（${from} ~ ${to}），来自我的日记应用「小记」。请基于事实帮我复盘：找出规律（心情/精力/睡眠与事件的关系）、反复出现的卡点、拖延的事情，并给出具体可执行的建议。不要空泛鼓励。\n`,
  );
  const about = ABOUT_PAGES.map((p) => readFile(p.path)).filter((x) => x && x.replace(/[#\s>-]|<!--.*?-->/g, '').length > 30);
  if (about.length) parts.push('# 关于我\n\n' + about.join('\n\n'));
  parts.push('# 数据摘要\n\n' + statsSummary(s).map((l) => '- ' + l).join('\n'));
  const journals = s.days.map((d) => readFile(journalPath(d.date))).filter(Boolean);
  if (journals.length) parts.push('# 日记\n\n' + journals.join('\n\n'));
  const tasks = getTasks();
  const open = tasks.filter((t) => !t.done);
  const doneRecent = tasks.filter((t) => t.done && t.doneAt && t.doneAt >= from);
  parts.push(
    '# 待办\n\n## 未完成\n' +
      open.map((t) => `- ${t.text}${t.due ? `（截止 ${t.due}）` : ''}（记于 ${t.created}）${t.tags.map((x) => ' #' + x).join('')}`).join('\n') +
      '\n\n## 期间完成\n' +
      doneRecent.map((t) => `- ${t.text}（记于 ${t.created}，完成于 ${t.doneAt}）`).join('\n'),
  );
  const reviews = reviewPaths()
    .slice(0, Math.ceil(days / 7))
    .map((p) => readFile(p))
    .filter(Boolean);
  if (reviews.length) parts.push('# 周复盘\n\n' + reviews.join('\n\n'));
  return parts.join('\n\n---\n\n');
}

