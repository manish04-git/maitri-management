import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import ErrorBoundary from './components/common/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import './index.css';
import { isConfigured } from './services/firebase';

const setup = (
  <div className="mx-auto max-w-lg p-10"><h1 className="text-xl font-bold">Firebase is not configured</h1>
    <p className="mt-2">Copy <code>.env.example</code> to <code>.env.local</code>, fill in your Firebase web app values and restart. See README.md.</p></div>
);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>{isConfigured ? <AuthProvider><BrowserRouter><App /></BrowserRouter></AuthProvider> : setup}</ErrorBoundary>
  </StrictMode>,
);
