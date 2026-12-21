// 站長頁：發公告給所有使用者、看意見回饋。只有站長（Firestore 的 admins/{uid}）進得來。
import { h, field, toast, askConfirm } from '../ui.js';
import { NEWS_TITLE_MAX, NEWS_BODY_MAX } from '../logic/admin.js';

const when = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** 回饋是從哪一頁送的：換成看得懂的名字 */
const PAGES = { '/': '首頁', '/me': '個人資料', '/notices': '通知', '/new': '開新計畫', '/explore': '公開計畫', '/mine': '我的計畫' };
const pageName = (path) => PAGES[path] || (/^\/p\/[\w-]+\/album$/.test(path) ? '收片相簿' : /^\/p\/[\w-]+$/.test(path) ? '計畫頁' : path);

export async function renderAdmin(main, ctx) {
  main.append(h('span', { class: 'hp-eyebrow' }, '· Admin ·'), h('h1', {}, '站長頁'));
  if (!ctx.isAdmin) {
    main.append(h('p', { class: 'hp-card hp-empty' }, '這一頁只有站長能看。'));
    return;
  }
  const [feedback, news] = await Promise.all([ctx.store.listFeedback(), ctx.store.listAnnouncements()]);
  const people = await ctx.store.getProfiles(feedback.map((f) => f.uid));
  main.append(newsForm(ctx), feedbackSection(ctx, feedback, people), newsHistory(news));
}

/** 發公告：每個人的「通知」頁都會出現，有開推播的人手機也會跳出來 */
function newsForm(ctx) {
  const title = h('input', { type: 'text', maxlength: NEWS_TITLE_MAX, required: true, placeholder: '例如：新功能上線' });
  const body = h('textarea', { rows: 4, maxlength: NEWS_BODY_MAX, required: true });
  const btn = h('button', { class: 'hp-btn hp-btn--primary', type: 'submit' }, '發送給所有人');
  return h('form', {
    class: 'hp-card hp-form',
    onsubmit: async (e) => {
      e.preventDefault();
      if (!(await askConfirm(`要把「${title.value.trim()}」發給所有使用者嗎？發出後不能收回。`, '發送'))) return;
      btn.disabled = true;
      try {
        const r = await ctx.store.broadcast({ title: title.value, body: body.value });
        toast(`已發給 ${r.users} 位使用者${r.failed ? `（${r.failed} 位沒送成功）` : ''}`);
        ctx.rerender();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
      }
    },
  },
    h('h2', {}, '發通知給所有人'),
    h('p', { class: 'hp-muted' }, '會出現在每個人的「通知」頁；有開推播的人，手機或電腦也會直接跳出來。'),
    field('標題', title, `最多 ${NEWS_TITLE_MAX} 個字，通知會顯示成「站長公告：標題」`),
    field('內容', body, `最多 ${NEWS_BODY_MAX} 個字`),
    btn,
  );
}

function feedbackSection(ctx, list, people) {
  const open = list.filter((f) => !f.done).length;
  const items = list.map((f) => {
    const toggle = h('button', { class: 'hp-btn hp-btn--small', type: 'button' }, f.done ? '改回未處理' : '標記處理好');
    toggle.addEventListener('click', async () => {
      toggle.disabled = true;
      try { await ctx.store.setFeedbackDone(f.id, !f.done); ctx.rerender(); } catch (err) { toast(err.message, 'error'); toggle.disabled = false; }
    });
    return h('li', { class: `hp-feedback${f.done ? ' hp-feedback--done' : ''}` },
      h('div', { class: 'hp-feedback__meta' },
        h('strong', {}, people[f.uid]?.handle || '（還沒設定 ID）'),
        h('span', { class: 'hp-muted' }, when(f.at), f.page ? ' · 從 ' : '', f.page ? h('a', { href: `#${f.page}` }, pageName(f.page)) : null),
      ),
      h('p', { class: 'hp-pre hp-feedback__text' }, f.text),
      h('div', { class: 'hp-row' }, f.done ? h('span', { class: 'hp-tag' }, '處理好了') : null, toggle),
    );
  });
  return h('section', { class: 'hp-card' },
    h('h2', {}, '意見回饋'),
    list.length
      ? [h('p', { class: 'hp-muted' }, `共 ${list.length} 則，${open} 則還沒處理。`), h('ul', { class: 'hp-feedback-list' }, items)]
      : h('p', { class: 'hp-empty' }, '還沒有人送意見回饋。'),
  );
}

function newsHistory(list) {
  return h('section', { class: 'hp-card' },
    h('h2', {}, '發過的公告'),
    list.length
      ? h('ul', { class: 'hp-feedback-list' }, list.map((n) => h('li', { class: 'hp-feedback' },
        h('div', { class: 'hp-feedback__meta' }, h('strong', {}, n.title), h('span', { class: 'hp-muted' }, `${when(n.at)} · 發給 ${n.users} 人`)),
        h('p', { class: 'hp-pre hp-feedback__text' }, n.body),
      )))
      : h('p', { class: 'hp-empty' }, '還沒發過公告。'),
  );
}
