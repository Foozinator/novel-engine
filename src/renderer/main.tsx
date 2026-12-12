import { createRoot } from 'react-dom/client';
import '@fontsource-variable/fraunces';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './styles/globals.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element not found');
}

async function start(): Promise<void> {
  // The desktop preload provides `window.novelEngine`. In a browser served by
  // the headless server (#73) there is none, so install the web bridge first.
  // The app is imported afterwards so no module reads the runtime too early.
  if (!window.novelEngine) {
    const { installWebBridge } = await import('./bridge/web');
    await installWebBridge();
  }
  const { App } = await import('./App');
  createRoot(rootElement as HTMLElement).render(<App />);
}

void start();
