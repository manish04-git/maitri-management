import { callApi, fetchPage } from './api';

export const saveCustomer = (payload, id) => callApi('saveCustomer', payload, id);

export function customerSpec({ scope, agentId, field, term, size }) {
  const agent = scope || agentId;
  const t = field === 'nameLower' ? term.trim().toLowerCase() : term.trim().toUpperCase();
  return {
    where: [...(agent ? [['agentId', '==', agent]] : []), ...(t ? [[field, '>=', t], [field, '<=', `${t}`]] : [])],
    order: [[t ? field : 'nameLower', 'asc']],
    limit: size,
  };
}

export const searchCustomers = (term, scope) => fetchPage('customers', customerSpec({ scope, field: 'nameLower', term, size: 10 }));

const scoped = (scope) => (scope ? [['agentId', '==', scope]] : []);
export const createAccount = (payload, id) => callApi('createAccount', payload, id);
export const setAccountStatus = (id, status) => callApi('setAccountStatus', { id, status });

// Matches an account-number prefix or a customer-name prefix.
export async function searchAccounts(term, types, scope) {
  const t = term.trim();
  const upper = t.toUpperCase();
  const [byNumber, customers] = await Promise.all([
    fetchPage('accounts', { where: [...scoped(scope), ['accountNumber', '>=', upper], ['accountNumber', '<=', `${upper}`]], order: [['accountNumber', 'asc']], limit: 30 }),
    t ? searchCustomers(t, scope) : [],
  ]);
  const byName = (await Promise.all(customers.slice(0, 8).map((c) => fetchPage('accounts', { where: [...scoped(scope), ['customerId', '==', c.id]], limit: 20 })))).flat();
  const unique = new Map([...byName, ...byNumber].map((a) => [a.id, a]));
  return [...unique.values()].filter((a) => types.includes(a.type) && a.status === 'ACTIVE').slice(0, 20);
}
