import { useState } from 'preact/hooks';
import { filesVersion, config } from '../lib/store';
import { computeStats, exportForAI, weeklyReviewDraft } from '../lib/stats';
import { readFile, writeFile, reviewPaths } from '../lib/data';
import { addDays, today, weekKey, parseDate } from '../lib/dates';
import { TopBar, toast } from '../components/ui';
import { LineChart, BarChart } from '../components/charts';
import { IconCopy, IconRight } from '../components/icons';
import { navigate } from '../router';

const RANGES = [7, 30, 90];
const MOOD_FACE = ['', '😣', '😕', '😐', '🙂', '😄'];

export function Review() {
  filesVersion.value;
  const [days, setDays] = useState(30);
  const to = today();
  const from = addDays(to, -(days - 1));
  const s = computeStats(from, to);
  const dates = s.days.map((d) => d.date);
  const hasMood = s.days.some((d) => d.mood || d.energy);
  const hasSleep = s.days.some((d) => d.sleep);
  const reviews = reviewPaths();
  const thisWeek = `reviews/${weekKey(to)}.md`;

  const insights: string[] = [];
  if (s.sleepMoodNote) insights.push(s.sleepMoodNote);
  if (s.avgLeadDays !== undefined) insights.push(`一件事从记下到完成平均 ${s.avgLeadDays.toFixed(1)} 天`);
  for (const t of s.slowTags) insights.push(`#${t.tag} 类的事平均要 ${t.avgDays.toFixed(1)} 天才完成（${t.count} 项）`);
  if (s.overdue.length) insights.push(`有 ${s.overdue.length} 项待办已逾期：${s.overdue.slice(0, 3).map((t) => t.text).join('、')}${s.overdue.length > 3 ? '…' : ''}`);
  const weekdayMood = moodByWeekday(s.days);
  if (weekdayMood) insights.push(weekdayMood);

  const openWeekly = () => {
    if (readFile(thisWeek) === undefined) {
      const draft = weeklyReviewDraft(to);
      writeFile(draft.path, draft.content);
    }
    navigate('#/page/' + thisWeek);
  };

  const copyAI = async () => {
    const text = exportForAI(days);
    try {
      await navigator.clipboard.writeText(text);
      toast(`已复制最近 ${days} 天的记录（${text.length} 字），粘贴给 AI 即可`);
    } catch {
      const w = window.open('', '_blank');
      if (w) {
        w.document.body.innerText = text;
      } else toast('复制失败，请检查浏览器权限');
    }
  };

  return (
    <>
      <TopBar
        title="复盘"
        right={
          <div class="seg">
            {RANGES.map((r) => (
              <button class={days === r ? 'on' : ''} onClick={() => setDays(r)}>
                {r}天
              </button>
            ))}
          </div>
        }
      />
      <div class="page">
        <div class="tiles">
          <Tile k="记录天数" v={String(s.loggedDays)} unit={`/ ${s.totalDays}`} />
          <Tile k="平均心情" v={s.avgMood ? s.avgMood.toFixed(1) : '—'} unit={s.avgMood ? MOOD_FACE[Math.round(s.avgMood)] : ''} />
          <Tile k="平均睡眠" v={s.avgSleep ? s.avgSleep.toFixed(1) : '—'} unit={s.avgSleep ? '小时' : ''} />
          <Tile k="完成待办" v={String(s.completed)} unit={`/ 新建 ${s.created}`} />
        </div>

        <section class="card">
          <h2 class="card-title">心情与精力</h2>
          {hasMood ? (
            <>
              <div class="legend">
                <span>
                  <i style="background:var(--series-1)" />
                  心情
                </span>
                <span>
                  <i style="background:var(--series-2)" />
                  精力
                </span>
              </div>
              <LineChart
                dates={dates}
                series={[
                  { name: '心情', color: 'var(--series-1)', values: s.days.map((d) => d.mood) },
                  { name: '精力', color: 'var(--series-2)', values: s.days.map((d) => d.energy) },
                ]}
              />
            </>
          ) : (
            <div class="empty">在「今天」页给心情和精力打分，这里就会出现趋势</div>
          )}
        </section>

        {hasSleep && (
          <section class="card">
            <h2 class="card-title">
              睡眠<span class="hint">虚线为 7 小时</span>
            </h2>
            <BarChart dates={dates} values={s.days.map((d) => d.sleep)} color="var(--series-3)" unit="小时" />
          </section>
        )}

        {days >= 30 && hasMood && (
          <section class="card">
            <h2 class="card-title">
              心情日历<span class="hint">颜色越深心情越好</span>
            </h2>
            <MoodDots days={s.days} />
          </section>
        )}

        <section class="card">
          <h2 class="card-title">发现</h2>
          {insights.length ? (
            <ul class="insights">
              {insights.map((t) => (
                <li>{t}</li>
              ))}
            </ul>
          ) : (
            <div class="empty" style="padding:8px">记录多几天后，这里会自动总结规律</div>
          )}
        </section>

        <section class="card">
          <h2 class="card-title">
            周复盘<span class="hint">每周花 10 分钟</span>
          </h2>
          <button class="btn primary block" onClick={openWeekly}>
            {readFile(thisWeek) === undefined ? '写本周复盘（自动填好数据）' : '继续写本周复盘'}
          </button>
          {reviews.length > 0 && (
            <div class="list" style="margin-top:8px">
              {reviews.slice(0, 12).map((p) => (
                <button class="list-item" onClick={() => navigate('#/page/' + p)}>
                  <span class="ico">🗓</span>
                  <span>
                    <div class="t">{p.replace(/^reviews\/|\.md$/g, '')}</div>
                    <div class="d">{(readFile(p) ?? '').match(/range:\s*(.+)/)?.[1] ?? ''}</div>
                  </span>
                  <span class="chev">
                    <IconRight />
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section class="card">
          <h2 class="card-title">交给 AI 深度复盘</h2>
          <p class="small muted" style="margin:0 0 12px">
            {config.value
              ? `电脑上的 Claude 可以直接读取仓库 ${config.value.owner}/${config.value.repo}（见「我 → 让 Claude 读取」）。用 DeepSeek / WorkBuddy 等工具时，点下面的按钮复制一段整理好的文本粘贴过去。`
              : '点下面的按钮，复制一段整理好的文本，粘贴给任意 AI。'}
          </p>
          <button class="btn block" onClick={copyAI}>
            <IconCopy />
            复制最近 {days} 天的记录给 AI
          </button>
        </section>
      </div>
    </>
  );
}

function Tile({ k, v, unit }: { k: string; v: string; unit?: string }) {
  return (
    <div class="tile">
      <div class="k">{k}</div>
      <div class="v">
        {v}
        {unit && <small>{unit}</small>}
      </div>
    </div>
  );
}

function MoodDots({ days }: { days: { date: string; mood?: number }[] }) {
  const t = today();
  // 从周一开始对齐
  const pad = (parseDate(days[0].date).getDay() + 6) % 7;
  return (
    <>
      <div class="dots" style="margin-bottom:4px">
        {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
          <span class="small muted" style="text-align:center;font-size:11px">
            {w}
          </span>
        ))}
      </div>
      <div class="dots">
        {Array.from({ length: pad }, () => (
          <span />
        ))}
        {days.map((d) => (
          <div
            class={d.date === t ? 'today' : ''}
            title={`${d.date}${d.mood ? ` 心情 ${d.mood}` : ' 未记录'}`}
            style={d.mood ? `background:color-mix(in srgb, var(--series-1) ${18 + d.mood * 16}%, var(--card-2))` : ''}
          />
        ))}
      </div>
    </>
  );
}

function moodByWeekday(days: { date: string; mood?: number }[]): string | undefined {
  const buckets: number[][] = Array.from({ length: 7 }, () => []);
  for (const d of days) if (d.mood) buckets[parseDate(d.date).getDay()].push(d.mood);
  const avgs = buckets.map((b, i) => ({ i, n: b.length, v: b.length ? b.reduce((a, c) => a + c, 0) / b.length : 0 })).filter((x) => x.n >= 2);
  if (avgs.length < 4) return undefined;
  avgs.sort((a, b) => a.v - b.v);
  const lo = avgs[0];
  const hi = avgs[avgs.length - 1];
  if (hi.v - lo.v < 0.8) return undefined;
  const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return `${names[hi.i]}心情通常最好（${hi.v.toFixed(1)}），${names[lo.i]}最低（${lo.v.toFixed(1)}）`;
}
