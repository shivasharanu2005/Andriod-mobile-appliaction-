import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ALL_GAMES,
  CaretakerUser,
  ConnectionBadge,
  ConnectionStatusInfo,
  ContactDoc,
  dialPhoneNumber,
  EmptyState,
  GameCard,
  GameId,
  GameResultPayload,
  GameRunner,
  isFirebaseConfigured,
  LegacyReminderItem,
  LinkedPatientDeviceRecord,
  LocalizationProvider,
  NerMindStore,
  OfflineStorageService,
  openWhatsAppChatOrCall,
  PatientBundle,
  PatientProfileDoc,
  PrimaryButton,
  registerForPushAlerts,
  ReminderDoc,
  ReminderItem as ReminderRow,
  ReminderNotificationsService,
  SectionHeader,
  SpeechService,
  SupportedAppLanguage,
  THEME_TOKENS,
  useLocalization,
} from '@ner-mind/shared';
import { App as CapApp } from '@capacitor/app';

type PatientView = 'home' | 'reminders' | 'contacts';

function parseTimeMinutes(timeStr: string): number | null {
  const m = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!m) return null;
  let hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  const period = m[3]?.toUpperCase();
  if (period === 'PM' && hh < 12) hh += 12;
  if (period === 'AM' && hh === 12) hh = 0;
  return hh * 60 + mm;
}

function toLegacyReminder(r: ReminderDoc): LegacyReminderItem {
  return {
    id: r.id,
    time: r.time,
    title: r.title,
    defaultTitle: r.title,
    category: r.category,
    recurrence: r.recurrence,
    daysOfWeek: r.daysOfWeek,
    enabled: r.enabled,
    icon: r.icon || '⏰',
    colorBg: '#F0FDFA',
    colorBorder: '#99F6E4',
    prescribedInstructions: r.instructions,
    patientAcknowledged: r.status === 'done',
    caretakerVerified: false,
    snoozedUntil: r.snoozedUntil || undefined,
    snoozeCount: r.snoozeCount || 0,
    isCompleted: r.status === 'done',
  };
}

const PatientInner: React.FC = () => {
  const { language, setLanguage, t } = useLocalization();
  const [booting, setBooting] = useState<boolean>(() => typeof window !== 'undefined');
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState<number>(0);

  const [linkedDevice, setLinkedDevice] = useState<LinkedPatientDeviceRecord | null>(() => {
    try {
      return NerMindStore.getLinkedDevice();
    } catch {
      return null;
    }
  });

  // Caretaker Setup flow state (first-launch only, until Caretaker unlinks with PIN)
  const [setupUser, setSetupUser] = useState<CaretakerUser | null>(() =>
    NerMindStore.getCachedCaretakerUser()
  );
  const [setupAuthReady, setSetupAuthReady] = useState(() => !isFirebaseConfigured());
  const [setupAuthMode, setSetupAuthMode] = useState<'login' | 'signup'>('login');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupName, setSetupName] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [setupBusy, setSetupBusy] = useState(false);

  const [setupPatients, setSetupPatients] = useState<PatientProfileDoc[]>(() =>
    NerMindStore.getCachedCaretakerPatients(NerMindStore.getCachedCaretakerUser()?.uid)
  );
  const [selectedSetupPatientId, setSelectedSetupPatientId] = useState('');
  const [showSetupCreatePatient, setShowSetupCreatePatient] = useState(false);
  const [newPatientName, setNewPatientName] = useState('');
  const [newPatientDob, setNewPatientDob] = useState('1956-05-15');
  const [newPatientLocality, setNewPatientLocality] = useState('Guwahati, Assam');
  const [newPatientLang, setNewPatientLang] = useState<'en' | 'hi' | 'kn'>('en');
  const [setupPin, setSetupPin] = useState('1234');

  // Caretaker PIN-protected Settings / Unlink dialog on linked Patient device
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [caretakerUnlocked, setCaretakerUnlocked] = useState(false);

  const [bundle, setBundle] = useState<PatientBundle>(() => {
    try {
      return NerMindStore.getCachedPatientBundle(linkedDevice?.patientId);
    } catch {
      return {
        patient: null,
        settings: null,
        reminders: [],
        contacts: [],
        familyPhotos: [],
        activities: [],
        gameSessions: [],
        alerts: [],
        callLogs: [],
        devices: [],
      };
    }
  });

  const [view, setView] = useState<PatientView>('home');
  const [activeGameId, setActiveGameId] = useState<GameId | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());
  const [connection, setConnection] = useState<ConnectionStatusInfo>(() =>
    NerMindStore.getConnectionStatus()
  );
  const [banner, setBanner] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [sosConfirmOpen, setSosConfirmOpen] = useState(false);
  const [activeReminderModal, setActiveReminderModal] = useState<ReminderDoc | null>(null);
  const markedMissedRef = useRef<Set<string>>(new Set());
  const tRef = useRef(t);
  tRef.current = t;

  // Clock & Firestore connection/sync listener
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    const unsubConn = NerMindStore.subscribeConnectionStatus((info) => setConnection(info));
    return () => {
      clearInterval(timer);
      unsubConn();
    };
  }, []);

  // Safe startup hydration from native SharedPreferences + WebView storage + IndexedDB
  useEffect(() => {
    let cancelled = false;
    const bootstrap = async () => {
      setBooting(true);
      setFatalError(null);
      try {
        await OfflineStorageService.init().catch((err) => {
          console.warn('[PatientApp] IndexedDB init warning (continuing safely):', err);
        });
        const restored = await NerMindStore.hydrateDeviceSession();
        if (cancelled) return;
        setLinkedDevice(restored);
        if (restored?.patientId) {
          setBundle(NerMindStore.getCachedPatientBundle(restored.patientId));
        }
      } catch (err) {
        if (!cancelled) {
          setFatalError(
            err instanceof Error
              ? err.message
              : 'Unable to initialize local patient storage safely.'
          );
        }
      } finally {
        if (!cancelled) {
          setBooting(false);
        }
      }
    };
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [retryNonce]);

  // Subscribe to Caretaker auth + patient profiles ONLY while in Caretaker Setup (!linkedDevice)
  useEffect(() => {
    if (booting || linkedDevice) return;
    let unsubAuth: (() => void) | undefined;
    try {
      unsubAuth = NerMindStore.subscribeCaretakerAuth((u) => {
        setSetupUser(u);
        setSetupAuthReady(true);
      });
    } catch (err) {
      setSetupAuthReady(true);
      setSetupError(err instanceof Error ? err.message : 'Unable to check caretaker session.');
    }
    return () => unsubAuth?.();
  }, [booting, linkedDevice]);

  useEffect(() => {
    if (booting || linkedDevice || !setupUser) {
      setSetupPatients([]);
      return;
    }
    const unsub = NerMindStore.subscribeCaretakerPatients(setupUser.uid, (list) => {
      setSetupPatients(list);
      if (list.length > 0 && (!selectedSetupPatientId || !list.some((p) => p.id === selectedSetupPatientId))) {
        setSelectedSetupPatientId(list[0].id);
      }
      if (list.length === 0) {
        setShowSetupCreatePatient(true);
      }
    });
    return () => unsub();
  }, [booting, linkedDevice, setupUser, selectedSetupPatientId]);

  // Subscribe to linked Patient's live & offline-cached Firestore bundle (with safe error fallback)
  useEffect(() => {
    if (booting || !linkedDevice?.patientId) return;
    let receivedProfile = Boolean(NerMindStore.getCachedPatientBundle(linkedDevice.patientId).patient);

    const unsub = NerMindStore.subscribePatientBundle(
      linkedDevice.patientId,
      (nextBundle) => {
        if (nextBundle.patient) {
          receivedProfile = true;
          setFatalError(null);
        }
        setBundle(nextBundle);
      },
      (err) => {
        if (!receivedProfile) {
          setFatalError(err.message || 'Unable to load the linked patient profile.');
        }
      }
    );

    const hydrationTimeout = setTimeout(() => {
      if (!receivedProfile) {
        setFatalError(
          `Could not load offline or cloud profile for ${linkedDevice.cachedPatientName}. Tap Retry or use Caretaker PIN Recovery.`
        );
      }
    }, 5000);

    return () => {
      clearTimeout(hydrationTimeout);
      unsub();
    };
  }, [booting, linkedDevice?.patientId, linkedDevice?.cachedPatientName, retryNonce]);

  // Apply Caretaker-controlled language, voice, font size & high contrast live
  useEffect(() => {
    const p = bundle.patient;
    if (!p) return;
    if (p.preferredLanguage && p.preferredLanguage !== language) {
      setLanguage(p.preferredLanguage);
    }
    SpeechService.setEnabled(p.voiceEnabled);
    SpeechService.setLanguage(p.preferredLanguage);

    if (typeof document !== 'undefined') {
      document.documentElement.style.fontSize =
        p.textSize === 'normal' ? '16px' : p.textSize === 'large' ? '18px' : '20px';
      document.body.classList.toggle('ner-mind-high-contrast', Boolean(p.highContrast));
    }

    // If Caretaker disabled the game currently open, close it cleanly
    if (activeGameId && p.enabledGames[activeGameId] === false) {
      setActiveGameId(null);
      setBanner({
        kind: 'info',
        text: 'This activity was paused by your caretaker.',
      });
    }
  }, [bundle.patient, language, setLanguage, activeGameId]);

  // Schedule exact Android OS Local Notifications for active reminders even when app is closed
  useEffect(() => {
    if (!bundle.patient) return;
    const legacyList = bundle.reminders.map(toLegacyReminder);
    const lang = (bundle.patient.preferredLanguage as SupportedAppLanguage) || 'en';
    const translate = (key: string, params?: Record<string, string | number>) =>
      tRef.current(key, params);

    const syncAlarms = async () => {
      try {
        await ReminderNotificationsService.init(lang, translate, {
          onOpenReminder: (remId) => {
            const found = bundle.reminders.find((r) => r.id === remId) || null;
            setActiveReminderModal(found);
            setView('reminders');
          },
          onReminderReceivedForeground: (rem) => {
            if (!rem) return;
            const matched = bundle.reminders.find((r) => r.id === rem.id) || null;
            if (matched) setActiveReminderModal(matched);
          },
        });
        await ReminderNotificationsService.reconcileActivePatientReminders(legacyList, translate);
      } catch (err) {
        console.warn('[PatientApp] Reminder alarm setup warning:', err);
      }
    };

    void syncAlarms();
  }, [bundle.patient, bundle.reminders]);

  // Detect missed reminders (>45m overdue) and notify Caretaker automatically
  useEffect(() => {
    if (!bundle.patient) return;
    const patient = bundle.patient;
    const currentMin = now.getHours() * 60 + now.getMinutes();

    for (const r of bundle.reminders) {
      if (!r.enabled || r.status === 'done' || r.status === 'missed') continue;
      if (markedMissedRef.current.has(r.id)) continue;
      const targetMin = parseTimeMinutes(r.snoozedUntil || r.time);
      if (targetMin !== null && currentMin > targetMin + 45) {
        markedMissedRef.current.add(r.id);
        void NerMindStore.updateReminderStatus(patient.id, r.id, 'missed');
      }
    }
  }, [now, bundle.patient, bundle.reminders]);

  // Register Patient device FCM token only safely when native Firebase is ready
  useEffect(() => {
    if (!bundle.patient) return;
    const pid = bundle.patient.id;
    const existingTokens = bundle.patient.patientFcmTokens || [];
    void registerForPushAlerts(async (token) => {
      if (!existingTokens.includes(token)) {
        await NerMindStore.updatePatientSettings(pid, {
          patientFcmTokens: [...existingTokens, token],
        }).catch(() => {});
      }
    }).catch(() => {});
  }, [bundle.patient?.id]);

  // Hardware Android Back Button
  useEffect(() => {
    let listener: { remove: () => void } | null = null;
    void CapApp.addListener('backButton', () => {
      if (pinModalOpen) {
        setPinModalOpen(false);
        setCaretakerUnlocked(false);
        setPinInput('');
        setPinError(null);
        return;
      }
      if (activeReminderModal) {
        setActiveReminderModal(null);
        return;
      }
      if (sosConfirmOpen) {
        setSosConfirmOpen(false);
        return;
      }
      if (activeGameId) {
        setActiveGameId(null);
        return;
      }
      if (view !== 'home') {
        setView('home');
        return;
      }
      void CapApp.exitApp();
    })
      .then((l) => {
        listener = l;
      })
      .catch(() => {});

    return () => {
      listener?.remove();
    };
  }, [pinModalOpen, activeReminderModal, sosConfirmOpen, activeGameId, view]);

  const handleSetupAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError(null);
    setSetupBusy(true);
    try {
      const signed =
        setupAuthMode === 'signup'
          ? await NerMindStore.registerCaretaker(setupEmail, setupPassword, setupName)
          : await NerMindStore.loginCaretaker(setupEmail, setupPassword);
      setSetupUser(signed);
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSetupBusy(false);
    }
  };

  const handleLinkExistingPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupUser || !selectedSetupPatientId) return;
    setSetupError(null);
    setSetupBusy(true);
    try {
      await NerMindStore.linkPatientDevice({
        patientId: selectedSetupPatientId,
        caregiverUid: setupUser.uid,
        pin: setupPin,
      });
      setLinkedDevice(NerMindStore.getLinkedDevice());
    } catch (err) {
      setSetupError(err instanceof Error ? err.message.replace(/^[A-Z_]+:\s*/, '') : 'Unable to link device.');
    } finally {
      setSetupBusy(false);
    }
  };

  const handleCreateAndLinkPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupUser || !newPatientName.trim()) return;
    setSetupError(null);
    setSetupBusy(true);
    try {
      const created = await NerMindStore.createPatientProfile({
        caregiverUid: setupUser.uid,
        caregiverName: setupUser.displayName,
        name: newPatientName.trim(),
        dateOfBirth: newPatientDob,
        locality: newPatientLocality.trim(),
        preferredLanguage: newPatientLang,
        caretakerPin: setupPin,
      });
      await NerMindStore.linkPatientDevice({
        patientId: created.id,
        caregiverUid: setupUser.uid,
        pin: setupPin,
      });
      setLinkedDevice(NerMindStore.getLinkedDevice());
    } catch (err) {
      setSetupError(err instanceof Error ? err.message.replace(/^[A-Z_]+:\s*/, '') : 'Unable to create and link profile.');
    } finally {
      setSetupBusy(false);
    }
  };

  const handleVerifyCaretakerPin = (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    const pid = linkedDevice?.patientId;
    if (!pid) return;
    if (!NerMindStore.verifyCaretakerPin(pid, pinInput, bundle.patient)) {
      setPinError('Incorrect Caretaker PIN. Please try again.');
      return;
    }
    setCaretakerUnlocked(true);
  };

  const handleUnlinkWithPin = async () => {
    const pid = linkedDevice?.patientId;
    if (!pid) return;
    try {
      await NerMindStore.unlinkPatientDevice(pid, pinInput, bundle.patient);
      setLinkedDevice(null);
      setPinModalOpen(false);
      setCaretakerUnlocked(false);
      setPinInput('');
      setPinError(null);
    } catch (err) {
      setPinError(err instanceof Error ? err.message.replace(/^[A-Z_]+:\s*/, '') : 'Incorrect Caretaker PIN.');
    }
  };

  const handleCallContact = useCallback(
    async (contact: ContactDoc) => {
      if (!bundle.patient) return;
      const outcome = await dialPhoneNumber(contact.phone);
      await NerMindStore.recordCallLog(bundle.patient.id, bundle.patient.caregiverUid, {
        initiatedBy: 'patient',
        contactId: contact.id,
        contactName: contact.name,
        phone: contact.phone,
        channel: 'tel',
        status: outcome.ok ? 'dialed' : 'failed',
      });
      setBanner({
        kind: outcome.ok ? 'info' : 'error',
        text: outcome.message,
      });
    },
    [bundle.patient]
  );

  const handleSosAction = async () => {
    if (!bundle.patient) return;
    await NerMindStore.createAlert(bundle.patient.id, bundle.patient.caregiverUid, {
      type: 'sos',
      severity: 'critical',
      title: 'URGENT PATIENT SOS',
      message: `${bundle.patient.name} pressed the Emergency SOS button on their Patient app.`,
    });

    SpeechService.speak(
      'Emergency alert sent to your caregiver.',
      bundle.patient.speechRate || 0.85,
      (language as SupportedAppLanguage) || 'en'
    );

    const sosContact =
      bundle.contacts.find((c) => c.isSosContact) ||
      bundle.contacts.find((c) => c.isPrimary) ||
      bundle.contacts[0];

    setBanner({
      kind: 'info',
      text: `🚨 Urgent SOS alert sent to ${bundle.patient.caregiverName || 'your caregiver'}!`,
    });

    if (sosContact) {
      if (bundle.patient.featureLocks.confirmBeforeSosCall) {
        setSosConfirmOpen(true);
      } else {
        void handleCallContact(sosContact);
      }
    }
  };

  const handleCompleteGame = useCallback(
    (result: GameResultPayload) => {
      if (!bundle.patient) return;
      void NerMindStore.recordGameSession(
        bundle.patient.id,
        bundle.patient.caregiverUid,
        result
      );
      setBanner({
        kind: 'info',
        text: `✓ Saved ${result.gameName} (${result.scorePct}%) for your caregiver.`,
      });
    },
    [bundle.patient]
  );

  // -------------------------------------------------------------------------
  // STARTUP SPLASH SCREEN (WHILE HYDRATING PERSISTENT STORAGE SAFELY)
  // -------------------------------------------------------------------------
  if (booting) {
    return (
      <main
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          textAlign: 'center',
          gap: 14,
          backgroundColor: THEME_TOKENS.colors.canvas,
        }}
      >
        <div
          style={{
            width: 84,
            height: 84,
            borderRadius: 24,
            backgroundColor: THEME_TOKENS.colors.primary,
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 44,
          }}
        >
          🧠
        </div>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 900, color: THEME_TOKENS.colors.textPrimary }}>
          NER-MIND Patient
        </h1>
        <p style={{ margin: 0, fontSize: 17, color: THEME_TOKENS.colors.textSecondary }}>
          Opening your offline companion safely…
        </p>
      </main>
    );
  }

  // -------------------------------------------------------------------------
  // FRIENDLY ERROR SCREEN WITH RETRY & CARETAKER PIN RECOVERY
  // -------------------------------------------------------------------------
  if (fatalError && !bundle.patient) {
    return (
      <main
        role="alert"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          backgroundColor: THEME_TOKENS.colors.canvas,
        }}
      >
        <div className="nm-card" style={{ maxWidth: 460, width: '100%', padding: 28, textAlign: 'center' }}>
          <div style={{ fontSize: 52, marginBottom: 8 }}>⚠️</div>
          <h1 style={{ margin: '0 0 8px 0', fontSize: 26, fontWeight: 900 }}>
            Unable to Open Profile
          </h1>
          <p style={{ margin: '0 0 18px 0', fontSize: 16, color: THEME_TOKENS.colors.textSecondary }}>
            {fatalError}
          </p>

          <div style={{ display: 'grid', gap: 12 }}>
            <PrimaryButton
              variant="primary"
              fullWidth
              onClick={() => {
                setFatalError(null);
                setRetryNonce((n) => n + 1);
              }}
            >
              ↻ Retry Loading
            </PrimaryButton>

            {linkedDevice && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleUnlinkWithPin();
                }}
                style={{ display: 'grid', gap: 8, marginTop: 8 }}
              >
                <input
                  type="password"
                  inputMode="numeric"
                  minLength={4}
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Caretaker PIN to reset link"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: `1.5px solid ${THEME_TOKENS.colors.border}`,
                    textAlign: 'center',
                  }}
                />
                {pinError && (
                  <div style={{ color: THEME_TOKENS.colors.semantic.emergency.text, fontWeight: 700, fontSize: 13 }}>
                    {pinError}
                  </div>
                )}
                <PrimaryButton type="submit" variant="secondary" fullWidth>
                  🔓 Unlink Device With Caretaker PIN
                </PrimaryButton>
                <PrimaryButton
                  type="button"
                  variant="secondary"
                  fullWidth
                  onClick={() => {
                    NerMindStore.clearLocalLinkedDevice();
                    setLinkedDevice(null);
                    setFatalError(null);
                    setPinError(null);
                  }}
                >
                  🛠️ Reset Stale Link & Open Caretaker Setup
                </PrimaryButton>
              </form>
            )}
          </div>
        </div>
      </main>
    );
  }

  // -------------------------------------------------------------------------
  // CARETAKER SETUP SCREEN (FIRST LAUNCH ONLY; OPENS DIRECTLY THEREAFTER)
  // -------------------------------------------------------------------------
  if (!linkedDevice) {
    return (
      <main
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 20,
          backgroundColor: THEME_TOKENS.colors.canvas,
        }}
      >
        <div className="nm-card" style={{ maxWidth: 500, width: '100%', padding: 28 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: THEME_TOKENS.colors.primary }}>
              🛡️ NER-MIND PATIENT PHONE SETUP
            </div>
            <ConnectionBadge
              mode={connection.mode}
              shortLabel={connection.shortLabel}
              label={connection.label}
            />
          </div>
          <h1 style={{ margin: '6px 0 8px 0', fontSize: 28, fontWeight: 900 }}>
            Caretaker setup
          </h1>
          <p style={{ margin: '0 0 18px 0', fontSize: 16, color: THEME_TOKENS.colors.textSecondary }}>
            Done once by the caretaker. Once linked, this phone opens directly to the calm Patient Home every time — even offline.
          </p>

          {setupError && (
            <div
              role="alert"
              style={{
                padding: '12px 16px',
                borderRadius: 12,
                backgroundColor: THEME_TOKENS.colors.semantic.emergency.bg,
                color: THEME_TOKENS.colors.semantic.emergency.text,
                border: `1.5px solid ${THEME_TOKENS.colors.semantic.emergency.border}`,
                fontWeight: 700,
                marginBottom: 16,
              }}
            >
              {setupError}
            </div>
          )}

          {!setupAuthReady ? (
            <p style={{ fontWeight: 700 }}>Checking caretaker setup…</p>
          ) : !setupUser ? (
            <form onSubmit={handleSetupAuth} style={{ display: 'grid', gap: 14 }}>
              {setupAuthMode === 'signup' && (
                <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
                  Caretaker Name
                  <input
                    type="text"
                    required
                    value={setupName}
                    onChange={(e) => setSetupName(e.target.value)}
                    placeholder="e.g. Pranjal Sharma"
                    style={{ padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
                  />
                </label>
              )}

              <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
                Caretaker Email
                <input
                  type="email"
                  required
                  value={setupEmail}
                  onChange={(e) => setSetupEmail(e.target.value)}
                  placeholder="caretaker@example.com"
                  style={{ padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
                />
              </label>

              <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
                Caretaker Password
                <input
                  type="password"
                  required
                  minLength={6}
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  style={{ padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
                />
              </label>

              <PrimaryButton type="submit" variant="primary" fullWidth disabled={setupBusy}>
                {setupBusy
                  ? 'Please wait…'
                  : setupAuthMode === 'login'
                  ? 'Sign In as Caretaker'
                  : 'Create Caretaker Account'}
              </PrimaryButton>

              <button
                type="button"
                onClick={() => {
                  setSetupAuthMode(setupAuthMode === 'login' ? 'signup' : 'login');
                  setSetupError(null);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: THEME_TOKENS.colors.primary,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {setupAuthMode === 'login'
                  ? 'New caretaker? Create caretaker account'
                  : 'Already have a caretaker account? Sign In'}
              </button>
            </form>
          ) : (
            <div style={{ display: 'grid', gap: 16 }}>
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 12,
                  backgroundColor: THEME_TOKENS.colors.primarySoft,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span style={{ fontWeight: 800, fontSize: 14 }}>
                  Signed in: {setupUser.displayName}
                </span>
                <button
                  type="button"
                  onClick={() => void NerMindStore.logoutCaretaker()}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: THEME_TOKENS.colors.primary,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  Switch Account
                </button>
              </div>

              {setupPatients.length > 0 && !showSetupCreatePatient ? (
                <form onSubmit={handleLinkExistingPatient} style={{ display: 'grid', gap: 14 }}>
                  <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
                    Select Patient Profile for This Phone
                    <select
                      value={selectedSetupPatientId}
                      onChange={(e) => setSelectedSetupPatientId(e.target.value)}
                      style={{ padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
                    >
                      {setupPatients.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.locality})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
                    Caretaker Security PIN (4–6 digits, required to open Settings or Unlink)
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      minLength={4}
                      maxLength={6}
                      value={setupPin}
                      onChange={(e) => setSetupPin(e.target.value)}
                      style={{ padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
                    />
                  </label>

                  <PrimaryButton type="submit" variant="primary" fullWidth disabled={setupBusy}>
                    {setupBusy ? 'Linking Device…' : 'Link This Patient Device'}
                  </PrimaryButton>

                  <PrimaryButton
                    type="button"
                    variant="secondary"
                    fullWidth
                    onClick={() => setShowSetupCreatePatient(true)}
                  >
                    + Create New Patient Profile Instead
                  </PrimaryButton>
                </form>
              ) : (
                <form onSubmit={handleCreateAndLinkPatient} style={{ display: 'grid', gap: 12 }}>
                  <label style={{ display: 'grid', gap: 4, fontWeight: 700, fontSize: 14 }}>
                    Patient Full Name
                    <input
                      type="text"
                      required
                      value={newPatientName}
                      onChange={(e) => setNewPatientName(e.target.value)}
                      placeholder="e.g. Bhaben Sharma"
                      style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
                    />
                  </label>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <label style={{ display: 'grid', gap: 4, fontWeight: 700, fontSize: 14 }}>
                      Date of Birth
                      <input
                        type="date"
                        required
                        value={newPatientDob}
                        onChange={(e) => setNewPatientDob(e.target.value)}
                        style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
                      />
                    </label>
                    <label style={{ display: 'grid', gap: 4, fontWeight: 700, fontSize: 14 }}>
                      Language
                      <select
                        value={newPatientLang}
                        onChange={(e) => setNewPatientLang(e.target.value as 'en' | 'hi' | 'kn')}
                        style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
                      >
                        <option value="en">English</option>
                        <option value="hi">हिन्दी</option>
                        <option value="kn">ಕನ್ನಡ</option>
                      </select>
                    </label>
                  </div>

                  <label style={{ display: 'grid', gap: 4, fontWeight: 700, fontSize: 14 }}>
                    Locality
                    <input
                      type="text"
                      required
                      value={newPatientLocality}
                      onChange={(e) => setNewPatientLocality(e.target.value)}
                      style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
                    />
                  </label>

                  <label style={{ display: 'grid', gap: 4, fontWeight: 700, fontSize: 14 }}>
                    Caretaker Security PIN (4–6 digits)
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      minLength={4}
                      maxLength={6}
                      value={setupPin}
                      onChange={(e) => setSetupPin(e.target.value)}
                      style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
                    />
                  </label>

                  <PrimaryButton type="submit" variant="primary" fullWidth disabled={setupBusy}>
                    {setupBusy ? 'Saving & Linking…' : 'Save Patient & Link Device'}
                  </PrimaryButton>

                  {setupPatients.length > 0 && (
                    <PrimaryButton
                      type="button"
                      variant="secondary"
                      fullWidth
                      onClick={() => setShowSetupCreatePatient(false)}
                    >
                      Back to Patient List
                    </PrimaryButton>
                  )}
                </form>
              )}
            </div>
          )}
        </div>
      </main>
    );
  }

  const patient = bundle.patient;
  if (!patient) {
    return (
      <main
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          backgroundColor: THEME_TOKENS.colors.canvas,
        }}
      >
        <div className="nm-card" style={{ maxWidth: 460, width: '100%', padding: 28, textAlign: 'center', display: 'grid', gap: 14 }}>
          <div style={{ fontSize: 48 }}>🧠</div>
          <h2 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>
            Loading {linkedDevice.cachedPatientName}…
          </h2>
          <p style={{ margin: 0, color: THEME_TOKENS.colors.textSecondary }}>
            Restoring your offline-saved profile and daily schedule.
          </p>
          <PrimaryButton
            variant="primary"
            fullWidth
            onClick={() => setRetryNonce((n) => n + 1)}
          >
            ↻ Retry Now
          </PrimaryButton>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleUnlinkWithPin();
            }}
            style={{ display: 'grid', gap: 8, marginTop: 6 }}
          >
            <input
              type="password"
              inputMode="numeric"
              minLength={4}
              maxLength={6}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Caretaker PIN to unlink"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: `1.5px solid ${THEME_TOKENS.colors.border}`,
                textAlign: 'center',
              }}
            />
            {pinError && (
              <div style={{ color: THEME_TOKENS.colors.semantic.emergency.text, fontWeight: 700, fontSize: 13 }}>
                {pinError}
              </div>
            )}
            <PrimaryButton type="submit" variant="secondary" fullWidth>
              🔓 Unlink Device
            </PrimaryButton>
          </form>
        </div>
      </main>
    );
  }

  const activeLang = (patient.preferredLanguage as SupportedAppLanguage) || 'en';
  const hour = now.getHours();
  const greetingPrefix =
    activeLang === 'hi'
      ? hour < 12
        ? 'शुभ प्रभात'
        : hour < 17
        ? 'शुभ दोपहर'
        : 'शुभ संध्या'
      : activeLang === 'kn'
      ? hour < 12
        ? 'ಶುಭೋದಯ'
        : hour < 17
        ? 'ಶುಭ ಮಧ್ಯಾಹ್ನ'
        : 'ಶುಭ ಸಂಜೆ'
      : hour < 12
      ? 'Good morning'
      : hour < 17
      ? 'Good afternoon'
      : 'Good evening';

  const dateText = now.toLocaleDateString(
    activeLang === 'hi' ? 'hi-IN' : activeLang === 'kn' ? 'kn-IN' : 'en-US',
    { weekday: 'long', month: 'long', day: 'numeric' }
  );
  const timeText = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const enabledGames = ALL_GAMES.filter((g) => patient.enabledGames[g.id] !== false);
  const activeReminders = bundle.reminders.filter((r) => r.enabled);
  const primaryContact =
    bundle.contacts.find((c) => c.isPrimary) ||
    bundle.contacts.find((c) => c.isSosContact) ||
    bundle.contacts[0] ||
    null;

  return (
    <div style={{ minHeight: '100vh', backgroundColor: THEME_TOKENS.colors.canvas, paddingBottom: 92 }}>
      {/* Clean High-Contrast Header */}
      <header
        style={{
          backgroundColor: THEME_TOKENS.colors.surface,
          borderBottom: `2px solid ${THEME_TOKENS.colors.border}`,
          padding: 'max(14px, env(safe-area-inset-top)) 20px 14px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 18, fontWeight: 900, color: THEME_TOKENS.colors.primary }}>
            🧠 NER-MIND
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
            <span style={{ fontSize: 14, color: THEME_TOKENS.colors.textSecondary, fontWeight: 700 }}>
              {patient.name}
            </span>
            <ConnectionBadge
              mode={connection.mode}
              shortLabel={connection.shortLabel}
              label={connection.label}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <PrimaryButton
            variant="secondary"
            onClick={() =>
              SpeechService.speak(
                `${greetingPrefix}, ${patient.name}. Today is ${dateText}, ${timeText}.`,
                patient.speechRate || 0.85,
                activeLang
              )
            }
            aria-label="Read greeting and time aloud"
          >
            🔊 Listen
          </PrimaryButton>
          <PrimaryButton
            variant="secondary"
            onClick={() => {
              setPinInput('');
              setPinError(null);
              setCaretakerUnlocked(false);
              setPinModalOpen(true);
            }}
            aria-label="Caretaker Settings (PIN protected)"
          >
            🛡️ Settings
          </PrimaryButton>
        </div>
      </header>

      <main className="nm-main">
        {banner && (
          <div
            role="status"
            style={{
              marginBottom: 18,
              padding: '14px 18px',
              borderRadius: 14,
              fontSize: 17,
              fontWeight: 700,
              backgroundColor:
                banner.kind === 'error'
                  ? THEME_TOKENS.colors.semantic.emergency.bg
                  : THEME_TOKENS.colors.semantic.done.bg,
              color:
                banner.kind === 'error'
                  ? THEME_TOKENS.colors.semantic.emergency.text
                  : THEME_TOKENS.colors.semantic.done.text,
              border: `1.5px solid ${
                banner.kind === 'error'
                  ? THEME_TOKENS.colors.semantic.emergency.border
                  : THEME_TOKENS.colors.semantic.done.border
              }`,
            }}
          >
            {banner.text}
          </div>
        )}

        {activeGameId ? (
          <GameRunner
            gameId={activeGameId}
            patientId={patient.id}
            familyPhotos={bundle.familyPhotos}
            onCompleteSession={handleCompleteGame}
            onExit={() => setActiveGameId(null)}
          />
        ) : view === 'home' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
            {/* 1. Greeting + Call Caregiver + SOS */}
            <section
              className="nm-card"
              style={{
                padding: 24,
                borderLeft: `6px solid ${THEME_TOKENS.colors.primary}`,
              }}
            >
              <h1 style={{ margin: 0, fontSize: 'clamp(26px, 4vw, 34px)', fontWeight: 900 }}>
                {greetingPrefix}, {patient.name}
              </h1>
              <p
                style={{
                  margin: '8px 0 0 0',
                  fontSize: 19,
                  fontWeight: 600,
                  color: THEME_TOKENS.colors.textSecondary,
                }}
              >
                📅 {dateText} &nbsp;•&nbsp; 🕒 {timeText}
              </p>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                  gap: 14,
                  marginTop: 22,
                }}
              >
                {!patient.featureLocks.lockCallingAccess && (
                  <button
                    type="button"
                    onClick={() => {
                      if (primaryContact) void handleCallContact(primaryContact);
                      else setView('contacts');
                    }}
                    className="nm-btn"
                    style={{
                      minHeight: 76,
                      backgroundColor: THEME_TOKENS.colors.primary,
                      color: '#FFFFFF',
                      borderRadius: 16,
                      padding: '14px 20px',
                      justifyContent: 'flex-start',
                      textAlign: 'left',
                      gap: 14,
                    }}
                  >
                    <span style={{ fontSize: 32 }} aria-hidden="true">
                      📞
                    </span>
                    <div>
                      <div style={{ fontSize: 20, fontWeight: 900 }}>Call Caregiver</div>
                      <div style={{ fontSize: 14, opacity: 0.92 }}>
                        {primaryContact
                          ? `${primaryContact.name} (${primaryContact.relationship})`
                          : 'View saved contacts'}
                      </div>
                    </div>
                  </button>
                )}

                {patient.featureLocks.showEmergencyButton && (
                  <button
                    type="button"
                    onClick={() => void handleSosAction()}
                    className="nm-btn nm-btn-emergency"
                    style={{
                      minHeight: 76,
                      borderRadius: 16,
                      padding: '14px 20px',
                      justifyContent: 'flex-start',
                      textAlign: 'left',
                      gap: 14,
                    }}
                  >
                    <span style={{ fontSize: 32 }} aria-hidden="true">
                      🚨
                    </span>
                    <div>
                      <div style={{ fontSize: 20, fontWeight: 900 }}>SOS / Need Help</div>
                      <div style={{ fontSize: 14, opacity: 0.95 }}>
                        Send immediate alert to {patient.caregiverName}
                      </div>
                    </div>
                  </button>
                )}
              </div>
            </section>

            {/* 2. Today's Reminders */}
            <section className="nm-card" style={{ padding: 24 }}>
              <SectionHeader
                icon="⏰"
                title="Today's Reminders"
                subtitle="Tap the box when done"
                rightSlot={
                  <PrimaryButton variant="secondary" onClick={() => setView('reminders')}>
                    All Reminders ({activeReminders.length})
                  </PrimaryButton>
                }
              />

              {activeReminders.length === 0 ? (
                <EmptyState
                  icon="🌿"
                  title="No reminders for today"
                  description="Your caretaker can schedule medicine, water, or meal reminders."
                />
              ) : (
                <div style={{ display: 'grid', gap: 12 }}>
                  {activeReminders.slice(0, 4).map((r) => (
                    <ReminderRow
                      key={r.id}
                      id={r.id}
                      title={r.title}
                      time={`${r.time}${r.status === 'missed' ? ' • Missed' : r.status === 'snoozed' ? ' • Snoozed' : ''}`}
                      icon={r.icon || '⏰'}
                      isCompleted={r.status === 'done'}
                      toggleAriaLabel={`Mark ${r.title} as done`}
                      speakAriaLabel={`Listen to reminder ${r.title}`}
                      onToggle={(id) => {
                        if (r.status === 'done') return;
                        void NerMindStore.updateReminderStatus(patient.id, id, 'done');
                        SpeechService.speak(
                          `Completed ${r.title}. Well done!`,
                          patient.speechRate || 0.85,
                          activeLang
                        );
                      }}
                      onSpeak={() =>
                        SpeechService.speak(
                          `Reminder at ${r.time}: ${r.title}. ${r.instructions || ''}`,
                          patient.speechRate || 0.85,
                          activeLang
                        )
                      }
                    />
                  ))}
                </div>
              )}
            </section>

            {/* 3. ONLY Caretaker-Enabled Games */}
            <section>
              <SectionHeader
                icon="🎮"
                title="Your Games"
                subtitle={`Showing ${enabledGames.length} activity card(s) chosen by your caretaker`}
              />

              {enabledGames.length === 0 ? (
                <EmptyState
                  icon="🎮"
                  title="No games currently enabled"
                  description="Your caretaker can turn on games anytime from their app."
                />
              ) : (
                <div className="nm-games-grid">
                  {enabledGames.map((g) => (
                    <GameCard
                      key={g.id}
                      title={g.title}
                      description={g.description}
                      categoryLabel={g.domain.toUpperCase()}
                      icon={g.icon}
                      playLabel="Play"
                      speakAriaLabel={`Listen to ${g.title}`}
                      onPlay={() => {
                        SpeechService.speak(
                          `Opening ${g.title}`,
                          patient.speechRate || 0.85,
                          activeLang
                        );
                        setActiveGameId(g.id);
                      }}
                      onSpeak={() =>
                        SpeechService.speak(
                          `${g.title}. ${g.description}`,
                          patient.speechRate || 0.85,
                          activeLang
                        )
                      }
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : view === 'reminders' ? (
          <div className="nm-card" style={{ padding: 24 }}>
            <SectionHeader
              icon="⏰"
              title="All Reminders"
              rightSlot={
                <PrimaryButton variant="secondary" onClick={() => setView('home')}>
                  ← Back Home
                </PrimaryButton>
              }
            />
            {activeReminders.length === 0 ? (
              <EmptyState
                icon="⏰"
                title="No reminders scheduled"
                description="Reminders set by your caretaker will appear here and alert your phone."
              />
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                {activeReminders.map((r) => (
                  <div
                    key={r.id}
                    className="nm-card"
                    style={{ padding: 16, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}
                  >
                    <div>
                      <div style={{ fontSize: 20, fontWeight: 800 }}>
                        {r.icon || '⏰'} {r.title}
                      </div>
                      <div style={{ fontSize: 16, color: THEME_TOKENS.colors.textSecondary }}>
                        {r.time} • {r.recurrence} • Status: <strong>{r.status.toUpperCase()}</strong>
                      </div>
                      {r.instructions && (
                        <div style={{ fontSize: 15, color: THEME_TOKENS.colors.textMuted }}>
                          {r.instructions}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <PrimaryButton
                        variant={r.status === 'done' ? 'secondary' : 'primary'}
                        disabled={r.status === 'done'}
                        onClick={() => {
                          void NerMindStore.updateReminderStatus(patient.id, r.id, 'done');
                          SpeechService.speak(
                            `Completed ${r.title}. Well done!`,
                            patient.speechRate || 0.85,
                            activeLang
                          );
                        }}
                      >
                        {r.status === 'done' ? '✓ Completed' : '✓ Done'}
                      </PrimaryButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="nm-card" style={{ padding: 24 }}>
            <SectionHeader
              icon="📞"
              title="Call Family & Caregivers"
              rightSlot={
                <PrimaryButton variant="secondary" onClick={() => setView('home')}>
                  ← Back Home
                </PrimaryButton>
              }
            />

            {bundle.contacts.length === 0 ? (
              <EmptyState
                icon="📞"
                title="No contacts added yet"
                description="Ask your caretaker to add family phone numbers from the Caretaker app."
              />
            ) : (
              <div className="nm-games-grid">
                {bundle.contacts.map((c) => (
                  <article
                    key={c.id}
                    className="nm-card"
                    style={{
                      padding: 20,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      textAlign: 'center',
                      gap: 12,
                    }}
                  >
                    <div
                      style={{
                        width: 84,
                        height: 84,
                        borderRadius: '50%',
                        backgroundColor: THEME_TOKENS.colors.primarySoft,
                        border: `2px solid ${THEME_TOKENS.colors.primaryBorder}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 36,
                        overflow: 'hidden',
                      }}
                    >
                      {c.photoUrl ? (
                        <img
                          src={c.photoUrl}
                          alt={c.name}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      ) : (
                        c.name.charAt(0)
                      )}
                    </div>
                    <div>
                      <h3 style={{ margin: 0, fontSize: 21, fontWeight: 900 }}>{c.name}</h3>
                      <div style={{ fontSize: 16, color: THEME_TOKENS.colors.textSecondary }}>
                        {c.relationship}
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>{c.phone}</div>
                    </div>

                    <PrimaryButton
                      variant="primary"
                      fullWidth
                      onClick={() => void handleCallContact(c)}
                      style={{ minHeight: 56, fontSize: 18, backgroundColor: '#15803D' }}
                    >
                      📞 Call Now
                    </PrimaryButton>
                    <PrimaryButton
                      variant="secondary"
                      fullWidth
                      onClick={() => void openWhatsAppChatOrCall(c.phone)}
                    >
                      💬 WhatsApp Call
                    </PrimaryButton>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Large Bottom Navigation Bar */}
      {!activeGameId && (
        <nav
          aria-label="Patient Navigation"
          style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            minHeight: 76,
            backgroundColor: '#FFFFFF',
            borderTop: `2px solid ${THEME_TOKENS.colors.border}`,
            display: 'flex',
            justifyContent: 'space-around',
            alignItems: 'center',
            padding: '6px 8px max(8px, env(safe-area-inset-bottom)) 8px',
            zIndex: 1000,
          }}
        >
          {(
            [
              { id: 'home', icon: '🏠', label: 'Home' },
              { id: 'reminders', icon: '⏰', label: 'Reminders' },
              { id: 'contacts', icon: '📞', label: 'Call Caregiver' },
            ] as Array<{ id: PatientView; icon: string; label: string }>
          ).map((tab) => {
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setView(tab.id)}
                style={{
                  minHeight: 58,
                  minWidth: 96,
                  borderRadius: 14,
                  border: active ? `2px solid ${THEME_TOKENS.colors.primary}` : '2px solid transparent',
                  backgroundColor: active ? THEME_TOKENS.colors.primarySoft : 'transparent',
                  color: active ? THEME_TOKENS.colors.primary : THEME_TOKENS.colors.textPrimary,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 2,
                  fontWeight: 800,
                  fontSize: 15,
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontSize: 24 }}>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* SOS Call Confirmation Dialog */}
      {sosConfirmOpen && primaryContact && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Confirm Emergency Call">
          <div className="modal-content" style={{ maxWidth: 460, textAlign: 'center' }}>
            <div style={{ fontSize: 54, marginBottom: 8 }}>🚨</div>
            <h2 style={{ margin: '0 0 8px 0', fontSize: 24, fontWeight: 900 }}>
              SOS Alert Sent!
            </h2>
            <p style={{ fontSize: 17, margin: '0 0 20px 0', color: THEME_TOKENS.colors.textSecondary }}>
              Do you also want to phone <strong>{primaryContact.name}</strong> ({primaryContact.phone}) now?
            </p>
            <div style={{ display: 'grid', gap: 12 }}>
              <PrimaryButton
                variant="emergency"
                fullWidth
                style={{ minHeight: 60, fontSize: 19 }}
                onClick={() => {
                  setSosConfirmOpen(false);
                  void handleCallContact(primaryContact);
                }}
              >
                📞 Call {primaryContact.name} Now
              </PrimaryButton>
              <PrimaryButton
                variant="secondary"
                fullWidth
                onClick={() => setSosConfirmOpen(false)}
              >
                No, Just Stay Here
              </PrimaryButton>
            </div>
          </div>
        </div>
      )}

      {/* Foreground Reminder Modal */}
      {activeReminderModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Active Reminder">
          <div className="modal-content" style={{ maxWidth: 460, textAlign: 'center' }}>
            <div style={{ fontSize: 58, marginBottom: 8 }}>{activeReminderModal.icon || '⏰'}</div>
            <h2 style={{ margin: '0 0 8px 0', fontSize: 26, fontWeight: 900 }}>
              {activeReminderModal.title}
            </h2>
            <p style={{ fontSize: 18, margin: '0 0 22px 0', color: THEME_TOKENS.colors.textSecondary }}>
              {activeReminderModal.time} • {activeReminderModal.instructions || 'It is time for your scheduled activity.'}
            </p>
            <div style={{ display: 'grid', gap: 12 }}>
              <PrimaryButton
                variant="primary"
                fullWidth
                style={{ minHeight: 60, fontSize: 19 }}
                onClick={() => {
                  void NerMindStore.updateReminderStatus(
                    patient.id,
                    activeReminderModal.id,
                    'done'
                  );
                  setActiveReminderModal(null);
                }}
              >
                ✓ Done
              </PrimaryButton>
            </div>
          </div>
        </div>
      )}

      {/* Caretaker PIN-Protected Settings & Unlink Modal */}
      {pinModalOpen && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Caretaker PIN Settings"
        >
          <div className="modal-content" style={{ maxWidth: 460 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900 }}>
                🛡️ Caretaker Settings
              </h2>
              <button
                type="button"
                aria-label="Close Caretaker Settings"
                onClick={() => {
                  setPinModalOpen(false);
                  setCaretakerUnlocked(false);
                  setPinInput('');
                  setPinError(null);
                }}
                style={{
                  border: 'none',
                  background: 'none',
                  fontSize: 22,
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>

            {!caretakerUnlocked ? (
              <form onSubmit={handleVerifyCaretakerPin} style={{ display: 'grid', gap: 14 }}>
                <p style={{ margin: 0, color: THEME_TOKENS.colors.textSecondary }}>
                  Enter the Caretaker Security PIN to view settings or unlink this Patient device.
                </p>

                {pinError && (
                  <div
                    role="alert"
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      backgroundColor: THEME_TOKENS.colors.semantic.emergency.bg,
                      color: THEME_TOKENS.colors.semantic.emergency.text,
                      fontWeight: 700,
                    }}
                  >
                    {pinError}
                  </div>
                )}

                <label style={{ display: 'grid', gap: 6, fontWeight: 700 }}>
                  Caretaker PIN
                  <input
                    type="password"
                    inputMode="numeric"
                    required
                    minLength={4}
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="Enter 4–6 digit PIN"
                    style={{
                      fontSize: 22,
                      letterSpacing: 4,
                      textAlign: 'center',
                      padding: '12px 14px',
                      borderRadius: 12,
                      border: `1.5px solid ${THEME_TOKENS.colors.border}`,
                    }}
                  />
                </label>

                <PrimaryButton type="submit" variant="primary" fullWidth>
                  Unlock Settings
                </PrimaryButton>
              </form>
            ) : (
              <div style={{ display: 'grid', gap: 14 }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    backgroundColor: THEME_TOKENS.colors.surfaceMuted,
                    fontSize: 14,
                  }}
                >
                  <div><strong>Patient:</strong> {patient.name}</div>
                  <div><strong>Caretaker:</strong> {patient.caregiverName}</div>
                  <div><strong>Linked since:</strong> {linkedDevice.linkedAt ? new Date(linkedDevice.linkedAt).toLocaleString() : 'Active'}</div>
                </div>

                {pinError && (
                  <div role="alert" style={{ color: THEME_TOKENS.colors.semantic.emergency.text, fontWeight: 700 }}>
                    {pinError}
                  </div>
                )}

                <PrimaryButton
                  variant="secondary"
                  fullWidth
                  onClick={() =>
                    void ReminderNotificationsService.sendTestNotification((key) => t(key))
                  }
                >
                  🔔 Send Test Alarm Notification
                </PrimaryButton>

                <PrimaryButton variant="emergency" fullWidth onClick={() => void handleUnlinkWithPin()}>
                  🔓 Unlink This Patient Device
                </PrimaryButton>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const PatientApp: React.FC = () => (
  <LocalizationProvider>
    <PatientInner />
  </LocalizationProvider>
);
