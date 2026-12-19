import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { PatientApp } from '../src/PatientApp.js';
import { ErrorBoundary } from '../src/components/ErrorBoundary.js';
import { NerMindStore, ALL_GAMES } from '@ner-mind/shared';

describe('NER-MIND Patient App Startup, Persistence & Flow Check', () => {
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

  it('renders Caretaker setup initially, persists link across restarts, honors 10-game controls, and recovers cleanly in ErrorBoundary', async () => {
    const setupHtml = renderToString(
      React.createElement(ErrorBoundary, null, React.createElement(PatientApp))
    );
    expect(setupHtml).toContain('Caretaker setup');
    expect(setupHtml).not.toContain('6-digit');

    const cg = await NerMindStore.registerCaretaker('cg@test.org', 'Pass1234!', 'Pranjal');
    const pat = await NerMindStore.createPatientProfile({
      caregiverUid: cg.uid,
      caregiverName: cg.displayName,
      name: 'Bhaben Sharma',
      dateOfBirth: '1956-05-15',
      locality: 'Guwahati',
      caretakerPin: '7890',
    });

    expect(ALL_GAMES.length).toBe(10);

    await NerMindStore.updatePatientSettings(pat.id, {
      enabledGames: {
        ...pat.enabledGames,
        wordArrangement: false,
      },
    });
    await NerMindStore.linkPatientDevice({
      patientId: pat.id,
      caregiverUid: cg.uid,
      pin: '7890',
    });

    // Simulate cold relaunch / hydration
    const hydrated = await NerMindStore.hydrateDeviceSession();
    expect(hydrated?.patientId).toBe(pat.id);

    const homeHtml = renderToString(
      React.createElement(ErrorBoundary, null, React.createElement(PatientApp))
    );
    expect(homeHtml).toContain('Bhaben Sharma');
    expect(homeHtml).toContain('Call Caregiver');
    expect(homeHtml).toContain('SOS');
    expect(homeHtml).toContain('Settings');
    expect(homeHtml).toContain('Virtual Shopping');
    expect(homeHtml).toContain('Safety Simulator');
    expect(homeHtml).toContain('Music Memory');
    expect(homeHtml).not.toContain('Word Arrangement');

    // ErrorBoundary fallback verification
    const boundary = new ErrorBoundary({ children: null });
    const derived = ErrorBoundary.getDerivedStateFromError(new Error('Test startup failure'));
    boundary.state = derived;
    const errorHtml = renderToString(boundary.render() as React.ReactElement);
    expect(errorHtml).toContain('Retry Opening App');
    expect(errorHtml).toContain('Test startup failure');
  });
});
