// 收片相簿：同一個計畫裡大家收到的片和留言（只給主揪和有報名的人看）
import { h, fmtDate } from '../ui.js';
import { albumItems } from '../logic/slots.js';

export async function renderAlbum(main, ctx, id) {
  const { store } = ctx;
  const plan = await store.getPlan(id);
  if (!plan) {
    main.append(h('div', { class: 'hp-card hp-empty' }, '找不到這個計畫，可能連結打錯了。'));
    return;
  }
  const back = h('a', { class: 'hp-linkbtn hp-back', href: `#/p/${id}` }, `← 回到「${plan.title}」`);
  const entries = await store.listEntries(id);
  const uid = ctx.user?.uid;
  const member = uid && (uid === plan.hostUid || entries.some((e) => e.uid === uid));
  main.append(back, h('span', { class: 'hp-eyebrow' }, '· Album ·'), h('h1', {}, '收片相簿'));
  if (!member) {
    main.append(h('p', { class: 'hp-card hp-empty' }, '相簿只給這個計畫的主揪和片友看。'));
    return;
  }
  const items = albumItems(entries, await store.listCards(id), plan);
  if (!items.length) {
    main.append(h('p', { class: 'hp-card hp-empty' }, '還沒有人回報收到。收到的人拍照或留言後，就會出現在這裡。'));
    return;
  }
  const grid = h('div', { class: 'hp-album' });
  main.append(h('p', { class: 'hp-muted' }, `${items.length} 張收到的片`), grid);
  for (const it of items) {
    const img = h('div', { class: 'hp-album__ph' });
    grid.append(h('figure', { class: 'hp-album__item' },
      img,
      h('figcaption', {},
        h('strong', {}, it.slot), ` ${it.from} → ${it.to}`,
        h('span', { class: 'hp-muted' }, ` · ${fmtDate(it.date)} 收到`),
        it.message ? h('p', { class: 'hp-album__msg' }, `「${it.message}」`) : null),
    ));
    if (it.photoId) {
      store.getPhoto(id, it.photoId)
        .then((url) => { if (url) img.replaceChildren(h('img', { src: url, alt: `${it.slot} 收到的明信片`, loading: 'lazy' })); })
        .catch(() => {});
    } else img.classList.add('hp-album__ph--none');
  }
}
