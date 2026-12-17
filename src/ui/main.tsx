import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { DashboardApp } from './App.js';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <DashboardApp />
    </React.StrictMode>
  );
}
