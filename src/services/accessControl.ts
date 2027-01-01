import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  firestoreDb,
  handleFirestoreError,
  isAdminUser,
  OperationType,
} from './firebase';

export interface AllowedUserRecord {
  email: string;
  active: boolean;
  note?: string;
  addedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type AccessRequestStatus = 'pending' | 'approved' | 'rejected';

export interface AccessRequestRecord {
  uid: string;
  email: string;
  displayName?: string;
  message?: string;
  status: AccessRequestStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AccessCheckResult {
  allowed: boolean;
  isAdmin: boolean;
}

export async function checkUserAccess(user: User): Promise<AccessCheckResult> {
  if (isAdminUser(user)) {
    return { allowed: true, isAdmin: true };
  }
  const emailLower = user.email?.trim().toLowerCase();
  if (!emailLower || !user.emailVerified) {
    return { allowed: false, isAdmin: false };
  }

  const path = `allowedUsers/${emailLower}`;
  try {
    const snap = await getDoc(doc(firestoreDb, 'allowedUsers', emailLower));
    if (!snap.exists()) {
      return { allowed: false, isAdmin: false };
    }
    const data = snap.data() as Partial<AllowedUserRecord>;
    return { allowed: data.active === true, isAdmin: false };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function subscribeOwnAccessRequest(
  uid: string,
  onChange: (req: AccessRequestRecord | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = `accessRequests/${uid}`;
  return onSnapshot(
    doc(firestoreDb, 'accessRequests', uid),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      onChange(snap.data() as AccessRequestRecord);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    },
  );
}

export async function submitAccessRequest(
  user: User,
  message: string,
): Promise<void> {
  const emailLower = user.email?.trim().toLowerCase();
  if (!emailLower || !user.emailVerified) {
    throw new Error('Tu cuenta de Google debe tener el correo verificado.');
  }
  const cleanMsg = message.trim().slice(0, 240);
  const cleanName = (user.displayName ?? '').trim().slice(0, 100);
  const path = `accessRequests/${user.uid}`;

  try {
    const ref = doc(firestoreDb, 'accessRequests', user.uid);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const curr = existing.data() as AccessRequestRecord;
      if (curr.status === 'pending') {
        const updatePayload: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (cleanName) updatePayload.displayName = cleanName;
        if (cleanMsg) updatePayload.message = cleanMsg;
        await updateDoc(ref, updatePayload);
        return;
      }
      throw new Error(
        curr.status === 'rejected'
          ? 'Tu solicitud anterior fue rechazada por el administrador.'
          : 'Tu solicitud ya fue procesada.',
      );
    }

    const payload: Record<string, unknown> = {
      uid: user.uid,
      email: emailLower,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanName) payload.displayName = cleanName;
    if (cleanMsg) payload.message = cleanMsg;

    await setDoc(ref, payload);
  } catch (err) {
    if (err instanceof Error && err.message.includes('solicitud')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function cancelOwnAccessRequest(uid: string): Promise<void> {
  const path = `accessRequests/${uid}`;
  try {
    await deleteDoc(doc(firestoreDb, 'accessRequests', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------- Admin-Only Operations ----------

export function subscribeAllowedUsers(
  onChange: (list: AllowedUserRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(firestoreDb, 'allowedUsers'), orderBy('email'));
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((d) => d.data() as AllowedUserRecord));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'allowedUsers');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    },
  );
}

export function subscribeAccessRequests(
  onChange: (list: AccessRequestRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(
    collection(firestoreDb, 'accessRequests'),
    orderBy('createdAt', 'desc'),
  );
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((d) => d.data() as AccessRequestRecord));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'accessRequests');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    },
  );
}

export async function grantUserAccess(
  adminUid: string,
  rawEmail: string,
  note?: string,
): Promise<void> {
  const emailLower = rawEmail.trim().toLowerCase();
  if (
    !emailLower ||
    emailLower.length > 320 ||
    !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+[.][a-zA-Z]{2,}$/.test(emailLower)
  ) {
    throw new Error('Ingresa un correo electrónico válido.');
  }

  const cleanNote = note?.trim().slice(0, 160);
  const path = `allowedUsers/${emailLower}`;
  try {
    const ref = doc(firestoreDb, 'allowedUsers', emailLower);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const updatePayload: Record<string, unknown> = {
        active: true,
        updatedAt: serverTimestamp(),
      };
      if (cleanNote !== undefined && cleanNote.length > 0) {
        updatePayload.note = cleanNote;
      }
      await updateDoc(ref, updatePayload);
      return;
    }

    const createPayload: Record<string, unknown> = {
      email: emailLower,
      active: true,
      addedBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanNote) createPayload.note = cleanNote;

    await setDoc(ref, createPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function setUserAccessActive(
  emailLower: string,
  active: boolean,
): Promise<void> {
  const normalized = emailLower.trim().toLowerCase();
  const path = `allowedUsers/${normalized}`;
  try {
    await updateDoc(doc(firestoreDb, 'allowedUsers', normalized), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeAllowedUser(emailLower: string): Promise<void> {
  const normalized = emailLower.trim().toLowerCase();
  const path = `allowedUsers/${normalized}`;
  try {
    await deleteDoc(doc(firestoreDb, 'allowedUsers', normalized));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function approveAccessRequest(
  adminUid: string,
  req: AccessRequestRecord,
): Promise<void> {
  await grantUserAccess(adminUid, req.email, req.displayName || undefined);
  const path = `accessRequests/${req.uid}`;
  try {
    await updateDoc(doc(firestoreDb, 'accessRequests', req.uid), {
      status: 'approved',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function rejectAccessRequest(
  req: AccessRequestRecord,
): Promise<void> {
  const path = `accessRequests/${req.uid}`;
  try {
    await updateDoc(doc(firestoreDb, 'accessRequests', req.uid), {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAccessRequest(uid: string): Promise<void> {
  const path = `accessRequests/${uid}`;
  try {
    await deleteDoc(doc(firestoreDb, 'accessRequests', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
