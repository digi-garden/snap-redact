import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { isMac } from './lib/browser/platform';
import './index.css';

const container = document.getElementById('root');
if (container === null) {
  throw new Error('#root が見つかりません');
}

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary mac={isMac()}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
