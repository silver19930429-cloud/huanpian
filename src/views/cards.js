// 第 2 階段：寄出／收到回報（我要寄的、我要收的）與照片。
import { h, field, toast, sending, onlyByButton, fmtDate, todayStr, compressImage, askConfirm } from '../ui.js';
import { myCards, planProgress, cardId, cardDirs, isWrite, backDays, canUndoReceived, STATUS_LABEL } from '../logic/slots.js';
import { dueDate, delayCount, canDelay, canMarkLost, MAX_DELAYS } from '../logic/deadlines.js';
import { notify } from '../notify.js';

/** 選一張照片（選填）：回傳 { el, read() → dataUrl|null } */
function photoPicker(label = '附一張照片（選填）', onChange = () => {}) {
  let data = null;
  const preview = h('div', { class: 'hp-photo-pick__preview' });
  const name = h('span', { class: 'hp-muted' }, '還沒選');
  const input = h('input', {
    type: 'file', accept: 'image/*', class: 'hp-sr-only',
    onchange: async () => {
      const f = input.files?.[0];
      data = null; preview.replaceChildren(); name.textContent = f ? f.name : '還沒選';
      onChange();
      if (!f) return;
      try {
        data = await compressImage(f);
        preview.append(h('img', { src: data, alt: '照片預覽' }));
      } catch (err) { toast(err.message, 'error'); input.value = ''; name.textContent = '還沒選'; }
      onChange();
    },
  });
  const f = field(label, input);
  f.append(h('div', { class: 'hp-row' },
    h('label', { class: 'hp-btn hp-btn--small', for: input.id }, '選照片'), name));
  return { el: h('div', { class: 'hp-photo-pick' }, f, preview), read: () => data };
}

/** 「看照片」按鈕：按了才去拿（照片只給主揪和有報名的人） */
export function photoButton(ctx, planId, photoId, label = '看照片') {
  if (!photoId) return null;
  const slot = h('span');
  const btn = h('button', {
    type: 'button', class: 'hp-linkbtn',
    onclick: async () => {
      btn.disabled = true;
      try {
        const url = await ctx.store.getPhoto(planId, photoId);
        btn.remove();
        slot.replaceChildren(url
          ? h('img', { class: 'hp-photo', src: url, alt: '明信片照片', loading: 'lazy' })
          : h('span', { class: 'hp-muted' }, '照片不見了'));
      } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
    },
  }, label);
  return h('span', { class: 'hp-photo-slot' }, btn, slot);
}

/** 某一張片在「我的收寄」裡的那一列；重畫後用它留在原位 */
const cardAt = (id) => `[data-card="${id}"]`;

/** 我的收寄：主揪與片友都看得到自己的待辦 */
export function myCardsPanel(ctx, plan, entries, cards, delays = {}, { recv = [] } = {}) {
  const uid = ctx.user?.uid;
  const mine = myCards(plan, entries, cards, uid);
  const prog = planProgress(entries, cards, plan);
  const section = h('section', { class: 'hp-card hp-mycards' },
    h('h2', {}, '我的收寄'),
    entries.length ? h('p', { class: 'hp-muted', 'data-testid': 'progress' },
      `整個計畫共 ${prog.total} 張：已寄出 ${prog.sent} 張、已收到 ${prog.received} 張`) : null,
  );
  if (!entries.length) {
    section.append(h('p', { class: 'hp-empty' }, '有人報名之後，要寄、要收的片會列在這裡。'));
    return section;
  }
  if (cardDirs(plan).length === 1) { // 贈片：主揪只有要寄的，片友只有要收的
    section.append(uid === plan.hostUid ? sendBlock(ctx, plan, mine, delays, cards) : receiveBlock(ctx, plan, mine, recv, cards));
    return section;
  }
  section.append(...(isWrite(plan) && uid !== plan.hostUid
    ? [receiveBlock(ctx, plan, mine, recv, cards), sendBlock(ctx, plan, mine, delays, cards)] // 代寫片的片友要先收到才寄，收的放前面
    : [sendBlock(ctx, plan, mine, delays, cards), receiveBlock(ctx, plan, mine, recv, cards)]));
  return section;
}

function peerText(c) { return c.dir === 'h2m' && c.kind === 'send' ? `寄給 ${c.peer.handle}` : c.kind === 'send' ? `寄給主揪 ${c.peer.handle}` : `來自 ${c.peer.handle}`; }

function sendBlock(ctx, plan, { toSend, locked, sent }, delays, cards) {
  const today = todayStr();
  const box = h('div', { class: 'hp-mycards__block' }, h('h3', {}, `我要寄的（${toSend.length} 張待寄）`));
  if (locked.length) {
    box.append(h('p', { class: 'hp-note' }, `${locked.map((c) => c.slot).join('、')} 要等空白片寄到。收到後按「收到了」，${backDays(plan)} 天內寫好寄回就可以。`));
  }
  if (toSend.length && isWrite(plan) && plan.prompt && toSend[0].dir === 'm2h') {
    box.append(h('p', { class: 'hp-note hp-pre' }, h('strong', {}, '主揪想請你寫：'), plan.prompt));
  }
  if (!toSend.length) {
    if (!locked.length) box.append(h('p', { class: 'hp-empty' }, sent.length ? '都寄出了，辛苦了！' : '目前沒有要寄的片。'));
  } else {
    const checks = toSend.map((c) => {
      const cb = h('input', { type: 'checkbox', value: c.id, onchange: () => sync() });
      const due = dueDate(plan, delays, c.id, cards);
      const overdue = today > due;
      return { c, cb, el: h('div', { class: 'hp-sendrow', dataset: { card: c.id } },
        h('label', { class: 'hp-check' }, cb,
          h('span', {}, h('strong', {}, c.slot), ` ${peerText(c)}`),
          c.raincoat ? h('span', { class: 'hp-tag' }, '雨衣') : null),
        h('div', { class: 'hp-sendrow__due' },
          h('span', { class: overdue ? 'hp-status hp-status--overdue' : 'hp-muted' }, overdue ? `逾期（期限 ${fmtDate(due)}）` : `${fmtDate(due)} 前寄出`),
          canDelay(null, delays, c.id) ? h('button', {
            type: 'button', class: 'hp-btn hp-btn--small',
            onclick: async () => {
              const left = MAX_DELAYS - delayCount(delays, c.id) - 1;
              if (!(await askConfirm(`${c.slot} 的寄出期限延後 2 週？延期後還可以再延 ${left} 次。`, '延期'))) return;
              try { await ctx.store.extendDue(plan.id, { slot: c.slot, dir: c.dir }); toast('已延期 2 週'); ctx.rerender({ at: cardAt(c.id) }); }
              catch (err) { toast(err.message, 'error'); }
            },
          }, '延期 2 週') : h('span', { class: 'hp-muted' }, '已延期 2 次'),
        )) };
    });
    const all = h('input', { type: 'checkbox', onchange: () => { checks.forEach((x) => { x.cb.checked = all.checked; }); sync(); } });
    const date = h('input', { type: 'date', value: todayStr(), max: todayStr() });
    const photo = photoPicker('附一張寄出的照片（必填，勾選的片共用一張）', () => sync());
    const submit = h('button', { type: 'submit', class: 'hp-btn hp-btn--primary hp-btn--block', disabled: true }, '回報寄出');
    function sync() {
      if (submit.dataset.sending) return; // 傳送中改勾選，不要讓按鈕又能按
      const n = checks.filter((x) => x.cb.checked).length;
      all.checked = n === checks.length;
      submit.disabled = n === 0 || !photo.read();
      submit.textContent = n ? `回報寄出（${n} 張）` : '回報寄出';
      hint.textContent = !n ? '先勾選寄出的片，再選一張寄出的照片。' : !photo.read() ? '選一張寄出的照片，才能回報寄出。' : '';
    }
    const hint = h('p', { class: 'hp-muted hp-send-hint', 'aria-live': 'polite' });
    sync();
    box.append(h('form', {
      class: 'hp-form',
      onsubmit: onlyByButton(submit, async () => {
        const items = checks.filter((x) => x.cb.checked).map((x) => ({ slot: x.c.slot, dir: x.c.dir }));
        if (!items.length) return;
        if (!photo.read()) return toast('請先選一張寄出的照片', 'error');
        const done = sending(submit);
        try {
          await ctx.store.markSent(plan.id, items, { date: date.value || todayStr(), photo: photo.read() });
          toast(`已回報寄出 ${items.length} 張`);
          notify('sent', plan.id, { cards: items.map((it) => cardId(it.slot, it.dir)) });
          ctx.rerender({ at: cardAt(cardId(items[0].slot, items[0].dir)) });
        } catch (err) { toast(err.message, 'error'); done(); sync(); }
      }),
    },
      checks.length > 1 ? h('label', { class: 'hp-check hp-check--all' }, all, '全選') : null,
      h('div', { class: 'hp-checklist' }, checks.map((x) => x.el)),
      field('寄出日期', date),
      photo.el,
      hint,
      submit,
    ));
  }
  if (sent.length) {
    box.append(h('ul', { class: 'hp-donelist' }, sent.map((c) => h('li', { dataset: { card: c.id } },
      h('span', {}, h('strong', {}, c.slot), ` ${peerText(c)}`),
      h('span', { class: `hp-status hp-status--${c.status}` }, `${STATUS_LABEL[c.status]} ${fmtDate(c.status === 'received' ? c.card.receivedAt : c.card.sentAt)}`),
      c.card?.lost ? h('span', { class: 'hp-status hp-status--lost' }, '可能遺失') : null,
      lostButton(ctx, plan, c),
      c.status === 'sent' ? h('button', {
        type: 'button', class: 'hp-btn hp-btn--small',
        onclick: async () => {
          if (!(await askConfirm(c.card?.lost ? `把 ${c.slot} 改回「待寄出」，重新寄一張？` : `撤回 ${c.slot} 的寄出回報？`, c.card?.lost ? '重寄' : '撤回'))) return;
          try { await ctx.store.undoSent(plan.id, c.id); toast('已撤回'); ctx.rerender({ at: cardAt(c.id) }); } catch (err) { toast(err.message, 'error'); }
        },
      }, c.card?.lost ? '重寄一張' : '撤回') : null,
    ))));
  }
  return box;
}

/** recv：從通知點進來要回報收到的片（id），會自動打開表單並捲過去 */
function receiveBlock(ctx, plan, { toReceive, received }, recv = [], cards = {}) {
  const box = h('div', { class: 'hp-mycards__block' }, h('h3', {}, `我要收的（${toReceive.length} 張還沒收到）`));
  if (!toReceive.length) {
    box.append(h('p', { class: 'hp-empty' }, received.length ? '全部收到了！' : '目前沒有要收的片。'));
  } else {
    box.append(h('ul', { class: 'hp-donelist' }, toReceive.map((c) => {
      const formSlot = h('div', { class: 'hp-donelist__form' });
      const openBtn = h('button', {
        type: 'button', class: 'hp-btn hp-btn--small',
        onclick: () => { openBtn.remove(); formSlot.append(receiveForm(ctx, plan, c)); },
      }, '收到了');
      const focus = recv.includes(c.id);
      if (focus) {
        formSlot.append(receiveForm(ctx, plan, c));
        if (c.id === recv.find((id) => toReceive.some((x) => x.id === id))) {
          setTimeout(() => formSlot.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100); // 等畫面放上去再捲
        }
      }
      return h('li', { class: focus ? 'hp-donelist__focus' : null, dataset: { card: c.id } },
        h('span', {}, h('strong', {}, c.slot), ` ${peerText(c)}`),
        h('span', { class: `hp-status hp-status--${c.status}` }, c.status === 'sent' ? `對方 ${fmtDate(c.card.sentAt)} 寄出` : '對方還沒寄'),
        c.card?.lost ? h('span', { class: 'hp-status hp-status--lost' }, '可能遺失') : null,
        focus ? null : openBtn, lostButton(ctx, plan, c), formSlot);
    })));
  }
  if (received.length) {
    box.append(h('ul', { class: 'hp-donelist' }, received.map((c) => h('li', { dataset: { card: c.id } },
      h('span', {}, h('strong', {}, c.slot), ` ${peerText(c)}`),
      h('span', { class: 'hp-status hp-status--received' }, `已收到 ${fmtDate(c.card.receivedAt)}`),
      photoButton(ctx, plan.id, c.card.receivedPhotoId),
      canUndoReceived(plan, cards, c.id) ? h('button', {
        type: 'button', class: 'hp-btn hp-btn--small',
        onclick: async () => {
          const extra = c.card.receivedPhotoId || c.card.message ? '你附的照片和留言會一起拿掉。' : '';
          if (!(await askConfirm(`撤回 ${c.slot} 的「已收到」？${extra}`, '撤回'))) return;
          try { await ctx.store.undoReceived(plan.id, c.id); toast('已撤回'); ctx.rerender({ at: cardAt(c.id) }); } catch (err) { toast(err.message, 'error'); }
        },
      }, '撤回') : null,
    ))));
  }
  return box;
}

/** 寄出滿一個月還沒收到：雙方都可以標記「可能遺失」 */
function lostButton(ctx, plan, c) {
  if (!canMarkLost(c.card, todayStr())) return null;
  return h('button', {
    type: 'button', class: 'hp-btn hp-btn--small',
    onclick: async () => {
      if (!(await askConfirm(`${c.slot} 寄出超過一個月還沒收到，標記成「可能遺失」？之後收到還是可以按「收到了」。`, '標記'))) return;
      try { await ctx.store.markLost(plan.id, c.id, todayStr()); toast('已標記可能遺失'); ctx.rerender({ at: cardAt(c.id) }); }
      catch (err) { toast(err.message, 'error'); }
    },
  }, '標記可能遺失');
}

function receiveForm(ctx, plan, c) {
  const date = h('input', { type: 'date', value: todayStr(), max: todayStr() });
  const photo = photoPicker('拍一張收到的明信片（選填）');
  const msg = h('textarea', { rows: 2, maxLength: 300, placeholder: `想跟 ${c.peer.handle} 說的話（選填）` });
  const submit = h('button', { type: 'submit', class: 'hp-btn hp-btn--primary hp-btn--block' }, '確認收到');
  return h('form', {
    class: 'hp-form',
    onsubmit: onlyByButton(submit, async () => {
      const done = sending(submit);
      try {
        await ctx.store.markReceived(plan.id, { slot: c.slot, dir: c.dir }, { date: date.value || todayStr(), photo: photo.read(), message: msg.value.trim() });
        toast(`${c.slot} 已回報收到`);
        notify('received', plan.id, { card: c.id });
        ctx.rerender({ at: cardAt(c.id) });
      } catch (err) { toast(err.message, 'error'); done(); }
    }),
  }, field('收到日期', date), photo.el, field('留言', msg), submit);
}
