import { useState } from 'preact/hooks';
import { filesVersion } from '../lib/store';
import { getJournal, saveJournal, getTasks } from '../lib/data';
import {
  getSection,
  setSection,
  parseFlashes,
  formatFlashes,
  SECTION_DONE,
  SECTION_STUCK,
  SECTION_NEXT,
  SECTION_FREE,
  SECTION_FLASH,
  type JournalDay,
  type Task,
} from '../lib/markdown';
import { addDays, fmtTime, friendlyDate, today, weekdayName, parseDate } from '../lib/dates';
import { AutoTextarea, TopBar, useDraft } from '../components/ui';
import { IconLeft, IconRight, IconX } from '../components/icons';
import { QuickAdd, TaskEditor, TaskItem } from '../components/tasks';

const MOODS = ['😣', '😕', '😐', '🙂', '😄'];
const MOOD_LABELS = ['很差', '较差', '一般', '不错', '很好'];

export function Today() {
  filesVersion.value; // 订阅文件变化
  const [date, setDate] = useState(today());
  const day = getJournal(date);
  const isToday = date === today();
  const save = (fn: (d: JournalDay) => JournalDay) => saveJournal(fn(getJournal(date)));
  const d = parseDate(date);

  return (
    <>
      <TopBar
        title={`${d.getMonth() + 1}月${d.getDate()}日`}
        sub={isToday ? `${weekdayName(date)} · 今天` : `${weekdayName(date)} · ${friendlyDate(date)}`}
        right={
          <div class="date-nav">
            <button class="icon-btn" aria-label="前一天" onClick={() => setDate(addDays(date, -1))}>
              <IconLeft />
            </button>
            {!isToday && (
              <button class="btn small" onClick={() => setDate(today())}>
                今天
              </button>
            )}
            <button class="icon-btn" aria-label="后一天" disabled={isToday} style={isToday ? 'opacity:.3' : ''} onClick={() => setDate(addDays(date, 1))}>
              <IconRight />
            </button>
          </div>
        }
      />
      <div class="page" key={date}>
        <StatusCard day={day} save={save} />
        <FlashCard day={day} save={save} isToday={isToday} />
        <QuestionsCard day={day} save={save} isToday={isToday} />
        {isToday && <TodayTasks />}
      </div>
    </>
  );
}

type SaveFn = (fn: (d: JournalDay) => JournalDay) => void;

function StatusCard({ day, save }: { day: JournalDay; save: SaveFn }) {
  const toggle = (key: 'mood' | 'energy', v: number) => save((d) => ({ ...d, [key]: d[key] === v ? undefined : v }));
  const sleep = day.sleep;
  const setSleep = (v: number | undefined) => save((d) => ({ ...d, sleep: v === undefined ? undefined : Math.max(0, Math.min(14, v)) }));
  return (
    <section class="card">
      <h2 class="card-title">
        状态<span class="hint">点一下就好，10 秒</span>
      </h2>
      <div class="metric-row">
        <span class="metric-label">心情</span>
        <div class="scale">
          {MOODS.map((m, i) => (
            <button class={day.mood === i + 1 ? 'on' : ''} aria-label={MOOD_LABELS[i]} title={MOOD_LABELS[i]} onClick={() => toggle('mood', i + 1)}>
              {m}
            </button>
          ))}
        </div>
      </div>
      <div class="metric-row">
        <span class="metric-label">精力</span>
        <div class="scale energy">
          {[1, 2, 3, 4, 5].map((v) => (
            <button class={day.energy === v ? 'on' : ''} aria-label={`精力 ${v}`} onClick={() => toggle('energy', v)}>
              <span class="bars">
                {[1, 2, 3, 4, 5].map((b) => (
                  <i class={b <= v ? 'f' : ''} style={`height:${4 + b * 2.4}px`} />
                ))}
              </span>
              {v}
            </button>
          ))}
        </div>
      </div>
      <div class="metric-row">
        <span class="metric-label">睡眠</span>
        <div class="stepper">
          <button class="btn small" onClick={() => setSleep(sleep === undefined ? 7 : sleep - 0.5)} aria-label="减少">
            −
          </button>
          <span class={`val ${sleep === undefined ? 'unset' : ''}`} onClick={() => sleep === undefined && setSleep(7)}>
            {sleep === undefined ? '未记录' : `${sleep} 小时`}
          </span>
          <button class="btn small" onClick={() => setSleep(sleep === undefined ? 7 : sleep + 0.5)} aria-label="增加">
            +
          </button>
          {sleep !== undefined && (
            <button class="icon-btn" aria-label="清除" onClick={() => setSleep(undefined)} style="width:28px;height:28px;opacity:.5">
              <IconX />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function FlashCard({ day, save, isToday }: { day: JournalDay; save: SaveFn; isToday: boolean }) {
  const [text, setText] = useState('');
  const items = parseFlashes(getSection(day, SECTION_FLASH));
  const add = () => {
    const v = text.trim();
    if (!v) return;
    save((d) => {
      const cur = parseFlashes(getSection(d, SECTION_FLASH));
      cur.push({ time: isToday ? fmtTime(new Date()) : '', text: v });
      return setSection(d, SECTION_FLASH, formatFlashes(cur));
    });
    setText('');
  };
  const remove = (i: number) =>
    save((d) => {
      const cur = parseFlashes(getSection(d, SECTION_FLASH));
      cur.splice(i, 1);
      return setSection(d, SECTION_FLASH, formatFlashes(cur));
    });
  return (
    <section class="card">
      <h2 class="card-title">
        闪念<span class="hint">想到什么随手记，自动带时间</span>
      </h2>
      <div class="flash-input">
        <input
          class="input"
          value={text}
          placeholder="一句话就够…"
          enterKeyHint="send"
          onInput={(e) => setText((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.isComposing && add()}
        />
        <button class="btn primary" onClick={add}>
          记下
        </button>
      </div>
      {items.length > 0 && (
        <ul class="flash-list">
          {items.map((f, i) => (
            <li>
              <time>{f.time}</time>
              <span>{f.text}</span>
              <button class="icon-btn x" aria-label="删除" onClick={() => remove(i)}>
                <IconX />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function QuestionsCard({ day, save, isToday }: { day: JournalDay; save: SaveFn; isToday: boolean }) {
  const [showFree, setShowFree] = useState(!!getSection(day, SECTION_FREE));
  const qs = [
    { key: SECTION_DONE, icon: '✅', label: '今天做成了什么', ph: '哪怕是小事也算' },
    { key: SECTION_STUCK, icon: '🧱', label: '卡在哪', ph: '什么让你停下来、烦躁、拖延' },
    { key: SECTION_NEXT, icon: '🎯', label: isToday ? '明天最重要的一件事' : '下一天最重要的一件事', ph: '只写一件' },
  ];
  return (
    <section class="card">
      <h2 class="card-title">
        三问<span class="hint">都可以留空，一两句就好</span>
      </h2>
      {qs.map((q) => (
        <Question key={q.key + day.date} day={day} section={q.key} save={save} label={`${q.icon} ${q.label}`} placeholder={q.ph} />
      ))}
      {showFree ? (
        <Question day={day} section={SECTION_FREE} save={save} label="✍️ 随笔" placeholder="想多写点的时候写这里，支持 Markdown" minRows={4} />
      ) : (
        <button class="btn ghost small" onClick={() => setShowFree(true)}>
          + 想多写一点
        </button>
      )}
    </section>
  );
}

function Question(props: { day: JournalDay; section: string; save: SaveFn; label: string; placeholder: string; minRows?: number }) {
  const external = getSection(props.day, props.section);
  const [value, setValue, flush] = useDraft(external, (v) => props.save((d) => setSection(d, props.section, v)));
  return (
    <div class="q">
      <div class="q-label">{props.label}</div>
      <AutoTextarea class="bare" value={value} onValue={setValue} onBlur={flush} placeholder={props.placeholder} minRows={props.minRows ?? 1} />
    </div>
  );
}

function TodayTasks() {
  const [editing, setEditing] = useState<Task | null>(null);
  const t = today();
  const tasks = getTasks();
  const list = tasks.filter((x) => (!x.done && x.due && x.due <= t) || (x.done && x.doneAt === t && x.due && x.due <= t));
  return (
    <section class="card">
      <h2 class="card-title">
        今天要做<span class="hint">{list.filter((x) => !x.done).length} 项未完成</span>
      </h2>
      {list.length === 0 && <div class="empty" style="padding:4px 0 12px">今天没有到期的待办 🌤</div>}
      {list.map((task) => (
        <TaskItem key={task.id} task={task} onOpen={setEditing} />
      ))}
      <div style="margin-top:10px">
        <QuickAdd defaultDue={t} placeholder="加一件今天要做的事" />
      </div>
      {editing && <TaskEditor task={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}
