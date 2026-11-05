import { useState } from 'preact/hooks';
import { filesVersion } from '../lib/store';
import { createNote, getNote, getNotes, saveNote, deleteFile, readFile, writeFile } from '../lib/data';
import { splitFrontmatter, joinFrontmatter } from '../lib/markdown';
import { friendlyDate } from '../lib/dates';
import { AutoTextarea, Markdown, TopBar, useDraft } from '../components/ui';
import { IconEye, IconLeft, IconPen, IconPlus, IconSearch, IconTrash } from '../components/icons';
import { back, navigate } from '../router';

export function Notes() {
  filesVersion.value;
  const [q, setQ] = useState('');
  const notes = getNotes();
  const kw = q.trim().toLowerCase();
  const list = kw ? notes.filter((n) => (n.title + '\n' + n.body).toLowerCase().includes(kw)) : notes;
  return (
    <>
      <TopBar
        title="笔记"
        sub={`${notes.length} 篇`}
        right={
          <button class="btn primary small" onClick={() => navigate('#/note/' + createNote())}>
            <IconPlus />
            新建
          </button>
        }
      />
      <div class="page">
        <div class="row" style="position:relative">
          <span style="position:absolute;left:12px;top:11px;width:18px;height:18px;color:var(--muted)">
            <IconSearch />
          </span>
          <input class="input" style="padding-left:38px" value={q} placeholder="搜索标题和内容" onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </div>
        {list.length === 0 && (
          <div class="empty">{kw ? '没有找到' : '还没有笔记。读书摘录、想法、清单……都可以放在这里。'}</div>
        )}
        {list.map((n) => (
          <button class="note-item" onClick={() => navigate('#/note/' + n.path)}>
            <h3>{n.title}</h3>
            <p>{n.body.replace(/^#.*$/m, '').replace(/[#>*`\-\[\]]/g, '').trim() || '空白笔记'}</p>
            <div class="meta">
              <span>{n.updated ? friendlyDate(n.updated) : ''}</span>
              {n.tags.slice(0, 4).map((t) => (
                <span class="tag">#{t}</span>
              ))}
            </div>
          </button>
        ))}
      </div>
    </>
  );
}

export function NoteEditor({ path }: { path: string }) {
  filesVersion.value;
  const note = getNote(path);
  const [title, setTitle, flushTitle] = useDraft(note?.title ?? '', (v) => {
    const n = getNote(path);
    if (n && n.title !== (v.trim() || '无标题')) saveNote({ ...n, title: v.trim() || '无标题' });
  });
  if (!note) return <Missing backTo="#/notes" />;
  return (
    <DocShell
      backTo="#/notes"
      body={note.body}
      onSave={(body) => {
        const n = getNote(path);
        if (n && n.body.trim() !== body.trim()) saveNote({ ...n, body });
      }}
      onDelete={() => {
        if (confirm(`删除笔记「${note.title}」？`)) {
          deleteFile(path);
          back('#/notes');
        }
      }}
      header={
        <input class="title-input" value={title} placeholder="标题" onInput={(e) => setTitle((e.target as HTMLInputElement).value)} onBlur={flushTitle} />
      }
      meta={`创建于 ${note.created} · 正文里写 #标签 即可分类`}
    />
  );
}

/** 通用的 Markdown 页面编辑（关于我、周复盘等）。保留 frontmatter 不展示。 */
export function PageEditor({ path, title, backTo, hint }: { path: string; title: string; backTo: string; hint?: string }) {
  filesVersion.value;
  const src = readFile(path) ?? '';
  const { fm, body } = splitFrontmatter(src);
  return (
    <DocShell
      backTo={backTo}
      title={title}
      body={body}
      onSave={(b) => {
        const cur = splitFrontmatter(readFile(path) ?? '');
        if (cur.body.trim() !== b.trim() || readFile(path) === undefined) writeFile(path, joinFrontmatter(cur.fm ?? fm, b));
      }}
      meta={hint}
    />
  );
}

function DocShell(props: {
  backTo: string;
  title?: string;
  header?: preact.ComponentChildren;
  body: string;
  onSave: (body: string) => void;
  onDelete?: () => void;
  meta?: string;
  startInPreview?: boolean;
}) {
  const [preview, setPreview] = useState(!!props.startInPreview);
  const [body, setBody, flush] = useDraft(props.body, props.onSave, 700);
  return (
    <>
      <TopBar
        title={props.title ?? ''}
        left={
          <button
            class="icon-btn"
            aria-label="返回"
            onClick={() => {
              flush();
              back(props.backTo);
            }}
          >
            <IconLeft />
          </button>
        }
        right={
          <>
            <button
              class="icon-btn"
              aria-label={preview ? '编辑' : '预览'}
              onClick={() => {
                flush();
                setPreview(!preview);
              }}
            >
              {preview ? <IconPen /> : <IconEye />}
            </button>
            {props.onDelete && (
              <button class="icon-btn" aria-label="删除" onClick={props.onDelete}>
                <IconTrash />
              </button>
            )}
          </>
        }
      />
      <div class="page">
        <section class="card editor-card">
          {props.header && <div style="margin-bottom:10px">{props.header}</div>}
          {preview ? (
            <div onClick={() => setPreview(false)}>{body.trim() ? <Markdown text={body} /> : <div class="empty">空白，点一下开始写</div>}</div>
          ) : (
            <AutoTextarea class="bare" value={body} onValue={setBody} onBlur={flush} minRows={12} placeholder="开始写……支持 Markdown：# 标题、- 列表、**加粗**" />
          )}
        </section>
        {props.meta && <div class="small muted" style="padding:0 4px">{props.meta}</div>}
      </div>
    </>
  );
}

function Missing({ backTo }: { backTo: string }) {
  return (
    <>
      <TopBar
        title="找不到"
        left={
          <button class="icon-btn" onClick={() => back(backTo)}>
            <IconLeft />
          </button>
        }
      />
      <div class="empty">这个页面不存在，可能已在另一台设备上删除。</div>
    </>
  );
}
