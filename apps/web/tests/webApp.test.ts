import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { App } from '../src/App.js';
import { NerMindStore } from '@ner-mind/shared';

describe('NER-MIND Caretaker Web Dashboard Smoke Check', () => {
  beforeEach(() => {
    let store: Record<string, string> = {};
    (global as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store[k] || null,
      setItem: (k: string, v: string) => { store[k] = String(v); },
      removeItem: (k: string) => { delete store[k]; },
      clear: () => { store = {}; },
      key: (i: number) => Object.keys(store)[i] || null,
      get length() { return Object.keys(store).length; },
    };
    NerMindStore.clearLocalMirrorForTesting();
  });

  it('renders Caretaker Web Portal login and full responsive dashboard after sign-in', async () => {
    const authHtml = renderToString(React.createElement(App));
    expect(authHtml).toContain('WEB PORTAL');
    expect(authHtml).toContain('Caretaker Sign In');

    const cg = await NerMindStore.registerCaretaker('webcg@test.org', 'Pass1234!', 'Pranjal');
    const pat = await NerMindStore.createPatientProfile({
      caregiverUid: cg.uid,
      caregiverName: cg.displayName,
      name: 'Bhaben Sharma',
      dateOfBirth: '1956-05-15',
      locality: 'Guwahati',
      caretakerPin: '1234',
    });

    const webDash = renderToString(React.createElement(App));
    expect(webDash).toContain('Caretaker Web Dashboard');
    expect(webDash).toContain(pat.name);
    expect(webDash).toContain('Patient Activity');
    expect(webDash).toContain('Control');
  });
});
