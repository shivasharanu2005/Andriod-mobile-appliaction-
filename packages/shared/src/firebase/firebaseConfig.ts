import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
  Firestore,
} from 'firebase/firestore';
import { Capacitor } from '@capacitor/core';

export interface FirebaseEnvConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

function readEnv(key: string): string {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    if (metaEnv && typeof metaEnv[key] === 'string') {
      return metaEnv[key] || '';
    }
  } catch {
    // Non-Vite Node test environment
  }
  if (typeof process !== 'undefined' && process.env && typeof process.env[key] === 'string') {
    return process.env[key] || '';
  }
  return '';
}

export function getFirebaseEnvConfig(): FirebaseEnvConfig {
  return {
    apiKey: readEnv('VITE_FIREBASE_API_KEY'),
    authDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN'),
    projectId: readEnv('VITE_FIREBASE_PROJECT_ID'),
    storageBucket: readEnv('VITE_FIREBASE_STORAGE_BUCKET'),
    messagingSenderId: readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID'),
    appId: readEnv('VITE_FIREBASE_APP_ID'),
  };
}

export function isFirebaseConfigured(): boolean {
  const cfg = getFirebaseEnvConfig();
  return Boolean(
    cfg.apiKey &&
      cfg.projectId &&
      cfg.appId &&
      !cfg.apiKey.includes('YOUR_') &&
      !cfg.projectId.includes('YOUR_')
  );
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

export function getFirebaseClients(): {
  configured: boolean;
  app: FirebaseApp | null;
  auth: Auth | null;
  db: Firestore | null;
} {
  if (!isFirebaseConfigured()) {
    return { configured: false, app: null, auth: null, db: null };
  }

  try {
    if (!cachedApp) {
      cachedApp = getApps().length > 0 ? getApp() : initializeApp(getFirebaseEnvConfig());
    }
    if (!cachedAuth) {
      cachedAuth = getAuth(cachedApp);
    }
    if (!cachedDb) {
      const isNative = (() => {
        try {
          return Capacitor.isNativePlatform();
        } catch {
          return false;
        }
      })();
      try {
        cachedDb = initializeFirestore(cachedApp, {
          localCache: persistentLocalCache({
            tabManager: isNative
              ? persistentSingleTabManager({})
              : persistentMultipleTabManager(),
          }),
        });
      } catch {
        cachedDb = getFirestore(cachedApp);
      }
    }
    return {
      configured: true,
      app: cachedApp,
      auth: cachedAuth,
      db: cachedDb,
    };
  } catch (err) {
    console.warn('[Firebase] Falling back to offline local persistence:', err);
    return { configured: false, app: null, auth: null, db: null };
  }
}
