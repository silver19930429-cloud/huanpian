import { h, field, toast, onlyByButton, compressImage, todayStr, fmtDate, askConfirm } from '../ui.js';
import { styleCode, planKind, CATEGORY_NOUN, MAX_STYLES } from '../logic/slots.js';
import { categoryPicker } from './category.js';
import { blindPostcard } from './blind.js';
import { kindPicker, writeFields } from './kind.js';
import { requireSetup } from './profile.js';

export async function renderNewPlan(main, ctx) {
  const priv = await requireSetup(ctx, '/new');
  if (!priv) return;

  main.append(h('span', { class: 'hp-eyebrow' }, '· New swap ·'), h('h1', {}, '開新計畫'));
  const uid = ctx.user.uid;
  const draft = ctx.store.getDraft(uid);
  if (!draft) return renderForm(main, ctx, uid, null);

  // 有沒送出的草稿：先問要接著寫還是重新開始
  const at = new Date(draft.savedAt);
  const time = `${at.getMonth() + 1}/${at.getDate()} ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  const card = h('section', { class: 'hp-card' },
    h('h2', {}, '你有一份還沒送出的草稿'),
    h('p', { class: 'hp-pre' }, draft.title.trim() || '（還沒取名）'),
    h('p', { class: 'hp-muted' }, `上次存在這台裝置：${time}`),
    h('div', { class: 'hp-row' },
      h('button', {
        type: 'button', class: 'hp-btn hp-btn--primary',
        onclick: async (e) => {
          e.currentTarget.disabled = true;
          const images = await Promise.all(draft.styles.map((s) => ctx.store.getDraftImage(uid, s.key)));
          card.remove();
          renderForm(main, ctx, uid, { ...draft, styles: draft.styles.map((s, i) => ({ ...s, dataUrl: images[i] })) });
        },
      }, '繼續填寫'),
      h('button', {
        type: 'button', class: 'hp-btn',
        onclick: async () => {
          if (!await askConfirm('重新開始會刪掉這份草稿，不能復原。', '刪掉，重新開始')) return;
          await ctx.store.clearDraft(uid);
          card.remove();
          renderForm(main, ctx, uid, null);
        },
      }, '重新開始')));
  main.append(card);
}

/** draft：要接著寫的草稿（圖片已讀好），沒有就是空白表單 */
function renderForm(main, ctx, uid, draft) {
  const title = h('input', { required: true, maxLength: 60, placeholder: '例如：貓貓主題換片' });
  const desc = h('textarea', { rows: 4, maxLength: 2000, placeholder: '想說的話、主題、寫什麼都可以' });
  const accepts = h('textarea', { rows: 2, maxLength: 500, placeholder: '例如：原創片、手繪片、色彩繽紛的片' });
  const rejects = h('textarea', { rows: 2, maxLength: 500, placeholder: '例如：ibon 片、暗黑系、恐怖' });
  const allowRaincoat = h('input', { type: 'checkbox', checked: false });
  const closeDate = h('input', { type: 'date', min: todayStr() });
  const sendBy = h('input', { type: 'date', required: true, min: todayStr(), value: todayStr(7) });
  const visPublic = h('input', { type: 'radio', name: 'visibility', value: 'public', checked: true });
  const visPrivate = h('input', { type: 'radio', name: 'visibility', value: 'private' });
  const kind = kindPicker(() => setKind());
  const blind = () => kind.value() === 'blind';
  const gift = () => kind.value() === 'gift';
  const write = writeFields();
  const sameNote = h('p', { class: 'hp-note' }, '片友手上要有同一款才能換，報名時會請他們勾選確認。');
  const giftNote = h('p', { class: 'hp-note' }, '片友不用回寄，收到後按「收到了」就完成。你的地址不會給片友看。');
  const acceptsField = field('想收到的片', accepts);
  const rejectsField = field('婉拒的片', rejects);
  const moreHint = h('span', { class: 'hp-muted' });
  const sendByField = field('寄出期限', sendBy, '雙方都要在這天前寄出。');
  const category = categoryPicker(() => setKind(), draft?.category);
  const noun = () => CATEGORY_NOUN[category.value()];
  const receiveDays = h('input', { type: 'number', required: true, min: 7, max: 90, value: 30 });

  // 款式：每款一張圖＋數量
  const styleList = h('div', { class: 'hp-styles' });
  const styles = [];
  function addStyle(saved = null) {
    if (styles.length >= MAX_STYLES) return toast(`最多 ${MAX_STYLES} 款`, 'error');
    const s = { key: saved?.key || Math.random().toString(36).slice(2, 10), dataUrl: null };
    const preview = h('div', { class: 'hp-style__img hp-style__img--empty' }, '尚未選圖');
    const showImage = (dataUrl) => {
      s.dataUrl = dataUrl;
      preview.replaceChildren(h('img', { src: dataUrl, alt: '' }));
      preview.classList.remove('hp-style__img--empty');
    };
    const file = h('input', {
      type: 'file', accept: 'image/*',
      onchange: async () => {
        if (!file.files[0]) return;
        try {
          showImage(await compressImage(file.files[0]));
        } catch (e) { return toast(e.message, 'error'); }
        saveImage(s);
      },
    });
    s.name = h('input', { maxLength: 40, placeholder: '款式名稱（選填，例如：聖誕樹款）', 'aria-label': '款式名稱' });
    s.fileText = h('span', {}, '選明信片圖');
    s.fileBtn = h('label', { class: 'hp-filebtn' }, s.fileText, file);
    s.preview = preview;
    s.blindImg = blindPostcard('hp-style__img');
    s.qty = h('input', { type: 'number', min: 1, max: 99, value: 1, required: true, 'aria-label': '數量' });
    s.el = h('div', { class: 'hp-style' },
      h('div', { class: 'hp-style__code' }),
      preview,
      s.blindImg,
      h('div', { class: 'hp-style__fields' },
        s.fileBtn,
        s.name,
        h('label', { class: 'hp-inline' }, '數量', s.qty, '張'),
        h('button', {
          type: 'button', class: 'hp-linkbtn hp-linkbtn--danger',
          onclick: () => {
            if (styles.length === 1) return toast('至少要一款', 'error');
            const at = styles.indexOf(s);
            const code = styleCode(at);
            styles.splice(at, 1);
            s.el.remove();
            relabel();
            ctx.store.deleteDraftImage(uid, s.key).catch(() => {});
            autosave();
            toast(`已刪除 ${code} 款`, 'info', { label: '復原', run: () => restore(s, at) });
          },
        }, '刪除這款'),
      ),
    );
    if (saved) {
      s.name.value = saved.name;
      s.qty.value = saved.qty;
      if (saved.dataUrl) showImage(saved.dataUrl);
    }
    styles.push(s);
    styleList.append(s.el);
    relabel();
    setKind();
  }
  /** 復原剛刪掉的款式：放回原本的位置，圖片也存回草稿 */
  function restore(s, at) {
    if (sent || !styleList.isConnected || styles.includes(s)) return;
    if (styles.length >= MAX_STYLES) return toast(`最多 ${MAX_STYLES} 款`, 'error');
    styleList.insertBefore(s.el, styles[at]?.el || null);
    styles.splice(at, 0, s);
    relabel();
    setKind();
    if (s.dataUrl) saveImage(s); else autosave();
  }
  const offerTitle = h('h2', {}, '你提供的明信片');
  // 盲片交換：不用選圖，畫面上用幻片的預設盲片圖
  const styleHint = h('p', { class: 'hp-muted' });
  function setKind() {
    kind.setCategory(category.value());
    write.show(kind.value() === 'write');
    sameNote.hidden = kind.value() !== 'same';
    giftNote.hidden = !gift();
    acceptsField.hidden = gift(); // 贈片不會收到片，不用問
    rejectsField.hidden = gift();
    moreHint.textContent = `${gift() ? '' : '想收／婉拒的片、'}穿雨衣、報名截止日、回報天數`;
    sendByField.querySelector('.hp-field__hint').textContent = kind.value() === 'write'
      ? '你要在這天前寄出空白片，片友的寄回期限另外算。' : gift() ? '你要在這天前寄出。' : '雙方都要在這天前寄出。';
    for (const s of styles) {
      s.preview.hidden = blind();
      s.fileBtn.hidden = blind();
      s.blindImg.hidden = !blind();
      s.fileText.textContent = `選${noun()}圖`;
    }
    offerTitle.textContent = `你提供的${noun()}`;
    styleHint.textContent = blind()
      ? '盲片不用放圖，計畫頁會顯示預設的盲片圖。想分組的話（例如風景、動物）可以加好幾款。'
      : '每一款會自動編號，例如 A1～A10。片友選款式，系統依先後給號碼。';
  }
  function relabel() {
    styles.forEach((s, i) => { s.el.querySelector('.hp-style__code').textContent = `${styleCode(i)} 款`; });
  }

  // 自動儲存：每次改動就存到這台裝置
  const fields = { title, desc, accepts, rejects, closeDate, sendBy, receiveDays, prompt: write.prompt, backDays: write.days };
  const snapshot = () => ({
    ...Object.fromEntries(Object.entries(fields).map(([k, el]) => [k, el.value])),
    allowRaincoat: allowRaincoat.checked,
    kind: kind.value(),
    category: category.value(),
    visibility: visPrivate.checked ? 'private' : 'public',
    styles: styles.map((s) => ({ key: s.key, name: s.name.value, qty: s.qty.value })),
  });
  const saveStatus = h('p', { class: 'hp-muted hp-draft-status', role: 'status' }, draft ? '草稿已儲存' : '');
  let sent = false; // 送出後就不再存，免得草稿又跑回來
  let imageFailed = false;
  function autosave() {
    if (sent) return;
    try {
      ctx.store.saveDraft(uid, snapshot());
      saveStatus.textContent = imageFailed ? '文字已儲存，但圖片存不進這台裝置，離開後要重選' : '草稿已儲存';
    } catch {
      saveStatus.textContent = '這個瀏覽器不能存草稿，請一次填完再送出';
    }
  }
  async function saveImage(s) {
    if (sent || !styles.includes(s)) return; // 壓縮圖片時，這款已經被刪掉或計畫已送出
    try {
      await ctx.store.saveDraftImage(uid, s.key, s.dataUrl);
      imageFailed = false;
    } catch { imageFailed = true; }
    autosave();
  }

  let dateNote = null;
  if (draft) {
    for (const [k, el] of Object.entries(fields)) if (k in draft) el.value = draft[k]; // 舊草稿沒有後來加的欄位
    allowRaincoat.checked = draft.allowRaincoat;
    kind.set(planKind(draft));
    (draft.visibility === 'private' ? visPrivate : visPublic).checked = true;
    draft.styles.forEach((s) => addStyle(s));
    // 草稿放太久、日期已經過了：換成新的，並說一聲
    const changed = [];
    if (sendBy.value && sendBy.value < todayStr()) { sendBy.value = todayStr(7); changed.push(`寄出期限改成 ${fmtDate(sendBy.value)}`); }
    if (closeDate.value && closeDate.value < todayStr()) { closeDate.value = ''; changed.push('報名截止日已清空'); }
    if (changed.length) dateNote = h('p', { class: 'hp-note' }, `草稿裡的日期已經過了：${changed.join('，')}。`);
  } else addStyle();

  const submit = h('button', { type: 'submit', class: 'hp-btn hp-btn--primary hp-btn--block' }, '送出計畫');
  const form = h('form', {
    class: 'hp-form',
    oninput: autosave,
    onsubmit: onlyByButton(submit, async () => {
      if (!blind() && styles.some((s) => !s.dataUrl)) return toast(`每一款都要放一張${noun()}圖`, 'error');
      if (closeDate.value && closeDate.value > sendBy.value) return toast('報名截止日要在寄出期限之前', 'error');
      const label = submit.textContent;
      submit.disabled = true;
      submit.textContent = '建立中…';
      const slow = setTimeout(() => { submit.textContent = '網路比較慢，還在試…'; }, 5000);
      try {
        const images = {};
        const plan = {
          title: title.value.trim(),
          description: desc.value.trim(),
          accepts: gift() ? '' : accepts.value.trim(),
          rejects: gift() ? '' : rejects.value.trim(),
          allowRaincoat: allowRaincoat.checked,
          signupCloseDate: closeDate.value || null,
          sendBy: sendBy.value,
          receiveWithinDays: Number(receiveDays.value),
          kind: kind.value(),
          ...(kind.value() === 'write' ? { prompt: write.prompt.value.trim(), backDays: Number(write.days.value) } : {}),
          category: category.value(),
          visibility: visPrivate.checked ? 'private' : 'public',
          styles: styles.map((s, i) => {
            const code = styleCode(i);
            if (!blind()) images[code] = s.dataUrl;
            return { code, name: s.name.value.trim(), quantity: Number(s.qty.value) };
          }),
        };
        const id = await ctx.store.createPlan(plan, images);
        sent = true;
        await ctx.store.clearDraft(uid);
        toast('計畫建立好了！');
        if (form.isConnected) ctx.go(`/p/${id}`); // 等的時候已經去看別頁，就不要硬拉走
      } catch (err) {
        toast(err.message, 'error');
        submit.disabled = false;
        submit.textContent = label;
      } finally { clearTimeout(slow); }
    }),
  },
    h('section', { class: 'hp-card' },
      h('h2', {}, '基本資料'),
      category.el,
      field('計畫名稱', title),
      field('說明', desc),
      h('fieldset', {},
        h('legend', {}, '誰可以報名'),
        h('label', { class: 'hp-check' }, visPublic, h('span', {}, h('strong', {}, '公開'), '：列在「公開計畫」頁，大家都能找到、報名')),
        h('label', { class: 'hp-check' }, visPrivate, h('span', {}, h('strong', {}, '私人'), '：不會被列出，只有拿到你分享的連結的人能報名')),
        h('p', { class: 'hp-muted' }, '之後在計畫頁也可以改。')),
    ),
    h('section', { class: 'hp-card' },
      offerTitle,
      kind.el,
      write.el,
      sameNote,
      giftNote,
      styleHint,
      styleList,
      h('button', { type: 'button', class: 'hp-btn', onclick: () => { addStyle(); autosave(); } }, '＋ 再加一款'),
    ),
    h('section', { class: 'hp-card' },
      h('h2', {}, '時間'),
      sendByField,
    ),
    // 選填的設定先收起來，第一次開團只要填上面幾項
    h('details', { class: 'hp-card hp-more-settings' },
      h('summary', {}, h('strong', {}, '更多設定（選填）'),
        moreHint),
      h('div', { class: 'hp-form' },
        acceptsField,
        rejectsField,
        h('label', { class: 'hp-check' }, allowRaincoat, '片友可以要求「穿雨衣」'),
        field('報名截止日', closeDate, '不填就是「額滿為止」。'),
        field('收到片後，幾天內要上來按「收到了」', receiveDays, '一般慣例是 30 天。'),
      ),
    ),
    h('div', {}, submit, saveStatus),
  );

  // 收起來的欄位填錯時（例如回報天數超過範圍），先打開「更多設定」，瀏覽器才看得到那一格
  form.addEventListener('invalid', (e) => { e.target.closest('details')?.setAttribute('open', ''); }, true);
  main.append(
    h('p', { class: 'hp-muted' }, '邊填邊自動存在這台裝置，送出前別人看不到。'),
    ...(dateNote ? [dateNote] : []),
    form);
}
