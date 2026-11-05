// 极简 hash 路由：#/today  #/tasks  #/notes  #/note/<path>  #/review  #/me  #/page/<path>  #/settings
import { signal } from '@preact/signals';

const parse = () => {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const i = h.indexOf('/');
  return i < 0 ? { name: h || 'today', arg: '' } : { name: h.slice(0, i), arg: h.slice(i + 1) };
};

export const route = signal(parse());
window.addEventListener('hashchange', () => {
  route.value = parse();
  window.scrollTo(0, 0);
});

export function navigate(hash: string) {
  location.hash = hash;
}

/** 返回上一级（替换当前记录，避免安卓返回键在页面间来回跳） */
export function back(fallback: string) {
  location.replace(fallback);
}
