import { render } from 'preact';
import { App } from './app';
import { initStore } from './lib/store';
import './styles.css';

render(<App />, document.getElementById('app')!);
void initStore();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
