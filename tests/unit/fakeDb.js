// 測試用的假 Firestore：只做伺服器程式用到的 doc().get/create/delete/update、collection().get/add
export function fakeDb(data) {
  const store = new Map(Object.entries(data));
  let n = 0;
  // 文件的建立時間（像真的 Firestore 一樣，刪掉再建立就是新的時間）
  let clock = 0;
  const created = new Map();
  const createTime = (p) => {
    if (!store.has(p)) return undefined;
    if (!created.has(p)) created.set(p, clock += 1);
    const ms = created.get(p);
    return { toMillis: () => ms };
  };
  // 文件的更新時間：內容換了就是新的時間
  const updated = new Map();
  const updateTime = (p) => {
    if (updated.get(p)?.v !== store.get(p)) updated.set(p, { v: store.get(p), ms: clock += 1 });
    const { ms } = updated.get(p) || { ms: 0 };
    return { toMillis: () => ms };
  };
  const docRef = (p) => ({
    get: async () => ({ updateTime: updateTime(p), exists: store.has(p), data: () => store.get(p), createTime: createTime(p) }),
    create: async (v) => { if (store.has(p)) throw new Error('exists'); store.set(p, v); },
    delete: async () => { store.delete(p); created.delete(p); },
    set: async (v) => { store.set(p, v); },
    update: async (v) => { if (!store.has(p)) throw new Error('missing'); store.set(p, { ...store.get(p), ...v }); },
    id: p.split('/').pop(),
    path: p,
  });
  const snapOf = ([k, v]) => ({ id: k.split('/').pop(), data: () => v, ref: docRef(k) });
  const children = (prefix) => [...store].filter(([k]) => k.startsWith(prefix + '/') && !k.slice(prefix.length + 1).includes('/'));
  return {
    store,
    doc: docRef,
    collection: (p) => ({
      get: async () => ({ docs: children(p).map(snapOf) }),
      where: (field, op, value) => ({ get: async () => ({ docs: children(p).filter(([, v]) => v[field] === value).map(snapOf) }) }),
      add: async (v) => { n += 1; store.set(`${p}/n${n}`, v); return docRef(`${p}/n${n}`); },
    }),
    recursiveDelete: async (ref) => { for (const k of [...store.keys()]) if (k === ref.path || k.startsWith(`${ref.path}/`)) store.delete(k); },
    runTransaction: async (fn) => {
      const writes = [];
      const out = await fn({ get: (ref) => ref.get(), set: (ref, v) => { writes.push(() => ref.set(v)); } });
      for (const w of writes) await w();
      return out;
    },
    /** 某人收到的站內通知（依寫入順序） */
    notices: (uid) => children(`users/${uid}/notices`).map(([, v]) => v),
  };
}
