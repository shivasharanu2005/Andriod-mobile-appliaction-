import React from 'react';
import ReactDOM from 'react-dom/client';
import { PatientApp } from './PatientApp.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import '../../../packages/shared/src/ui/shared.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <PatientApp />
    </ErrorBoundary>
  </React.StrictMode>
);
