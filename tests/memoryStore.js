// In-memory implementation of the store interface used by the Cloud Function core.
export function memoryStore() {
  const docs = new Map();
  let n = 0;
  const clone = (v) => (v == null ? v : structuredClone(v));
  const query = (collection, filters = [], { orderBy, limit = 1000 } = {}) => {
    const ops = { '==': (a, b) => a === b, '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b };
    let rows = [...docs].filter(([p]) => p.split('/')[0] === collection).map(([p, d]) => ({ ...clone(d), id: p.split('/')[1] }));
    rows = rows.filter((r) => filters.every(([f, op, v]) => r[f] !== undefined && ops[op](r[f], v)));
    if (orderBy) rows.sort((a, b) => String(a[orderBy]).localeCompare(String(b[orderBy])));
    return rows.slice(0, limit);
  };
  return {
    docs,
    query,
    get: (p) => clone(docs.get(p)) ?? null,
    newId: () => `id${String(++n).padStart(8, '0')}`,
    serverTime: () => new Date().toISOString(),
    async transaction(fn) {
      const writes = [];
      let wrote = false;
      const result = await fn({
        get: async (p) => clone(docs.get(p)) ?? null,
        query: async (...a) => query(...a),
        write: (p, d) => {
          wrote = true;
          if (JSON.stringify(d, (k, v) => (v === undefined ? '__undefined__' : v))?.includes('__undefined__'))
            throw new Error(`undefined value written to ${p}`);
          writes.push([p, clone(d)]);
        },
      });
      for (const [p, d] of writes) d === null ? docs.delete(p) : docs.set(p, d);
      return result;
    },
  };
}
