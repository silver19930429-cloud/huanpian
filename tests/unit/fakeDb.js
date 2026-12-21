// 測試用的假 Firestore：只做伺服器程式用到的 doc().get/create/delete/update、collection().get/add
export function fakeDb(data) {
  const store = new Map(Object.entries(data));
  let n = 0;
  const docRef = (p) => ({
    get: async () => ({ exists: store.has(p), data: () => store.get(p) }),
    create: async (v) => { if (store.has(p)) throw new Error('exists'); store.set(p, v); },
    delete: async () => { store.delete(p); },
    update: async (v) => { if (!store.has(p)) throw new Error('missing'); store.set(p, { ...store.get(p), ...v }); },
    id: p.split('/').pop(),
  });
  const children = (prefix) => [...store].filter(([k]) => k.startsWith(prefix + '/') && !k.slice(prefix.length + 1).includes('/'));
  return {
    store,
    doc: docRef,
    collection: (p) => ({
      get: async () => ({ docs: children(p).map(([k, v]) => ({ id: k.split('/').pop(), data: () => v, ref: docRef(k) })) }),
      add: async (v) => { n += 1; store.set(`${p}/n${n}`, v); return docRef(`${p}/n${n}`); },
    }),
    /** 某人收到的站內通知（依寫入順序） */
    notices: (uid) => children(`users/${uid}/notices`).map(([, v]) => v),
  };
}
