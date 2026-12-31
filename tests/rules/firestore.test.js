// Firestore 權限規則測試：跑在 Firebase 模擬器上（npm run test:rules）
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, afterAll, describe, it, expect } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, deleteDoc, updateDoc, deleteField, writeBatch, collection, query, where } from 'firebase/firestore';

let env;
const P = 'plan1';
const verified = (uid) => env.authenticatedContext(uid, { email_verified: true }).firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-huanpian',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    for (const [uid, handle] of [['host', 'hostie'], ['amy', 'amy'], ['bob', 'bob']]) {
      await setDoc(doc(db, 'profiles', uid), { handle });
      await setDoc(doc(db, 'handles', handle), { uid });
    }
    await setDoc(doc(db, 'plans', P), {
      title: 't', hostUid: 'host', hostHandle: 'hostie', closed: false,
      styles: [{ code: 'A', quantity: 2 }, { code: 'B', quantity: 1 }],
    });
    await setDoc(doc(db, 'plans', P, 'addresses', 'host'), { line: '主揪地址' });
  });
});

function signupBatch(db, uid, handle, picks) {
  const b = writeBatch(db);
  b.set(doc(db, 'plans', P, 'entries', uid), { uid, handle, picks, raincoat: false });
  for (const sid of picks) {
    const code = sid[0];
    b.set(doc(db, 'plans', P, 'slots', sid), { uid, code, n: Number(sid.slice(1)), idx: code.charCodeAt(0) - 65 });
  }
  b.set(doc(db, 'plans', P, 'addresses', uid), { line: `${uid} 的地址` });
  b.set(doc(db, 'users', uid, 'joined', P), { joinedAt: 1 });
  return b;
}

describe('ID', () => {
  it('可以設定沒人用的 ID', async () => {
    const db = verified('carl');
    const b = writeBatch(db);
    b.set(doc(db, 'handles', 'carl'), { uid: 'carl' });
    b.set(doc(db, 'profiles', 'carl'), { handle: 'Carl' });
    await assertSucceeds(b.commit());
  });
  it('不能搶別人的 ID', async () => {
    const db = verified('carl');
    const b = writeBatch(db);
    b.set(doc(db, 'handles', 'amy'), { uid: 'carl' });
    b.set(doc(db, 'profiles', 'carl'), { handle: 'amy' });
    await assertFails(b.commit());
  });
  it('可以改自己的社群帳號，不能改別人的', async () => {
    await assertSucceeds(updateDoc(doc(verified('amy'), 'profiles', 'amy'), { socials: [{ platform: 'instagram', handle: 'amy' }] }));
    await assertFails(updateDoc(doc(verified('bob'), 'profiles', 'amy'), { socials: [] }));
  });
  it('改社群帳號時不能順便改 ID', async () => {
    await assertFails(updateDoc(doc(verified('amy'), 'profiles', 'amy'), { socials: [], handle: 'amy2' }));
  });
  it('ID 設定後不能改', async () => {
    await assertFails(setDoc(doc(verified('amy'), 'profiles', 'amy'), { handle: 'amy2' }));
  });
  it('沒驗證 email 不能設定', async () => {
    const db = env.authenticatedContext('carl', { email_verified: false }).firestore();
    const b = writeBatch(db);
    b.set(doc(db, 'handles', 'carl'), { uid: 'carl' });
    b.set(doc(db, 'profiles', 'carl'), { handle: 'carl' });
    await assertFails(b.commit());
  });
});

describe('我參加的計畫清單', () => {
  it('沒報名不能加進清單', async () => {
    await assertFails(setDoc(doc(verified('amy'), 'users', 'amy', 'joined', P), { joinedAt: 1 }));
  });
  it('別人看不到我的清單', async () => {
    await signupBatch(verified('amy'), 'amy', 'amy', ['A1']).commit();
    await assertFails(getDoc(doc(verified('bob'), 'users', 'amy', 'joined', P)));
  });
});

describe('個人地址', () => {
  it('只有本人能讀寫', async () => {
    await assertSucceeds(setDoc(doc(verified('amy'), 'privates', 'amy'), { address: { line: 'x' } }));
    await assertFails(getDoc(doc(verified('bob'), 'privates', 'amy')));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'privates', 'amy')));
  });
});

describe('報名', () => {
  it('可以報名，搶到編號', async () => {
    await assertSucceeds(signupBatch(verified('amy'), 'amy', 'amy', ['A1', 'B1']).commit());
  });
  it('同一個編號不能被兩個人拿走', async () => {
    await assertSucceeds(signupBatch(verified('amy'), 'amy', 'amy', ['A1']).commit());
    await assertFails(signupBatch(verified('bob'), 'bob', 'bob', ['A1']).commit());
  });
  it('不能超過數量', async () => {
    await assertFails(signupBatch(verified('amy'), 'amy', 'amy', ['A3']).commit());
  });
  it('不能冒用別人的 ID', async () => {
    await assertFails(signupBatch(verified('amy'), 'amy', 'bob', ['A1']).commit());
  });
  it('主揪不能報名自己的計畫', async () => {
    await assertFails(signupBatch(verified('host'), 'host', 'hostie', ['A1']).commit());
  });
  it('截止後不能報名', async () => {
    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), 'plans', P), { closed: true }));
    await assertFails(signupBatch(verified('amy'), 'amy', 'amy', ['A1']).commit());
  });
  it('本人可以取消；別的片友不能刪我的報名', async () => {
    await signupBatch(verified('amy'), 'amy', 'amy', ['A1']).commit();
    await assertFails(deleteDoc(doc(verified('bob'), 'plans', P, 'entries', 'amy')));
    await assertSucceeds(deleteDoc(doc(verified('amy'), 'plans', P, 'entries', 'amy')));
  });
  it('主揪可以移除片友', async () => {
    await signupBatch(verified('amy'), 'amy', 'amy', ['A1']).commit();
    await assertSucceeds(deleteDoc(doc(verified('host'), 'plans', P, 'slots', 'A1')));
    await assertSucceeds(deleteDoc(doc(verified('host'), 'plans', P, 'entries', 'amy')));
  });
  it('被主揪移除後可以重新報名（舊的參加清單還在也可以）', async () => {
    for (let i = 0; i < 5; i++) {
      await assertSucceeds(signupBatch(verified('amy'), 'amy', 'amy', ['A1']).commit());
      const host = verified('host');
      const b = writeBatch(host);
      b.delete(doc(host, 'plans', P, 'slots', 'A1'));
      b.delete(doc(host, 'plans', P, 'entries', 'amy'));
      b.delete(doc(host, 'plans', P, 'addresses', 'amy'));
      await assertSucceeds(b.commit());
    }
    await assertSucceeds(signupBatch(verified('amy'), 'amy', 'amy', ['A1']).commit());
  });
  it('沒有報名不能改參加清單', async () => {
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'users', 'amy', 'joined', P), { joinedAt: 1 }));
    await assertFails(setDoc(doc(verified('amy'), 'users', 'amy', 'joined', P), { joinedAt: 2 }));
  });
});

describe('計畫內的地址只給配對雙方', () => {
  beforeEach(async () => {
    await signupBatch(verified('amy'), 'amy', 'amy', ['A1']).commit();
    await signupBatch(verified('bob'), 'bob', 'bob', ['A2']).commit();
  });
  it('主揪看得到片友地址', async () => {
    await assertSucceeds(getDoc(doc(verified('host'), 'plans', P, 'addresses', 'amy')));
  });
  it('片友看得到主揪地址', async () => {
    await assertSucceeds(getDoc(doc(verified('amy'), 'plans', P, 'addresses', 'host')));
  });
  it('片友之間看不到彼此地址', async () => {
    await assertFails(getDoc(doc(verified('bob'), 'plans', P, 'addresses', 'amy')));
  });
  it('沒報名的人看不到主揪地址', async () => {
    await assertFails(getDoc(doc(verified('carl'), 'plans', P, 'addresses', 'host')));
  });
  it('沒登入的人看得到計畫，看不到地址', async () => {
    const anon = env.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(anon, 'plans', P)));
    await assertFails(getDoc(doc(anon, 'plans', P, 'addresses', 'host')));
  });
});

describe('計畫', () => {
  it('主揪能截止', async () => {
    await assertSucceeds(updateDoc(doc(verified('host'), 'plans', P), { closed: true }));
  });
  it('主揪可以改名稱、說明、想收到、婉拒和款式名稱', async () => {
    await assertSucceeds(updateDoc(doc(verified('host'), 'plans', P), {
      title: '新名稱', description: '補充說明', accepts: '手繪片', rejects: 'ibon 片',
      styles: [{ code: 'A', name: '聖誕樹', quantity: 2 }, { code: 'B', name: '', quantity: 1 }],
    }));
  });
  it('改款式時可以改數量（1～99），不能多塞欄位', async () => {
    const host = verified('host');
    await assertSucceeds(updateDoc(doc(host, 'plans', P), { styles: [{ code: 'A', name: 'x', quantity: 3 }, { code: 'B', quantity: 1 }] }));
    for (const quantity of [0, 100, 1.5, '3']) {
      await assertFails(updateDoc(doc(host, 'plans', P), { styles: [{ code: 'A', quantity }, { code: 'B', quantity: 1 }] }));
    }
    for (const name of ['款'.repeat(41), 5, ['x'], null]) {
      await assertFails(updateDoc(doc(host, 'plans', P), { styles: [{ code: 'A', name, quantity: 2 }] }));
    }
    for (const code of ['', 'A:1', 5]) {
      await assertFails(updateDoc(doc(host, 'plans', P), { styles: [{ code, quantity: 2 }] }));
    }
    await assertFails(updateDoc(doc(host, 'plans', P), { styles: [{ code: 'A', quantity: 2, extra: 1 }, { code: 'B', quantity: 1 }] }));
  });
  it('主揪可以新增、刪除款式（1～10 款），代號不能重複或亂排；別人不行', async () => {
    const ref = (uid) => doc(verified(uid), 'plans', P);
    const styles = (...codes) => ({ styles: codes.map((code) => ({ code, name: '', quantity: 1 })) });
    await assertSucceeds(updateDoc(ref('host'), styles(...'ABCDEFGHIJ')));
    await assertSucceeds(updateDoc(ref('host'), styles('A', 'C')));
    for (const bad of [[], [...'ABCDEFGHIJK'], ['A', 'A'], ['B', 'A'], ['A', 'b'], ['A', 'AB']]) {
      await assertFails(updateDoc(ref('host'), styles(...bad)));
    }
    await assertFails(updateDoc(ref('amy'), styles('A')));
  });
  it('10 款的計畫：可以開團、一次報名全部、一次回報全部寄出；11 款不能開', async () => {
    const codes = [...'ABCDEFGHIJ'];
    const make = (list) => ({ title: 'x', hostUid: 'host', hostHandle: 'hostie', closed: false, visibility: 'public', styles: list.map((code) => ({ code, name: '', quantity: 1 })) });
    await assertFails(setDoc(doc(verified('host'), 'plans', 'p11'), make([...codes, 'K'])));
    await assertSucceeds(setDoc(doc(verified('host'), 'plans', 'p10'), make(codes)));
    // 網站存檔時全部欄位一起送：10 款也不能超過 Firestore 一次 1000 個運算的上限
    await assertSucceeds(updateDoc(doc(verified('host'), 'plans', P), {
      visibility: 'private', sendBy: '2027-01-10', title: '新名稱', category: 'card', description: '說明', accepts: '手繪片', rejects: 'ibon 片',
      styles: codes.map((code) => ({ code, name: '款'.repeat(40), quantity: 99 })),
    }));
    const amy = verified('amy');
    const slots = codes.map((c) => `${c}1`);
    await assertSucceeds(signupBatch(amy, 'amy', 'amy', slots).commit());
    const b = writeBatch(amy);
    b.set(doc(amy, 'plans', P, 'photos', 'ph'), { uid: 'amy', dataUrl: 'data:' });
    for (const slot of slots) {
      b.set(doc(amy, 'plans', P, 'cards', `${slot}-m2h`), {
        slot, dir: 'm2h', from: 'amy', to: 'host', status: 'sent', sentAt: '2026-12-23', sentPhotoId: 'ph', receivedAt: null, receivedPhotoId: null, message: '',
      });
    }
    await assertSucceeds(b.commit());
  });
  it('主揪可以加新款式的圖、刪掉款式的圖，別人不行', async () => {
    const img = (uid) => doc(verified(uid), 'plans', P, 'images', 'C');
    await assertFails(setDoc(img('amy'), { dataUrl: 'data:' }));
    await assertSucceeds(setDoc(img('host'), { dataUrl: 'data:' }));
    await assertFails(deleteDoc(img('amy')));
    await assertSucceeds(deleteDoc(img('host')));
  });
  it('主揪可以改寄出期限：要是日期、不能早於報名截止日；別人不行，也不能改報名截止日', async () => {
    const ref = (uid) => doc(verified(uid), 'plans', P);
    await assertSucceeds(updateDoc(ref('host'), { sendBy: '2027-01-10' }));
    await assertFails(updateDoc(ref('amy'), { sendBy: '2027-01-11' }));
    for (const sendBy of ['', '明天', 5, null, deleteField()]) await assertFails(updateDoc(ref('host'), { sendBy }));
    await assertFails(updateDoc(ref('host'), { signupCloseDate: '2027-01-05' }));
    await setDoc(doc(verified('host'), 'plans', 'pc'), {
      title: 'x', hostUid: 'host', hostHandle: 'hostie', closed: false, visibility: 'public',
      signupCloseDate: '2027-01-05', sendBy: '2027-01-10', styles: [{ code: 'A', name: '', quantity: 1 }],
    });
    const closing = doc(verified('host'), 'plans', 'pc');
    await assertFails(updateDoc(closing, { sendBy: '2027-01-04' }));
    await assertSucceeds(updateDoc(closing, { sendBy: '2027-01-05' }));
  });
  it('名稱不能空白', async () => {
    await assertFails(updateDoc(doc(verified('host'), 'plans', P), { title: '' }));
  });
  it('主揪可以換圖，別人不行', async () => {
    const img = (uid) => doc(verified(uid), 'plans', P, 'images', 'A');
    await assertSucceeds(setDoc(img('host'), { dataUrl: 'data:1' }));
    await assertSucceeds(setDoc(img('host'), { dataUrl: 'data:2' }));
    await assertFails(setDoc(img('host'), { dataUrl: 'data:2', extra: 1 }));
    await assertFails(setDoc(img('amy'), { dataUrl: 'data:3' }));
    await assertFails(deleteDoc(img('amy')));
  });
  it('小縮圖（A-thumb）跟原圖同一套權限；10 款全部換圖再加小縮圖，一次寫得進去', async () => {
    const thumb = (uid) => doc(verified(uid), 'plans', P, 'images', 'A-thumb');
    await assertFails(setDoc(thumb('amy'), { dataUrl: 'data:1' }));
    await assertSucceeds(setDoc(thumb('host'), { dataUrl: 'data:1' }));
    await assertFails(deleteDoc(thumb('amy')));
    const codes = [...'ABCDEFGHIJ'];
    const styles = (name) => codes.map((code) => ({ code, name, quantity: 99 }));
    const put = (db, id, plan, data) => {
      const b = writeBatch(db);
      if (plan === 'new') b.set(doc(db, 'plans', id), { title: 'x', hostUid: 'host', hostHandle: 'hostie', closed: false, visibility: 'public', styles: styles('一') });
      else b.update(doc(db, 'plans', id), { title: 'y', description: 'd', accepts: 'a', rejects: 'r', category: 'card', sendBy: '2027-01-10', styles: styles('二') });
      for (const code of [...codes, 'A-thumb']) b.set(doc(db, 'plans', id, 'images', code), { dataUrl: data });
      return b.commit();
    };
    await assertSucceeds(put(verified('host'), 'p10', 'new', 'data:1'));
    await assertSucceeds(put(verified('host'), 'p10', 'edit', 'data:2'));
  });
  it('主揪可以刪掉整個計畫和底下的資料；片友不能刪計畫、圖和別人的照片', async () => {
    await signupBatch(verified('amy'), 'amy', 'amy', ['A1']).commit();
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore();
      await setDoc(doc(db, 'plans', P, 'images', 'A'), { dataUrl: 'data:1' });
      await setDoc(doc(db, 'plans', P, 'photos', 'p1'), { uid: 'amy', dataUrl: 'data:1' });
      await setDoc(doc(db, 'plans', P, 'cards', 'A1-m2h'), { slot: 'A1', dir: 'm2h', from: 'amy', to: 'host', status: 'received' });
      await setDoc(doc(db, 'plans', P, 'delays', 'A1-h2m'), { slot: 'A1', dir: 'h2m', from: 'host', count: 1 });
    });
    const amy = verified('amy');
    await assertFails(deleteDoc(doc(amy, 'plans', P)));
    await assertFails(deleteDoc(doc(amy, 'plans', P, 'photos', 'p1')));
    const host = verified('host');
    const b = writeBatch(host);
    for (const path of ['images/A', 'photos/p1', 'cards/A1-m2h', 'delays/A1-h2m', 'slots/A1', 'entries/amy', 'addresses/amy', 'addresses/host']) {
      b.delete(doc(host, `plans/${P}/${path}`));
    }
    await assertSucceeds(b.commit());
    await assertSucceeds(deleteDoc(doc(host, 'plans', P)));
  });
  it('片友不能改說明', async () => {
    await assertFails(updateDoc(doc(verified('amy'), 'plans', P), { description: '亂改' }));
  });
  it('別人不能改計畫', async () => {
    await assertFails(updateDoc(doc(verified('amy'), 'plans', P), { closed: true }));
  });
  it('建立計畫時連同圖片和主揪地址一起寫入', async () => {
    const db = verified('amy');
    const b = writeBatch(db);
    b.set(doc(db, 'plans', 'p2'), { title: 'x', hostUid: 'amy', hostHandle: 'amy', closed: false, visibility: 'public', styles: [{ code: 'A', quantity: 1 }] });
    b.set(doc(db, 'plans', 'p2', 'images', 'A'), { dataUrl: 'data:' });
    b.set(doc(db, 'plans', 'p2', 'addresses', 'amy'), { line: 'x' });
    await assertSucceeds(b.commit());
  });
  it('盲片交換：不放圖也能開計畫；玩法只能是規定的五種之一，開了不能改', async () => {
    const db = verified('amy');
    const base = { title: 'x', hostUid: 'amy', hostHandle: 'amy', closed: false, visibility: 'public', styles: [{ code: 'A', name: '盲片', quantity: 3 }] };
    const b = writeBatch(db);
    b.set(doc(db, 'plans', 'pb'), { ...base, kind: 'blind' });
    b.set(doc(db, 'plans', 'pb', 'addresses', 'amy'), { line: 'x' });
    await assertSucceeds(b.commit());
    await assertFails(setDoc(doc(db, 'plans', 'pz'), { ...base, kind: 'weird' }));
    await assertFails(updateDoc(doc(db, 'plans', 'pb'), { kind: 'styles' }));
  });
  it('贈片：每個類別都能開；片友看不到主揪地址，也不能回報寄出或讓主揪回報收到', async () => {
    const db = verified('amy');
    const base = { title: 'x', hostUid: 'amy', hostHandle: 'amy', closed: false, visibility: 'public', kind: 'gift', styles: [{ code: 'A', name: '', quantity: 3 }] };
    for (const category of ['postcard', 'card', 'letter']) await assertSucceeds(setDoc(doc(db, 'plans', `pg-${category}`), { ...base, category }));
    await assertFails(updateDoc(doc(db, 'plans', 'pg-card'), { kind: 'styles' }));

    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), 'plans', P), { kind: 'gift' }));
    const [host, bob] = [verified('host'), verified('bob')];
    await assertSucceeds(signupBatch(bob, 'bob', 'bob', ['A1']).commit());
    await assertFails(getDoc(doc(bob, 'plans', P, 'addresses', 'host')));
    await assertSucceeds(getDoc(doc(host, 'plans', P, 'addresses', 'bob')));
    const send = (d, dir, from, to) => {
      const b = writeBatch(d);
      b.set(doc(d, 'plans', P, 'photos', `ph-${dir}`), { uid: from, dataUrl: 'data:x' });
      b.set(doc(d, 'plans', P, 'cards', `A1-${dir}`), { slot: 'A1', dir, from, to, status: 'sent', sentAt: '2026-12-20', sentPhotoId: `ph-${dir}`, receivedAt: null, receivedPhotoId: null, message: '' });
      return b.commit();
    };
    await assertFails(send(bob, 'm2h', 'bob', 'host'));
    await assertFails(setDoc(doc(host, 'plans', P, 'cards', 'A1-m2h'), { slot: 'A1', dir: 'm2h', from: 'bob', to: 'host', status: 'received', receivedAt: '2026-12-20', message: '' }));
    await assertSucceeds(send(host, 'h2m', 'host', 'bob'));
    await assertSucceeds(updateDoc(doc(bob, 'plans', P, 'cards', 'A1-h2m'), { status: 'received', receivedAt: '2026-12-22', receivedPhotoId: null, message: '謝謝' }));
  });
  it('同片交換、代寫片：只有明信片能開；寄回天數 1～60、寫什麼最多 300 字', async () => {
    const db = verified('amy');
    const base = { title: 'x', hostUid: 'amy', hostHandle: 'amy', closed: false, visibility: 'public', category: 'postcard', styles: [{ code: 'A', name: '', quantity: 3 }] };
    const write = { ...base, kind: 'write', prompt: '寫一段旅行回憶', backDays: 14 };
    await assertSucceeds(setDoc(doc(db, 'plans', 'ps'), { ...base, kind: 'same' }));
    await assertSucceeds(setDoc(doc(db, 'plans', 'pw'), write));
    for (const [i, bad] of [{ category: 'card' }, { backDays: 0 }, { backDays: 61 }, { backDays: '14' }, { prompt: '字'.repeat(301) }, { prompt: 5 }].entries()) {
      await assertFails(setDoc(doc(db, 'plans', `pbad${i}`), { ...write, ...bad }));
    }
    await assertFails(setDoc(doc(db, 'plans', 'pbad'), { ...base, kind: 'same', category: 'letter' }));
    // 開了之後：主揪可以改「想請片友寫什麼」，不能換成別的類別；片友不能改
    const styles = 'ABCDEFGHIJ'.split('').map((code) => ({ code, name: '名'.repeat(40), quantity: 99 }));
    await assertSucceeds(updateDoc(doc(db, 'plans', 'pw'), { prompt: '推薦一首歌', title: 'y', description: 'd', accepts: 'a', rejects: 'r', category: 'postcard', sendBy: '2027-01-10', styles }));
    await assertFails(updateDoc(doc(db, 'plans', 'pw'), { prompt: '字'.repeat(301) }));
    await assertFails(updateDoc(doc(db, 'plans', 'pw'), { category: 'card' }));
    await assertFails(updateDoc(doc(verified('bob'), 'plans', 'pw'), { prompt: '亂改' }));
  });
  it('寄回天數：沒人報名時隨便改（10 款也行）；有人報名後只能加長；別的玩法不能加', async () => {
    const db = verified('host');
    const styles = 'ABCDEFGHIJ'.split('').map((code) => ({ code, name: '名'.repeat(40), quantity: 99 }));
    const base = { title: 'x', hostUid: 'host', hostHandle: 'hostie', closed: false, visibility: 'public', category: 'postcard', signupCloseDate: '2027-01-01', sendBy: '2027-01-05', styles };
    const all = { title: 'y', description: 'd', accepts: 'a', rejects: 'r', prompt: 'p', category: 'postcard', sendBy: '2027-01-10', styles: styles.map((s) => ({ ...s, name: '新'.repeat(40) })) };
    const ref = doc(db, 'plans', 'pd');
    await assertSucceeds(setDoc(ref, { ...base, kind: 'write', prompt: '', backDays: 14 }));
    await assertSucceeds(updateDoc(ref, { backDays: 7 }));
    await assertSucceeds(updateDoc(ref, { backDays: 20 }));
    for (const backDays of [0, 61, '20', 20.5]) await assertFails(updateDoc(ref, { backDays }));
    await assertFails(updateDoc(doc(verified('amy'), 'plans', 'pd'), { backDays: 30 }));
    // 有人拿了最後一款的 1 號
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'plans', 'pd', 'slots', 'J1'), { uid: 'amy', code: 'J', n: 1, idx: 9 }));
    await assertFails(updateDoc(ref, { backDays: 19 }));
    await assertSucceeds(updateDoc(ref, { ...all, backDays: 21 }));
    await assertSucceeds(updateDoc(ref, { title: '只改名稱' }));
    await assertSucceeds(setDoc(doc(db, 'plans', 'pd2'), { ...base, kind: 'same' }));
    await assertFails(updateDoc(doc(db, 'plans', 'pd2'), { backDays: 30 }));
  });
  it('類別：只能是明信片、卡片、信件；主揪可以改，片友不行', async () => {
    const db = verified('amy');
    const base = { title: 'x', hostUid: 'amy', hostHandle: 'amy', closed: false, visibility: 'public', styles: [{ code: 'A', quantity: 3 }] };
    await assertSucceeds(setDoc(doc(db, 'plans', 'pc'), { ...base, category: 'card' }));
    await assertFails(setDoc(doc(db, 'plans', 'pc2'), { ...base, category: 'sticker' }));
    await assertSucceeds(updateDoc(doc(db, 'plans', 'pc'), { category: 'letter' }));
    await assertFails(updateDoc(doc(db, 'plans', 'pc'), { category: 'sticker' }));
    await assertFails(updateDoc(doc(verified('bob'), 'plans', 'pc'), { category: 'postcard' }));
    // 舊計畫沒有 category 欄位，主揪也可以補上
    await assertSucceeds(setDoc(doc(db, 'plans', 'pold'), base));
    await assertSucceeds(updateDoc(doc(db, 'plans', 'pold'), { category: 'card' }));
  });
  it('不能用別人的身分開計畫', async () => {
    await assertFails(setDoc(doc(verified('amy'), 'plans', 'p3'), { title: 'x', hostUid: 'bob', hostHandle: 'bob', closed: false, visibility: 'public', styles: [{ code: 'A', quantity: 1 }] }));
  });
});

/** 每人一張自己上傳的寄出照片：ph-host、ph-amy、ph-bob */
const seedSentPhotos = () => env.withSecurityRulesDisabled(async (c) => {
  for (const uid of ['host', 'amy', 'bob']) await setDoc(doc(c.firestore(), 'plans', P, 'photos', `ph-${uid}`), { uid, dataUrl: 'data:x' });
});

describe('寄出／收到', () => {
  const card = (slot, dir, from, to, extra = {}) => ({
    slot, dir, from, to, status: 'sent', sentAt: '2026-12-18', sentPhotoId: `ph-${from}`, receivedAt: null, receivedPhotoId: null, message: '', ...extra,
  });
  beforeEach(async () => {
    await signupBatch(verified('amy'), 'amy', 'amy', ['A1']).commit();
    await signupBatch(verified('bob'), 'bob', 'bob', ['A2']).commit();
    await seedSentPhotos();
  });
  it('主揪回報寄給片友', async () => {
    await assertSucceeds(setDoc(doc(verified('host'), 'plans', P, 'cards', 'A1-h2m'), card('A1', 'h2m', 'host', 'amy')));
  });
  it('片友回報寄給主揪', async () => {
    await assertSucceeds(setDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-m2h'), card('A1', 'm2h', 'amy', 'host')));
  });
  it('回報寄出一定要附照片', async () => {
    await assertFails(setDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-m2h'), card('A1', 'm2h', 'amy', 'host', { sentPhotoId: null })));
    await assertFails(setDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-m2h'), card('A1', 'm2h', 'amy', 'host', { sentPhotoId: 'nope' })));
  });
  it('不能拿別人的照片回報寄出', async () => {
    await assertFails(setDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-m2h'), card('A1', 'm2h', 'amy', 'host', { sentPhotoId: 'ph-bob' })));
  });
  it('照片和寄出回報同一批寫入', async () => {
    const db = verified('amy');
    const b = writeBatch(db);
    b.set(doc(db, 'plans', P, 'photos', 'new1'), { uid: 'amy', dataUrl: 'data:x' });
    b.set(doc(db, 'plans', P, 'cards', 'A1-m2h'), card('A1', 'm2h', 'amy', 'host', { sentPhotoId: 'new1' }));
    await assertSucceeds(b.commit());
  });
  it('不能替別人回報寄出', async () => {
    await assertFails(setDoc(doc(verified('bob'), 'plans', P, 'cards', 'A1-m2h'), card('A1', 'm2h', 'amy', 'host')));
  });
  it('收件人不能寫錯（A1 是 amy 的，不能寄給 bob）', async () => {
    await assertFails(setDoc(doc(verified('host'), 'plans', P, 'cards', 'A1-h2m'), card('A1', 'h2m', 'host', 'bob')));
  });
  it('代號要對得上編號和方向', async () => {
    await assertFails(setDoc(doc(verified('host'), 'plans', P, 'cards', 'A2-h2m'), card('A1', 'h2m', 'host', 'amy')));
  });
  it('收件人回報收到；寄件人不能替對方按收到', async () => {
    await setDoc(doc(verified('host'), 'plans', P, 'cards', 'A1-h2m'), card('A1', 'h2m', 'host', 'amy'));
    const recv = { status: 'received', receivedAt: '2026-12-20', receivedPhotoId: null, message: '謝謝！' };
    await assertFails(updateDoc(doc(verified('host'), 'plans', P, 'cards', 'A1-h2m'), recv));
    await assertSucceeds(updateDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-h2m'), recv));
  });
  it('寄件人還沒按寄出，收件人也可以直接回報收到', async () => {
    await assertSucceeds(setDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-h2m'),
      card('A1', 'h2m', 'host', 'amy', { status: 'received', sentAt: null, receivedAt: '2026-12-20' })));
  });
  it('收到之後不能再改', async () => {
    await setDoc(doc(verified('host'), 'plans', P, 'cards', 'A1-h2m'), card('A1', 'h2m', 'host', 'amy'));
    await updateDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-h2m'), { status: 'received', receivedAt: '2026-12-20', receivedPhotoId: null, message: '' });
    await assertFails(updateDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-h2m'), { message: '改' }));
  });
  it('寄件人可以撤回「已寄出」，收到後就不能撤回', async () => {
    await setDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-m2h'), card('A1', 'm2h', 'amy', 'host'));
    await assertSucceeds(deleteDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-m2h')));
    await setDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-m2h'), card('A1', 'm2h', 'amy', 'host'));
    await updateDoc(doc(verified('host'), 'plans', P, 'cards', 'A1-m2h'), { status: 'received', receivedAt: '2026-12-20', receivedPhotoId: null, message: '' });
    await assertFails(deleteDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-m2h')));
  });
  it('收件人可以撤回「已收到」，退回已寄出；別人不行、也不能順便改別的', async () => {
    await setDoc(doc(verified('host'), 'plans', P, 'cards', 'A1-h2m'), card('A1', 'h2m', 'host', 'amy'));
    await updateDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-h2m'), { status: 'received', receivedAt: '2026-12-20', receivedPhotoId: 'ph-amy', message: '謝謝' });
    const undo = { status: 'sent', receivedAt: null, receivedPhotoId: null, message: '' };
    await assertFails(updateDoc(doc(verified('host'), 'plans', P, 'cards', 'A1-h2m'), undo));
    await assertFails(updateDoc(doc(verified('bob'), 'plans', P, 'cards', 'A1-h2m'), undo));
    await assertFails(updateDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-h2m'), { ...undo, sentAt: '2026-01-01' }));
    await assertFails(updateDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-h2m'), { ...undo, message: '留著' }));
    await assertFails(deleteDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-h2m'))); // 對方回報過寄出，不能整筆刪掉
    await assertSucceeds(updateDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-h2m'), undo));
  });
  it('對方沒回報寄出、收件人直接按的「已收到」，只有收件人可以撤回（整筆刪掉）', async () => {
    await setDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-h2m'),
      card('A1', 'h2m', 'host', 'amy', { status: 'received', sentAt: null, sentPhotoId: null, receivedAt: '2026-12-20' }));
    await assertFails(deleteDoc(doc(verified('bob'), 'plans', P, 'cards', 'A1-h2m')));
    await assertFails(updateDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-h2m'), { status: 'sent', receivedAt: null, receivedPhotoId: null, message: '' }));
    await assertSucceeds(deleteDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-h2m')));
  });
  it('照片只給主揪和有報名的人看', async () => {
    await assertSucceeds(setDoc(doc(verified('amy'), 'plans', P, 'photos', 'p1'), { uid: 'amy', dataUrl: 'data:x' }));
    await assertSucceeds(getDoc(doc(verified('host'), 'plans', P, 'photos', 'p1')));
    await assertSucceeds(getDoc(doc(verified('bob'), 'plans', P, 'photos', 'p1')));
    await assertFails(getDoc(doc(verified('carl'), 'plans', P, 'photos', 'p1')));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'plans', P, 'photos', 'p1')));
  });
  it('沒報名的人不能上傳照片', async () => {
    await assertFails(setDoc(doc(verified('carl'), 'plans', P, 'photos', 'p2'), { uid: 'carl', dataUrl: 'data:x' }));
  });
});

describe('通知（站內通知、推播訂閱）', () => {
  it('「已通知過」紀錄只有伺服器能用', async () => {
    await assertFails(setDoc(doc(verified('host'), 'plans', P, 'notified', 'signup-amy-1'), { at: 1 }));
    await assertFails(getDoc(doc(verified('host'), 'plans', P, 'notified', 'signup-amy-1')));
  });
  it('站內通知只有本人讀得到，只能標記已讀，不能自己新增', async () => {
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'users', 'amy', 'notices', 'n1'), { title: 't', body: 'b', url: '#/', read: false, at: 1 }));
    await assertSucceeds(getDoc(doc(verified('amy'), 'users', 'amy', 'notices', 'n1')));
    await assertFails(getDoc(doc(verified('host'), 'users', 'amy', 'notices', 'n1')));
    await assertFails(updateDoc(doc(verified('amy'), 'users', 'amy', 'notices', 'n1'), { title: '改標題' }));
    await assertSucceeds(updateDoc(doc(verified('amy'), 'users', 'amy', 'notices', 'n1'), { read: true }));
    await assertFails(setDoc(doc(verified('amy'), 'users', 'amy', 'notices', 'n2'), { title: '假通知', read: false, at: 1 }));
    await assertFails(setDoc(doc(verified('host'), 'users', 'amy', 'notices', 'n3'), { title: '假通知', read: false, at: 1 }));
  });
  it('推播訂閱只有本人能存、能看', async () => {
    const sub = { endpoint: 'https://push.example.com/abc123456789', keys: { p256dh: 'x', auth: 'y' }, at: 1 };
    await assertSucceeds(setDoc(doc(verified('amy'), 'users', 'amy', 'pushSubs', 's1'), sub));
    await assertFails(setDoc(doc(verified('host'), 'users', 'amy', 'pushSubs', 's2'), sub));
    await assertFails(getDoc(doc(verified('host'), 'users', 'amy', 'pushSubs', 's1')));
    await assertFails(setDoc(doc(verified('amy'), 'users', 'amy', 'pushSubs', 's3'), { ...sub, extra: 1 }));
    await assertFails(setDoc(doc(verified('amy'), 'users', 'amy', 'pushSubs', 's4'), { ...sub, endpoint: 'http://evil' }));
    await assertSucceeds(deleteDoc(doc(verified('amy'), 'users', 'amy', 'pushSubs', 's1')));
  });
  it('通知設定存在自己的私人資料，別人看不到', async () => {
    await assertSucceeds(setDoc(doc(verified('amy'), 'privates', 'amy'), { notify: { sent: false } }, { merge: true }));
    await assertFails(getDoc(doc(verified('host'), 'privates', 'amy')));
  });
});

describe('延期與可能遺失', () => {
  const card = (slot, dir, from, to) => ({ slot, dir, from, to, status: 'sent', sentAt: '2026-11-01', sentPhotoId: `ph-${from}`, receivedAt: null, receivedPhotoId: null, message: '' });
  const delay = (slot, dir, from, count) => ({ slot, dir, from, count });
  beforeEach(async () => {
    await signupBatch(verified('amy'), 'amy', 'amy', ['A1']).commit();
    await signupBatch(verified('bob'), 'bob', 'bob', ['A2']).commit();
    await seedSentPhotos();
  });
  it('寄件人可以延期 2 次，第 3 次不行', async () => {
    const ref = doc(verified('amy'), 'plans', P, 'delays', 'A1-m2h');
    await assertSucceeds(setDoc(ref, delay('A1', 'm2h', 'amy', 1)));
    await assertSucceeds(setDoc(ref, delay('A1', 'm2h', 'amy', 2)));
    await assertFails(setDoc(ref, delay('A1', 'm2h', 'amy', 3)));
  });
  it('不能一次跳兩格、不能替別人延', async () => {
    await assertFails(setDoc(doc(verified('amy'), 'plans', P, 'delays', 'A1-m2h'), delay('A1', 'm2h', 'amy', 2)));
    await assertFails(setDoc(doc(verified('bob'), 'plans', P, 'delays', 'A1-m2h'), delay('A1', 'm2h', 'bob', 1)));
    await assertFails(setDoc(doc(verified('amy'), 'plans', P, 'delays', 'A1-h2m'), delay('A1', 'h2m', 'amy', 1)));
    await assertSucceeds(setDoc(doc(verified('host'), 'plans', P, 'delays', 'A1-h2m'), delay('A1', 'h2m', 'host', 1)));
  });
  it('已經寄出就不能延', async () => {
    await setDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-m2h'), card('A1', 'm2h', 'amy', 'host'));
    await assertFails(setDoc(doc(verified('amy'), 'plans', P, 'delays', 'A1-m2h'), delay('A1', 'm2h', 'amy', 1)));
  });
  it('片友取消報名時可以清掉主揪對這個編號的延期', async () => {
    await setDoc(doc(verified('host'), 'plans', P, 'delays', 'A1-h2m'), delay('A1', 'h2m', 'host', 1));
    await assertSucceeds(deleteDoc(doc(verified('amy'), 'plans', P, 'delays', 'A1-h2m')));
    await setDoc(doc(verified('host'), 'plans', P, 'delays', 'A2-h2m'), delay('A2', 'h2m', 'host', 1));
    await assertFails(deleteDoc(doc(verified('amy'), 'plans', P, 'delays', 'A2-h2m')));
  });
  it('寄件人和收件人都能標記可能遺失，別人不行；之後還能回報收到', async () => {
    await setDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-m2h'), card('A1', 'm2h', 'amy', 'host'));
    await assertFails(updateDoc(doc(verified('bob'), 'plans', P, 'cards', 'A1-m2h'), { lost: true, lostAt: '2026-12-20' }));
    await assertFails(updateDoc(doc(verified('amy'), 'plans', P, 'cards', 'A1-m2h'), { lost: true, lostAt: '2026-12-20', sentAt: '2026-12-19' }));
    await assertSucceeds(updateDoc(doc(verified('host'), 'plans', P, 'cards', 'A1-m2h'), { lost: true, lostAt: '2026-12-20' }));
    await assertSucceeds(updateDoc(doc(verified('host'), 'plans', P, 'cards', 'A1-m2h'), { status: 'received', receivedAt: '2026-12-25', receivedPhotoId: null, message: '' }));
  });
});

describe('意見回饋與站長', () => {
  const FB = { uid: 'amy', text: '希望可以改款式名稱', page: '/p/plan1', at: 1 };
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore();
      await setDoc(doc(db, 'admins', 'host'), {});
      await setDoc(doc(db, 'feedback', 'f0'), { uid: 'bob', text: '舊的', page: '', at: 0 });
      await setDoc(doc(db, 'announcements', 'a0'), { title: 't', body: 'b', by: 'host', at: 0, users: 3 });
    });
  });
  it('登入且驗證過的人可以送意見回饋（只能用自己的名義）', async () => {
    await assertSucceeds(setDoc(doc(verified('amy'), 'feedback', 'f1'), FB));
    await assertFails(setDoc(doc(verified('bob'), 'feedback', 'f2'), FB));
    await assertFails(setDoc(doc(env.authenticatedContext('amy').firestore(), 'feedback', 'f3'), FB)); // 沒驗證 email
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'feedback', 'f4'), FB));
  });
  it('意見回饋不能空白、不能太長、不能偷塞別的欄位', async () => {
    await assertFails(setDoc(doc(verified('amy'), 'feedback', 'f1'), { ...FB, text: '' }));
    await assertFails(setDoc(doc(verified('amy'), 'feedback', 'f1'), { ...FB, text: 'x'.repeat(1001) }));
    await assertFails(setDoc(doc(verified('amy'), 'feedback', 'f1'), { ...FB, done: true }));
  });
  it('只有站長看得到意見回饋，也只有站長能標記處理好', async () => {
    await assertSucceeds(getDocs(collection(verified('host'), 'feedback')));
    await assertFails(getDocs(collection(verified('amy'), 'feedback')));
    await assertFails(getDoc(doc(verified('bob'), 'feedback', 'f0'))); // 自己送的也看不到
    await assertSucceeds(updateDoc(doc(verified('host'), 'feedback', 'f0'), { done: true }));
    await assertFails(updateDoc(doc(verified('host'), 'feedback', 'f0'), { text: '改掉' }));
    await assertFails(updateDoc(doc(verified('bob'), 'feedback', 'f0'), { done: true }));
  });
  it('站長名單只能查自己，網站上不能把自己加成站長', async () => {
    await assertSucceeds(getDoc(doc(verified('host'), 'admins', 'host')));
    await assertSucceeds(getDoc(doc(verified('amy'), 'admins', 'amy')));
    await assertFails(getDoc(doc(verified('amy'), 'admins', 'host')));
    await assertFails(setDoc(doc(verified('amy'), 'admins', 'amy'), {}));
  });
  it('發過的公告只有站長看得到，網站上不能直接寫', async () => {
    await assertSucceeds(getDocs(collection(verified('host'), 'announcements')));
    await assertFails(getDocs(collection(verified('amy'), 'announcements')));
    await assertFails(setDoc(doc(verified('host'), 'announcements', 'a1'), { title: 't', body: 'b' }));
  });
});

describe('更新紀錄', () => {
  const LOG = { date: '2026-12-22', title: '幻片小更新', items: ['一點'], at: 1 };
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      await setDoc(doc(c.firestore(), 'admins', 'host'), {});
      await setDoc(doc(c.firestore(), 'changelog', 'c0'), LOG);
    });
  });
  it('大家都能看，沒登入也可以', async () => {
    await assertSucceeds(getDocs(collection(env.unauthenticatedContext().firestore(), 'changelog')));
  });
  it('只有站長能新增、修改、刪除', async () => {
    await assertSucceeds(setDoc(doc(verified('host'), 'changelog', 'c1'), LOG));
    await assertSucceeds(setDoc(doc(verified('host'), 'changelog', 'b-2026-12-21'), { ...LOG, items: [], hidden: true }));
    await assertSucceeds(deleteDoc(doc(verified('host'), 'changelog', 'c0')));
    await assertFails(setDoc(doc(verified('amy'), 'changelog', 'c2'), LOG));
    await assertFails(deleteDoc(doc(verified('amy'), 'changelog', 'c1')));
  });
  it('格式不對會被擋', async () => {
    await assertFails(setDoc(doc(verified('host'), 'changelog', 'c3'), { ...LOG, title: 'x'.repeat(41) }));
    await assertFails(setDoc(doc(verified('host'), 'changelog', 'c3'), { ...LOG, items: Array(11).fill('x') }));
    await assertFails(setDoc(doc(verified('host'), 'changelog', 'c3'), { ...LOG, extra: 1 }));
  });
});

describe('公開／私人計畫', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore();
      await setDoc(doc(db, 'plans', 'pub'), { title: 'pub', hostUid: 'amy', hostHandle: 'amy', closed: false, visibility: 'public', styles: [{ code: 'A', quantity: 1 }] });
      await setDoc(doc(db, 'plans', 'priv'), { title: 'priv', hostUid: 'amy', hostHandle: 'amy', closed: false, visibility: 'private', styles: [{ code: 'A', quantity: 1 }] });
    });
  });
  const publicQ = (db) => query(collection(db, 'plans'), where('visibility', '==', 'public'));
  it('沒登入也能列出公開計畫', async () => {
    const anon = env.unauthenticatedContext().firestore();
    const s = await assertSucceeds(getDocs(publicQ(anon)));
    expect(s.docs.map((d) => d.id)).toEqual(['pub']);
  });
  it('不能一次列出所有計畫（私人計畫不會被翻出來）', async () => {
    await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'plans')));
    await assertFails(getDocs(collection(verified('bob'), 'plans')));
    await assertFails(getDocs(query(collection(verified('bob'), 'plans'), where('visibility', '==', 'private'))));
  });
  it('有連結就能看私人計畫', async () => {
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'plans', 'priv')));
  });
  it('主揪能列出自己開的（公開、私人都有），不能列別人的', async () => {
    const s = await assertSucceeds(getDocs(query(collection(verified('amy'), 'plans'), where('hostUid', '==', 'amy'))));
    expect(s.docs.map((d) => d.id).sort()).toEqual(['priv', 'pub']);
    await assertFails(getDocs(query(collection(verified('bob'), 'plans'), where('hostUid', '==', 'amy'))));
  });
  it('主揪能切換公開／私人，只能填這兩種；別人不能改', async () => {
    await assertSucceeds(updateDoc(doc(verified('amy'), 'plans', 'priv'), { visibility: 'public' }));
    await assertFails(updateDoc(doc(verified('amy'), 'plans', 'priv'), { visibility: 'secret' }));
    await assertFails(updateDoc(doc(verified('bob'), 'plans', 'pub'), { visibility: 'private' }));
  });
  it('開計畫一定要選公開或私人', async () => {
    const base = { title: 'x', hostUid: 'bob', hostHandle: 'bob', closed: false, styles: [{ code: 'A', quantity: 1 }] };
    await assertFails(setDoc(doc(verified('bob'), 'plans', 'p4'), base));
    await assertFails(setDoc(doc(verified('bob'), 'plans', 'p5'), { ...base, visibility: 'everyone' }));
    await assertSucceeds(setDoc(doc(verified('bob'), 'plans', 'p6'), { ...base, visibility: 'private' }));
  });
});
