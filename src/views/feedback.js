// 意見回饋：寫給站長，不用登入也能送。只送文字和是從哪一頁來的，不會附上 email 或地址。
import { h, field, toast } from '../ui.js';
import { FEEDBACK_MAX } from '../logic/admin.js';
import { notify } from '../notify.js';

export function renderFeedback(main, ctx, params) {
  const from = params.get('from') || '';
  const guest = !ctx.user?.emailVerified; // 還沒驗證 email 的人也當訪客
  main.append(h('span', { class: 'hp-eyebrow' }, '· Feedback ·'), h('h1', {}, '意見回饋'));

  const text = h('textarea', { rows: 6, maxlength: FEEDBACK_MAX, required: true, placeholder: '例如：報名的時候找不到…、希望可以…' });
  const count = h('span', {}, `0 / ${FEEDBACK_MAX}`);
  text.addEventListener('input', () => { count.textContent = `${text.value.length} / ${FEEDBACK_MAX}`; });
  const btn = h('button', { class: 'hp-btn hp-btn--primary', type: 'submit' }, '送出');

  const form = h('form', {
    class: 'hp-card hp-form',
    onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true;
      try {
        const id = await ctx.store.sendFeedback(text.value, from);
        if (id) notify('feedback', null, { feedback: id }); // 通知站長，送不出去也沒關係（訪客的由伺服器通知）
        form.replaceWith(h('div', { class: 'hp-card hp-feedback-done' },
          h('h2', {}, '謝謝你！'),
          h('p', {}, guest ? '已經送給站長了。' : '已經送給站長了。之後有新消息，會出現在上方的「通知」。'),
          h('a', { href: from ? `#${from}` : '#/', class: 'hp-btn' }, '回到剛剛的頁面'),
        ));
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
      }
    },
  },
    h('p', { class: 'hp-muted' }, guest
      ? '哪裡不好用、遇到錯誤、希望多什麼功能，都可以寫。不用登入，想收到回覆就順便留個聯絡方式。'
      : '哪裡不好用、遇到錯誤、希望多什麼功能，都可以寫。會直接送給站長，你的 email 和地址不會一起送出。'),
    field('你的意見', text),
    h('p', { class: 'hp-field__hint hp-feedback-count' }, count),
    btn,
  );
  main.append(form);
}
