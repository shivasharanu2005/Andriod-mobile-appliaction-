import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { CaretakerApp } from '../src/CaretakerApp.js';
import { NerMindStore } from '@ner-mind/shared';

describe('NER-MIND Caretaker App Render Smoke Check', () => {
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

  it('renders Caretaker sign-in gate cleanly and Overview with device link status after login + patient creation', async () => {
    const authHtml = renderToString(React.createElement(CaretakerApp));
    expect(authHtml).toContain('Caretaker Sign In');

    const cg = await NerMindStore.registerCaretaker('cg@test.org', 'Pass1234!', 'Pranjal');
    const pat = await NerMindStore.createPatientProfile({
      caregiverUid: cg.uid,
      caregiverName: cg.displayName,
      name: 'Bhaben Sharma',
      dateOfBirth: '1956-05-15',
      locality: 'Guwahati',
      caretakerPin: '4321',
    });

    const dashBeforeLink = renderToString(React.createElement(CaretakerApp));
    expect(dashBeforeLink).toContain('Bhaben Sharma');
    expect(dashBeforeLink).toContain('Not Linked');
    expect(dashBeforeLink).toContain('Overview');
    expect(dashBeforeLink).toContain('Patient Activity');
    expect(dashBeforeLink).toContain('Control');
    expect(dashBeforeLink).toContain('Reminders');
    expect(dashBeforeLink).toContain('Alerts');
    expect(dashBeforeLink).toContain('Settings');

    await NerMindStore.linkPatientDevice({
      patientId: pat.id,
      caregiverUid: cg.uid,
      pin: '4321',
    });

    const dashAfterLink = renderToString(React.createElement(CaretakerApp));
    expect(dashAfterLink).toContain('Patient Device Linked');
  });
});
