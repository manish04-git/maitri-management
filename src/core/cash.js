import { closingCash, isDate, todayIST } from '../shared/finance.js';
import { audit, create, load, must, requireRole, save, text } from './base.js';

const STAT_FIELDS = ['dailyPaise', 'rdPaise', 'fdPaise', 'pigmiPaise', 'cashWdPaise', 'neftWdPaise', 'depositCashPaise', 'depositBankPaise',
  'cashInPaise', 'cashOutPaise', 'depositedPaise', 'adjustmentPaise'];

export async function bumpStats(ctx, date, agentId, changes) {
  const path = `dailyStats/${date}_${agentId}`;
  const doc = (await ctx.tx.get(path)) || { date, agentId, hasCash: false, ...Object.fromEntries(STAT_FIELDS.map((f) => [f, 0])) };
  const next = { ...doc };
  for (const [k, v] of Object.entries(changes)) next[k] = (next[k] || 0) + v;
  if (['cashInPaise', 'cashOutPaise', 'depositedPaise', 'adjustmentPaise'].some((k) => changes[k])) next.hasCash = true;
  ctx.tx.set(path, next);
}

// A cash movement may only be dated after the agent's latest closing, or on it while it is still open.
export async function cashDateAllowed(ctx, agentId, date) {
  const state = await ctx.tx.get(`agentCash/${agentId}`);
  if (!state?.latestDate || date > state.latestDate) return true;
  if (date < state.latestDate) return false;
  const closing = await ctx.tx.get(`cashClosings/${date}_${agentId}`);
  return closing?.status === 'OPEN';
}

export async function moveCash(ctx, agentId, date, changes) {
  must(await cashDateAllowed(ctx, agentId, date), `Cash book for ${date} is closed for this agent. Choose a later date or ask the accountant to return the closing.`);
  await bumpStats(ctx, date, agentId, changes);
  const closing = await ctx.tx.get(`cashClosings/${date}_${agentId}`);
  if (closing) {
    const next = { ...closing, id: `${date}_${agentId}` };
    for (const [k, v] of Object.entries(changes)) if (k in next) next[k] += v;
    next.closingPaise = closingCash(next);
    save(ctx, 'cashClosings', next);
  }
}

const agentScope = (ctx, requested) => {
  requireRole(ctx, 'admin', 'accountant', 'agent');
  return ctx.user.role === 'agent' ? ctx.user.agentId : requested;
};

export async function openDay(ctx, p) {
  const agentId = agentScope(ctx, p.agentId);
  const agent = await load(ctx, 'agents', agentId, 'agent');
  const date = p.date;
  must(isDate(date) && date <= todayIST(ctx.date()), 'Choose today or an earlier date.', 'invalid-argument');
  const state = await ctx.tx.get(`agentCash/${agentId}`);
  let openingPaise;
  if (state?.latestDate) {
    must(date > state.latestDate, `A closing already exists on or after ${date}.`);
    const prev = await ctx.tx.get(`cashClosings/${state.latestDate}_${agentId}`);
    must(prev.status === 'VERIFIED', `The closing for ${state.latestDate} must be verified first.`);
    openingPaise = prev.closingPaise;
  } else {
    // very first closing: the opening balance is a declared figure, so only finance staff may set it
    requireRole(ctx, 'admin', 'accountant');
    must(Number.isSafeInteger(p.openingPaise) && p.openingPaise >= 0, 'Enter the verified opening cash.', 'invalid-argument');
    openingPaise = p.openingPaise;
  }
  const gap = await ctx.tx.query('dailyStats', [['agentId', '==', agentId], ['hasCash', '==', true], ['date', '<', date],
    ...(state?.latestDate ? [['date', '>', state.latestDate]] : [])], { orderBy: 'date', limit: 1 });
  must(!gap.length, `Cash movements on ${gap[0]?.date} are not yet closed. Open that day first.`);
  const stats = (await ctx.tx.get(`dailyStats/${date}_${agentId}`)) || {};
  const doc = {
    agentId, agentName: agent.name, date, status: 'OPEN', openingPaise,
    cashInPaise: stats.cashInPaise || 0, cashOutPaise: stats.cashOutPaise || 0,
    depositedPaise: stats.depositedPaise || 0, adjustmentPaise: stats.adjustmentPaise || 0,
    countedPaise: null, mismatchPaise: null, remarks: '',
  };
  doc.closingPaise = closingCash(doc);
  create(ctx, 'cashClosings', `${date}_${agentId}`, doc);
  ctx.tx.set(`agentCash/${agentId}`, { latestDate: date });
  audit(ctx, 'OPEN_DAY', 'cashClosings', `${date}_${agentId}`, { after: doc, agentId });
  return { id: `${date}_${agentId}` };
}

export async function submitDay(ctx, p) {
  const c = await load(ctx, 'cashClosings', p.id, 'cash closing');
  agentScope(ctx);
  must(ctx.user.role !== 'agent' || c.agentId === ctx.user.agentId, 'Not your closing.', 'permission-denied');
  must(c.status === 'OPEN', 'Only an open closing can be submitted.');
  must(Number.isSafeInteger(p.countedPaise) && p.countedPaise >= 0, 'Enter the physically counted cash.', 'invalid-argument');
  const next = { ...c, status: 'SUBMITTED', countedPaise: p.countedPaise, mismatchPaise: p.countedPaise - c.closingPaise, remarks: text(p.remarks, 'Remarks'), submittedBy: ctx.user.uid };
  save(ctx, 'cashClosings', next);
  audit(ctx, 'SUBMIT_DAY', 'cashClosings', c.id, { before: c, after: next, agentId: c.agentId });
  return { mismatchPaise: next.mismatchPaise };
}

export async function addAdjustment(ctx, p) {
  requireRole(ctx, 'admin', 'accountant');
  const agent = await load(ctx, 'agents', p.agentId, 'agent');
  must(isDate(p.date) && p.date <= todayIST(ctx.date()), 'Choose a valid date.', 'invalid-argument');
  must(Number.isSafeInteger(p.amountPaise) && p.amountPaise !== 0, 'Enter a non-zero adjustment.', 'invalid-argument');
  const reason = text(p.reason, 'Reason', { required: true });
  const closingId = `${p.date}_${agent.id}`;
  const closing = await ctx.tx.get(`cashClosings/${closingId}`);
  if (closing?.status === 'SUBMITTED') {
    // approved correction while under review; no later day can exist because it needs a verified predecessor
    await bumpStats(ctx, p.date, agent.id, { adjustmentPaise: p.amountPaise });
    const next = { ...closing, id: closingId, adjustmentPaise: closing.adjustmentPaise + p.amountPaise };
    next.closingPaise = closingCash(next);
    next.mismatchPaise = next.countedPaise - next.closingPaise;
    save(ctx, 'cashClosings', next);
  } else await moveCash(ctx, agent.id, p.date, { adjustmentPaise: p.amountPaise });
  const id = ctx.newId();
  create(ctx, 'cashAdjustments', id, { agentId: agent.id, date: p.date, amountPaise: p.amountPaise, reason, approvedByName: ctx.user.name });
  audit(ctx, 'CASH_ADJUSTMENT', 'cashAdjustments', id, { after: { amountPaise: p.amountPaise, date: p.date }, reason, agentId: agent.id });
  return { id };
}

export async function verifyDay(ctx, p) {
  requireRole(ctx, 'admin', 'accountant');
  const c = await load(ctx, 'cashClosings', p.id, 'cash closing');
  must(c.status === 'SUBMITTED', 'Only a submitted closing can be verified.');
  must(c.mismatchPaise === 0, 'Cash does not match. Record an approved adjustment or return the closing.');
  const pending = await ctx.tx.query('bankDeposits', [['agentId', '==', c.agentId], ['date', '==', c.date], ['status', '==', 'pending']], { limit: 500 });
  must(!pending.some((d) => d.paymentMode === 'CASH'), 'Verify or reject the pending cash deposits for this day first.');
  const next = { ...c, status: 'VERIFIED', verifiedBy: ctx.user.uid, verifiedByName: ctx.user.name, verifiedAt: ctx.now() };
  save(ctx, 'cashClosings', next);
  audit(ctx, 'VERIFY_DAY', 'cashClosings', c.id, { before: c, after: next, agentId: c.agentId });
  return {};
}

export async function returnDay(ctx, p) {
  requireRole(ctx, 'admin', 'accountant');
  const c = await load(ctx, 'cashClosings', p.id, 'cash closing');
  must(c.status === 'SUBMITTED', 'Only a submitted closing can be returned.');
  const reason = text(p.reason, 'Reason', { required: true });
  const next = { ...c, status: 'OPEN', countedPaise: null, mismatchPaise: null };
  save(ctx, 'cashClosings', next);
  audit(ctx, 'RETURN_DAY', 'cashClosings', c.id, { before: c, after: next, reason, agentId: c.agentId });
  return {};
}
