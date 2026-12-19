import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db } from './firebase';
import type {
  FamilyAlertRecord,
  FamilyLinkRecord,
  InputType,
  SavedScamCheck,
  ScamAnalysisResult,
  SupportedLanguage,
} from '../shared/types';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function tsToMs(value: unknown): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  return Date.now();
}

export async function ensureUserProfile(
  user: User,
  preferredLanguage: SupportedLanguage
): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = (user.displayName || 'Kavach Member').trim().slice(0, 80) || 'Kavach Member';

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        preferredLanguage,
        role: 'member',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        preferredLanguage,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveScamCheck(
  user: User,
  inputType: InputType,
  result: ScamAnalysisResult
): Promise<string> {
  const checksCol = collection(db, 'checks');
  const newDocRef = doc(checksCol);
  const path = `checks/${newDocRef.id}`;

  const sanitizedRedFlags = result.redFlags
    .slice(0, 8)
    .map((item) => item.trim().slice(0, 200))
    .filter(Boolean);

  const sanitizedNextSteps = result.nextSteps
    .slice(0, 6)
    .map((item) => item.trim().slice(0, 240))
    .filter(Boolean);

  if (sanitizedNextSteps.length === 0) {
    sanitizedNextSteps.push('Call 1930 or visit cybercrime.gov.in if unsure');
  }

  try {
    await setDoc(newDocRef, {
      uid: user.uid,
      inputType,
      language: result.language,
      verdict: result.verdict,
      riskScore: Math.max(0, Math.min(100, Math.round(result.riskScore))),
      scamCategory: (result.scamCategory || 'General Check').trim().slice(0, 64),
      headline: (result.headline || result.verdict).trim().slice(0, 200),
      explanation: (result.explanation || result.verdict).trim().slice(0, 1200),
      spokenScript: (result.spokenScript || result.explanation || result.verdict)
        .trim()
        .slice(0, 1200),
      redFlags: sanitizedRedFlags,
      nextSteps: sanitizedNextSteps,
      redactedSnippet: (result.redactedSnippet || 'Checked submission').trim().slice(0, 280),
      familyNotified: false,
      createdAt: serverTimestamp(),
    });
    return newDocRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteScamCheck(checkId: string): Promise<void> {
  const path = `checks/${checkId}`;
  try {
    await deleteDoc(doc(db, 'checks', checkId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserChecks(
  uid: string,
  onData: (checks: SavedScamCheck[]) => void,
  onError?: (message: string) => void
): () => void {
  const path = 'checks';
  const q = query(collection(db, 'checks'), where('uid', '==', uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedScamCheck[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            uid: String(data.uid || uid),
            inputType: data.inputType as InputType,
            language: data.language as SupportedLanguage,
            verdict: data.verdict,
            riskScore: Number(data.riskScore ?? 0),
            scamCategory: String(data.scamCategory || 'General'),
            headline: String(data.headline || ''),
            explanation: String(data.explanation || ''),
            spokenScript: String(data.spokenScript || ''),
            redFlags: Array.isArray(data.redFlags) ? data.redFlags.map(String) : [],
            nextSteps: Array.isArray(data.nextSteps) ? data.nextSteps.map(String) : [],
            redactedSnippet: String(data.redactedSnippet || ''),
            familyNotified: Boolean(data.familyNotified),
            createdAtMs: tsToMs(data.createdAt),
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 25);
      onData(items);
    },
    (error) => {
      const info = buildFirestoreErrorInfo(error, OperationType.LIST, path);
      console.error('Firestore Error: ', JSON.stringify(info));
      if (onError) {
        onError(info.error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'KAV';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export async function createFamilyInvite(user: User): Promise<string> {
  const inviteCode = generateInviteCode();
  const path = `familyLinks/${inviteCode}`;
  const memberName = (user.displayName || 'Family Member').trim().slice(0, 80) || 'Family Member';

  try {
    await setDoc(doc(db, 'familyLinks', inviteCode), {
      memberUid: user.uid,
      memberName,
      guardianUid: '',
      guardianName: '',
      inviteCode,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return inviteCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function acceptFamilyInvite(user: User, rawCode: string): Promise<void> {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{6,12}$/.test(code)) {
    throw new Error('Enter a valid 6–12 character alphanumeric invite code.');
  }

  const path = `familyLinks/${code}`;
  const ref = doc(db, 'familyLinks', code);
  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    throw new Error('Invite code not found. Double-check the code with your family member.');
  }

  const data = snap.data();
  if (data.status !== 'pending') {
    throw new Error('This invite code has already been used or revoked.');
  }
  if (data.memberUid === user.uid) {
    throw new Error('You cannot accept your own family invite code on the same account.');
  }

  const guardianName = (user.displayName || 'Family Guardian').trim().slice(0, 80) || 'Family Guardian';
  try {
    await updateDoc(ref, {
      guardianUid: user.uid,
      guardianName,
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function revokeFamilyLink(linkId: string): Promise<void> {
  const path = `familyLinks/${linkId}`;
  try {
    await updateDoc(doc(db, 'familyLinks', linkId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserFamilyLinks(uid: string): Promise<FamilyLinkRecord[]> {
  const path = 'familyLinks';
  try {
    const asMemberQ = query(
      collection(db, 'familyLinks'),
      where('memberUid', '==', uid),
      limit(20)
    );
    const asGuardianQ = query(
      collection(db, 'familyLinks'),
      where('guardianUid', '==', uid),
      limit(20)
    );
    const [memberSnap, guardianSnap] = await Promise.all([
      getDocs(asMemberQ),
      getDocs(asGuardianQ),
    ]);

    const merged = new Map<string, FamilyLinkRecord>();
    for (const d of [...memberSnap.docs, ...guardianSnap.docs]) {
      const data = d.data();
      merged.set(d.id, {
        id: d.id,
        memberUid: String(data.memberUid || ''),
        memberName: String(data.memberName || ''),
        guardianUid: String(data.guardianUid || ''),
        guardianName: String(data.guardianName || ''),
        inviteCode: String(data.inviteCode || d.id),
        status: data.status as 'pending' | 'active' | 'revoked',
        createdAtMs: tsToMs(data.createdAt),
      });
    }
    return Array.from(merged.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function sendFamilyAlert(
  user: User,
  link: FamilyLinkRecord,
  checkId: string,
  result: ScamAnalysisResult
): Promise<void> {
  if (result.verdict === 'Looks safe') {
    throw new Error('Alerts are only needed for Scam or Suspicious verdicts.');
  }

  const alertsCol = collection(db, 'familyAlerts');
  const alertRef = doc(alertsCol);
  const alertPath = `familyAlerts/${alertRef.id}`;
  const memberName = (user.displayName || 'Family Member').trim().slice(0, 80) || 'Family Member';

  try {
    await setDoc(alertRef, {
      linkId: link.id,
      checkId,
      memberUid: user.uid,
      memberName,
      guardianUid: link.guardianUid,
      verdict: result.verdict,
      scamCategory: (result.scamCategory || 'Scam Alert').trim().slice(0, 64),
      headline: (result.headline || result.verdict).trim().slice(0, 200),
      acknowledged: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'checks', checkId), {
      familyNotified: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, alertPath);
  }
}

export function subscribeGuardianAlerts(
  uid: string,
  onData: (alerts: FamilyAlertRecord[]) => void,
  onError?: (message: string) => void
): () => void {
  const path = 'familyAlerts';
  const q = query(collection(db, 'familyAlerts'), where('guardianUid', '==', uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: FamilyAlertRecord[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            linkId: String(data.linkId || ''),
            checkId: String(data.checkId || ''),
            memberUid: String(data.memberUid || ''),
            memberName: String(data.memberName || ''),
            guardianUid: String(data.guardianUid || uid),
            verdict: data.verdict as 'Scam' | 'Suspicious',
            scamCategory: String(data.scamCategory || ''),
            headline: String(data.headline || ''),
            acknowledged: Boolean(data.acknowledged),
            createdAtMs: tsToMs(data.createdAt),
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 25);
      onData(items);
    },
    (error) => {
      const info = buildFirestoreErrorInfo(error, OperationType.LIST, path);
      console.error('Firestore Error: ', JSON.stringify(info));
      if (onError) {
        onError(info.error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function acknowledgeFamilyAlert(alertId: string): Promise<void> {
  const path = `familyAlerts/${alertId}`;
  try {
    await updateDoc(doc(db, 'familyAlerts', alertId), {
      acknowledged: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
