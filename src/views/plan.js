import { h, field, toast, sending, onlyByButton, fmtDate, askConfirm, todayStr, compressImage } from '../ui.js';
import { myCards,
  remainingByStyle, signupState, myTodo, planCategory, CATEGORY_NOUN, CATEGORY_EN, buildOverview, canCancel, cardId, planDone, planProgress, highestTaken, nextStyleCodes, MAX_QUANTITY, MAX_STYLES, albumItems, isPublicPlan, isBlind, planKind, isWrite, isGift, cardDirs, backDays,
} from '../logic/slots.js';
import { displayStatus, DISPLAY_LABEL, dueDate, checkSendBy, stillSending } from '../logic/deadlines.js';
import { myCardsPanel, photoButton } from './cards.js';
import { notify } from '../notify.js';
import { pttPostText, pttReportText } from '../logic/pttText.js';
import { addressCard, addressInputs, requireSetup } from './profile.js';
import { socialChips } from './socials.js';
import { blindPostcard } from './blind.js';
import { kindTag, promptInput, daysInput } from './kind.js';
import { categoryTag, categoryPicker } from './category.js';
import { socialShareText } from '../logic/pttText.js';

const STATE_LABEL = { open: '報名中', full: '額滿', closed: '已截止', done: '已完成' };

export async function renderPlan(main, ctx, id, params = new URLSearchParams()) {
  const { store } = ctx;
  const [plan, slots, entries, cards, delays] = await Promise.all([
    store.getPlan(id), store.listSlots(id), store.listEntries(id), store.listCards(id), store.listDelays(id),
  ]);
  if (!plan) {
    main.append(h('div', { class: 'hp-card hp-empty' }, '找不到這個計畫，可能已經被主揪刪除，或連結打錯了。'));
    return;
  }
  // 圖片最大、最慢，而且和其他資料走同一條連線會塞車：等文字、按鈕、總表都好了（這個函式最後）才開始拿，拿到再放進框裡
  let loadImages;
  const images = new Promise((resolve) => { loadImages = resolve; });
  const profiles = await store.getProfiles([plan.hostUid, ...entries.map((e) => e.uid)]);
  const uid = ctx.user?.uid;
  const isHost = uid === plan.hostUid;
  const myEntry = entries.find((e) => e.uid === uid);
  // 自己開的、參加的算「我的計畫」；別人的公開計畫算「公開計畫」；別人的私人計畫都不算
  const fromPublic = !isHost && !myEntry && isPublicPlan(plan);
  ctx.setTab(isHost || myEntry ? '#/mine' : fromPublic ? '#/explore' : null);
  const state = planDone(entries, cards, plan) ? 'done' : signupState(plan, slots);
  const remain = remainingByStyle(plan.styles, slots);
  // 分享用 /p/代號：貼到社群會顯示計畫名稱和圖片（api/share.js），點開轉到這一頁。展示模式沒有伺服器，用原本的網址
  const planUrl = ctx.store.isDemo ? `${location.origin}${location.pathname}#/p/${id}` : `${location.origin}/p/${id}`;
  // 私人計畫只有主揪看得到「分享」，免得片友不小心傳出去
  ctx.setShare(`/p/${id}`, isHost || isPublicPlan(plan) ? { title: plan.title, url: planUrl } : null);

  // ── 標題
  const head = h('section', { class: 'hp-plan-head' },
    fromPublic ? h('div', {}, h('a', { class: 'hp-linkbtn hp-back', href: '#/explore' }, '← 公開計畫')) : null,
    h('span', { class: 'hp-eyebrow' }, `· ${CATEGORY_EN[planCategory(plan)]} ${isGift(plan) ? 'gift' : 'swap'} ·`),
    h('span', { class: `hp-badge hp-badge--${state}` }, STATE_LABEL[state]),
    categoryTag(plan),
    kindTag(plan),
    h('h1', {}, plan.title),
    h('p', { class: 'hp-host' }, `主揪 ${plan.hostHandle}`, socialChips(profiles[plan.hostUid]?.socials)),
    h('p', { class: 'hp-muted' },
      plan.signupCloseDate ? `報名到 ${fmtDate(plan.signupCloseDate)}` : '額滿為止', ' · ',
      `${fmtDate(plan.sendBy)} 前寄出`),
  );

  // ── 款式
  const styleImage = (s) => {
    const ph = h('div', { class: 'hp-postcard__ph' });
    images.then((all) => {
      if (all[s.code]) ph.replaceWith(h('img', { src: all[s.code], alt: `${s.code} 款${CATEGORY_NOUN[planCategory(plan)]}`, decoding: 'async' }));
    });
    return ph;
  };
  const gallery = h('section', { class: 'hp-gallery' },
    plan.styles.map((s) => h('figure', { class: `hp-postcard${remain[s.code] > 0 ? '' : ' hp-postcard--gone'}${remain[s.code] > 0 || state !== 'open' ? '' : ' hp-postcard--dim'}` },
      isBlind(plan) ? blindPostcard() : styleImage(s),
      h('figcaption', {},
        h('strong', {}, `${s.code} 款`), s.name ? ` ${s.name}` : '',
        h('span', { class: 'hp-remain' }, remain[s.code] > 0 ? `剩 ${remain[s.code]} / ${s.quantity} 張` : `共 ${s.quantity} 張`),
      ),
      remain[s.code] > 0 ? null : goneBadge(),
    )),
  );

  // ── 規則（主揪可以直接在這裡改）
  const rules = rulesCard(ctx, plan, isHost, images, slots, entries, cards);

  // ── 動作區
  const action = h('section', { class: 'hp-card hp-action' });
  const today = todayStr();
  const inPlan = isHost || !!myEntry;
  // 有要寄、要按收到的片時，「我的收寄」排到最上面（片友的編號和主揪地址留在它上面）
  const busy = inPlan && myTodo(plan, entries, cards, uid, { dueOf: (cid) => dueDate(plan, delays, cid, cards), today }).hasTodo;
  const mine = inPlan ? myCardsPanel(ctx, plan, entries, cards, delays, { recv: (params.get('recv') || '').split(',').filter(Boolean) }) : null;
  const album = inPlan ? albumLink(id, plan, entries, cards) : null;
  const order = busy
    ? (isHost ? [head, mine, action, gallery, rules] : [head, action, mine, gallery, rules])
    : [head, gallery, rules, action, mine];
  main.append(...order.filter(Boolean), ...(album ? [album] : []));

  const report = pttReportText(plan, buildOverview(entries, cards),
    (slot, dir, card) => displayStatus(plan, card, delays, cardId(slot, dir), today, cards), today, planUrl);
  if (isHost) await hostTools(action, ctx, plan, planUrl, report, entries, cards);
  else if (myEntry) await joinedBox(action, ctx, plan, myEntry, cards);
  else if (state !== 'open') action.append(h('p', {}, state === 'full' ? '已經額滿了，下次早點來！' : '報名已截止。'));
  else if (!ctx.user) {
    action.append(
      h('p', {}, '登入後就能報名，不用留言報數、也不用私訊給地址。'),
      h('a', { class: 'hp-btn hp-btn--primary', href: `#/login?next=${encodeURIComponent(`/p/${id}`)}` }, '登入後報名'),
    );
  } else await signupForm(action, ctx, plan, remain);

  if (!isHost && !myEntry && state === 'open') main.append(signupBar(action));

  // ── 總表
  main.append(overviewTable(ctx, plan, entries, cards, delays, isHost || !!myEntry, isHost, profiles));

  loadImages(isBlind(plan) ? {}
    : store.getPlanImages(id, plan.styles.map((s) => s.code), { mine: isHost }).catch((e) => { console.warn('images', e?.message); return {}; }));
}

/** 固定在畫面下方的「我要報名」：報名表單還在下面、看不到時才出現，按了捲過去 */
function signupBar(action) {
  const bar = h('div', { class: 'hp-signup-bar', hidden: true },
    h('button', {
      type: 'button', class: 'hp-btn hp-btn--primary hp-btn--block',
      onclick: () => action.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }),
    }, '我要報名'));
  // 下緣多留 120px：表單露出一點點還不算看得到
  new IntersectionObserver(([x]) => { bar.hidden = x.isIntersecting || x.boundingClientRect.top < 0; }, { rootMargin: '0px 0px -120px 0px' }).observe(action);
  return bar;
}

/** 收片相簿入口（參加者） */
function albumLink(id, plan, entries, cards) {
  const n = albumItems(entries, cards, plan).length;
  return h('a', { class: 'hp-card hp-album-link', href: `#/p/${id}/album` },
    h('strong', {}, '收片相簿'),
    h('span', { class: 'hp-muted' }, n ? `${n} 張收到的片和留言` : '還沒有人回報收到，收到後照片會出現在這裡'),
    h('span', { 'aria-hidden': 'true' }, '→'));
}

/** 計畫頁的一句話規則 */
function kindRule(plan) {
  if (isWrite(plan)) return `主揪先寄空白片給你。收到後先按「收到了」，再於 ${backDays(plan)} 天內寫好寄回。`;
  const report = `收到後 ${plan.receiveWithinDays} 天內回報。`;
  if (isGift(plan)) return `主揪送片給你，不用回寄。${report}`;
  return planKind(plan) === 'same' ? `雙方互寄同一款，手上有這款才能報名。${report}` : `換幾款就回寄幾張給主揪。${report}`;
}

function rulesCard(ctx, plan, isHost, images, slots, entries, cards) {
  const card = h('section', { class: 'hp-card hp-rules' });
  const show = () => {
    const rules = [
      plan.description && h('p', { class: 'hp-pre' }, plan.description),
      isWrite(plan) && plan.prompt && h('div', {}, h('h3', {}, '主揪想請你寫'), h('p', { class: 'hp-pre' }, plan.prompt)),
      plan.accepts && h('div', {}, h('h3', {}, '想收到'), h('p', { class: 'hp-pre' }, plan.accepts)),
      plan.rejects && h('div', {}, h('h3', {}, '婉拒'), h('p', { class: 'hp-pre' }, plan.rejects)),
      h('p', { class: 'hp-muted' },
        kindRule(plan),
        plan.allowRaincoat ? '可以要求穿雨衣。' : ''),
    ].filter(Boolean);
    card.replaceChildren(
      isHost ? h('div', { class: 'hp-rules__bar' },
        h('button', { type: 'button', class: 'hp-btn hp-btn--small', onclick: edit }, '編輯計畫內容')) : '',
      ...rules,
    );
  };
  const edit = () => card.replaceChildren(planEditForm(ctx, plan, images, slots, entries.length > 0, entries.filter((e) => stillSending(e, cards, plan)).length, show));
  show();
  return card;
}

/** 主揪修改計畫內容：文字、類別、寄出期限、各款的圖／名稱／數量；waiting 是還有片沒寄完的片友數，改期限會通知他們 */
function planEditForm(ctx, plan, images, slots, hasEntries, waiting, onCancel) {
  const title = h('input', { required: true, maxLength: 60, value: plan.title });
  const desc = h('textarea', { rows: 6, maxLength: 2000, placeholder: '想說的話、主題、寫什麼都可以' }, plan.description || '');
  const accepts = h('textarea', { rows: 2, maxLength: 500 }, plan.accepts || '');
  const rejects = h('textarea', { rows: 2, maxLength: 500 }, plan.rejects || '');
  const today = todayStr();
  // 期限已經過了的計畫，留著原本的日期也能存
  const sendBy = h('input', { type: 'date', required: true, min: plan.sendBy < today ? plan.sendBy : today, value: plan.sendBy });
  // 同片交換、代寫片只有明信片有，不能換類別
  const fixedCategory = ['same', 'write'].includes(planKind(plan));
  const category = categoryPicker(null, planCategory(plan));
  const prompt = isWrite(plan) ? promptInput(plan.prompt || '') : null;
  const days = isWrite(plan) ? daysInput(backDays(plan), hasEntries ? backDays(plan) : 1) : null;
  const save = h('button', { type: 'submit', class: 'hp-btn hp-btn--primary' }, '儲存');
  const noun = CATEGORY_NOUN[planCategory(plan)];
  const list = h('div', { class: 'hp-styles' });
  const current = plan.styles.map((s) => styleEditor(plan, s, { images, top: highestTaken(s.code, slots), save, onRemove: () => toggleRemove(s.code) }));
  let added = [];
  const kept = () => current.filter((s) => !s.removed);
  const count = () => kept().length + added.length;
  // 新款式的代號接在留下來的最後一款後面，刪除或復原時跟著重排
  const relabel = () => nextStyleCodes(kept().map((s) => s.code), added.length).forEach((code, i) => added[i].setCode(code));
  function toggleRemove(code) {
    const s = current.find((x) => x.code === code);
    if (!s.removed && count() === 1) return toast('至少要一款', 'error');
    if (s.removed && count() === MAX_STYLES) return toast(`最多 ${MAX_STYLES} 款`, 'error');
    s.setRemoved(!s.removed);
    relabel();
  }
  function addStyle() {
    if (count() >= MAX_STYLES) return toast(`最多 ${MAX_STYLES} 款`, 'error');
    let code;
    try { code = nextStyleCodes([...kept(), ...added].map((s) => s.code), 1)[0]; } catch (e) { return toast(e.message, 'error'); }
    const s = styleEditor(plan, { code, quantity: 1 }, {
      isNew: true, save,
      onRemove: () => {
        if (count() === 1) return toast('至少要一款', 'error');
        added = added.filter((x) => x !== s);
        s.el.remove();
        relabel();
      },
    });
    added.push(s);
    list.append(s.el);
  }
  list.append(...current.map((s) => s.el));
  return h('form', {
    class: 'hp-form',
    onsubmit: onlyByButton(save, async () => {
      if (!isBlind(plan) && added.some((s) => !s.newImage)) return toast(`新增的款式要放一張${noun}圖`, 'error');
      const moved = sendBy.value !== plan.sendBy;
      try { checkSendBy(plan, sendBy.value, todayStr()); } catch (err) { return toast(err.message, 'error'); }
      const done = sending(save, '儲存中…');
      try {
        await ctx.store.updatePlanInfo(plan.id, {
          title: title.value.trim(),
          category: category.value(),
          description: desc.value.trim(),
          accepts: accepts.value.trim(),
          rejects: rejects.value.trim(),
          ...(prompt ? { prompt: prompt.value.trim() } : {}),
          ...(days && Number(days.value) !== backDays(plan) ? { backDays: Number(days.value) } : {}),
          styleNames: Object.fromEntries(kept().map((s) => [s.code, s.name.value])),
          quantities: Object.fromEntries(kept().map((s) => [s.code, Number(s.qty.value)])),
          removed: current.filter((s) => s.removed).map((s) => s.code),
          added: added.map((s) => ({ code: s.code, name: s.name.value, quantity: Number(s.qty.value) })),
          images: Object.fromEntries([...kept(), ...added].filter((s) => s.newImage).map((s) => [s.code, s.newImage])),
          ...(moved ? { sendBy: sendBy.value } : {}),
        });
        // 一律交給伺服器查名單：打開這頁之後才報名的人也要通知到
        const told = !moved || await notify('sendby', plan.id) || !waiting;
        if (told) toast(moved && waiting ? '已更新，也通知片友了' : '已更新計畫內容');
        else toast('已更新，但通知沒送出去，請跟片友說一聲', 'error');
        ctx.rerender({ at: '.hp-rules' });
      } catch (err) { toast(err.message, 'error'); done(); }
    }),
  },
    h('h2', {}, '編輯計畫內容'),
    fixedCategory ? null : category.el,
    field('計畫名稱', title),
    field('寄出期限', sendBy, waiting ? '改了會通知片友。' : null),
    field('說明', desc),
    prompt ? field('想請片友寫什麼', prompt) : null,
    days ? field('片友收到後，幾天內要寄回', days, hasEntries ? '已經有人報名，只能加長，不能縮短。' : '有人報名後就只能加長。') : null,
    isGift(plan) ? null : field('想收到的片', accepts),
    isGift(plan) ? null : field('婉拒的片', rejects),
    h('fieldset', {},
      h('legend', {}, isBlind(plan) ? '款式名稱和數量' : '款式的圖、名稱和數量'),
      list,
      h('button', { type: 'button', class: 'hp-btn', onclick: addStyle }, '＋ 再加一款'),
      h('p', { class: 'hp-field__hint' }, '已經報名的片友編號（例如 A1）不會變，有人報名的款式不能刪除。')),
    h('div', { class: 'hp-row' },
      save,
      h('button', { type: 'button', class: 'hp-btn', onclick: onCancel }, '取消')),
  );
}

/**
 * 編輯一款：換圖（盲片沒有圖）、名稱、數量、刪除。
 * 最少只能改到已經發出去的最大號碼 top；有人報名（top > 0）就不能刪。
 * 原有的款式按刪除後先收成一行、可以復原，按「儲存」才真的刪；新增的款式直接拿掉。
 */
function styleEditor(plan, s, { images, top = 0, isNew = false, save, onRemove }) {
  const out = { newImage: null, removed: false };
  const preview = h('div', { class: `hp-style__img${isNew ? ' hp-style__img--empty' : ''}` }, isNew ? '尚未選圖' : null);
  // 目前的圖可能還在下載；到的時候如果已經選了新的圖，就不要蓋掉
  images?.then((all) => {
    if (all[s.code] && !out.newImage) preview.replaceChildren(h('img', { src: all[s.code], alt: `${s.code} 款目前的圖` }));
  });
  const file = h('input', {
    type: 'file', accept: 'image/*',
    onchange: async () => {
      if (!file.files[0]) return;
      save.disabled = true; // 圖片處理完才能儲存，不然會存到舊的圖
      try {
        out.newImage = await compressImage(file.files[0]);
        preview.classList.remove('hp-style__img--empty');
        preview.replaceChildren(h('img', { src: out.newImage, alt: `${out.code} 款新的圖` }));
      } catch (e) { toast(e.message, 'error'); }
      save.disabled = false;
    },
  });
  out.name = h('input', { maxLength: 40, value: s.name || '' });
  out.qty = h('input', { type: 'number', required: true, min: Math.max(1, top), max: MAX_QUANTITY, value: s.quantity });
  const label = h('div', { class: 'hp-style__code' });
  const body = [
    isBlind(plan) ? blindPostcard('hp-style__img') : preview,
    h('div', { class: 'hp-style__fields' },
      isBlind(plan) ? null : h('label', { class: 'hp-filebtn' }, h('span', {}, isNew ? `選${CATEGORY_NOUN[planCategory(plan)]}圖` : '換一張圖'), file),
      out.name,
      h('label', { class: 'hp-inline' }, '數量', out.qty, '張'),
      top ? h('p', { class: 'hp-field__hint' }, `已經發到 ${s.code}${top}，最少 ${top} 張，不能刪除`)
        : h('button', { type: 'button', class: 'hp-linkbtn hp-linkbtn--danger', onclick: onRemove }, '刪除這款')),
  ];
  const undo = h('p', { class: 'hp-style__removed', hidden: true }, '按「儲存」後刪除',
    h('button', { type: 'button', class: 'hp-linkbtn', onclick: onRemove }, '復原'));
  out.el = h('div', { class: 'hp-style' }, label, ...body, undo);
  out.setCode = (code) => {
    out.code = code;
    label.textContent = `${code} 款`;
    file.setAttribute('aria-label', isNew ? `選 ${code} 款的圖` : `換 ${code} 款的圖`);
    preview.querySelector('img')?.setAttribute('alt', `${code} 款${out.newImage ? '新的圖' : '目前的圖'}`);
    out.name.placeholder = `不填就叫「${code} 款」`;
    out.name.setAttribute('aria-label', `${code} 款名稱`);
    out.qty.setAttribute('aria-label', `${code} 款數量`);
  };
  out.setRemoved = (removed) => {
    out.removed = removed;
    body.forEach((el) => { el.hidden = removed; });
    undo.hidden = !removed;
    out.qty.disabled = removed; // 藏起來的數量格不要擋住儲存
  };
  out.setCode(s.code);
  return out;
}

/** 這一款沒有了的小標籤 */
const goneBadge = () => h('span', { class: 'hp-badge hp-badge--gone' }, '已額滿');

async function signupForm(box, ctx, plan, remain) {
  const priv = await requireSetup(ctx, `/p/${plan.id}`);
  if (!priv) return;
  const picks = plan.styles.map((s) => {
    // 只有一款可以換時直接幫忙勾好
    const only = plan.styles.filter((x) => remain[x.code] > 0).length === 1 && remain[s.code] > 0;
    const cb = h('input', { type: 'checkbox', value: s.code, checked: only });
    const name = `${s.code} 款${s.name ? ` ${s.name}` : ''}`;
    // 沒有了的款式不放勾選框，才不會看起來還能選
    if (!(remain[s.code] > 0)) return { cb, el: h('div', { class: 'hp-check hp-check--gone' }, h('span', {}, name), goneBadge()) };
    return { cb, el: h('label', { class: 'hp-check' }, cb, name, h('span', { class: 'hp-muted' }, `（剩 ${remain[s.code]} 張）`)) };
  });
  const addr = addressInputs(priv.address);
  const raincoat = h('input', { type: 'checkbox', checked: !!priv.raincoat });
  const note = h('textarea', { rows: 2, maxLength: 300, placeholder: '想跟主揪說的話（選填）' });
  const submit = h('button', { type: 'submit', class: 'hp-btn hp-btn--primary hp-btn--block' }, '確認報名');

  box.append(h('form', {
    class: 'hp-form',
    onsubmit: onlyByButton(submit, async () => {
      const styles = picks.filter((p) => p.cb.checked).map((p) => p.cb.value);
      if (!styles.length) return toast('請至少勾一款', 'error');
      const done = sending(submit);
      try {
        const got = await ctx.store.signup(plan.id, {
          styles, raincoat: plan.allowRaincoat && raincoat.checked, address: addr.read(), note: note.value.trim(),
        });
        toast(`報名成功！你的編號是 ${got.join('、')}`);
        notify('signup', plan.id);
        ctx.rerender();
      } catch (err) { toast(err.message, 'error'); done(); }
    }),
  },
    h('h2', {}, '報名'),
    h('fieldset', {}, h('legend', {}, isWrite(plan) ? '想寫哪幾款？' : isGift(plan) ? '想要哪幾款？' : '想換哪幾款？'), picks.map((p) => p.el)),
    planKind(plan) === 'same' ? h('label', { class: 'hp-check hp-kind-own' }, h('input', { type: 'checkbox', required: true }),
      h('span', {}, h('strong', {}, plan.styles.length > 1 ? '我手上有勾選的明信片' : '我手上有這款明信片'), '，會寄同一款給主揪')) : null,
    h('details', { class: 'hp-details' },
      h('summary', {}, `寄到：${priv.address.name}，${priv.address.line}（要改的話按這裡）`),
      addr.fields),
    plan.allowRaincoat ? h('label', { class: 'hp-check' }, raincoat, '請主揪幫我穿雨衣') : null,
    field('留言給主揪', note),
    submit,
  ));
}

async function joinedBox(box, ctx, plan, entry, cards) {
  let hostAddr = null;
  if (!isGift(plan)) try { hostAddr = await ctx.store.getAddress(plan.id, plan.hostUid); } catch { /* 沒權限就不顯示 */ }
  box.append(
    h('h2', {}, `你已報名：${entry.picks.join('、')}`),
    h('p', {}, isWrite(plan)
      ? `主揪 ${plan.hostHandle} 會在 ${fmtDate(plan.sendBy)} 前寄 ${entry.picks.length} 張空白片給你。收到後先按「收到了」，再於 ${backDays(plan)} 天內寫好寄回。`
      : isGift(plan) ? `主揪 ${plan.hostHandle} 會在 ${fmtDate(plan.sendBy)} 前寄 ${entry.picks.length} 張給你，不用回寄。收到後按「收到了」就可以。`
      : `請在 ${fmtDate(plan.sendBy)} 前寄 ${entry.picks.length} 張${planKind(plan) === 'same' ? '同一款' : ''}給主揪 ${plan.hostHandle}。`),
    hostAddr ? addressCard('主揪的收件資料', hostAddr)
      : !isGift(plan) && myCards(plan, [entry], cards, entry.uid).toSend.length ? h('p', {}, '主揪的收件資料已刪除，寄出前請先聯絡主揪。') : '', // 原生 append(null) 會印出「null」
    !canCancel(entry, cards) ? h('p', { class: 'hp-muted' }, '已經開始寄收，不能自己取消報名；有狀況請聯絡主揪。') : h('button', {
      type: 'button', class: 'hp-btn hp-btn--small hp-btn--danger-line hp-cancel',
      onclick: async () => {
        if (!(await askConfirm('確定要取消報名嗎？你的編號會讓給下一位。', '取消報名'))) return;
        try { await ctx.store.cancelSignup(plan.id, entry.uid); toast('已取消報名'); ctx.rerender(); }
        catch (err) { toast(err.message, 'error'); }
      },
    }, '取消報名'),
  );
}

async function hostTools(box, ctx, plan, planUrl, report, entries, cards) {
  const formats = {
    social: { label: '一般社群', text: socialShareText(plan, planUrl) },
    ptt: { label: 'PTT 發文', text: pttPostText(plan, planUrl) },
    report: { label: '收寄回報', text: report },
  };
  let current = 'social';
  const area = h('textarea', { class: 'hp-ptt', readOnly: true, rows: 8 }, formats[current].text);
  const tabs = h('div', { class: 'hp-segment', role: 'tablist' });
  const drawTabs = () => tabs.replaceChildren(...Object.entries(formats).map(([k, f]) => h('button', {
    type: 'button', role: 'tab', class: `hp-segment__btn${k === current ? ' is-active' : ''}`, 'aria-selected': String(k === current),
    onclick: () => { current = k; area.value = f.text; drawTabs(); },
  }, f.label)));
  drawTabs();
  const canShare = typeof navigator.share === 'function';
  box.append(
    h('h2', {}, '主揪工具'),
    h('p', {}, '把計畫分享到 IG、Threads 或 PTT，片友點連結就能報名；寄收開始後，「收寄回報」可以貼回 PTT 原文：'),
    tabs,
    area,
    h('div', { class: 'hp-row' },
      h('button', {
        class: 'hp-btn hp-btn--primary',
        onclick: async () => {
          try { await navigator.clipboard.writeText(area.value); toast('已複製'); } catch { toast('請手動選取複製', 'error'); }
        },
      }, '複製文字'),
      canShare ? h('button', {
        class: 'hp-btn',
        onclick: () => navigator.share({ title: plan.title, text: area.value }).catch(() => {}),
      }, '分享…') : null,
      h('button', {
        class: 'hp-btn',
        onclick: async () => {
          try { await ctx.store.setClosed(plan.id, !plan.closed); ctx.rerender({ at: '.hp-action' }); } catch (err) { toast(err.message, 'error'); }
        },
      }, plan.closed ? '重新開放報名' : '提早截止報名'),
    ),
    h('div', { class: 'hp-visibility' },
      h('p', {}, isPublicPlan(plan)
        ? '目前是「公開」：列在公開計畫頁，大家都能找到。'
        : '目前是「私人」：不會被列出，只有拿到連結的人看得到。'),
      h('button', {
        class: 'hp-btn',
        onclick: async () => {
          try { await ctx.store.setVisibility(plan.id, isPublicPlan(plan) ? 'private' : 'public'); ctx.rerender({ at: '.hp-action' }); } catch (err) { toast(err.message, 'error'); }
        },
      }, isPublicPlan(plan) ? '改成私人' : '改成公開'),
    ),
    h('div', { class: 'hp-visibility' },
      h('button', {
        type: 'button', class: 'hp-btn hp-btn--danger-line',
        onclick: async (e) => {
          const btn = e.currentTarget;
          if (!(await askConfirm(deleteWarning(plan, entries, cards), '刪除計畫'))) return;
          btn.disabled = true;
          btn.textContent = '刪除中…';
          try {
            if (await deletePlan(ctx, plan, entries)) { toast('已刪除計畫'); ctx.go('/mine'); return; }
          } catch (err) { toast(err.message, 'error'); }
          btn.disabled = false;
          btn.textContent = '刪除整個計畫';
        },
      }, '刪除整個計畫'),
    ),
  );
}

/** 先截止報名、通知片友，再刪除（刪掉後就查不到名單了）。通知沒送成功時問主揪要不要照刪；回傳有沒有刪 */
async function deletePlan(ctx, plan, entries) {
  await ctx.store.setClosed(plan.id, true);
  const told = await notify('deleted', plan.id);
  if (!told && entries.length && !(await askConfirm('通知沒有全部送出去，可能是網路不穩。可以先取消，等一下再刪；或是現在就刪，自己跟片友說一聲。', '還是要刪除'))) {
    await ctx.store.setClosed(plan.id, !!plan.closed);
    return false;
  }
  await ctx.store.deletePlan(plan.id);
  return true;
}

/** 刪除計畫前的提醒：有人報名、有片在路上時講清楚會失去什麼 */
function deleteWarning(plan, entries, cards) {
  const p = planProgress(entries, cards, plan);
  const onWay = p.sent - p.received;
  return [
    `確定要刪除「${plan.title}」嗎？`,
    entries.length ? `已經有 ${entries.length} 位片友報名${onWay ? `，還有 ${onWay} 張片在路上` : ''}。刪除後會通知他們（站內通知和 Email）。` : null,
    '計畫、報名名單、地址、收寄紀錄和照片會全部刪掉，不能復原。',
  ];
}

/** 總表一格：狀態＋日期；參與者可以看照片與留言 */
function statusCell(ctx, plan, status, card, canSee, shown) {
  const date = status === 'received' ? card?.receivedAt : status === 'sent' ? card?.sentAt : null;
  return h('td', {},
    h('span', { class: `hp-status hp-status--${shown}` }, DISPLAY_LABEL[shown], date ? ` ${fmtDate(date)}` : ''),
    canSee && card ? h('div', { class: 'hp-cell-extra' },
      card.message ? h('p', { class: 'hp-cell-msg' }, `「${card.message}」`) : null,
      photoButton(ctx, plan.id, card.receivedPhotoId, '收到照片'),
      photoButton(ctx, plan.id, card.sentPhotoId, '寄出照片'),
    ) : null,
  );
}

/** 總表每個方向的欄名（贈片只有一欄）：用「我」來講，比「A → B」好懂 */
function dirHeads(uid, plan, r) {
  const names = uid === plan.hostUid ? { h2m: `我寄給 ${r.handle}`, m2h: `${r.handle} 寄給我` }
    : uid === r.uid ? { h2m: '主揪寄給我', m2h: '我寄給主揪' }
      : { h2m: '主揪寄出', m2h: `${r.handle} 寄出` };
  return cardDirs(plan).map((d) => h('th', {}, names[d]));
}

function overviewTable(ctx, plan, entries, cards, delays, canSee, isHost, profiles) {
  const today = todayStr();
  const rows = buildOverview(entries, cards);
  const section = h('section', { class: 'hp-card hp-overview-card' }, h('h2', {}, `收寄總表（${rows.length} 人）`));
  if (!rows.length) {
    section.append(h('p', { class: 'hp-empty' }, isHost
      ? '還沒有人報名。把上面的文字分享到 PTT 或你的社群，片友就會來囉！'
      : '還沒有人報名，搶頭香吧！'));
    return section;
  }
  const list = h('ul', { class: 'hp-overview' });
  section.append(h('p', { class: 'hp-legend' }, [...(isWrite(plan) ? ['waiting'] : []), 'pending', 'sent', 'received', 'overdue'].map((k) =>
    h('span', { class: `hp-status hp-status--${k}` }, DISPLAY_LABEL[k]))));
  for (const r of rows) {
    const addrSlot = h('div');
    list.append(h('li', { class: 'hp-overview__row' },
      h('div', { class: 'hp-overview__who' },
        h('strong', {}, r.handle), socialChips(profiles[r.uid]?.socials), r.raincoat ? h('span', { class: 'hp-tag' }, '雨衣') : null,
        r.uid === ctx.user?.uid ? h('span', { class: 'hp-tag hp-tag--me' }, '我') : null),
      h('table', { class: 'hp-overview__cards' },
        h('thead', {}, h('tr', {}, h('th', {}, '編號'), ...dirHeads(ctx.user?.uid, plan, r))),
        h('tbody', {}, r.picks.map((p) => h('tr', {},
          h('td', {}, p.slot),
          cardDirs(plan).map((d) => statusCell(ctx, plan, d === 'h2m' ? p.hostToMember : p.memberToHost, p[d], canSee,
            displayStatus(plan, p[d], delays, cardId(p.slot, d), today, cards))),
        ))),
      ),
      isHost ? h('div', { class: 'hp-row hp-overview__actions' },
        h('button', {
          type: 'button', class: 'hp-btn hp-btn--small',
          onclick: async (e) => {
            e.currentTarget.remove();
            try {
              const a = await ctx.store.getAddress(plan.id, r.uid);
              addrSlot.replaceChildren(a ? addressCard(`${r.handle} 的收件資料`, a) : h('p', {}, '這位片友已刪除收件資料'));
            } catch (err) { toast(err.message, 'error'); }
          },
        }, '看地址'),
        // 移除報名很少用、又刪得掉紀錄：收進右邊的「更多」裡，不跟「看地址」貼在一起
        h('details', { class: 'hp-more' },
          h('summary', { class: 'hp-btn hp-btn--small' }, '更多'),
          h('div', { class: 'hp-more__menu' },
            h('button', {
              type: 'button', class: 'hp-btn hp-btn--small hp-btn--danger-line',
              onclick: async () => {
                if (!(await askConfirm(`確定要移除 ${r.handle} 的報名嗎？這位片友的寄收紀錄也會一起刪掉。`, '移除'))) return;
                try { await ctx.store.cancelSignup(plan.id, r.uid); toast('已移除'); ctx.rerender({ at: '.hp-overview-card' }); }
                catch (err) { toast(err.message, 'error'); }
              },
            }, '移除報名'))),
      ) : null,
      addrSlot,
    ));
  }
  section.append(list);
  return section;
}
