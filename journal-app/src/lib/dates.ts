// 本地时区的日期工具。所有日期字符串统一为 YYYY-MM-DD。

const pad = (n: number) => String(n).padStart(2, '0');

export function fmtDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fmtTime(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function today(): string {
  return fmtDate(new Date());
}

export function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return fmtDate(d);
}

export function diffDays(a: string, b: string): number {
  return Math.round((parseDate(a).getTime() - parseDate(b).getTime()) / 86400000);
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function weekdayName(s: string): string {
  return WEEKDAYS[parseDate(s).getDay()];
}

/** 友好的日期显示：今天 / 明天 / 昨天 / 11月7日 周五 */
export function friendlyDate(s: string, base = today()): string {
  const diff = diffDays(s, base);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  if (diff === -1) return '昨天';
  const d = parseDate(s);
  const sameYear = d.getFullYear() === parseDate(base).getFullYear();
  const md = `${d.getMonth() + 1}月${d.getDate()}日`;
  return `${sameYear ? '' : d.getFullYear() + '年'}${md} ${weekdayName(s)}`;
}

/** ISO 周：返回 { year, week }，周一为一周开始 */
export function isoWeek(s: string): { year: number; week: number } {
  const d = parseDate(s);
  const day = (d.getDay() + 6) % 7; // 周一=0
  d.setDate(d.getDate() - day + 3); // 本周周四
  const firstThu = new Date(d.getFullYear(), 0, 4);
  const week = 1 + Math.round(((d.getTime() - firstThu.getTime()) / 86400000 - 3 + ((firstThu.getDay() + 6) % 7)) / 7);
  return { year: d.getFullYear(), week };
}

export function weekKey(s: string): string {
  const { year, week } = isoWeek(s);
  return `${year}-W${pad(week)}`;
}

/** 某天所在周的周一 */
export function weekStart(s: string): string {
  const day = (parseDate(s).getDay() + 6) % 7;
  return addDays(s, -day);
}

export function range(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * 从待办文本里识别自然语言日期，返回 { due, rest }。
 * 支持：今天 明天 后天 大后天 / 周五 下周一 本周日 / 11月7日 11/7 2026-11-07 / 3天后
 */
export function extractDue(text: string, base = today()): { due?: string; rest: string } {
  const rules: [RegExp, (m: RegExpMatchArray) => string | undefined][] = [
    [/(\d{4})-(\d{1,2})-(\d{1,2})/, (m) => fmtDate(new Date(+m[1], +m[2] - 1, +m[3]))],
    [/(\d{1,2})月(\d{1,2})[日号]?/, (m) => nextMonthDay(+m[1], +m[2], base)],
    [/(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/, (m) => nextMonthDay(+m[1], +m[2], base)],
    [/大后天/, () => addDays(base, 3)],
    [/后天/, () => addDays(base, 2)],
    [/明天/, () => addDays(base, 1)],
    [/今天|今晚/, () => base],
    [/(\d+)天后/, (m) => addDays(base, +m[1])],
    [/(下下|下|本|这)?(?:周|星期|礼拜)([一二三四五六日天])/, (m) => weekdayDate(m[1], m[2], base)],
  ];
  for (const [re, fn] of rules) {
    const m = text.match(re);
    if (m) {
      const due = fn(m);
      if (due) {
        const rest = (text.slice(0, m.index) + text.slice(m.index! + m[0].length)).replace(/\s{2,}/g, ' ').trim();
        return { due, rest: rest || text };
      }
    }
  }
  return { rest: text };
}

function nextMonthDay(month: number, day: number, base: string): string | undefined {
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  const b = parseDate(base);
  let d = new Date(b.getFullYear(), month - 1, day);
  if (fmtDate(d) < addDays(base, -30)) d = new Date(b.getFullYear() + 1, month - 1, day);
  return fmtDate(d);
}

function weekdayDate(prefix: string | undefined, ch: string, base: string): string {
  const target = '日一二三四五六'.indexOf(ch === '天' ? '日' : ch);
  const targetMon = (target + 6) % 7; // 周一=0
  const monday = weekStart(base);
  let weekOffset = 0;
  if (prefix === '下') weekOffset = 1;
  else if (prefix === '下下') weekOffset = 2;
  let d = addDays(monday, weekOffset * 7 + targetMon);
  if (!prefix && d < base) d = addDays(d, 7); // "周一"指下一个周一
  return d;
}
