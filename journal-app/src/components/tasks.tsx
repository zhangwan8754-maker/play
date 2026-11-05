import { useState } from 'preact/hooks';
import type { Task } from '../lib/markdown';
import { extractTags } from '../lib/markdown';
import { addDays, diffDays, extractDue, friendlyDate, today, weekStart } from '../lib/dates';
import { addTask, removeTask, toggleTask, updateTask } from '../lib/data';
import { IconCheck, IconPlus, IconTrash } from './icons';
import { AutoTextarea, Sheet, toast } from './ui';

export function TaskItem({ task, onOpen }: { task: Task; onOpen: (t: Task) => void }) {
  const t = today();
  const overdue = !task.done && task.due && task.due < t;
  const soon = !task.done && task.due && !overdue && diffDays(task.due, t) <= 1;
  const age = task.created ? diffDays(t, task.created) : 0;
  return (
    <div class={`task ${task.done ? 'done' : ''}`}>
      <button
        class={`check ${task.done ? 'on' : ''}`}
        aria-label={task.done ? '标记为未完成' : '完成'}
        onClick={() => {
          toggleTask(task.id);
          if (!task.done) toast('完成一件 ✓');
        }}
      >
        <IconCheck />
      </button>
      <div class="task-body" onClick={() => onOpen(task)}>
        <div class="task-text">{task.text}</div>
        {(task.due || task.tags.length > 0 || (!task.done && age >= 7) || task.note || task.done) && (
          <div class="task-meta">
            {task.due && !task.done && (
              <span class={overdue ? 'overdue' : soon ? 'soon' : ''}>
                {overdue ? `逾期 ${diffDays(t, task.due)} 天` : friendlyDate(task.due)}
              </span>
            )}
            {task.done && task.doneAt && <span>{friendlyDate(task.doneAt)}完成</span>}
            {!task.done && age >= 7 && <span>已放了 {age} 天</span>}
            {task.tags.map((tag) => (
              <span class="tag">#{tag}</span>
            ))}
            {task.note && <span>📝</span>}
          </div>
        )}
      </div>
    </div>
  );
}

/** 快速添加：识别「明天」「周五」「11/7」和 #标签 */
export function QuickAdd({ defaultDue, placeholder }: { defaultDue?: string; placeholder?: string }) {
  const [text, setText] = useState('');
  const parsed = parseInput(text, defaultDue);
  const submit = () => {
    if (!parsed.text) return;
    addTask({ text: parsed.text, due: parsed.due, tags: parsed.tags });
    setText('');
  };
  return (
    <div>
      <div class="flash-input">
        <input
          class="input"
          value={text}
          placeholder={placeholder ?? '例：周五 交报告 #工作'}
          enterKeyHint="done"
          onInput={(e) => setText((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.isComposing && submit()}
        />
        <button class="btn primary" style="padding:0 12px" onClick={submit} aria-label="添加">
          <IconPlus />
        </button>
      </div>
      {text.trim() && (parsed.due || parsed.tags.length > 0) && (
        <div class="add-preview">
          {parsed.due && <span class="chip active">📅 {friendlyDate(parsed.due)}</span>}
          {parsed.tags.map((t) => (
            <span class="chip">#{t}</span>
          ))}
        </div>
      )}
    </div>
  );
}

function parseInput(raw: string, defaultDue?: string) {
  const { tags, rest } = extractTags(raw.trim());
  const { due, rest: text } = extractDue(rest);
  return { text, due: due ?? defaultDue, tags };
}

export function TaskEditor({ task, onClose }: { task: Task; onClose: () => void }) {
  const [text, setText] = useState(task.text);
  const [due, setDue] = useState(task.due ?? '');
  const [tags, setTags] = useState(task.tags.join(' '));
  const [note, setNote] = useState(task.note ?? '');
  const t = today();
  const save = () => {
    if (!text.trim()) return onClose();
    updateTask(task.id, {
      text: text.trim(),
      due: due || undefined,
      tags: tags.split(/[\s,，#]+/).filter(Boolean),
      note: note.trim() || undefined,
    });
    onClose();
  };
  return (
    <Sheet onClose={save}>
      <AutoTextarea class="title-input" value={text} onValue={setText} style="font-size:18px" />
      <div class="field">
        <label>截止日期</label>
        <div class="chips">
          {[
            ['今天', t],
            ['明天', addDays(t, 1)],
            ['下周一', addDays(weekStart(t), 7)],
          ].map(([l, d]) => (
            <button class={`chip ${due === d ? 'active' : ''}`} onClick={() => setDue(d)}>
              {l}
            </button>
          ))}
          <input type="date" class="chip" value={due} onInput={(e) => setDue((e.target as HTMLInputElement).value)} />
          {due && (
            <button class="chip" onClick={() => setDue('')}>
              清除
            </button>
          )}
        </div>
      </div>
      <div class="field">
        <label>标签</label>
        <input class="input" value={tags} placeholder="用空格分隔，比如：工作 健康" onInput={(e) => setTags((e.target as HTMLInputElement).value)} />
      </div>
      <div class="field">
        <label>备注</label>
        <AutoTextarea value={note} onValue={setNote} minRows={2} placeholder="补充说明、下一步……" />
      </div>
      <div class="row small muted">
        记于 {task.created || '—'}
        {task.doneAt && ` · ${task.doneAt} 完成`}
      </div>
      <div class="row">
        <button
          class="btn danger"
          onClick={() => {
            if (confirm('删除这条待办？')) {
              removeTask(task.id);
              onClose();
            }
          }}
        >
          <IconTrash />
          删除
        </button>
        <div class="spacer" />
        <button class="btn primary" onClick={save}>
          完成
        </button>
      </div>
    </Sheet>
  );
}
