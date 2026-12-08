import { AppError, must, text } from './base.js';
import { addAdjustment, openDay, returnDay, submitDay, verifyDay } from './cash.js';
import { cancelLoan, createAccount, createFd, createLoan, disburseLoan, matureFd, saveAgent, saveCustomer, saveRule, setAccountStatus } from './masters.js';
import { createTxn, editTxn, reverseTxn, setStatus } from './transactions.js';
import { saveUser } from './users.js';

export const ACTIONS = {
  saveAgent, saveCustomer, createAccount, setAccountStatus, saveRule, createLoan, cancelLoan, disburseLoan, createFd, matureFd,
  createTxn, editTxn, setStatus, reverseTxn, openDay, submitDay, addAdjustment, verifyDay, returnDay,
};

// Buffers writes so handlers may read after writing (Firestore requires all reads first).
export function unitOfWork(io) {
  const cache = new Map();
  const dirty = new Set();
  return {
    async get(path) {
      if (!cache.has(path)) {
        const value = await io.get(path);
        if (!cache.has(path)) cache.set(path, value);
      }
      return cache.get(path);
    },
    set(path, data) {
      cache.set(path, data);
      dirty.add(path);
    },
    delete(path) {
      this.set(path, null);
    },
    // queries see committed data only; handlers query before writing the same documents
    query: (collection, filters, options) => io.query(collection, filters, options),
    flush() {
      for (const path of dirty) io.write(path, cache.get(path));
    },
  };
}

/**
 * store: { transaction(fn(io)), newId(), serverTime() }
 * Every action is atomic. A requestId makes retries and double clicks idempotent.
 */
export async function dispatch(store, auth, uid, request, date = () => new Date()) {
  must(uid, 'Please sign in.', 'unauthenticated');
  const { action, payload = {} } = request || {};
  const requestId = text(request?.requestId, 'Request id', { required: true, pattern: /^[A-Za-z0-9-]{8,64}$/ });

  const run = (fn) =>
    store.transaction(async (io) => {
      const tx = unitOfWork(io);
      const profile = await tx.get(`users/${uid}`);
      must(profile?.active, 'Your account is not active.', 'permission-denied');
      const ctx = { tx, user: { ...profile, uid }, newId: store.newId, now: store.serverTime, date };
      const result = await fn(ctx);
      tx.flush();
      return result;
    });

  if (action === 'saveUser') return saveUser(run, auth, payload);
  if (!Object.hasOwn(ACTIONS, action)) throw new AppError('invalid-argument', 'Unknown action.');

  return run(async (ctx) => {
    const key = `idempotency/${uid}_${requestId}`;
    const done = await ctx.tx.get(key);
    if (done) return done.result;
    const result = (await ACTIONS[action](ctx, payload)) || {};
    ctx.tx.set(key, { action, result, at: ctx.now() });
    return result;
  });
}
