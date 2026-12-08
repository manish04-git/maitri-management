export class AppError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
export const fail = (message, code = 'failed-precondition') => {
  throw new AppError(code, message);
};
export const must = (cond, message, code) => {
  if (!cond) fail(message, code);
};

export function text(value, label, { required = false, max = 200, pattern } = {}) {
  const s = String(value ?? '').trim();
  must(!required || s, `${label} is required.`, 'invalid-argument');
  must(s.length <= max, `${label} is too long.`, 'invalid-argument');
  must(!s || !pattern || pattern.test(s), `${label} is not valid.`, 'invalid-argument');
  return s;
}
export function oneOf(value, list, label) {
  must(list.includes(value), `${label} is not valid.`, 'invalid-argument');
  return value;
}
export function amount(value, label = 'Amount') {
  must(Number.isSafeInteger(value) && value > 0 && value <= 1_000_000_000_00, `${label} must be greater than zero.`, 'invalid-argument');
  return value;
}
export const requireRole = (ctx, ...roles) => must(roles.includes(ctx.user.role), 'You are not authorised for this action.', 'permission-denied');
export const safeKey = (s) => encodeURIComponent(String(s).trim().toUpperCase()).replace(/\./g, '%2E');

// Reserve a unique value (customer code, account number, UTR...) inside the current transaction.
export async function reserve(ctx, type, value, ownerId, message) {
  const path = `uniques/${type}_${safeKey(value)}`;
  const existing = await ctx.tx.get(path);
  must(!existing || existing.ownerId === ownerId, message, 'already-exists');
  ctx.tx.set(path, { ownerId, type });
}
export const release = (ctx, type, value) => ctx.tx.delete(`uniques/${type}_${safeKey(value)}`);

export async function nextNumber(ctx, name, width = 6) {
  const path = `counters/${name}`;
  const doc = await ctx.tx.get(path);
  const value = (doc?.value || 0) + 1;
  ctx.tx.set(path, { value });
  return String(value).padStart(width, '0');
}

export async function load(ctx, collection, id, label) {
  must(typeof id === 'string' && id && !id.includes('/'), `Select a ${label}.`, 'invalid-argument');
  const doc = await ctx.tx.get(`${collection}/${id}`);
  must(doc, `${label} not found.`, 'not-found');
  return { ...doc, id };
}

export function create(ctx, collection, id, data) {
  const doc = { ...data, createdBy: ctx.user.uid, createdAt: ctx.now(), updatedAt: ctx.now() };
  ctx.tx.set(`${collection}/${id}`, doc);
  return { ...doc, id };
}
export function save(ctx, collection, doc) {
  const { id, ...data } = doc;
  ctx.tx.set(`${collection}/${id}`, { ...data, updatedAt: ctx.now() });
}

export function audit(ctx, action, collection, docId, { before = null, after = null, reason = '', agentId = '' } = {}) {
  ctx.tx.set(`auditLogs/${ctx.newId()}`, {
    action, collection, docId, before, after, reason, agentId,
    by: ctx.user.uid, byName: ctx.user.name, role: ctx.user.role, at: ctx.now(),
  });
}
