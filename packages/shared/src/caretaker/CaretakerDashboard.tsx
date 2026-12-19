import React, { useState, useEffect, useRef } from 'react';
import { isFirebaseConfigured } from '../firebase/firebaseConfig.js';
import { NerMindStore, PatientBundle } from '../firebase/nerMindStore.js';
import { CaretakerUser, ConnectionStatusInfo, PatientProfileDoc } from '../types/app.js';
import { computeCaretakerActivityAnalytics } from '../analytics/computeAnalytics.js';
import { RealAnalyticsCharts } from '../ui/RealAnalyticsCharts.js';
import { registerForPushAlerts, showLocalBrowserAlertNotice } from '../alerts/pushNotifications.js';
import { dialPhoneNumber } from '../calling/realDialer.js';
import {
  ConnectionBadge,
  EmptyState,
  PrimaryButton,
  SectionHeader,
  StatCard,
} from '../components/ui/DesignSystem.js';
import { THEME_TOKENS } from '../styles/theme.js';
import { ControlTab } from './ControlTab.js';
import { RemindersTab } from './RemindersTab.js';
import { AlertsTab } from './AlertsTab.js';

type CaretakerTab = 'overview' | 'activity' | 'control' | 'reminders' | 'alerts' | 'settings';

const NAV_TABS: Array<{ id: CaretakerTab; label: string; icon: string }> = [
  { id: 'overview', label: 'Overview', icon: '🏠' },
  { id: 'activity', label: 'Patient Activity', icon: '📊' },
  { id: 'control', label: 'Control', icon: '🎛️' },
  { id: 'reminders', label: 'Reminders', icon: '⏰' },
  { id: 'alerts', label: 'Alerts', icon: '🔔' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
];

export interface CaretakerDashboardProps {
  mode?: 'android' | 'web';
}

export const CaretakerDashboard: React.FC<CaretakerDashboardProps> = ({ mode = 'android' }) => {
  const [user, setUser] = useState<CaretakerUser | null>(() =>
    NerMindStore.getCachedCaretakerUser()
  );
  const [authReady, setAuthReady] = useState(() => !isFirebaseConfigured());

  // Auth form
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Patients list & selected bundle
  const [patients, setPatients] = useState<PatientProfileDoc[]>(() =>
    NerMindStore.getCachedCaretakerPatients(NerMindStore.getCachedCaretakerUser()?.uid)
  );
  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    () =>
      NerMindStore.getCachedCaretakerPatients(NerMindStore.getCachedCaretakerUser()?.uid)[0]?.id ||
      ''
  );
  const [bundle, setBundle] = useState<PatientBundle>(() =>
    NerMindStore.getCachedPatientBundle(
      NerMindStore.getCachedCaretakerPatients(NerMindStore.getCachedCaretakerUser()?.uid)[0]?.id
    )
  );

  // Create patient form
  const [showCreatePatient, setShowCreatePatient] = useState(false);
  const [pName, setPName] = useState('');
  const [pDob, setPDob] = useState('1956-05-15');
  const [pLocality, setPLocality] = useState('Guwahati, Assam');
  const [pLang, setPLang] = useState<'en' | 'hi' | 'kn'>('en');
  const [pPin, setPPin] = useState('1234');
  const [pFormError, setPFormError] = useState<string | null>(null);

  // Settings PIN update
  const [newPinInput, setNewPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const [tab, setTab] = useState<CaretakerTab>('overview');
  const [toast, setToast] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState('Not requested yet');
  const [connection, setConnection] = useState<ConnectionStatusInfo>(() =>
    NerMindStore.getConnectionStatus()
  );
  const seenAlertIdsRef = useRef<Set<string>>(new Set());

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    const unsubConn = NerMindStore.subscribeConnectionStatus((info) => setConnection(info));
    const unsubAuth = NerMindStore.subscribeCaretakerAuth((u) => {
      setUser(u);
      setAuthReady(true);
    });
    return () => {
      unsubConn();
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setPatients([]);
      return;
    }
    const unsub = NerMindStore.subscribeCaretakerPatients(user.uid, (list) => {
      setPatients(list);
      if (list.length > 0 && (!selectedPatientId || !list.some((p) => p.id === selectedPatientId))) {
        setSelectedPatientId(list[0].id);
      }
    });
    return () => unsub();
  }, [user, selectedPatientId]);

  useEffect(() => {
    if (!selectedPatientId) return;
    const unsub = NerMindStore.subscribePatientBundle(selectedPatientId, (next) => {
      setBundle(next);
      for (const a of next.alerts) {
        if (a.status === 'pending' && !seenAlertIdsRef.current.has(a.id)) {
          seenAlertIdsRef.current.add(a.id);
          showLocalBrowserAlertNotice(a);
        }
      }
    });
    return () => unsub();
  }, [selectedPatientId]);

  const handleEnablePush = async () => {
    const pid = selectedPatientId;
    const res = await registerForPushAlerts(
      async (token) => {
        if (pid && bundle.patient) {
          const prev = bundle.patient.caretakerFcmTokens || [];
          if (!prev.includes(token)) {
            await NerMindStore.updatePatientSettings(pid, {
              caretakerFcmTokens: [...prev, token],
            });
          }
        }
        setPushStatus('Active (FCM Token Registered)');
      },
      (title, body) => {
        showToast(`${title}: ${body}`);
      }
    );
    if (res.permission === 'granted') {
      setPushStatus('Permission Granted');
    } else {
      setPushStatus(res.error || 'Permission Denied');
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (authMode === 'signup') {
        const created = await NerMindStore.registerCaretaker(email, password, displayName);
        setUser(created);
      } else {
        const logged = await NerMindStore.loginCaretaker(email, password);
        setUser(logged);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCreatePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    setPFormError(null);
    if (!user || !pName.trim()) return;
    if (!/^\d{4,6}$/.test(pPin.trim())) {
      setPFormError('Caretaker PIN must be 4 to 6 digits.');
      return;
    }
    try {
      const created = await NerMindStore.createPatientProfile({
        caregiverUid: user.uid,
        caregiverName: user.displayName,
        name: pName.trim(),
        dateOfBirth: pDob,
        locality: pLocality.trim(),
        preferredLanguage: pLang,
        caretakerPin: pPin.trim(),
      });
      setSelectedPatientId(created.id);
      setShowCreatePatient(false);
      setPName('');
      showToast(
        `Created profile for ${created.name}. Now sign in inside NER-MIND Patient once to link the patient phone.`
      );
    } catch (err) {
      setPFormError(err instanceof Error ? err.message : 'Could not create patient profile.');
    }
  };

  const handleUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    if (!activePatient) return;
    if (!/^\d{4,6}$/.test(newPinInput.trim())) {
      setPinError('Enter a 4 to 6 digit numeric Caretaker PIN.');
      return;
    }
    try {
      await NerMindStore.updateCaretakerPin(activePatient.id, newPinInput.trim());
      setNewPinInput('');
      showToast('Updated Caretaker PIN for unlinking & Patient phone settings.');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Could not update Caretaker PIN.');
    }
  };

  if (!authReady) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ fontSize: 18, fontWeight: 700 }}>Loading NER-MIND Caretaker…</p>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // EMAIL + PASSWORD AUTHENTICATION SCREEN
  // -------------------------------------------------------------------------
  if (!user) {
    return (
      <main
        style={{
          minHeight: '100vh',
          backgroundColor: THEME_TOKENS.colors.canvas,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 20,
        }}
      >
        <div className="nm-card" style={{ maxWidth: 460, width: '100%', padding: 28 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: THEME_TOKENS.colors.primary }}>
            🛡️ NER-MIND CARETAKER {mode === 'web' ? 'WEB PORTAL' : 'APP'}
          </div>
          <h1 style={{ margin: '6px 0 6px 0', fontSize: 28, fontWeight: 900 }}>
            {authMode === 'login' ? 'Caretaker Sign In' : 'Create Caretaker Account'}
          </h1>
          <p style={{ margin: '0 0 18px 0', color: THEME_TOKENS.colors.textSecondary }}>
            Sign in with email & password to manage your linked patient profiles, schedules, and activity.
          </p>

          {authError && (
            <div
              role="alert"
              style={{
                padding: '10px 14px',
                borderRadius: 12,
                backgroundColor: THEME_TOKENS.colors.semantic.emergency.bg,
                color: THEME_TOKENS.colors.semantic.emergency.text,
                border: `1.5px solid ${THEME_TOKENS.colors.semantic.emergency.border}`,
                fontWeight: 700,
                marginBottom: 14,
              }}
            >
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} style={{ display: 'grid', gap: 14 }}>
            {authMode === 'signup' && (
              <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
                Your Name
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Pranjal Sharma"
                  style={{ padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
                />
              </label>
            )}

            <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
              Email Address
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="caretaker@example.com"
                style={{ padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
              />
            </label>

            <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
              Password
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                style={{ padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
              />
            </label>

            <PrimaryButton type="submit" variant="primary" fullWidth disabled={authBusy}>
              {authBusy ? 'Please wait…' : authMode === 'login' ? 'Sign In' : 'Create Account'}
            </PrimaryButton>
          </form>

          <div style={{ marginTop: 16, textAlign: 'center' }}>
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === 'login' ? 'signup' : 'login');
                setAuthError(null);
              }}
              style={{
                background: 'none',
                border: 'none',
                color: THEME_TOKENS.colors.primary,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {authMode === 'login'
                ? 'New caretaker? Create an account'
                : 'Already have an account? Sign In'}
            </button>
          </div>
        </div>
      </main>
    );
  }

  // -------------------------------------------------------------------------
  // CREATE FIRST PATIENT PROFILE IF NONE YET
  // -------------------------------------------------------------------------
  if (patients.length === 0 || showCreatePatient) {
    return (
      <main
        style={{
          minHeight: '100vh',
          backgroundColor: THEME_TOKENS.colors.canvas,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 20,
        }}
      >
        <div className="nm-card" style={{ maxWidth: 500, width: '100%', padding: 28 }}>
          <h1 style={{ margin: '0 0 8px 0', fontSize: 26, fontWeight: 900 }}>
            Create Patient Profile
          </h1>
          <p style={{ margin: '0 0 18px 0', color: THEME_TOKENS.colors.textSecondary }}>
            Add your loved one’s profile and set a Caretaker PIN used to unlock settings or unlink the Patient phone.
          </p>

          {pFormError && (
            <div
              role="alert"
              style={{
                padding: '10px 14px',
                borderRadius: 12,
                backgroundColor: THEME_TOKENS.colors.semantic.emergency.bg,
                color: THEME_TOKENS.colors.semantic.emergency.text,
                fontWeight: 700,
                marginBottom: 14,
              }}
            >
              {pFormError}
            </div>
          )}

          <form onSubmit={handleCreatePatient} style={{ display: 'grid', gap: 14 }}>
            <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
              Patient Full Name
              <input
                type="text"
                required
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                placeholder="e.g. Bhaben Sharma"
                style={{ padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
              />
            </label>

            <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
              Date of Birth
              <input
                type="date"
                required
                value={pDob}
                onChange={(e) => setPDob(e.target.value)}
                style={{ padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
              />
            </label>

            <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
              Locality
              <input
                type="text"
                required
                value={pLocality}
                onChange={(e) => setPLocality(e.target.value)}
                style={{ padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
              />
            </label>

            <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
              Language
              <select
                value={pLang}
                onChange={(e) => setPLang(e.target.value as 'en' | 'hi' | 'kn')}
                style={{ padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
              >
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="kn">Kannada (ಕನ್ನಡ)</option>
              </select>
            </label>

            <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
              Caretaker Security PIN (4–6 digits)
              <input
                type="password"
                inputMode="numeric"
                required
                minLength={4}
                maxLength={6}
                value={pPin}
                onChange={(e) => setPPin(e.target.value)}
                placeholder="e.g. 1234"
                style={{ padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
              />
            </label>

            <div style={{ display: 'flex', gap: 10 }}>
              <PrimaryButton type="submit" variant="primary" style={{ flex: 1 }}>
                Save Patient Profile
              </PrimaryButton>
              {patients.length > 0 && (
                <PrimaryButton
                  type="button"
                  variant="secondary"
                  onClick={() => setShowCreatePatient(false)}
                >
                  Cancel
                </PrimaryButton>
              )}
            </div>
          </form>
        </div>
      </main>
    );
  }

  const activePatient = bundle.patient || patients.find((p) => p.id === selectedPatientId) || patients[0];
  const analytics = computeCaretakerActivityAnalytics(
    bundle.gameSessions,
    bundle.reminders,
    bundle.familyPhotos
  );
  const pendingAlerts = bundle.alerts.filter((a) => a.status === 'pending').length;
  const primaryContact = bundle.contacts.find((c) => c.isPrimary) || bundle.contacts[0] || null;
  const isLinked =
    Boolean(activePatient.linkedDeviceUid) ||
    bundle.devices.some((d) => d.status === 'linked');

  return (
    <div className="nm-shell">
      {/* Desktop Sidebar */}
      <aside className="nm-caregiver-sidebar" aria-label="Caretaker Navigation">
        <div>
          <div style={{ padding: '4px 8px 16px', borderBottom: '1px solid rgba(255,255,255,0.14)' }}>
            <div style={{ fontSize: 18, fontWeight: 900, color: '#5EEAD4' }}>🛡️ NER-MIND</div>
            <div style={{ fontSize: 12, color: '#CBD5E1' }}>
              {mode === 'web' ? 'Caretaker Web Dashboard' : 'Caretaker Control App'}
            </div>
          </div>

          <div style={{ margin: '14px 4px' }}>
            <select
              aria-label="Select patient"
              value={activePatient.id}
              onChange={(e) => setSelectedPatientId(e.target.value)}
              style={{
                width: '100%',
                padding: '9px 10px',
                borderRadius: 10,
                backgroundColor: '#1E293B',
                color: '#FFFFFF',
                border: '1px solid #334155',
                fontWeight: 700,
              }}
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <nav style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {NAV_TABS.map((tItem) => {
              const active = tab === tItem.id;
              return (
                <button
                  key={tItem.id}
                  type="button"
                  onClick={() => setTab(tItem.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    minHeight: 46,
                    padding: '10px 14px',
                    borderRadius: 12,
                    border: 'none',
                    cursor: 'pointer',
                    backgroundColor: active ? THEME_TOKENS.colors.primary : 'transparent',
                    color: '#FFFFFF',
                    fontSize: 15,
                    fontWeight: active ? 800 : 600,
                  }}
                >
                  <span>
                    {tItem.icon} {tItem.label}
                  </span>
                  {tItem.id === 'alerts' && pendingAlerts > 0 && (
                    <span
                      style={{
                        backgroundColor: THEME_TOKENS.colors.semantic.emergency.solid,
                        padding: '2px 8px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 800,
                      }}
                    >
                      {pendingAlerts}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div style={{ borderTop: '1px solid rgba(255,255,255,0.14)', paddingTop: 12, fontSize: 13 }}>
          <div style={{ fontWeight: 700 }}>{user.displayName}</div>
          <div style={{ color: '#94A3B8' }}>{connection.label}</div>
        </div>
      </aside>

      {/* Main Content */}
      <div style={{ flex: 1, minWidth: 0, paddingBottom: 80 }}>
        <header
          style={{
            backgroundColor: '#FFFFFF',
            borderBottom: `1.5px solid ${THEME_TOKENS.colors.border}`,
            padding: '12px 22px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontWeight: 800 }}>
            <span>
              {activePatient.name} •{' '}
              <span style={{ color: isLinked ? THEME_TOKENS.colors.semantic.done.text : THEME_TOKENS.colors.primary }}>
                {isLinked ? 'Patient Device Linked ✓' : 'Setup Needed on Patient Phone'}
              </span>
            </span>
            <ConnectionBadge
              mode={connection.mode}
              shortLabel={connection.shortLabel}
              label={connection.label}
            />
          </div>
          {primaryContact && (
            <PrimaryButton
              variant="secondary"
              style={{ minHeight: 40, padding: '6px 14px', fontSize: 13 }}
              onClick={() =>
                void dialPhoneNumber(primaryContact.phone).then((out) => showToast(out.message))
              }
            >
              📞 Call {primaryContact.name}
            </PrimaryButton>
          )}
        </header>

        <main className="nm-main">
          {toast && (
            <div
              role="status"
              style={{
                marginBottom: 16,
                padding: '12px 16px',
                borderRadius: 12,
                backgroundColor: THEME_TOKENS.colors.semantic.done.bg,
                color: THEME_TOKENS.colors.semantic.done.text,
                border: `1.5px solid ${THEME_TOKENS.colors.semantic.done.border}`,
                fontWeight: 700,
              }}
            >
              ✓ {toast}
            </div>
          )}

          {tab === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <SectionHeader
                icon="🏠"
                title={`Overview: ${activePatient.name}`}
                subtitle={
                  isLinked
                    ? `Patient phone linked • Last activity: ${
                        activePatient.lastActivityAt
                          ? new Date(activePatient.lastActivityAt).toLocaleString()
                          : 'No activity recorded yet'
                      }`
                    : 'Open NER-MIND Patient on the patient phone and complete Caretaker Setup to link.'
                }
              />

              <div className="nm-stats-grid">
                <StatCard
                  icon="📱"
                  label="Patient Phone"
                  value={isLinked ? 'Linked' : 'Not Linked'}
                  helperText={
                    isLinked
                      ? `Linked ${activePatient.linkedAt ? new Date(activePatient.linkedAt).toLocaleDateString() : 'Active'}`
                      : 'Sign in on Patient phone once'
                  }
                  tone={isLinked ? 'done' : 'pending'}
                />
                <StatCard
                  icon="🎮"
                  label="Games Played"
                  value={analytics.totalGamesPlayed}
                  helperText={
                    analytics.overallAccuracyPct !== null
                      ? `Mean Score: ${analytics.overallAccuracyPct}%`
                      : 'No data yet'
                  }
                  tone="primary"
                />
                <StatCard
                  icon="⏰"
                  label="Reminders"
                  value={`${analytics.doneRemindersCount}/${bundle.reminders.length}`}
                  helperText={`${analytics.missedRemindersCount} missed • ${analytics.pendingRemindersCount} pending`}
                  tone={analytics.missedRemindersCount > 0 ? 'pending' : 'done'}
                />
                <StatCard
                  icon="🔔"
                  label="Pending Alerts"
                  value={pendingAlerts}
                  helperText={pendingAlerts > 0 ? 'Review needed' : 'All clear'}
                  tone={pendingAlerts > 0 ? 'emergency' : 'done'}
                />
              </div>

              <div className="nm-caregiver-grid-2">
                <div className="nm-card" style={{ padding: 20 }}>
                  <h3 style={{ margin: '0 0 10px 0', fontSize: 18, fontWeight: 800 }}>
                    Recent Activity Feed
                  </h3>
                  {bundle.gameSessions.length === 0 ? (
                    <EmptyState
                      icon="🎮"
                      title="No games recorded yet"
                      description="Once the patient plays a game, their real score and timing appear here."
                    />
                  ) : (
                    <div style={{ display: 'grid', gap: 10 }}>
                      {bundle.gameSessions.slice(0, 5).map((s) => (
                        <div
                          key={s.id}
                          style={{
                            padding: '10px 12px',
                            borderRadius: 10,
                            backgroundColor: THEME_TOKENS.colors.surfaceMuted,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 800 }}>{s.gameName}</div>
                            <div style={{ fontSize: 12, color: THEME_TOKENS.colors.textMuted }}>
                              {new Date(s.startTime).toLocaleString()} • {Math.round(s.timeTakenMs / 1000)}s
                            </div>
                          </div>
                          <span style={{ fontWeight: 900, color: THEME_TOKENS.colors.primary }}>
                            {s.scorePct}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="nm-card" style={{ padding: 20, display: 'grid', gap: 12 }}>
                  <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Quick Caregiver Actions</h3>
                  <PrimaryButton variant="primary" onClick={() => setTab('control')}>
                    🎛️ Toggle Games & Manage Photos
                  </PrimaryButton>
                  <PrimaryButton variant="secondary" onClick={() => setTab('reminders')}>
                    ⏰ Schedule Patient Reminders
                  </PrimaryButton>
                  <PrimaryButton variant="secondary" onClick={() => setTab('activity')}>
                    📊 Inspect Real Analytics Charts
                  </PrimaryButton>
                </div>
              </div>
            </div>
          )}

          {tab === 'activity' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              <SectionHeader
                icon="📊"
                title="Patient Activity & Real Charts"
                subtitle="Every metric below is calculated strictly from recorded Patient sessions & reminders"
              />

              <RealAnalyticsCharts analytics={analytics} />

              <section className="nm-card" style={{ padding: 20 }}>
                <h3 style={{ margin: '0 0 12px 0', fontSize: 18, fontWeight: 800 }}>
                  Complete Activity & Call History
                </h3>
                {bundle.gameSessions.length === 0 && bundle.callLogs.length === 0 ? (
                  <EmptyState
                    icon="📜"
                    title="No history yet"
                    description="Game completions, family recognition answers, and call logs appear chronologically here."
                  />
                ) : (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {bundle.gameSessions.map((s) => (
                      <div
                        key={s.id}
                        style={{
                          padding: '12px 14px',
                          borderRadius: 12,
                          border: `1px solid ${THEME_TOKENS.colors.border}`,
                          display: 'flex',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: 10,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 800 }}>
                            🎮 {s.gameName} ({s.cognitiveDomain})
                          </div>
                          <div style={{ fontSize: 13, color: THEME_TOKENS.colors.textSecondary }}>
                            {s.correctAnswers} correct • {s.wrongAnswers} wrong •{' '}
                            {Math.round(s.timeTakenMs / 1000)}s •{' '}
                            {new Date(s.startTime).toLocaleString()}
                          </div>
                        </div>
                        <span style={{ fontSize: 18, fontWeight: 900, color: THEME_TOKENS.colors.primary }}>
                          {s.scorePct}%
                        </span>
                      </div>
                    ))}
                    {bundle.callLogs.map((cl) => (
                      <div
                        key={cl.id}
                        style={{
                          padding: '12px 14px',
                          borderRadius: 12,
                          backgroundColor: THEME_TOKENS.colors.surfaceMuted,
                          display: 'flex',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: 10,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 800 }}>
                            📞 Call ({cl.initiatedBy}) → {cl.contactName}
                          </div>
                          <div style={{ fontSize: 13, color: THEME_TOKENS.colors.textMuted }}>
                            {cl.phone} • {new Date(cl.timestamp).toLocaleString()}
                          </div>
                        </div>
                        <span style={{ fontWeight: 800 }}>{cl.status.toUpperCase()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === 'control' && (
            <ControlTab
              patient={activePatient}
              contacts={bundle.contacts}
              familyPhotos={bundle.familyPhotos}
              onNotice={showToast}
            />
          )}

          {tab === 'reminders' && (
            <RemindersTab patient={activePatient} reminders={bundle.reminders} onNotice={showToast} />
          )}

          {tab === 'alerts' && (
            <AlertsTab
              patient={activePatient}
              alerts={bundle.alerts}
              contacts={bundle.contacts}
              pushStatusText={pushStatus}
              onEnablePush={() => void handleEnablePush()}
              onNotice={showToast}
            />
          )}

          {tab === 'settings' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <SectionHeader
                icon="⚙️"
                title="Caretaker & Display Settings"
                subtitle={`Signed in as ${user.email}`}
              />

              <div className="nm-caregiver-grid-2">
                <div className="nm-card" style={{ padding: 20, display: 'grid', gap: 12 }}>
                  <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                    Patient Display Preferences
                  </h3>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {(['normal', 'large', 'xlarge'] as const).map((sz) => (
                      <PrimaryButton
                        key={sz}
                        variant={activePatient.textSize === sz ? 'primary' : 'secondary'}
                        onClick={() =>
                          void NerMindStore.updatePatientSettings(activePatient.id, { textSize: sz })
                        }
                      >
                        Text: {sz}
                      </PrimaryButton>
                    ))}
                  </div>

                  <PrimaryButton
                    variant={activePatient.highContrast ? 'primary' : 'secondary'}
                    onClick={() =>
                      void NerMindStore.updatePatientSettings(activePatient.id, {
                        highContrast: !activePatient.highContrast,
                      })
                    }
                  >
                    High Contrast on Patient Phone: {activePatient.highContrast ? 'ON' : 'OFF'}
                  </PrimaryButton>

                  <form onSubmit={handleUpdatePin} style={{ display: 'grid', gap: 8, marginTop: 8 }}>
                    <label style={{ fontSize: 14, fontWeight: 800 }}>
                      Update Caretaker Security PIN (Patient Settings & Unlink Lock)
                    </label>
                    {pinError && (
                      <div style={{ color: THEME_TOKENS.colors.semantic.emergency.text, fontWeight: 700, fontSize: 13 }}>
                        {pinError}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        type="password"
                        inputMode="numeric"
                        minLength={4}
                        maxLength={6}
                        value={newPinInput}
                        onChange={(e) => setNewPinInput(e.target.value)}
                        placeholder="New 4–6 digit PIN"
                        style={{ flex: 1, padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
                      />
                      <PrimaryButton type="submit" variant="primary">
                        Update PIN
                      </PrimaryButton>
                    </div>
                  </form>
                </div>

                <div className="nm-card" style={{ padding: 20, display: 'grid', gap: 12 }}>
                  <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Profiles & Account</h3>
                  <PrimaryButton variant="secondary" onClick={() => setShowCreatePatient(true)}>
                    + Add Another Patient Profile
                  </PrimaryButton>
                  <PrimaryButton variant="secondary" onClick={() => void handleEnablePush()}>
                    🔔 Enable Push Notifications ({pushStatus})
                  </PrimaryButton>
                  <PrimaryButton variant="emergency" onClick={() => void NerMindStore.logoutCaretaker()}>
                    Sign Out
                  </PrimaryButton>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* 6-Tab Bottom Nav for Caretaker Phone */}
      <nav
        className="nm-mobile-bottom-nav"
        aria-label="Caretaker Bottom Navigation"
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          backgroundColor: '#FFFFFF',
          borderTop: `2px solid ${THEME_TOKENS.colors.border}`,
          padding: '6px 4px max(8px, env(safe-area-inset-bottom)) 4px',
          justifyContent: 'space-around',
          zIndex: 1000,
        }}
      >
        {NAV_TABS.map((tItem) => {
          const active = tab === tItem.id;
          return (
            <button
              key={tItem.id}
              type="button"
              onClick={() => setTab(tItem.id)}
              style={{
                border: 'none',
                background: active ? THEME_TOKENS.colors.primarySoft : 'transparent',
                color: active ? THEME_TOKENS.colors.primary : THEME_TOKENS.colors.textSecondary,
                borderRadius: 10,
                padding: '6px 6px',
                minHeight: 52,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                fontSize: 11,
                fontWeight: active ? 800 : 600,
                cursor: 'pointer',
              }}
            >
              <span style={{ fontSize: 18 }}>{tItem.icon}</span>
              <span>{tItem.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
