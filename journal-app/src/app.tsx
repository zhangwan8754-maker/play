import { route, navigate } from './router';
import { ready } from './lib/store';
import { ABOUT_PAGES } from './lib/data';
import { Today } from './views/Today';
import { Tasks } from './views/Tasks';
import { Notes, NoteEditor, PageEditor } from './views/Notes';
import { Review } from './views/Review';
import { Me, Settings, ClaudeGuide } from './views/Me';
import { Toast } from './components/ui';
import { IconMe, IconNotes, IconReview, IconTasks, IconToday } from './components/icons';

const TABS = [
  { name: 'today', label: '今天', icon: IconToday },
  { name: 'tasks', label: '待办', icon: IconTasks },
  { name: 'notes', label: '笔记', icon: IconNotes, also: ['note'] },
  { name: 'review', label: '复盘', icon: IconReview },
  { name: 'me', label: '我', icon: IconMe, also: ['settings', 'claude'] },
];

export function App() {
  if (!ready.value) return null;
  const { name, arg } = route.value;
  let view;
  switch (name) {
    case 'tasks':
      view = <Tasks />;
      break;
    case 'notes':
      view = <Notes />;
      break;
    case 'note':
      view = <NoteEditor key={arg} path={arg} />;
      break;
    case 'review':
      view = <Review />;
      break;
    case 'me':
      view = <Me />;
      break;
    case 'settings':
      view = <Settings />;
      break;
    case 'claude':
      view = <ClaudeGuide />;
      break;
    case 'page': {
      const about = ABOUT_PAGES.find((p) => p.path === arg);
      const isReview = arg.startsWith('reviews/');
      view = (
        <PageEditor
          key={arg}
          path={arg}
          title={about?.title ?? (isReview ? arg.replace(/^reviews\/|\.md$/g, '') + ' 周复盘' : arg)}
          backTo={isReview ? '#/review' : '#/me'}
          hint={about ? `提示：${about.hint}。写得越具体，复盘时 AI 越懂你。` : undefined}
        />
      );
      break;
    }
    default:
      view = <Today />;
  }
  const active = TABS.find((t) => t.name === name || t.also?.includes(name) || (name === 'page' && t.name === (arg.startsWith('reviews/') ? 'review' : 'me')))?.name ?? 'today';
  return (
    <div class="app">
      {view}
      <nav class="tabbar">
        <div class="tabbar-inner">
          {TABS.map((t) => (
            <button class={`tab ${active === t.name ? 'active' : ''}`} onClick={() => navigate('#/' + t.name)} aria-current={active === t.name ? 'page' : undefined}>
              <t.icon />
              {t.label}
            </button>
          ))}
        </div>
      </nav>
      <Toast />
    </div>
  );
}
