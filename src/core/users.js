import { AGENT_PERMISSIONS, ROLES } from '../shared/model.js';
import { AppError, audit, load, must, oneOf, requireRole, save, text } from './base.js';

// Auth accounts live outside Firestore transactions, so this action manages its own compensation.
export async function saveUser(run, auth, p) {
  const check = async (ctx) => {
    requireRole(ctx, 'admin');
    const before = p.id ? await load(ctx, 'users', p.id, 'user') : null;
    const role = oneOf(p.role, ROLES, 'Role');
    const data = {
      name: text(p.name, 'Name', { required: true, max: 100 }),
      email: before?.email || text(String(p.email || '').toLowerCase(), 'Email', { required: true, pattern: /^\S+@\S+\.\S+$/ }),
      role,
      active: !!p.active,
      agentId: role === 'agent' ? text(p.agentId, 'Linked agent', { required: true }) : '',
      permissions: Object.fromEntries(Object.keys(AGENT_PERMISSIONS).map((k) => [k, role === 'agent' && !!p.permissions?.[k]])),
    };
    must(!before || before.id !== ctx.user.uid || (data.active && role === 'admin'), 'You cannot remove your own administrator access.');
    let agent = null;
    if (data.agentId) {
      agent = await load(ctx, 'agents', data.agentId, 'agent');
      must(!agent.loginUserId || agent.loginUserId === before?.id, 'This agent already has a login.');
      must(!data.active || agent.status === 'ACTIVE', 'Activate the agent first.');
    }
    return { before, data, agent };
  };

  await run(check);
  const password = String(p.password || '');
  if (!p.id && password.length < 10) throw new AppError('invalid-argument', 'Password must be at least 10 characters.');
  const uid = p.id || (await auth.createUser({ email: p.email, password, displayName: p.name }));
  try {
    await run(async (ctx) => {
      const { before, data, agent } = await check(ctx);
      if (before?.agentId && before.agentId !== data.agentId) {
        const old = await load(ctx, 'agents', before.agentId, 'agent');
        save(ctx, 'agents', { ...old, loginUserId: '' });
      }
      if (agent) save(ctx, 'agents', { ...agent, loginUserId: uid });
      ctx.tx.set(`users/${uid}`, { ...data, createdAt: before?.createdAt || ctx.now(), updatedAt: ctx.now() });
      audit(ctx, before ? 'UPDATE' : 'CREATE', 'users', uid, { before, after: data });
    });
  } catch (e) {
    if (!p.id) await auth.deleteUser(uid);
    throw e;
  }
  return { id: uid };
}
