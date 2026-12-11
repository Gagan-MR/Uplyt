import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  getDocs,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { LabelData } from './sheetPresets';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const isConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

/** True only when VITE_FIREBASE_API_KEY + PROJECT_ID are set. UI must never block when false. */
export const isFirebaseConfigured = isConfigured;

const app = isConfigured
  ? getApps().length === 0
    ? initializeApp(firebaseConfig)
    : getApps()[0]
  : null;

export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;

export interface SavedCloudPreset {
  id: string;
  name: string;
  sheetId: string;
  data: LabelData;
}

export async function signInWithGoogle(): Promise<User | null> {
  if (!auth) throw new Error('Firebase environment variables are not configured yet.');
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function logOutUser(): Promise<void> {
  if (auth) await signOut(auth);
}

export function subscribeToAuth(callback: (user: User | null) => void): () => void {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function savePresetToCloud(
  userId: string,
  presetId: string,
  name: string,
  sheetId: string,
  data: LabelData
): Promise<void> {
  if (!db) return;
  const ref = doc(db, 'users', userId, 'presets', presetId);
  await setDoc(ref, {
    name: name.slice(0, 80),
    sheetId,
    data,
    updatedAt: serverTimestamp(),
  });
}

export async function loadUserPresetsFromCloud(userId: string): Promise<SavedCloudPreset[]> {
  if (!db) return [];
  const snap = await getDocs(collection(db, 'users', userId, 'presets'));
  return snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<SavedCloudPreset, 'id'>),
  }));
}

export async function deleteCloudPreset(userId: string, presetId: string): Promise<void> {
  if (!db) return;
  await deleteDoc(doc(db, 'users', userId, 'presets', presetId));
}