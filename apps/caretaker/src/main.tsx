import React from 'react';
import ReactDOM from 'react-dom/client';
import { CaretakerApp } from './CaretakerApp.js';
import '../../../packages/shared/src/ui/shared.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <CaretakerApp />
  </React.StrictMode>
);
