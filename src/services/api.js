import { dispatch } from '../core/dispatch.js';
import {
  collection, doc, getAggregateFromServer, getCountFromServer, getDoc, getDocs, limit, onSnapshot, orderBy, query, startAfter, sum, where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { authAdmin, store } from './store';

// Query description: { where: [[field, op, value]], order: [[field, 'asc'|'desc']], limit }
function build(name, spec = {}, extra = []) {
  return query(
    collection(db, name),
    ...(spec.where || []).map((w) => where(...w)),
    ...(spec.order || []).map((o) => orderBy(...o)),
    ...(spec.limit ? [limit(spec.limit)] : []),
    ...extra,
  );
}
const rows = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));

export const watchQuery = (name, spec, next, error) => onSnapshot(build(name, spec), (s) => next(rows(s)), error);
export const watchDoc = (name, id, next, error) =>
  onSnapshot(doc(db, name, id), (s) => next(s.exists() ? { ...s.data(), id: s.id } : null), error);
export const fetchDoc = async (name, id) => {
  const s = await getDoc(doc(db, name, id));
  return s.exists() ? { ...s.data(), id: s.id } : null;
};
export const fetchPage = async (name, spec) => rows(await getDocs(build(name, spec)));

// Cursor-paginated read of every match, with a hard ceiling so a report can never run away.
export async function fetchAll(name, spec, max = 20000) {
  const out = [];
  let cursor = null;
  for (;;) {
    const snap = await getDocs(build(name, { ...spec, limit: 500 }, cursor ? [startAfter(cursor)] : []));
    out.push(...rows(snap));
    if (snap.docs.length < 500) return out;
    if (out.length >= max) throw new Error(`More than ${max} records match. Narrow the date range or filters.`);
    cursor = snap.docs[snap.docs.length - 1];
  }
}
export const countOf = async (name, spec) => (await getCountFromServer(build(name, spec))).data().count;
export const sumOf = async (name, spec, field) => (await getAggregateFromServer(build(name, spec), { total: sum(field) })).data().total;

export async function callApi(action, payload, requestId = crypto.randomUUID()) {
  try {
    // JSON round-trip drops undefined values and timestamp objects from edited records
    const clean = JSON.parse(JSON.stringify(payload));
    return await dispatch(store, authAdmin, auth.currentUser?.uid, { action, payload: clean, requestId });
  } catch (e) {
    const message = !navigator.onLine || e.code === 'unavailable' ? 'No network connection. Check the list before retrying.'
      : e.code === 'permission-denied' && e.name === 'FirebaseError' ? 'The database refused this action. Check your role, and that the latest firestore.rules are published.'
        : e.message;
    const error = new Error(message);
    error.reason = e.code;
    throw error;
  } finally {
    if (action === 'saveUser') await authAdmin.done().catch(() => {});
  }
}
