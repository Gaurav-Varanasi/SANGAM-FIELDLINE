import { createRoot } from 'react-dom/client';
import { APIProvider } from '@vis.gl/react-google-maps';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { GMP_QUOTA_EVENT } from './utils/mapsHelpers.ts';
import './index.css';

registerSW({ immediate: true });

// Tier 1 Google Maps Platform quota & auth failure listener
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent(GMP_QUOTA_EVENT));
};

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError')
  ) {
    window.dispatchEvent(new CustomEvent(GMP_QUOTA_EVENT));
  }
};

const GOOGLE_MAPS_API_KEY =
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ??
  '';

const appTree = (
  <ErrorBoundary>
    {GOOGLE_MAPS_API_KEY ? (
      <APIProvider
        apiKey={GOOGLE_MAPS_API_KEY}
        language="en"
        region="US"
      >
        <App />
      </APIProvider>
    ) : (
      <App />
    )}
  </ErrorBoundary>
);

createRoot(document.getElementById('root')!).render(appTree);
