// Runs the business logic in src/core inside Firestore client transactions (no server needed).
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, doc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, where } from 'firebase/firestore';
import { AppError } from '../core/base.js';
import { db, secondaryAuth } from './firebase';

export const store = {
  newId: () => doc(collection(db, '_')).id,
  serverTime: () => serverTimestamp(),
  transaction: (fn) =>
    runTransaction(db, (t) =>
      fn({
        get: async (path) => {
          const s = await t.get(doc(db, path));
          return s.exists() ? s.data() : null;
        },
        // Client transactions cannot run queries: find matches first, then re-read each one inside the transaction.
        query: async (name, filters, options = {}) => {
          const parts = [...filters.map((f) => where(...f)), ...(options.orderBy ? [orderBy(options.orderBy)] : []), limit(options.limit || 100)];
          const found = await getDocs(query(collection(db, name), ...parts));
          const fresh = await Promise.all(found.docs.map((d) => t.get(d.ref)));
          return fresh.filter((s) => s.exists()).map((s) => ({ ...s.data(), id: s.id }));
        },
        write: (path, data) => (data === null ? t.delete(doc(db, path)) : t.set(doc(db, path), data)),
      }),
    ),
};

// Staff logins are created on a second Auth instance so the administrator stays signed in.
export const authAdmin = {
  createUser: async ({ email, password }) => {
    try {
      return (await createUserWithEmailAndPassword(secondaryAuth, email, password)).user.uid;
    } catch (e) {
      throw new AppError('invalid-argument', e.code === 'auth/email-already-in-use'
        ? 'This email already has a login. Delete it in the Firebase console or use another email.' : e.message);
    }
  },
  deleteUser: async () => {
    await secondaryAuth.currentUser?.delete();
  },
  // Deactivation is enforced by users/{uid}.active in the security rules.
  updateUser: async () => {},
  done: () => signOut(secondaryAuth),
};
