import { getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';
import { getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';

export interface FirebaseRuntimeConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  databaseURL?: string;
}

export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  rtdb: Database | null;
}

let cachedServices: FirebaseServices | null = null;
let cachedSignature = '';

function cleanEnv(value: string | undefined): string {
  return (value ?? '').trim();
}

function isPlaceholder(value: string): boolean {
  return !value || value.includes('YOUR_') || value.includes('xxxx');
}

export function getFirebaseConfig(): FirebaseRuntimeConfig | null {
  const apiKey = cleanEnv(import.meta.env.VITE_FIREBASE_API_KEY);
  const authDomain = cleanEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN);
  const projectId = cleanEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID);
  const appId = cleanEnv(import.meta.env.VITE_FIREBASE_APP_ID);

  if (
    isPlaceholder(apiKey) ||
    isPlaceholder(authDomain) ||
    isPlaceholder(projectId) ||
    isPlaceholder(appId)
  ) {
    return null;
  }

  const storageBucket = cleanEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET);
  const messagingSenderId = cleanEnv(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID);
  const databaseURL = cleanEnv(import.meta.env.VITE_FIREBASE_DATABASE_URL);

  return {
    apiKey,
    authDomain,
    projectId,
    appId,
    ...(storageBucket && !isPlaceholder(storageBucket) ? { storageBucket } : {}),
    ...(messagingSenderId && !isPlaceholder(messagingSenderId) ? { messagingSenderId } : {}),
    ...(databaseURL && !isPlaceholder(databaseURL) ? { databaseURL } : {}),
  };
}

export function isFirebaseConfigured(): boolean {
  return getFirebaseConfig() !== null;
}

export function isRealtimeConfigured(): boolean {
  const cfg = getFirebaseConfig();
  return Boolean(cfg && cfg.databaseURL);
}

export function getFirebaseServices(): FirebaseServices | null {
  const cfg = getFirebaseConfig();
  if (!cfg) return null;

  const sig = `${cfg.apiKey}|${cfg.projectId}|${cfg.appId}|${cfg.databaseURL ?? ''}`;
  if (cachedServices && cachedSignature === sig) {
    return cachedServices;
  }

  const options: FirebaseOptions = {
    apiKey: cfg.apiKey,
    authDomain: cfg.authDomain,
    projectId: cfg.projectId,
    appId: cfg.appId,
    storageBucket: cfg.storageBucket,
    messagingSenderId: cfg.messagingSenderId,
    databaseURL: cfg.databaseURL,
  };

  const app = getApps().length > 0 ? getApps()[0] : initializeApp(options);
  const auth = getAuth(app);
  let db: Firestore;
  try {
    db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
  } catch {
    db = getFirestore(app);
  }
  const rtdb = cfg.databaseURL ? getDatabase(app) : null;

  cachedServices = { app, auth, db, rtdb };
  cachedSignature = sig;
  return cachedServices;
}
