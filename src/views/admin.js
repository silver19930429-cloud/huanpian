// 站長頁：寫更新紀錄、發公告給所有使用者、看意見回饋。只有站長（Firestore 的 admins/{uid}）進得來。
import { ANON_HANDLE } from '../logic/slots.js';
import { h, field, toast, onlyByButton, askConfirm, todayStr } from '../ui.js';
import { NEWS_TITLE_MAX, NEWS_BODY_MAX, GUEST_NAME } from '../logic/admin.js';
import { mergeChangelog, checkChangelog, changelogNews, CHANGELOG_TITLE_MAX, CHANGELOG_ITEMS_MAX } from '../logic/changelog.js';
import { changelogCard } from './changelog.js';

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
  const [feedback, news, saved] = await Promise.all([ctx.store.listFeedback(), ctx.store.listAnnouncements(), ctx.store.listChangelog()]);
  const people = await ctx.store.getProfiles(feedback.map((f) => f.uid).filter(Boolean));
  main.append(changelogSection(ctx, mergeChangelog(saved)), newsForm(ctx), feedbackSection(ctx, feedback, people), newsHistory(ctx, news));
}

/** 更新紀錄：寫一筆就出現在頁尾的「更新紀錄」頁；可以順便發通知給所有人 */
function changelogSection(ctx, list) {
  let editing = null; // 正在修改的那筆
  const date = h('input', { type: 'date', required: true, value: todayStr() });
  const title = h('input', { type: 'text', maxlength: CHANGELOG_TITLE_MAX, required: true, placeholder: '例如：幻片小更新｜首頁變熱鬧了' });
  const text = h('textarea', { rows: 6, required: true, placeholder: '一行寫一點，例如：\n登入後首頁直接看到公開計畫。\n其他小修正：iPhone 日期格子不會長歪了。' });
  const alsoNotify = h('input', { type: 'checkbox' });
  const notifyRow = h('label', { class: 'hp-check' }, alsoNotify, h('span', {}, '同時發通知給所有人（標題和內容一起寄到每個人的「通知」）'));
  const btn = h('button', { class: 'hp-btn hp-btn--primary', type: 'submit' }, '發佈更新紀錄');
  const cancel = h('button', { class: 'hp-btn', type: 'button', hidden: true }, '取消修改');
  const heading = h('h2', {}, '寫更新紀錄');

  const edit = (v) => {
    editing = v;
    date.value = v.date; title.value = v.title; text.value = v.items.join('\n');
    alsoNotify.checked = false; notifyRow.hidden = true;
    heading.textContent = '修改更新紀錄'; btn.textContent = '儲存修改'; cancel.hidden = false;
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  cancel.addEventListener('click', () => ctx.rerender());

  const form = h('form', {
    class: 'hp-form',
    onsubmit: onlyByButton(btn, async () => {
      let data;
      try { data = checkChangelog({ date: date.value, title: title.value, text: text.value }); } catch (err) { return toast(err.message, 'error'); }
      const notify = alsoNotify.checked && !editing;
      if (notify && !(await askConfirm(`要發佈「${data.title}」，並且發通知給所有使用者嗎？通知發出後不能收回。`, '發佈並通知'))) return;
      btn.disabled = true;
      try {
        await ctx.store.saveChangelog({ date: date.value, title: title.value, text: text.value }, editing?.id);
        let msg = editing ? '已經改好了' : '已經發佈到更新紀錄';
        if (notify) {
          const r = await ctx.store.broadcast(changelogNews(data)).catch((err) => ({ error: err.message }));
          msg += r.error ? `，但通知沒發出去：${r.error}` : `，也發通知給 ${r.users} 位使用者`;
        }
        toast(msg);
        ctx.rerender();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
      }
    }),
  },
    heading,
    h('p', { class: 'hp-muted' }, '發佈後會出現在每頁最下面的「更新紀錄」，大家都看得到。'),
    field('日期', date),
    field('標題', title, `最多 ${CHANGELOG_TITLE_MAX} 個字`),
    field('內容', text, `一行一點，最多 ${CHANGELOG_ITEMS_MAX} 點`),
    notifyRow,
    h('div', { class: 'hp-row' }, btn, cancel),
  );

  const items = list.map((v) => {
    const editBtn = h('button', { class: 'hp-btn hp-btn--small', type: 'button', onclick: () => edit(v) }, '修改');
    const delBtn = h('button', { class: 'hp-btn hp-btn--small', type: 'button' }, '刪除');
    delBtn.addEventListener('click', async () => {
      if (!(await askConfirm(`要刪除「${v.title}」這筆更新紀錄嗎？`, '刪除'))) return;
      delBtn.disabled = true;
      try { await ctx.store.deleteChangelog(v.id); toast('已經刪除'); ctx.rerender(); } catch (err) { toast(err.message, 'error'); delBtn.disabled = false; }
    });
    return changelogCard(v, h('div', { class: 'hp-row' }, editBtn, delBtn));
  });

  return h('section', { class: 'hp-card hp-changelog-admin' },
    form,
    h('h3', {}, '已經發佈的'),
    list.length ? h('ol', { class: 'hp-changelog' }, items) : h('p', { class: 'hp-empty' }, '還沒有更新紀錄。'),
  );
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
        h('strong', {}, f.uid ? people[f.uid]?.handle || '（還沒設定 ID）' : f.left ? ANON_HANDLE : GUEST_NAME),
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

/** 發過的公告：可以修改文字，每個人通知頁裡的那一則也會一起改（不會再跳一次通知） */
function newsHistory(ctx, list) {
  const item = (n) => {
    const li = h('li', { class: 'hp-feedback' });
    const show = () => {
      const editBtn = h('button', { class: 'hp-btn hp-btn--small', type: 'button', onclick: () => li.replaceChildren(editForm()) }, '修改');
      li.replaceChildren(
        h('div', { class: 'hp-feedback__meta' }, h('strong', {}, n.title),
          h('span', { class: 'hp-muted' }, `${when(n.at)} · 發給 ${n.users} 人${n.editedAt ? ' · 改過' : ''}`)),
        h('p', { class: 'hp-pre hp-feedback__text' }, n.body),
        h('div', { class: 'hp-row' }, editBtn),
      );
    };
    const editForm = () => {
      const title = h('input', { type: 'text', maxlength: NEWS_TITLE_MAX, required: true, value: n.title });
      const body = h('textarea', { rows: 4, maxlength: NEWS_BODY_MAX, required: true });
      body.value = n.body;
      const save = h('button', { class: 'hp-btn hp-btn--primary hp-btn--small', type: 'submit' }, '儲存修改');
      return h('form', {
        class: 'hp-form',
        onsubmit: async (e) => {
          e.preventDefault();
          save.disabled = true;
          try {
            const r = await ctx.store.editBroadcast(n.id, { title: title.value, body: body.value });
            toast(`已經改好了，${r.updated} 則通知一起更新`);
            ctx.rerender();
          } catch (err) { toast(err.message, 'error'); save.disabled = false; }
        },
      },
        field('標題', title),
        field('內容', body, '改好後，大家通知頁裡的這則也會跟著改，不會再跳一次通知。'),
        h('div', { class: 'hp-row' }, save, h('button', { class: 'hp-btn hp-btn--small', type: 'button', onclick: show }, '取消')),
      );
    };
    show();
    return li;
  };
  return h('section', { class: 'hp-card' },
    h('h2', {}, '發過的公告'),
    list.length
      ? h('ul', { class: 'hp-feedback-list' }, list.map(item))
      : h('p', { class: 'hp-empty' }, '還沒發過公告。'),
  );
}
