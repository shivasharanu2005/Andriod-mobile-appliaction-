import { describe, it, expect, beforeEach } from 'vitest';
import {
  ALL_GAMES,
  computeCaretakerActivityAnalytics,
  NerMindStore,
  normalizePhoneToE164,
} from '../src/index.js';

describe('Two-App Sync Flow: Caretaker <-> Patient (Offline/Cloud Store)', () => {
  beforeEach(() => {
    let store: Record<string, string> = {};
    (global as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store[k] || null,
      setItem: (k: string, v: string) => {
        store[k] = String(v);
      },
      removeItem: (k: string) => {
        delete store[k];
      },
      clear: () => {
        store = {};
      },
      key: (i: number) => Object.keys(store)[i] || null,
      get length() {
        return Object.keys(store).length;
      },
    };
    NerMindStore.clearLocalMirrorForTesting();
  });

  it('links patient device directly, enforces Caretaker PIN to verify or unlink, syncs game toggles/settings, records gameplay + reminders + SOS/call logs into real Caretaker analytics', async () => {
    // 1. Caretaker registers & creates patient profile with Caretaker PIN
    const caretaker = await NerMindStore.registerCaretaker(
      'pranjal@nermind.org',
      'SecureCare123!',
      'Pranjal Sharma'
    );
    const createdPatient = await NerMindStore.createPatientProfile({
      caregiverUid: caretaker.uid,
      caregiverName: caretaker.displayName,
      name: 'Bhaben Sharma',
      dateOfBirth: '1956-05-15',
      locality: 'Guwahati',
      preferredLanguage: 'en',
      caretakerPin: '5678',
    });
    expect(createdPatient.caretakerPinHash).toBeTruthy();

    // 2. Invalid PIN formats or unauthorized linking fail cleanly
    await expect(
      NerMindStore.linkPatientDevice({
        patientId: createdPatient.id,
        caregiverUid: caretaker.uid,
        pin: '12ab',
      })
    ).rejects.toThrow(/INVALID_CARETAKER_PIN/);

    // 3. Caretaker links patient device directly once -> creates devices/{deviceId} + saves patientId locally
    const linked = await NerMindStore.linkPatientDevice({
      patientId: createdPatient.id,
      caregiverUid: caretaker.uid,
      pin: '5678',
    });
    expect(linked.id).toBe(createdPatient.id);
    const localLink = NerMindStore.getLinkedDevice();
    expect(localLink?.patientId).toBe(createdPatient.id);
    expect(localLink?.deviceId).toBeTruthy();
    expect(NerMindStore.verifyCaretakerPin(createdPatient.id, '0000', linked)).toBe(false);
    expect(NerMindStore.verifyCaretakerPin(createdPatient.id, '5678', linked)).toBe(true);
    expect(NerMindStore.getConnectionStatus().shortLabel).toBe('Local Only');

    // Subscribe to live Patient bundle
    let latestBundle: any = null;
    const unsub = NerMindStore.subscribePatientBundle(createdPatient.id, (b) => {
      latestBundle = b;
    });

    // 4. Caretaker disables a game ('musicMemory') & changes language to 'hi' + adds contact & photo & reminder
    await NerMindStore.updatePatientSettings(createdPatient.id, {
      preferredLanguage: 'hi',
      enabledGames: {
        ...createdPatient.enabledGames,
        musicMemory: false,
      },
    });
    await NerMindStore.saveContact(createdPatient.id, caretaker.uid, {
      name: 'Pranjal Sharma',
      relationship: 'Son',
      phone: '+91 98640 12345',
      isPrimary: true,
      isSosContact: true,
    });
    const famPhoto = await NerMindStore.saveFamilyPhoto(createdPatient.id, caretaker.uid, {
      name: 'Priya Sharma',
      relationship: 'Daughter',
      category: 'family',
      description: 'Calls every evening',
      photoDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      includeInGame: true,
    });
    const reminder = await NerMindStore.saveReminder(createdPatient.id, caretaker.uid, {
      title: 'Evening BP Medicine',
      category: 'medicine',
      icon: '💊',
      time: '08:00 PM',
      recurrence: 'daily',
      enabled: true,
      instructions: 'With warm water',
    });

    expect(latestBundle.patient.preferredLanguage).toBe('hi');
    const visibleGames = ALL_GAMES.filter(
      (g) => latestBundle.patient.enabledGames[g.id] !== false
    );
    expect(visibleGames.some((g) => g.id === 'musicMemory')).toBe(false);
    expect(visibleGames.length).toBe(9);

    // 5. Patient plays games (including Family Recognition), marks reminder done, triggers SOS, logs call
    const startIso = new Date().toISOString();
    await NerMindStore.recordGameSession(createdPatient.id, caretaker.uid, {
      gameId: 'virtualShopping',
      gameName: 'Virtual Shopping',
      cognitiveDomain: 'executive',
      startTime: startIso,
      endTime: new Date().toISOString(),
      timeTakenMs: 25000,
      scorePct: 100,
      correctAnswers: 3,
      wrongAnswers: 0,
      skippedCount: 0,
      hintsUsed: 0,
      completed: true,
    });
    await NerMindStore.recordGameSession(createdPatient.id, caretaker.uid, {
      gameId: 'familyRecognition',
      gameName: 'Family Recognition',
      cognitiveDomain: 'memory',
      startTime: startIso,
      endTime: new Date().toISOString(),
      timeTakenMs: 18000,
      scorePct: 100,
      correctAnswers: 2,
      wrongAnswers: 0,
      skippedCount: 0,
      hintsUsed: 0,
      completed: true,
      familyResults: [
        {
          memberId: famPhoto.id,
          memberName: famPhoto.name,
          relationship: famPhoto.relationship,
          selectedName: famPhoto.name,
          isCorrect: true,
          responseTimeMs: 2400,
          hintUsed: false,
        },
      ],
    });
    // Trigger sharp score drop alert automatically (>25% below prior avg 100%)
    await NerMindStore.recordGameSession(createdPatient.id, caretaker.uid, {
      gameId: 'wordArrangement',
      gameName: 'Word Arrangement',
      cognitiveDomain: 'language',
      startTime: startIso,
      endTime: new Date().toISOString(),
      timeTakenMs: 40000,
      scorePct: 30,
      correctAnswers: 1,
      wrongAnswers: 2,
      skippedCount: 0,
      hintsUsed: 2,
      completed: true,
    });

    await NerMindStore.updateReminderStatus(createdPatient.id, reminder.id, 'done');
    await NerMindStore.createAlert(createdPatient.id, caretaker.uid, {
      type: 'sos',
      severity: 'critical',
      title: 'URGENT PATIENT SOS',
      message: 'Bhaben Sharma pressed SOS.',
    });
    const normPhone = normalizePhoneToE164('9864012345');
    expect(normPhone.telUri).toBe('tel:+919864012345');
    await NerMindStore.recordCallLog(createdPatient.id, caretaker.uid, {
      initiatedBy: 'patient',
      contactId: 'cnt_1',
      contactName: 'Pranjal Sharma',
      phone: normPhone.displayFormatted,
      channel: 'tel',
      status: 'dialed',
    });

    // 6. Verify Caretaker sees ALL recorded unified activity, settings, device record, alerts & call logs
    expect(latestBundle.devices.some((d: any) => d.deviceId === localLink?.deviceId && d.status === 'linked')).toBe(true);
    expect(latestBundle.settings.enabledGames.musicMemory).toBe(false);
    expect(latestBundle.activities.some((a: any) => a.kind === 'reminder_done')).toBe(true);
    expect(latestBundle.activities.some((a: any) => a.kind === 'sos')).toBe(true);
    expect(latestBundle.activities.some((a: any) => a.kind === 'call')).toBe(true);
    expect(latestBundle.gameSessions.length).toBe(3);
    expect(latestBundle.alerts.some((a: any) => a.type === 'sos')).toBe(true);
    expect(latestBundle.alerts.some((a: any) => a.type === 'score_drop')).toBe(true);
    expect(latestBundle.callLogs.length).toBe(1);
    expect(latestBundle.reminders[0].status).toBe('done');

    const analytics = computeCaretakerActivityAnalytics(
      latestBundle.gameSessions,
      latestBundle.reminders,
      latestBundle.familyPhotos
    );
    expect(analytics.totalGamesPlayed).toBe(3);
    expect(analytics.overallAccuracyPct).toBe(75); // 6 correct / 8 attempted
    expect(analytics.reminderAdherencePct).toBe(100);
    expect(analytics.recognitionAccuracyPct).toBe(100);
    expect(analytics.scoreTrendPoints.length).toBe(3);

    // 7. Verify all 10 games can record real sessions and Caretaker sees each game's activity
    for (const g of ALL_GAMES) {
      if (['virtualShopping', 'familyRecognition', 'wordArrangement'].includes(g.id)) continue;
      await NerMindStore.recordGameSession(createdPatient.id, caretaker.uid, {
        gameId: g.id,
        gameName: g.title,
        cognitiveDomain: g.domain,
        startTime: startIso,
        endTime: new Date().toISOString(),
        timeTakenMs: 12000,
        scorePct: 80,
        correctAnswers: 4,
        wrongAnswers: 1,
        skippedCount: 0,
        hintsUsed: 0,
        completed: true,
      });
    }
    expect(latestBundle.gameSessions.length).toBe(ALL_GAMES.length);
    const persisted = await NerMindStore.hydrateDeviceSession();
    expect(persisted?.patientId).toBe(createdPatient.id);

    // 8. Wrong PIN cannot unlink; valid Caretaker PIN unlinks cleanly
    await expect(NerMindStore.unlinkPatientDevice(createdPatient.id, '9999')).rejects.toThrow(
      /INVALID_CARETAKER_PIN/
    );
    expect(NerMindStore.getLinkedDevice()?.patientId).toBe(createdPatient.id);

    await NerMindStore.unlinkPatientDevice(createdPatient.id, '5678');
    expect(NerMindStore.getLinkedDevice()).toBeNull();

    unsub();
  });
});
