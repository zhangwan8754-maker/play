import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, JSX } from 'preact';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { syncState, sync, config } from '../lib/store';
import { IconAlert, IconCloud, IconOffline, IconSync } from './icons';
import { navigate } from '../router';

/* ---------- 草稿：输入时先存在组件里，停顿后再写入存储 ---------- */

export function useDraft(external: string, save: (v: string) => void, delay = 500): [string, (v: string) => void, () => void] {
  const [local, setLocal] = useState(external);
  const pending = useRef(false);
  const timer = useRef<number>(0);
  const saveRef = useRef(save);
  saveRef.current = save;
  const localRef = useRef(local);
  localRef.current = local;

  useEffect(() => {
    // 外部（比如另一台设备同步过来）变化时更新；忽略首尾空白差异
    if (!pending.current && external.trim() !== localRef.current.trim()) setLocal(external);
  }, [external]);

  const flush = () => {
    clearTimeout(timer.current);
    if (pending.current) {
      pending.current = false;
      saveRef.current(localRef.current);
    }
  };
  useEffect(() => flush, []); // 卸载时保存

  const update = (v: string) => {
    setLocal(v);
    localRef.current = v;
    pending.current = true;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, delay);
  };
  return [local, update, flush];
}

/* ---------- 自动增高的输入框 ---------- */

export function AutoTextarea(props: JSX.TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string; onValue: (v: string) => void; minRows?: number }) {
  const { onValue, minRows = 1, class: cls, ...rest } = props;
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 2 + 'px';
  }, [props.value]);
  return (
    <textarea
      {...rest}
      ref={ref}
      rows={minRows}
      class={`textarea ${cls ?? ''}`}
      onInput={(e) => onValue((e.target as HTMLTextAreaElement).value)}
    />
  );
}

/* ---------- 底部弹层 ---------- */

export function Sheet(props: { onClose: () => void; children: ComponentChildren }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div class="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div class="sheet" role="dialog">
        <div class="grip" />
        {props.children}
      </div>
    </div>
  );
}

/* ---------- 提示 ---------- */

const toastMsg = signal<string | null>(null);
let toastTimer = 0;
export function toast(msg: string) {
  toastMsg.value = msg;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toastMsg.value = null), 2200);
}
export function Toast() {
  return toastMsg.value ? <div class="toast">{toastMsg.value}</div> : null;
}

/* ---------- Markdown 渲染 ---------- */

export function Markdown({ text }: { text: string }) {
  const html = DOMPurify.sanitize(marked.parse(text, { async: false, breaks: true, gfm: true }) as string);
  return <div class="md" dangerouslySetInnerHTML={{ __html: html }} />;
}

/* ---------- 同步状态 ---------- */

export function SyncBadge() {
  const s = syncState.value;
  if (!config.value)
    return (
      <button class="sync error" onClick={() => navigate('#/settings')}>
        <IconOffline />
        仅本机
      </button>
    );
  const map = {
    syncing: { cls: 'syncing', icon: <IconSync />, text: '同步中' },
    idle: { cls: s.pending ? '' : 'ok', icon: <IconCloud />, text: s.pending ? `${s.pending} 项待同步` : '已同步' },
    offline: { cls: '', icon: <IconOffline />, text: s.pending ? `离线 · ${s.pending} 项待同步` : '离线' },
    error: { cls: 'error', icon: <IconAlert />, text: '同步出错' },
    unconfigured: { cls: 'error', icon: <IconOffline />, text: '仅本机' },
  }[s.status];
  return (
    <button
      class={`sync ${map.cls}`}
      title={s.message ?? ''}
      onClick={() => {
        if (s.status === 'error') toast(s.message ?? '同步出错');
        void sync();
      }}
    >
      {map.icon}
      {map.text}
    </button>
  );
}

export function TopBar(props: { title: ComponentChildren; sub?: string; left?: ComponentChildren; right?: ComponentChildren }) {
  return (
    <header class="topbar">
      {props.left}
      <h1>
        {props.title}
        {props.sub && <span class="sub">{props.sub}</span>}
      </h1>
      {props.right}
      <SyncBadge />
    </header>
  );
}
