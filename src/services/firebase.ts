import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const ADMIN_EMAIL = 'hernandezluis.umc@gmail.com';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const firestoreDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationTypeValue =
  (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationTypeValue;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{ providerId?: string | null; email?: string | null }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationTypeValue,
  path: string | null,
): never {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase() === ADMIN_EMAIL);
}

export function isAdminUser(user?: User | null): boolean {
  return Boolean(user && user.emailVerified && isAdminEmail(user.email));
}

export async function signInWithGoogle(): Promise<User | null> {
  if (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
    const normalized = new URL(window.location.href);
    normalized.hostname = 'localhost';
    window.location.replace(normalized.toString());
    return null;
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signInWithGoogleReturningTokens(): Promise<{
  user: User;
  idToken: string | null;
  accessToken: string | null;
}> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  const oauthCred = GoogleAuthProvider.credentialFromResult(result);
  return {
    user: result.user,
    idToken: oauthCred?.idToken ?? null,
    accessToken: oauthCred?.accessToken ?? null,
  };
}

export async function signInWithGoogleTokens(
  idToken?: string | null,
  accessToken?: string | null,
): Promise<User> {
  const credential = GoogleAuthProvider.credential(
    idToken || null,
    accessToken || null,
  );
  const result = await signInWithCredential(auth, credential);
  return result.user;
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}
