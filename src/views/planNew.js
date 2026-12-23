import { h, field, toast, onlyByButton, compressImage, todayStr } from '../ui.js';
import { styleCode, CATEGORY_NOUN, MAX_STYLES } from '../logic/slots.js';
import { categoryPicker } from './category.js';
import { blindPostcard } from './blind.js';
import { requireSetup } from './profile.js';

export async function renderNewPlan(main, ctx) {
  const priv = await requireSetup(ctx, '/new');
  if (!priv) return;

  const title = h('input', { required: true, maxLength: 60, placeholder: '例如：貓貓主題換片' });
  const desc = h('textarea', { rows: 4, maxLength: 2000, placeholder: '想說的話、主題、寫什麼都可以' });
  const accepts = h('textarea', { rows: 2, maxLength: 500, placeholder: '例如：原創片、手繪片、色彩繽紛的片' });
  const rejects = h('textarea', { rows: 2, maxLength: 500, placeholder: '例如：ibon 片、暗黑系、恐怖' });
  const allowRaincoat = h('input', { type: 'checkbox', checked: false });
  const closeDate = h('input', { type: 'date', min: todayStr() });
  const sendBy = h('input', { type: 'date', required: true, min: todayStr(), value: todayStr(7) });
  const visPublic = h('input', { type: 'radio', name: 'visibility', value: 'public', checked: true });
  const visPrivate = h('input', { type: 'radio', name: 'visibility', value: 'private' });
  const kindStyles = h('input', { type: 'radio', name: 'kind', value: 'styles', checked: true, onchange: () => setKind() });
  const kindBlind = h('input', { type: 'radio', name: 'kind', value: 'blind', onchange: () => setKind() });
  const blind = () => kindBlind.checked;
  const category = categoryPicker(() => setKind());
  const noun = () => CATEGORY_NOUN[category.value()];
  const receiveDays = h('input', { type: 'number', required: true, min: 7, max: 90, value: 30 });

  // 款式：每款一張圖＋數量
  const styleList = h('div', { class: 'hp-styles' });
  const styles = [];
  function addStyle() {
    if (styles.length >= MAX_STYLES) return toast(`最多 ${MAX_STYLES} 款`, 'error');
    const s = { dataUrl: null };
    const preview = h('div', { class: 'hp-style__img hp-style__img--empty' }, '尚未選圖');
    const file = h('input', {
      type: 'file', accept: 'image/*',
      onchange: async () => {
        if (!file.files[0]) return;
        try {
          s.dataUrl = await compressImage(file.files[0]);
          preview.replaceChildren(h('img', { src: s.dataUrl, alt: '' }));
          preview.classList.remove('hp-style__img--empty');
        } catch (e) { toast(e.message, 'error'); }
      },
    });
    s.name = h('input', { maxLength: 40, placeholder: '款式名稱（選填，例如：聖誕樹款）', 'aria-label': '款式名稱' });
    s.fileText = h('span', {}, '選明信片圖');
    s.fileBtn = h('label', { class: 'hp-filebtn' }, s.fileText, file);
    s.preview = preview;
    s.blindImg = blindPostcard('hp-style__img');
    s.qty = h('input', { type: 'number', min: 1, max: 99, value: 10, required: true, 'aria-label': '數量' });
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
            styles.splice(styles.indexOf(s), 1);
            s.el.remove();
            relabel();
          },
        }, '刪除這款'),
      ),
    );
    styles.push(s);
    styleList.append(s.el);
    relabel();
    setKind();
  }
  const offerTitle = h('h2', {}, '你提供的明信片');
  const kindStylesText = h('span', {}, '：放明信片圖，片友看圖選款');
  // 盲片交換：不用選圖，畫面上用幻片的預設盲片圖
  const styleHint = h('p', { class: 'hp-muted' });
  function setKind() {
    for (const s of styles) {
      s.preview.hidden = blind();
      s.fileBtn.hidden = blind();
      s.blindImg.hidden = !blind();
      s.fileText.textContent = `選${noun()}圖`;
    }
    offerTitle.textContent = `你提供的${noun()}`;
    kindStylesText.textContent = `：放${noun()}圖，片友看圖選款`;
    styleHint.textContent = blind()
      ? '盲片不用放圖，計畫頁會顯示預設的盲片圖。想分組的話（例如風景、動物）可以加好幾款。'
      : '每一款會自動編號，例如 A1～A10。片友選款式，系統依先後給號碼。';
  }
  function relabel() {
    styles.forEach((s, i) => { s.el.querySelector('.hp-style__code').textContent = `${styleCode(i)} 款`; });
  }
  addStyle();

  const submit = h('button', { type: 'submit', class: 'hp-btn hp-btn--primary hp-btn--block' }, '建立計畫');
  const form = h('form', {
    class: 'hp-form',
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
          accepts: accepts.value.trim(),
          rejects: rejects.value.trim(),
          allowRaincoat: allowRaincoat.checked,
          signupCloseDate: closeDate.value || null,
          sendBy: sendBy.value,
          receiveWithinDays: Number(receiveDays.value),
          kind: blind() ? 'blind' : 'styles',
          category: category.value(),
          visibility: visPrivate.checked ? 'private' : 'public',
          styles: styles.map((s, i) => {
            const code = styleCode(i);
            if (!blind()) images[code] = s.dataUrl;
            return { code, name: s.name.value.trim(), quantity: Number(s.qty.value) };
          }),
        };
        const id = await ctx.store.createPlan(plan, images);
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
      h('fieldset', {},
        h('legend', {}, '交換方式'),
        h('label', { class: 'hp-check' }, kindStyles, h('span', {}, h('strong', {}, '指定款式'), kindStylesText)),
        h('label', { class: 'hp-check' }, kindBlind, h('span', {}, h('strong', {}, '盲片交換'), '：不放圖，收到才知道是哪一張'))),
      styleHint,
      styleList,
      h('button', { type: 'button', class: 'hp-btn', onclick: addStyle }, '＋ 再加一款'),
    ),
    h('section', { class: 'hp-card' },
      h('h2', {}, '時間'),
      field('寄出期限', sendBy, '雙方都要在這天前寄出。'),
    ),
    // 選填的設定先收起來，第一次開團只要填上面幾項
    h('details', { class: 'hp-card hp-more-settings' },
      h('summary', {}, h('strong', {}, '更多設定（選填）'),
        h('span', { class: 'hp-muted' }, '想收／婉拒的片、穿雨衣、報名截止日、回報天數')),
      h('div', { class: 'hp-form' },
        field('想收到的片', accepts),
        field('婉拒的片', rejects),
        h('label', { class: 'hp-check' }, allowRaincoat, '片友可以要求「穿雨衣」'),
        field('報名截止日', closeDate, '不填就是「額滿為止」。'),
        field('收到片後，幾天內要上來按「收到了」', receiveDays, '一般慣例是 30 天。'),
      ),
    ),
    submit,
  );

  // 收起來的欄位填錯時（例如回報天數超過範圍），先打開「更多設定」，瀏覽器才看得到那一格
  form.addEventListener('invalid', (e) => { e.target.closest('details')?.setAttribute('open', ''); }, true);
  main.append(h('span', { class: 'hp-eyebrow' }, '· New swap ·'), h('h1', {}, '開新計畫'), form);
}
