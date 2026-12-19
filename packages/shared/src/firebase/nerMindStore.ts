import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  onSnapshotsInSync,
} from 'firebase/firestore';
import { Capacitor } from '@capacitor/core';
import { PhoneDialer } from '../calling/phoneDialerPlugin.js';
import { getFirebaseClients, isFirebaseConfigured } from './firebaseConfig.js';
import {
  AlertDoc,
  AlertStatus,
  CallLogDoc,
  CaretakerUser,
  CaretakerUserDoc,
  ConnectionStatusInfo,
  ContactDoc,
  createDefaultEnabledGames,
  DEFAULT_FEATURE_LOCKS,
  DeviceLinkDoc,
  FamilyPhotoDoc,
  GameResultPayload,
  GameSessionDoc,
  LinkedPatientDeviceRecord,
  PatientActivityDoc,
  PatientProfileDoc,
  PatientSettingsDoc,
  ReminderDoc,
  ReminderStatusType,
} from '../types/app.js';

export interface PatientBundle {
  patient: PatientProfileDoc | null;
  settings: PatientSettingsDoc | null;
  reminders: ReminderDoc[];
  contacts: ContactDoc[];
  familyPhotos: FamilyPhotoDoc[];
  activities: PatientActivityDoc[];
  gameSessions: GameSessionDoc[];
  alerts: AlertDoc[];
  callLogs: CallLogDoc[];
  devices: DeviceLinkDoc[];
}

interface LocalDatabaseState {
  users: Record<string, CaretakerUserDoc>;
  caretakerUsers: Array<CaretakerUser & { password: string }>;
  currentCaretakerUid: string | null;
  patients: Record<string, PatientProfileDoc>;
  settings: Record<string, PatientSettingsDoc>;
  reminders: Record<string, ReminderDoc[]>;
  activity: Record<string, PatientActivityDoc[]>;
  devices: Record<string, DeviceLinkDoc>;
}

const LOCAL_DB_STORAGE_KEY = 'ner_mind_cloud_mirror_v4';
export const LINKED_DEVICE_STORAGE_KEY = 'ner_mind_linked_patient_device_v4';
export const DEVICE_ID_STORAGE_KEY = 'ner_mind_device_id_v1';
const SYNC_CHANNEL_NAME = 'ner_mind_firestore_mirror_v4';

export function hashCaretakerPin(rawPin: string): string {
  const input = `ner-mind-pin::${rawPin.trim()}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `pin_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function safeId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID()}`;
    }
  } catch {
    // Fallback
  }
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
}

function emptySettings(patientId: string, caretakerId: string): PatientSettingsDoc {
  return {
    patientId,
    caretakerId,
    preferredLanguage: 'en',
    voiceEnabled: true,
    speechRate: 0.85,
    textSize: 'large',
    highContrast: false,
    enabledGames: createDefaultEnabledGames(),
    featureLocks: { ...DEFAULT_FEATURE_LOCKS },
    contacts: [],
    familyPhotos: [],
    caretakerFcmTokens: [],
    patientFcmTokens: [],
    updatedAt: new Date().toISOString(),
  };
}

function mergePatientWithSettings(
  profile: PatientProfileDoc | null,
  settings: PatientSettingsDoc | null
): PatientProfileDoc | null {
  if (!profile) return null;
  if (!settings) return profile;
  return {
    ...profile,
    preferredLanguage: settings.preferredLanguage ?? profile.preferredLanguage,
    voiceEnabled: settings.voiceEnabled ?? profile.voiceEnabled,
    speechRate: settings.speechRate ?? profile.speechRate,
    textSize: settings.textSize ?? profile.textSize,
    highContrast: settings.highContrast ?? profile.highContrast,
    enabledGames: settings.enabledGames ?? profile.enabledGames,
    featureLocks: settings.featureLocks ?? profile.featureLocks,
    caretakerFcmTokens: settings.caretakerFcmTokens ?? profile.caretakerFcmTokens,
    patientFcmTokens: settings.patientFcmTokens ?? profile.patientFcmTokens,
  };
}

function projectBundleFromActivity(
  patient: PatientProfileDoc | null,
  settings: PatientSettingsDoc | null,
  reminders: ReminderDoc[],
  activities: PatientActivityDoc[],
  devices: DeviceLinkDoc[]
): PatientBundle {
  const sortedActivities = [...activities].sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp)
  );
  const gameSessions = sortedActivities
    .filter((a) => a.kind === 'game' && a.gameSession)
    .map((a) => a.gameSession as GameSessionDoc);
  const alerts = sortedActivities
    .filter((a) => a.alertEvent)
    .map((a) => a.alertEvent as AlertDoc);
  const callLogs = sortedActivities
    .filter((a) => a.kind === 'call' && a.callEvent)
    .map((a) => a.callEvent as CallLogDoc);

  return {
    patient: mergePatientWithSettings(patient, settings),
    settings,
    reminders,
    contacts: settings?.contacts || [],
    familyPhotos: settings?.familyPhotos || [],
    activities: sortedActivities,
    gameSessions,
    alerts,
    callLogs,
    devices,
  };
}

function readLocalDb(): LocalDatabaseState {
  const empty: LocalDatabaseState = {
    users: {},
    caretakerUsers: [],
    currentCaretakerUid: null,
    patients: {},
    settings: {},
    reminders: {},
    activity: {},
    devices: {},
  };
  if (typeof localStorage === 'undefined') return empty;
  try {
    const raw = localStorage.getItem(LOCAL_DB_STORAGE_KEY);
    if (!raw) return empty;
    return { ...empty, ...JSON.parse(raw) };
  } catch {
    return empty;
  }
}

let channel: BroadcastChannel | null = null;
function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return null;
  if (!channel) {
    channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
  }
  return channel;
}

const storeListeners = new Set<() => void>();
let listenerBound = false;
let sharedBridgeAvailable = false;
let sharedBridgeVersion = -1;
let sharedBridgePollTimer: ReturnType<typeof setInterval> | null = null;

function notifyAllStoreListeners(): void {
  storeListeners.forEach((cb) => {
    try {
      cb();
    } catch {}
  });
}

async function pullSharedBridgeIfUpdated(force = false): Promise<boolean> {
  if (isFirebaseConfigured()) return false;
  try {
    if (!Capacitor.isNativePlatform()) return false;
  } catch {
    return false;
  }

  try {
    const verRes = await PhoneDialer.getSharedBridgeVersion();
    if (!verRes?.available) {
      sharedBridgeAvailable = false;
      return false;
    }
    const wasAvailable = sharedBridgeAvailable;
    sharedBridgeAvailable = true;
    if (!wasAvailable) {
      notifyConnectionListeners();
    }

    if (!force && verRes.version === sharedBridgeVersion) {
      return false;
    }

    const res = await PhoneDialer.readSharedBridgeState();
    if (!res?.available) return false;
    sharedBridgeAvailable = true;
    sharedBridgeVersion = res.version;

    if (!res.data || !res.data.trim()) {
      // Seed Caretaker's ContentProvider if this app already holds local data
      const local = readLocalDb();
      if (
        local.caretakerUsers.length > 0 ||
        Object.keys(local.patients).length > 0
      ) {
        await pushSharedBridgeState(local);
      }
      return false;
    }

    const incoming = JSON.parse(res.data) as Partial<LocalDatabaseState>;
    const currentLocal = readLocalDb();
    const merged: LocalDatabaseState = {
      users: incoming.users || currentLocal.users,
      caretakerUsers: incoming.caretakerUsers || currentLocal.caretakerUsers,
      // Keep each APK's own signed-in caretaker UID independent
      currentCaretakerUid: currentLocal.currentCaretakerUid,
      patients: incoming.patients || currentLocal.patients,
      settings: incoming.settings || currentLocal.settings,
      reminders: incoming.reminders || currentLocal.reminders,
      activity: incoming.activity || currentLocal.activity,
      devices: incoming.devices || currentLocal.devices,
    };

    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LOCAL_DB_STORAGE_KEY, JSON.stringify(merged));
      } catch {}
    }
    notifyAllStoreListeners();
    notifyConnectionListeners();
    return true;
  } catch {
    return false;
  }
}

async function pushSharedBridgeState(state: LocalDatabaseState): Promise<void> {
  if (isFirebaseConfigured()) return;
  try {
    if (!Capacitor.isNativePlatform()) return;
  } catch {
    return;
  }
  try {
    const payload: LocalDatabaseState = {
      ...state,
      currentCaretakerUid: null,
    };
    const out = await PhoneDialer.writeSharedBridgeState({
      data: JSON.stringify(payload),
    });
    if (out?.ok) {
      sharedBridgeAvailable = true;
      sharedBridgeVersion = out.version;
      notifyConnectionListeners();
    }
  } catch {}
}

function ensureMirrorListeners(): void {
  if (listenerBound || typeof window === 'undefined') return;
  listenerBound = true;
  const ch = getChannel();
  if (ch) {
    ch.onmessage = () => {
      notifyAllStoreListeners();
    };
  }
  window.addEventListener('storage', (e) => {
    if (e.key === LOCAL_DB_STORAGE_KEY || e.key === LINKED_DEVICE_STORAGE_KEY) {
      notifyAllStoreListeners();
    }
  });

  if (!isFirebaseConfigured()) {
    try {
      if (Capacitor.isNativePlatform()) {
        void pullSharedBridgeIfUpdated(true);
        if (!sharedBridgePollTimer) {
          sharedBridgePollTimer = setInterval(() => {
            void pullSharedBridgeIfUpdated(false);
          }, 1200);
        }
        if (typeof document !== 'undefined') {
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              void pullSharedBridgeIfUpdated(false);
            }
          });
        }
      }
    } catch {}
  }
}

function writeLocalDb(state: LocalDatabaseState): void {
  const serialized = JSON.stringify(state);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_DB_STORAGE_KEY, serialized);
    } catch {}
  }
  try {
    if (Capacitor.isNativePlatform()) {
      void PhoneDialer.saveSecureKey({ key: LOCAL_DB_STORAGE_KEY, value: serialized }).catch(() => {});
      if (!isFirebaseConfigured()) {
        void pushSharedBridgeState(state);
      }
    }
  } catch {}
  try {
    getChannel()?.postMessage({ ts: Date.now() });
  } catch {}
  notifyAllStoreListeners();
}

async function writeLocalDbAndSync(state: LocalDatabaseState): Promise<void> {
  writeLocalDb(state);
  await pushSharedBridgeState(state);
}

async function persistLinkedRecord(record: LinkedPatientDeviceRecord): Promise<void> {
  const raw = JSON.stringify(record);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LINKED_DEVICE_STORAGE_KEY, raw);
    } catch {}
  }
  try {
    if (Capacitor.isNativePlatform()) {
      await PhoneDialer.saveSecureKey({ key: LINKED_DEVICE_STORAGE_KEY, value: raw });
    }
  } catch {}
}

async function removeLinkedRecord(): Promise<void> {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(LINKED_DEVICE_STORAGE_KEY);
    } catch {}
  }
  try {
    if (Capacitor.isNativePlatform()) {
      await PhoneDialer.removeSecureKey({ key: LINKED_DEVICE_STORAGE_KEY });
    }
  } catch {}
}

function detectPlatform(): 'android' | 'web' {
  try {
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      return 'android';
    }
  } catch {}
  return 'web';
}

export function getOrCreateDeviceId(): string {
  if (typeof localStorage !== 'undefined') {
    try {
      const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
      if (existing) return existing;
      const created = safeId('dev');
      localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
      try {
        if (Capacitor.isNativePlatform()) {
          void PhoneDialer.saveSecureKey({ key: DEVICE_ID_STORAGE_KEY, value: created }).catch(() => {});
        }
      } catch {}
      return created;
    } catch {}
  }
  return safeId('dev');
}

// Connection tracking across Firestore snapshots & network state
let hasPendingCloudWrites = false;
const connectionListeners = new Set<() => void>();

function notifyConnectionListeners(): void {
  connectionListeners.forEach((cb) => {
    try {
      cb();
    } catch {}
  });
}

function updatePendingWrites(pending: boolean): void {
  if (hasPendingCloudWrites !== pending) {
    hasPendingCloudWrites = pending;
    notifyConnectionListeners();
  }
}

export class NerMindStore {
  public static clearLocalMirrorForTesting(): void {
    hasPendingCloudWrites = false;
    sharedBridgeAvailable = false;
    sharedBridgeVersion = -1;
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LOCAL_DB_STORAGE_KEY);
      localStorage.removeItem(LINKED_DEVICE_STORAGE_KEY);
      localStorage.removeItem(DEVICE_ID_STORAGE_KEY);
    }
  }

  public static getConnectionStatus(): ConnectionStatusInfo {
    const configured = isFirebaseConfigured();
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;

    if (!configured) {
      if (sharedBridgeAvailable) {
        return {
          configured: false,
          online,
          hasPendingWrites: false,
          mode: 'cloud_connected',
          shortLabel: 'Connected (Phone Sync)',
          label: 'Connected between Caretaker & Patient on this phone',
        };
      }
      return {
        configured: false,
        online,
        hasPendingWrites: false,
        mode: 'local_only',
        shortLabel: 'Local Only',
        label: 'Local Device Storage (Install Caretaker app or set Firebase keys to sync)',
      };
    }

    if (!online || hasPendingCloudWrites) {
      return {
        configured: true,
        online,
        hasPendingWrites: hasPendingCloudWrites,
        mode: 'cloud_offline_queued',
        shortLabel: 'Offline - will sync',
        label: online ? 'Syncing queued offline changes…' : 'Offline - will sync when internet returns',
      };
    }

    return {
      configured: true,
      online: true,
      hasPendingWrites: false,
      mode: 'cloud_connected',
      shortLabel: 'Connected',
      label: 'Connected • Real-time sync active',
    };
  }

  public static subscribeConnectionStatus(cb: (info: ConnectionStatusInfo) => void): () => void {
    const emit = () => cb(NerMindStore.getConnectionStatus());
    emit();

    connectionListeners.add(emit);
    const onNet = () => emit();
    if (typeof window !== 'undefined') {
      window.addEventListener('online', onNet);
      window.addEventListener('offline', onNet);
    }

    const { configured, db: firestore } = getFirebaseClients();
    let unsubSync: (() => void) | null = null;
    if (configured && firestore) {
      try {
        unsubSync = onSnapshotsInSync(firestore, () => {
          updatePendingWrites(false);
          emit();
        });
      } catch {}
    }

    return () => {
      connectionListeners.delete(emit);
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onNet);
        window.removeEventListener('offline', onNet);
      }
      unsubSync?.();
    };
  }

  /**
   * Restores the persistent deviceId, device link, and cached patient mirror from Android SharedPreferences
   * on cold launch / restart even offline.
   */
  public static async hydrateDeviceSession(): Promise<LinkedPatientDeviceRecord | null> {
    try {
      await pullSharedBridgeIfUpdated(true);
      if (Capacitor.isNativePlatform()) {
        if (typeof localStorage !== 'undefined' && !localStorage.getItem(DEVICE_ID_STORAGE_KEY)) {
          const nativeDev = await PhoneDialer.getSecureKey({ key: DEVICE_ID_STORAGE_KEY }).catch(
            () => ({ value: null })
          );
          if (nativeDev?.value) {
            try {
              localStorage.setItem(DEVICE_ID_STORAGE_KEY, nativeDev.value);
            } catch {}
          }
        }

        if (typeof localStorage !== 'undefined' && !localStorage.getItem(LOCAL_DB_STORAGE_KEY)) {
          const nativeDbRes = await PhoneDialer.getSecureKey({ key: LOCAL_DB_STORAGE_KEY }).catch(
            () => ({ value: null })
          );
          if (nativeDbRes?.value) {
            try {
              localStorage.setItem(LOCAL_DB_STORAGE_KEY, nativeDbRes.value);
            } catch {}
          }
        }

        if (typeof localStorage !== 'undefined' && !localStorage.getItem(LINKED_DEVICE_STORAGE_KEY)) {
          const nativeLinkedRes = await PhoneDialer.getSecureKey({
            key: LINKED_DEVICE_STORAGE_KEY,
          }).catch(() => ({ value: null }));
          if (nativeLinkedRes?.value) {
            try {
              localStorage.setItem(LINKED_DEVICE_STORAGE_KEY, nativeLinkedRes.value);
            } catch {}
          }
        }

        const resolved = NerMindStore.getLinkedDevice();
        if (resolved && !isFirebaseConfigured() && sharedBridgeAvailable) {
          const db = readLocalDb();
          if (!db.patients[resolved.patientId]) {
            // Clear stale pre-bridge or deleted link so user lands cleanly on Caretaker Setup
            await removeLinkedRecord();
            return null;
          }
        }
        return resolved;
      }
    } catch {}
    return NerMindStore.getLinkedDevice();
  }

  public static getLinkedDevice(): LinkedPatientDeviceRecord | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(LINKED_DEVICE_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<LinkedPatientDeviceRecord>;
      if (parsed && typeof parsed.patientId === 'string' && typeof (parsed.caretakerId || parsed.caregiverUid) === 'string') {
        const caretakerId = parsed.caretakerId || parsed.caregiverUid || '';
        return {
          deviceId: parsed.deviceId || getOrCreateDeviceId(),
          patientId: parsed.patientId,
          caretakerId,
          caregiverUid: caretakerId,
          linkedDeviceUid: parsed.linkedDeviceUid || caretakerId,
          caretakerPinHash: parsed.caretakerPinHash || hashCaretakerPin('1234'),
          cachedPatientName: parsed.cachedPatientName || 'Patient',
          linkedAt: parsed.linkedAt || new Date().toISOString(),
        };
      }
    } catch {}
    return null;
  }

  public static clearLocalLinkedDevice(): void {
    void removeLinkedRecord();
    notifyAllStoreListeners();
  }

  public static getCachedCaretakerUser(): CaretakerUser | null {
    const { configured, auth } = getFirebaseClients();
    if (configured && auth?.currentUser && !auth.currentUser.isAnonymous) {
      return {
        uid: auth.currentUser.uid,
        email: auth.currentUser.email || '',
        displayName: auth.currentUser.displayName || 'Caretaker',
      };
    }
    const db = readLocalDb();
    const u = db.caretakerUsers.find((item) => item.uid === db.currentCaretakerUid) || null;
    return u
      ? { uid: u.uid, email: u.email, displayName: u.displayName, isOfflineMock: true }
      : null;
  }

  public static getCachedCaretakerPatients(caretakerId?: string): PatientProfileDoc[] {
    if (!caretakerId) return [];
    const db = readLocalDb();
    return Object.values(db.patients)
      .filter((p) => (p.caretakerId || p.caregiverUid) === caretakerId)
      .map((p) => mergePatientWithSettings(p, db.settings[p.id] || null) as PatientProfileDoc);
  }

  public static getCachedPatientBundle(patientId?: string): PatientBundle {
    if (!patientId) {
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
    const db = readLocalDb();
    const patient = db.patients[patientId] || null;
    const settings = db.settings[patientId] || null;
    const devices = Object.values(db.devices).filter((d) => d.patientId === patientId);
    return projectBundleFromActivity(
      patient,
      settings,
      db.reminders[patientId] || [],
      db.activity[patientId] || [],
      devices
    );
  }

  // =========================================================================
  // AUTHENTICATION: users/{caretakerId}
  // =========================================================================

  public static async registerCaretaker(
    email: string,
    password: string,
    displayName: string
  ): Promise<CaretakerUser> {
    const normalizedEmail = email.trim().toLowerCase();
    const cleanName = displayName.trim();
    if (!normalizedEmail.includes('@') || password.length < 6 || !cleanName) {
      throw new Error('Enter a valid email, name, and password of at least 6 characters.');
    }

    const now = new Date().toISOString();
    const { configured, auth, db: firestore } = getFirebaseClients();
    if (configured && auth && firestore) {
      const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
      await updateProfile(cred.user, { displayName: cleanName });
      const userDoc: CaretakerUserDoc = {
        id: cred.user.uid,
        email: normalizedEmail,
        displayName: cleanName,
        createdAt: now,
        updatedAt: now,
      };
      await setDoc(doc(firestore, 'users', cred.user.uid), userDoc, { merge: true });
      return { uid: cred.user.uid, email: normalizedEmail, displayName: cleanName };
    }

    await pullSharedBridgeIfUpdated(true);
    const db = readLocalDb();
    if (db.caretakerUsers.some((u) => u.email === normalizedEmail)) {
      throw new Error('An account with this email already exists. Please sign in instead.');
    }
    const uid = safeId('cg');
    const user: CaretakerUser & { password: string } = {
      uid,
      email: normalizedEmail,
      displayName: cleanName,
      password,
      isOfflineMock: true,
    };
    db.caretakerUsers.push(user);
    db.currentCaretakerUid = uid;
    db.users[uid] = {
      id: uid,
      email: normalizedEmail,
      displayName: cleanName,
      createdAt: now,
      updatedAt: now,
    };
    await writeLocalDbAndSync(db);
    return { uid, email: normalizedEmail, displayName: cleanName, isOfflineMock: true };
  }

  public static async loginCaretaker(email: string, password: string): Promise<CaretakerUser> {
    const normalizedEmail = email.trim().toLowerCase();
    const now = new Date().toISOString();
    const { configured, auth, db: firestore } = getFirebaseClients();
    if (configured && auth && firestore) {
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      const displayName = cred.user.displayName || normalizedEmail.split('@')[0];
      await setDoc(
        doc(firestore, 'users', cred.user.uid),
        {
          id: cred.user.uid,
          email: cred.user.email || normalizedEmail,
          displayName,
          updatedAt: now,
        },
        { merge: true }
      );
      return {
        uid: cred.user.uid,
        email: cred.user.email || normalizedEmail,
        displayName,
      };
    }

    await pullSharedBridgeIfUpdated(true);
    const db = readLocalDb();
    const found = db.caretakerUsers.find((u) => u.email === normalizedEmail);
    if (!found || found.password !== password) {
      throw new Error('Invalid email or password.');
    }
    db.currentCaretakerUid = found.uid;
    db.users[found.uid] = {
      id: found.uid,
      email: found.email,
      displayName: found.displayName,
      createdAt: db.users[found.uid]?.createdAt || now,
      updatedAt: now,
    };
    await writeLocalDbAndSync(db);
    return {
      uid: found.uid,
      email: found.email,
      displayName: found.displayName,
      isOfflineMock: true,
    };
  }

  public static async logoutCaretaker(): Promise<void> {
    const { configured, auth } = getFirebaseClients();
    if (configured && auth) {
      await signOut(auth);
      return;
    }
    const db = readLocalDb();
    db.currentCaretakerUid = null;
    writeLocalDb(db);
  }

  public static subscribeCaretakerAuth(cb: (user: CaretakerUser | null) => void): () => void {
    const { configured, auth } = getFirebaseClients();
    if (configured && auth) {
      return onAuthStateChanged(auth, (fbUser) => {
        if (!fbUser || fbUser.isAnonymous) {
          cb(null);
          return;
        }
        cb({
          uid: fbUser.uid,
          email: fbUser.email || '',
          displayName: fbUser.displayName || 'Caretaker',
        });
      });
    }

    ensureMirrorListeners();
    const emit = () => {
      const db = readLocalDb();
      const user = db.caretakerUsers.find((u) => u.uid === db.currentCaretakerUid) || null;
      cb(
        user
          ? { uid: user.uid, email: user.email, displayName: user.displayName, isOfflineMock: true }
          : null
      );
    };
    emit();
    storeListeners.add(emit);
    return () => {
      storeListeners.delete(emit);
    };
  }

  // =========================================================================
  // PATIENT PROFILE, SETTINGS SUBCOLLECTION, AND DEVICE LINKING
  // =========================================================================

  public static async createPatientProfile(params: {
    caregiverUid: string;
    caregiverName: string;
    name: string;
    dateOfBirth: string;
    locality: string;
    preferredLanguage?: 'en' | 'hi' | 'kn';
    caretakerPin?: string;
  }): Promise<PatientProfileDoc> {
    await pullSharedBridgeIfUpdated(true);
    const { configured, db: firestore } = getFirebaseClients();
    const localDb = readLocalDb();
    const now = new Date().toISOString();
    const patientId = safeId('patient');
    const pin = (params.caretakerPin || '1234').trim();
    if (!/^\d{4,6}$/.test(pin)) {
      throw new Error('INVALID_CARETAKER_PIN: Caretaker PIN must be 4 to 6 digits.');
    }

    const lang = params.preferredLanguage || 'en';
    const settingsDoc: PatientSettingsDoc = {
      ...emptySettings(patientId, params.caregiverUid),
      preferredLanguage: lang,
      updatedAt: now,
    };

    const profile: PatientProfileDoc = {
      id: patientId,
      caretakerId: params.caregiverUid,
      caregiverUid: params.caregiverUid,
      caregiverName: params.caregiverName,
      name: params.name.trim(),
      dateOfBirth: params.dateOfBirth,
      locality: params.locality.trim(),
      caretakerPinHash: hashCaretakerPin(pin),
      linkedDeviceId: null,
      linkedDeviceUid: null,
      linkedAt: null,
      preferredLanguage: settingsDoc.preferredLanguage,
      voiceEnabled: settingsDoc.voiceEnabled,
      speechRate: settingsDoc.speechRate,
      textSize: settingsDoc.textSize,
      highContrast: settingsDoc.highContrast,
      enabledGames: settingsDoc.enabledGames,
      featureLocks: settingsDoc.featureLocks,
      caretakerFcmTokens: [],
      patientFcmTokens: [],
      lastActivityAt: null,
      createdAt: now,
      updatedAt: now,
    };

    if (configured && firestore) {
      await setDoc(doc(firestore, 'patients', patientId), profile);
      await setDoc(doc(firestore, 'patients', patientId, 'settings', 'main'), settingsDoc);
      return profile;
    }

    localDb.patients[patientId] = profile;
    localDb.settings[patientId] = settingsDoc;
    localDb.reminders[patientId] = localDb.reminders[patientId] || [];
    localDb.activity[patientId] = localDb.activity[patientId] || [];
    await writeLocalDbAndSync(localDb);
    return profile;
  }

  public static async linkPatientDevice(params: {
    patientId: string;
    caregiverUid: string;
    pin?: string;
  }): Promise<PatientProfileDoc> {
    const trimmedPin = params.pin?.trim();
    if (trimmedPin !== undefined && !/^\d{4,6}$/.test(trimmedPin)) {
      throw new Error('INVALID_CARETAKER_PIN: Caretaker PIN must be 4 to 6 digits.');
    }

    const now = new Date().toISOString();
    const deviceId = getOrCreateDeviceId();
    const platform = detectPlatform();
    const { configured, auth, db: firestore } = getFirebaseClients();

    if (configured && auth && firestore) {
      const deviceUid = auth.currentUser?.uid || params.caregiverUid;
      const patientRef = doc(firestore, 'patients', params.patientId);
      const snap = await getDoc(patientRef);
      if (!snap.exists()) {
        throw new Error('PATIENT_NOT_FOUND: Selected patient profile does not exist.');
      }
      const existing = snap.data() as PatientProfileDoc;
      const ownerId = existing.caretakerId || existing.caregiverUid;
      if (ownerId !== params.caregiverUid) {
        throw new Error('PERMISSION_DENIED: You can only link your own patients.');
      }

      const caretakerPinHash = trimmedPin
        ? hashCaretakerPin(trimmedPin)
        : existing.caretakerPinHash || hashCaretakerPin('1234');

      await updateDoc(patientRef, {
        linkedDeviceId: deviceId,
        linkedDeviceUid: deviceUid,
        linkedAt: now,
        caretakerPinHash,
        updatedAt: now,
      });

      const deviceDoc: DeviceLinkDoc = {
        deviceId,
        patientId: params.patientId,
        caretakerId: ownerId,
        linkedDeviceUid: deviceUid,
        patientName: existing.name,
        platform,
        status: 'linked',
        linkedAt: now,
        unlinkedAt: null,
        updatedAt: now,
      };
      await setDoc(doc(firestore, 'devices', deviceId), deviceDoc);

      const updated: PatientProfileDoc = {
        ...existing,
        linkedDeviceId: deviceId,
        linkedDeviceUid: deviceUid,
        linkedAt: now,
        caretakerPinHash,
        updatedAt: now,
      };

      const record: LinkedPatientDeviceRecord = {
        deviceId,
        patientId: updated.id,
        caretakerId: ownerId,
        caregiverUid: ownerId,
        linkedDeviceUid: deviceUid,
        caretakerPinHash,
        cachedPatientName: updated.name,
        linkedAt: now,
      };
      const localMirror = readLocalDb();
      localMirror.patients[updated.id] = updated;
      localMirror.devices[deviceId] = deviceDoc;
      writeLocalDb(localMirror);
      await persistLinkedRecord(record);
      return updated;
    }

    await pullSharedBridgeIfUpdated(true);
    const localDb = readLocalDb();
    const patient = localDb.patients[params.patientId];
    if (!patient || (patient.caretakerId || patient.caregiverUid) !== params.caregiverUid) {
      throw new Error('PATIENT_NOT_FOUND: Selected patient profile unavailable.');
    }

    const deviceUid = `device_${params.caregiverUid}`;
    const caretakerPinHash = trimmedPin
      ? hashCaretakerPin(trimmedPin)
      : patient.caretakerPinHash || hashCaretakerPin('1234');

    const deviceDoc: DeviceLinkDoc = {
      deviceId,
      patientId: patient.id,
      caretakerId: patient.caretakerId || patient.caregiverUid,
      linkedDeviceUid: deviceUid,
      patientName: patient.name,
      platform,
      status: 'linked',
      linkedAt: now,
      unlinkedAt: null,
      updatedAt: now,
    };

    patient.linkedDeviceId = deviceId;
    patient.linkedDeviceUid = deviceUid;
    patient.linkedAt = now;
    patient.caretakerPinHash = caretakerPinHash;
    patient.updatedAt = now;
    localDb.devices[deviceId] = deviceDoc;
    await writeLocalDbAndSync(localDb);

    const record: LinkedPatientDeviceRecord = {
      deviceId,
      patientId: patient.id,
      caretakerId: patient.caretakerId || patient.caregiverUid,
      caregiverUid: patient.caregiverUid,
      linkedDeviceUid: deviceUid,
      caretakerPinHash,
      cachedPatientName: patient.name,
      linkedAt: now,
    };
    await persistLinkedRecord(record);
    return mergePatientWithSettings(patient, localDb.settings[patient.id] || null) as PatientProfileDoc;
  }

  public static verifyCaretakerPin(
    patientId: string,
    rawPin: string,
    patientProfile?: PatientProfileDoc | null
  ): boolean {
    const pin = rawPin.trim();
    if (!/^\d{4,6}$/.test(pin)) return false;
    const candidateHash = hashCaretakerPin(pin);
    if (patientProfile?.id === patientId && patientProfile.caretakerPinHash) {
      return patientProfile.caretakerPinHash === candidateHash;
    }
    const localDb = readLocalDb();
    const cachedPatient = localDb.patients[patientId];
    if (cachedPatient?.caretakerPinHash) {
      return cachedPatient.caretakerPinHash === candidateHash;
    }
    const linked = NerMindStore.getLinkedDevice();
    if (linked?.patientId === patientId && linked.caretakerPinHash) {
      return linked.caretakerPinHash === candidateHash;
    }
    return false;
  }

  public static async updateCaretakerPin(patientId: string, newPin: string): Promise<void> {
    const pin = newPin.trim();
    if (!/^\d{4,6}$/.test(pin)) {
      throw new Error('INVALID_CARETAKER_PIN: Caretaker PIN must be 4 to 6 digits.');
    }
    const caretakerPinHash = hashCaretakerPin(pin);
    const updatedAt = new Date().toISOString();
    const { configured, db: firestore } = getFirebaseClients();

    if (configured && firestore) {
      await updateDoc(doc(firestore, 'patients', patientId), { caretakerPinHash, updatedAt });
    } else {
      await pullSharedBridgeIfUpdated(true);
      const localDb = readLocalDb();
      if (localDb.patients[patientId]) {
        localDb.patients[patientId] = {
          ...localDb.patients[patientId],
          caretakerPinHash,
          updatedAt,
        };
        await writeLocalDbAndSync(localDb);
      }
    }

    const linked = NerMindStore.getLinkedDevice();
    if (linked && linked.patientId === patientId) {
      await persistLinkedRecord({ ...linked, caretakerPinHash });
    }
  }

  public static async unlinkPatientDevice(
    patientId: string,
    rawPin: string,
    patientProfile?: PatientProfileDoc | null
  ): Promise<void> {
    if (!NerMindStore.verifyCaretakerPin(patientId, rawPin, patientProfile)) {
      throw new Error('INVALID_CARETAKER_PIN: Incorrect Caretaker PIN.');
    }

    const linked = NerMindStore.getLinkedDevice();
    const deviceId = linked?.deviceId || patientProfile?.linkedDeviceId || getOrCreateDeviceId();
    const updatedAt = new Date().toISOString();
    await removeLinkedRecord();

    const { configured, db: firestore } = getFirebaseClients();
    if (configured && firestore) {
      try {
        await updateDoc(doc(firestore, 'patients', patientId), {
          linkedDeviceId: null,
          linkedDeviceUid: null,
          linkedAt: null,
          updatedAt,
        });
        await updateDoc(doc(firestore, 'devices', deviceId), {
          status: 'unlinked',
          unlinkedAt: updatedAt,
          updatedAt,
        });
      } catch {
        // Offline-safe unlink
      }
      return;
    }

    await pullSharedBridgeIfUpdated(true);
    const localDb = readLocalDb();
    if (localDb.patients[patientId]) {
      localDb.patients[patientId] = {
        ...localDb.patients[patientId],
        linkedDeviceId: null,
        linkedDeviceUid: null,
        linkedAt: null,
        updatedAt,
      };
    }
    if (localDb.devices[deviceId]) {
      localDb.devices[deviceId] = {
        ...localDb.devices[deviceId],
        status: 'unlinked',
        unlinkedAt: updatedAt,
        updatedAt,
      };
    }
    await writeLocalDbAndSync(localDb);
  }

  // =========================================================================
  // REAL-TIME SUBSCRIPTIONS (BOTH APPS SHARE THIS EXACT DATA STREAM)
  // =========================================================================

  public static subscribeCaretakerPatients(
    caretakerId: string,
    cb: (patients: PatientProfileDoc[]) => void
  ): () => void {
    const { configured, db: firestore } = getFirebaseClients();
    if (configured && firestore) {
      const q = query(collection(firestore, 'patients'), where('caretakerId', '==', caretakerId));
      return onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snap) => {
          updatePendingWrites(snap.metadata.hasPendingWrites);
          cb(snap.docs.map((d) => d.data() as PatientProfileDoc));
        },
        (err) => {
          console.warn('[NerMindStore] subscribeCaretakerPatients error:', err);
        }
      );
    }

    ensureMirrorListeners();
    const emit = () => {
      cb(NerMindStore.getCachedCaretakerPatients(caretakerId));
    };
    emit();
    storeListeners.add(emit);
    return () => {
      storeListeners.delete(emit);
    };
  }

  public static subscribePatientBundle(
    patientId: string,
    cb: (bundle: PatientBundle) => void,
    onError?: (err: Error) => void
  ): () => void {
    const { configured, db: firestore } = getFirebaseClients();
    if (configured && firestore) {
      const cached = NerMindStore.getCachedPatientBundle(patientId);
      let patientDoc: PatientProfileDoc | null = cached.patient;
      let settingsDoc: PatientSettingsDoc | null = cached.settings;
      let reminders: ReminderDoc[] = cached.reminders;
      let activities: PatientActivityDoc[] = cached.activities;
      let devices: DeviceLinkDoc[] = cached.devices;

      const emit = () => {
        cb(projectBundleFromActivity(patientDoc, settingsDoc, reminders, activities, devices));
      };
      const handleErr = (err: Error) => {
        console.warn('[NerMindStore] Firestore listener error:', err);
        onError?.(err);
      };

      const unsubs = [
        onSnapshot(
          doc(firestore, 'patients', patientId),
          { includeMetadataChanges: true },
          (snap) => {
            updatePendingWrites(snap.metadata.hasPendingWrites);
            if (snap.exists()) {
              patientDoc = snap.data() as PatientProfileDoc;
              const mirror = readLocalDb();
              mirror.patients[patientId] = patientDoc;
              writeLocalDb(mirror);
            }
            emit();
          },
          handleErr
        ),
        onSnapshot(
          doc(firestore, 'patients', patientId, 'settings', 'main'),
          { includeMetadataChanges: true },
          (snap) => {
            updatePendingWrites(snap.metadata.hasPendingWrites);
            if (snap.exists()) {
              settingsDoc = snap.data() as PatientSettingsDoc;
              const mirror = readLocalDb();
              mirror.settings[patientId] = settingsDoc;
              writeLocalDb(mirror);
            }
            emit();
          },
          handleErr
        ),
        onSnapshot(
          collection(firestore, 'patients', patientId, 'reminders'),
          { includeMetadataChanges: true },
          (snap) => {
            updatePendingWrites(snap.metadata.hasPendingWrites);
            reminders = snap.docs.map((d) => d.data() as ReminderDoc);
            emit();
          },
          handleErr
        ),
        onSnapshot(
          collection(firestore, 'patients', patientId, 'activity'),
          { includeMetadataChanges: true },
          (snap) => {
            updatePendingWrites(snap.metadata.hasPendingWrites);
            activities = snap.docs.map((d) => d.data() as PatientActivityDoc);
            emit();
          },
          handleErr
        ),
        onSnapshot(
          query(collection(firestore, 'devices'), where('patientId', '==', patientId)),
          { includeMetadataChanges: true },
          (snap) => {
            updatePendingWrites(snap.metadata.hasPendingWrites);
            devices = snap.docs.map((d) => d.data() as DeviceLinkDoc);
            emit();
          },
          handleErr
        ),
      ];

      return () => {
        unsubs.forEach((u) => u());
      };
    }

    ensureMirrorListeners();
    const emit = () => {
      try {
        cb(NerMindStore.getCachedPatientBundle(patientId));
      } catch (err) {
        onError?.(err instanceof Error ? err : new Error('Failed reading offline store.'));
      }
    };
    emit();
    storeListeners.add(emit);
    return () => {
      storeListeners.delete(emit);
    };
  }

  // =========================================================================
  // MUTATIONS: patients/{id}/settings, reminders, activity
  // =========================================================================

  public static async updatePatientSettings(
    patientId: string,
    patch: Partial<
      Pick<
        PatientSettingsDoc,
        | 'preferredLanguage'
        | 'voiceEnabled'
        | 'speechRate'
        | 'textSize'
        | 'highContrast'
        | 'enabledGames'
        | 'featureLocks'
        | 'caretakerFcmTokens'
        | 'patientFcmTokens'
        | 'contacts'
        | 'familyPhotos'
      >
    >
  ): Promise<void> {
    const updatedAt = new Date().toISOString();
    const { configured, db: firestore } = getFirebaseClients();
    if (configured && firestore) {
      updatePendingWrites(true);
      await setDoc(
        doc(firestore, 'patients', patientId, 'settings', 'main'),
        { ...patch, patientId, updatedAt },
        { merge: true }
      );
      return;
    }

    await pullSharedBridgeIfUpdated(true);
    const db = readLocalDb();
    const patient = db.patients[patientId];
    if (!patient) return;
    const prevSettings = db.settings[patientId] || emptySettings(patientId, patient.caretakerId || patient.caregiverUid);
    db.settings[patientId] = { ...prevSettings, ...patch, updatedAt };
    db.patients[patientId] = mergePatientWithSettings({ ...patient, updatedAt }, db.settings[patientId]) as PatientProfileDoc;
    await writeLocalDbAndSync(db);
  }

  public static async saveReminder(
    patientId: string,
    caregiverUid: string,
    input: Omit<ReminderDoc, 'id' | 'patientId' | 'caregiverUid' | 'createdAt' | 'updatedAt' | 'status' | 'snoozeCount'> & {
      id?: string;
      status?: ReminderStatusType;
      snoozeCount?: number;
    }
  ): Promise<ReminderDoc> {
    const now = new Date().toISOString();
    const id = input.id || safeId('rem');
    const reminder: ReminderDoc = {
      id,
      patientId,
      caregiverUid,
      title: input.title,
      category: input.category,
      icon: input.icon,
      time: input.time,
      recurrence: input.recurrence,
      daysOfWeek: input.daysOfWeek || [],
      enabled: input.enabled,
      instructions: input.instructions || '',
      status: input.status || 'pending',
      acknowledgedAt: null,
      snoozedUntil: null,
      snoozeCount: input.snoozeCount ?? 0,
      createdAt: now,
      updatedAt: now,
    };

    const { configured, db: firestore } = getFirebaseClients();
    if (configured && firestore) {
      updatePendingWrites(true);
      await setDoc(doc(firestore, 'patients', patientId, 'reminders', id), reminder, { merge: true });
      return reminder;
    }
    await pullSharedBridgeIfUpdated(true);
    const db = readLocalDb();
    const list = db.reminders[patientId] || [];
    const idx = list.findIndex((r) => r.id === id);
    if (idx >= 0) list[idx] = { ...list[idx], ...reminder };
    else list.unshift(reminder);
    db.reminders[patientId] = list;
    await writeLocalDbAndSync(db);
    return reminder;
  }

  public static async updateReminderStatus(
    patientId: string,
    reminderId: string,
    status: ReminderStatusType,
    snoozedUntil?: string
  ): Promise<void> {
    const now = new Date().toISOString();
    const deviceId = NerMindStore.getLinkedDevice()?.deviceId || getOrCreateDeviceId();
    const { configured, db: firestore } = getFirebaseClients();
    if (configured && firestore) {
      updatePendingWrites(true);
      const ref = doc(firestore, 'patients', patientId, 'reminders', reminderId);
      const snap = await getDoc(ref);
      const prev = snap.exists() ? (snap.data() as ReminderDoc) : null;
      await updateDoc(ref, {
        status,
        acknowledgedAt: status === 'done' ? now : null,
        snoozedUntil: status === 'snoozed' ? snoozedUntil || null : null,
        snoozeCount: status === 'snoozed' ? (prev?.snoozeCount || 0) + 1 : prev?.snoozeCount || 0,
        updatedAt: now,
      });
      if (prev && (status === 'done' || status === 'missed')) {
        const actId = safeId('act');
        const alertEvent: AlertDoc | undefined =
          status === 'missed'
            ? {
                id: actId,
                patientId,
                caregiverUid: prev.caregiverUid,
                patientName: NerMindStore.getLinkedDevice()?.cachedPatientName || 'Patient',
                type: 'missed_reminder',
                severity: 'warning',
                title: 'Missed Reminder',
                message: `${prev.title} (${prev.time}) was marked as missed.`,
                createdAt: now,
                status: 'pending',
                fcmPayloadQueued: true,
              }
            : undefined;
        const activityDoc: PatientActivityDoc = {
          id: actId,
          patientId,
          caretakerId: prev.caregiverUid,
          deviceId,
          kind: status === 'done' ? 'reminder_done' : 'reminder_missed',
          timestamp: now,
          reminderEvent: { reminderId, title: prev.title, time: prev.time, status },
          ...(alertEvent ? { alertEvent } : {}),
        };
        await setDoc(doc(firestore, 'patients', patientId, 'activity', actId), activityDoc);
      }
      return;
    }

    await pullSharedBridgeIfUpdated(true);
    const db = readLocalDb();
    const list = db.reminders[patientId] || [];
    let updatedRem: ReminderDoc | null = null;
    db.reminders[patientId] = list.map((r) => {
      if (r.id !== reminderId) return r;
      const updated: ReminderDoc = {
        ...r,
        status,
        acknowledgedAt: status === 'done' ? now : null,
        snoozedUntil: status === 'snoozed' ? snoozedUntil || null : null,
        snoozeCount: status === 'snoozed' ? r.snoozeCount + 1 : r.snoozeCount,
        updatedAt: now,
      };
      updatedRem = updated;
      return updated;
    });

    if (updatedRem && (status === 'done' || status === 'missed')) {
      const rem = updatedRem as ReminderDoc;
      const actId = safeId('act');
      const alertEvent: AlertDoc | undefined =
        status === 'missed'
          ? {
              id: actId,
              patientId,
              caregiverUid: rem.caregiverUid,
              patientName: db.patients[patientId]?.name || 'Patient',
              type: 'missed_reminder',
              severity: 'warning',
              title: 'Missed Reminder',
              message: `${rem.title} (${rem.time}) was missed.`,
              createdAt: now,
              status: 'pending',
              fcmPayloadQueued: true,
            }
          : undefined;
      const activityDoc: PatientActivityDoc = {
        id: actId,
        patientId,
        caretakerId: rem.caregiverUid,
        deviceId,
        kind: status === 'done' ? 'reminder_done' : 'reminder_missed',
        timestamp: now,
        reminderEvent: { reminderId, title: rem.title, time: rem.time, status },
        ...(alertEvent ? { alertEvent } : {}),
      };
      db.activity[patientId] = [activityDoc, ...(db.activity[patientId] || [])];
    }

    await writeLocalDbAndSync(db);
  }

  public static async deleteReminder(patientId: string, reminderId: string): Promise<void> {
    const { configured, db: firestore } = getFirebaseClients();
    if (configured && firestore) {
      updatePendingWrites(true);
      await deleteDoc(doc(firestore, 'patients', patientId, 'reminders', reminderId));
      return;
    }
    await pullSharedBridgeIfUpdated(true);
    const db = readLocalDb();
    db.reminders[patientId] = (db.reminders[patientId] || []).filter((r) => r.id !== reminderId);
    await writeLocalDbAndSync(db);
  }

  public static async saveContact(
    patientId: string,
    caregiverUid: string,
    input: Omit<ContactDoc, 'id' | 'patientId' | 'caregiverUid' | 'updatedAt'> & { id?: string }
  ): Promise<ContactDoc> {
    const now = new Date().toISOString();
    const id = input.id || safeId('cnt');
    const contact: ContactDoc = {
      id,
      patientId,
      caregiverUid,
      name: input.name.trim(),
      relationship: input.relationship.trim(),
      phone: input.phone.trim(),
      photoUrl: input.photoUrl,
      isPrimary: input.isPrimary,
      isSosContact: input.isSosContact,
      updatedAt: now,
    };

    const existingContacts = NerMindStore.getCachedPatientBundle(patientId).contacts;
    const { configured, db: firestore } = getFirebaseClients();
    let baseList = existingContacts;
    if (configured && firestore) {
      const sSnap = await getDoc(doc(firestore, 'patients', patientId, 'settings', 'main'));
      if (sSnap.exists()) {
        baseList = (sSnap.data() as PatientSettingsDoc).contacts || [];
      }
    }

    const mapped = contact.isPrimary
      ? baseList.map((c) => ({ ...c, isPrimary: false }))
      : [...baseList];
    const idx = mapped.findIndex((c) => c.id === id);
    if (idx >= 0) mapped[idx] = contact;
    else mapped.unshift(contact);

    await NerMindStore.updatePatientSettings(patientId, { contacts: mapped });
    return contact;
  }

  public static async deleteContact(patientId: string, contactId: string): Promise<void> {
    const { configured, db: firestore } = getFirebaseClients();
    let baseList = NerMindStore.getCachedPatientBundle(patientId).contacts;
    if (configured && firestore) {
      const sSnap = await getDoc(doc(firestore, 'patients', patientId, 'settings', 'main'));
      if (sSnap.exists()) {
        baseList = (sSnap.data() as PatientSettingsDoc).contacts || [];
      }
    }
    await NerMindStore.updatePatientSettings(patientId, {
      contacts: baseList.filter((c) => c.id !== contactId),
    });
  }

  public static async saveFamilyPhoto(
    patientId: string,
    caregiverUid: string,
    input: Omit<FamilyPhotoDoc, 'id' | 'patientId' | 'caregiverUid' | 'updatedAt'> & { id?: string }
  ): Promise<FamilyPhotoDoc> {
    const now = new Date().toISOString();
    const id = input.id || safeId('fam');
    const photo: FamilyPhotoDoc = {
      id,
      patientId,
      caregiverUid,
      name: input.name.trim(),
      relationship: input.relationship.trim(),
      category: input.category,
      description: input.description.trim(),
      photoDataUrl: input.photoDataUrl,
      voiceDataUrl: input.voiceDataUrl,
      includeInGame: input.includeInGame,
      updatedAt: now,
    };

    const { configured, db: firestore } = getFirebaseClients();
    let baseList = NerMindStore.getCachedPatientBundle(patientId).familyPhotos;
    if (configured && firestore) {
      const sSnap = await getDoc(doc(firestore, 'patients', patientId, 'settings', 'main'));
      if (sSnap.exists()) {
        baseList = (sSnap.data() as PatientSettingsDoc).familyPhotos || [];
      }
    }
    const nextList = [...baseList];
    const idx = nextList.findIndex((p) => p.id === id);
    if (idx >= 0) nextList[idx] = photo;
    else nextList.unshift(photo);

    await NerMindStore.updatePatientSettings(patientId, { familyPhotos: nextList });
    return photo;
  }

  public static async deleteFamilyPhoto(patientId: string, photoId: string): Promise<void> {
    const { configured, db: firestore } = getFirebaseClients();
    let baseList = NerMindStore.getCachedPatientBundle(patientId).familyPhotos;
    if (configured && firestore) {
      const sSnap = await getDoc(doc(firestore, 'patients', patientId, 'settings', 'main'));
      if (sSnap.exists()) {
        baseList = (sSnap.data() as PatientSettingsDoc).familyPhotos || [];
      }
    }
    await NerMindStore.updatePatientSettings(patientId, {
      familyPhotos: baseList.filter((p) => p.id !== photoId),
    });
  }

  public static async recordGameSession(
    patientId: string,
    caregiverUid: string,
    result: GameResultPayload
  ): Promise<GameSessionDoc> {
    const id = safeId('sess');
    const deviceId = NerMindStore.getLinkedDevice()?.deviceId || getOrCreateDeviceId();
    const sessionDoc: GameSessionDoc = {
      id,
      patientId,
      caregiverUid,
      ...result,
    };

    const activityDoc: PatientActivityDoc = {
      id,
      patientId,
      caretakerId: caregiverUid,
      deviceId,
      kind: 'game',
      timestamp: result.endTime,
      gameSession: sessionDoc,
    };

    const { configured, db: firestore } = getFirebaseClients();
    if (configured && firestore) {
      updatePendingWrites(true);
      await setDoc(doc(firestore, 'patients', patientId, 'activity', id), activityDoc);
      await updateDoc(doc(firestore, 'patients', patientId), {
        lastActivityAt: result.endTime,
        updatedAt: result.endTime,
      });

      // Score-drop detection also runs in cloud mode
      try {
        const recentSnap = await getDocs(
          query(
            collection(firestore, 'patients', patientId, 'activity'),
            orderBy('timestamp', 'desc'),
            limit(6)
          )
        );
        const priorGames = recentSnap.docs
          .map((d) => d.data() as PatientActivityDoc)
          .filter((a) => a.kind === 'game' && a.id !== id && a.gameSession)
          .slice(0, 3)
          .map((a) => a.gameSession as GameSessionDoc);
        if (priorGames.length >= 2) {
          const priorAvg = priorGames.reduce((sum, s) => sum + s.scorePct, 0) / priorGames.length;
          if (priorAvg - result.scorePct >= 25) {
            await this.createAlert(patientId, caregiverUid, {
              type: 'score_drop',
              severity: 'warning',
              title: `Score Drop in ${result.gameName}`,
              message: `Recent ${result.gameName} score (${result.scorePct}%) dropped sharply below the prior average (${Math.round(priorAvg)}%).`,
            });
          }
        }
      } catch {}

      return sessionDoc;
    }

    await pullSharedBridgeIfUpdated(true);
    const db = readLocalDb();
    const prevGames = (db.activity[patientId] || [])
      .filter((a) => a.kind === 'game' && a.gameSession)
      .slice(0, 3)
      .map((a) => a.gameSession as GameSessionDoc);
    db.activity[patientId] = [activityDoc, ...(db.activity[patientId] || [])];
    if (db.patients[patientId]) {
      db.patients[patientId].lastActivityAt = result.endTime;
      db.patients[patientId].updatedAt = result.endTime;
    }
    await writeLocalDbAndSync(db);

    if (prevGames.length >= 2) {
      const priorAvg = prevGames.reduce((sum, s) => sum + s.scorePct, 0) / prevGames.length;
      if (priorAvg - result.scorePct >= 25) {
        await this.createAlert(patientId, caregiverUid, {
          type: 'score_drop',
          severity: 'warning',
          title: `Score Drop in ${result.gameName}`,
          message: `Recent ${result.gameName} score (${result.scorePct}%) dropped sharply below the prior average (${Math.round(priorAvg)}%).`,
        });
      }
    }

    return sessionDoc;
  }

  public static async createAlert(
    patientId: string,
    caregiverUid: string,
    input: Pick<AlertDoc, 'type' | 'severity' | 'title' | 'message'>
  ): Promise<AlertDoc> {
    const now = new Date().toISOString();
    const id = safeId('alert');
    const deviceId = NerMindStore.getLinkedDevice()?.deviceId || getOrCreateDeviceId();
    const { configured, db: firestore } = getFirebaseClients();

    if (configured && firestore) {
      updatePendingWrites(true);
      const pSnap = await getDoc(doc(firestore, 'patients', patientId));
      const patientName = pSnap.exists() ? (pSnap.data() as PatientProfileDoc).name : 'Patient';
      const alert: AlertDoc = {
        id,
        patientId,
        caregiverUid,
        patientName,
        ...input,
        createdAt: now,
        status: 'pending',
        fcmPayloadQueued: true,
      };
      const activityDoc: PatientActivityDoc = {
        id,
        patientId,
        caretakerId: caregiverUid,
        deviceId,
        kind: input.type === 'score_drop' ? 'score_drop' : input.type === 'missed_reminder' ? 'reminder_missed' : 'sos',
        timestamp: now,
        alertEvent: alert,
      };
      await setDoc(doc(firestore, 'patients', patientId, 'activity', id), activityDoc);
      return alert;
    }

    await pullSharedBridgeIfUpdated(true);
    const db = readLocalDb();
    const patientName = db.patients[patientId]?.name || 'Patient';
    const alert: AlertDoc = {
      id,
      patientId,
      caregiverUid,
      patientName,
      ...input,
      createdAt: now,
      status: 'pending',
      fcmPayloadQueued: true,
    };
    const activityDoc: PatientActivityDoc = {
      id,
      patientId,
      caretakerId: caregiverUid,
      deviceId,
      kind: input.type === 'score_drop' ? 'score_drop' : input.type === 'missed_reminder' ? 'reminder_missed' : 'sos',
      timestamp: now,
      alertEvent: alert,
    };
    db.activity[patientId] = [activityDoc, ...(db.activity[patientId] || [])];
    await writeLocalDbAndSync(db);
    return alert;
  }

  public static async updateAlertStatus(
    patientId: string,
    alertId: string,
    status: AlertStatus,
    resolvedNote?: string
  ): Promise<void> {
    const now = new Date().toISOString();
    const { configured, db: firestore } = getFirebaseClients();
    if (configured && firestore) {
      updatePendingWrites(true);
      await updateDoc(doc(firestore, 'patients', patientId, 'activity', alertId), {
        'alertEvent.status': status,
        'alertEvent.acknowledgedAt': now,
        'alertEvent.resolvedNote': resolvedNote || null,
      });
      return;
    }

    await pullSharedBridgeIfUpdated(true);
    const db = readLocalDb();
    db.activity[patientId] = (db.activity[patientId] || []).map((act) => {
      if (act.id !== alertId || !act.alertEvent) return act;
      return {
        ...act,
        alertEvent: {
          ...act.alertEvent,
          status,
          acknowledgedAt: now,
          resolvedNote: resolvedNote || act.alertEvent.resolvedNote,
        },
      };
    });
    await writeLocalDbAndSync(db);
  }

  public static async recordCallLog(
    patientId: string,
    caregiverUid: string,
    input: Omit<CallLogDoc, 'id' | 'patientId' | 'caregiverUid' | 'timestamp'>
  ): Promise<CallLogDoc> {
    const id = safeId('call');
    const now = new Date().toISOString();
    const deviceId = NerMindStore.getLinkedDevice()?.deviceId || getOrCreateDeviceId();
    const logDoc: CallLogDoc = {
      id,
      patientId,
      caregiverUid,
      ...input,
      timestamp: now,
    };
    const activityDoc: PatientActivityDoc = {
      id,
      patientId,
      caretakerId: caregiverUid,
      deviceId,
      kind: 'call',
      timestamp: now,
      callEvent: logDoc,
    };

    const { configured, db: firestore } = getFirebaseClients();
    if (configured && firestore) {
      updatePendingWrites(true);
      await setDoc(doc(firestore, 'patients', patientId, 'activity', id), activityDoc);
      return logDoc;
    }

    await pullSharedBridgeIfUpdated(true);
    const db = readLocalDb();
    db.activity[patientId] = [activityDoc, ...(db.activity[patientId] || [])];
    await writeLocalDbAndSync(db);
    return logDoc;
  }
}
