import { useState } from 'preact/hooks';
import { filesVersion } from '../lib/store';
import { getTasks } from '../lib/data';
import { addDays, today } from '../lib/dates';
import type { Task } from '../lib/markdown';
import { TopBar } from '../components/ui';
import { QuickAdd, TaskEditor, TaskItem } from '../components/tasks';

export function Tasks() {
  filesVersion.value;
  const [editing, setEditing] = useState<Task | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const t = today();
  const all = getTasks();
  const tags = [...new Set(all.filter((x) => !x.done).flatMap((x) => x.tags))];
  const tasks = tag ? all.filter((x) => x.tags.includes(tag)) : all;
  const open = tasks.filter((x) => !x.done);
  const week = addDays(t, 7);
  const groups: [string, Task[], string?][] = [
    ['已逾期', open.filter((x) => x.due && x.due < t), 'warn'],
    ['今天', open.filter((x) => x.due === t)],
    ['明天', open.filter((x) => x.due === addDays(t, 1))],
    ['未来 7 天', open.filter((x) => x.due && x.due > addDays(t, 1) && x.due <= week)],
    ['以后', open.filter((x) => x.due && x.due > week)],
    ['未定日期', open.filter((x) => !x.due)],
  ];
  const recentDone = tasks
    .filter((x) => x.done && x.doneAt && x.doneAt >= addDays(t, -14))
    .sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''));

  return (
    <>
      <TopBar title="待办" sub={`${open.length} 项进行中`} />
      <div class="page">
        <section class="card">
          <QuickAdd />
        </section>
        {tags.length > 0 && (
          <div class="chips">
            <button class={`chip ${!tag ? 'active' : ''}`} onClick={() => setTag(null)}>
              全部
            </button>
            {tags.map((x) => (
              <button class={`chip ${tag === x ? 'active' : ''}`} onClick={() => setTag(tag === x ? null : x)}>
                #{x}
              </button>
            ))}
          </div>
        )}
        {open.length === 0 && (
          <div class="empty">
            没有待办 🎉
            <br />
            在上面写一句，比如「周五 交报告 #工作」
          </div>
        )}
        {groups
          .filter(([, list]) => list.length)
          .map(([name, list, cls]) => (
            <>
              <div class="section-label" style={cls === 'warn' ? 'color:var(--warn)' : ''}>
                {name} · {list.length}
              </div>
              <section class="card" style="padding:6px 14px">
                {list.map((task) => (
                  <TaskItem key={task.id} task={task} onOpen={setEditing} />
                ))}
              </section>
            </>
          ))}
        {recentDone.length > 0 && (
          <>
            <button class="btn ghost small" style="align-self:flex-start" onClick={() => setShowDone(!showDone)}>
              {showDone ? '收起' : '显示'}最近两周完成的 {recentDone.length} 项
            </button>
            {showDone && (
              <section class="card" style="padding:6px 14px">
                {recentDone.map((task) => (
                  <TaskItem key={task.id} task={task} onOpen={setEditing} />
                ))}
              </section>
            )}
          </>
        )}
      </div>
      {editing && <TaskEditor task={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
