/* Report or block another player: one dialog for the rooms and for public profiles, the list of the people you blocked,
 * and the operator's list of reports. app/player_safety.py decides what is allowed and what is kept; the other person is
 * never told. The dialog stands outside <main>, because a room is drawn again every few seconds. */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CCSafety = api;
  if (typeof document !== 'undefined' && typeof render === 'function') api.install();
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // The codes are stored. A profile shows no more of a person than a name, so it offers only the first three.
  const REASONS = {
    name:'Tên không phù hợp hoặc xúc phạm', contact:'Tên có cách liên lạc hoặc rủ gặp riêng', impersonation:'Giả làm người khác',
    harass:'Làm phiền hoặc quấy rối', cheat:'Nghi dùng máy tính cờ', stall:'Cố tình kéo dài hoặc phá ván'
  };
  const NAMED = Object.keys(REASONS).slice(0, 3), STATUS = {new:'Mới', resolved:'Đã xử lý', declined:'Không có vấn đề'};
  const day = iso => root.CCPublic.dayText(iso);

  /** The button next to a name. blocked: the people in this room whom the reader has blocked. */
  function entry({id, displayName}, blocked = [], place = 'room') {
    return `${blocked.includes(id) ? '<span class="pill">Đã chặn</span>' : ''}<button type="button" class="quiet" data-safety="open" data-value="${html(id)}" data-who="${html(displayName)}" data-place="${place}">Báo cáo hoặc chặn</button>`;
  }
  function dialogHTML(name, place) {
    const reasons = place === 'profile' ? NAMED : Object.keys(REASONS);
    return `<form data-safety-form novalidate><h2 id="safety-title">Báo cáo hoặc chặn</h2><p><b data-no-translate>${html(name)}</b></p>`
      + `<fieldset class="report-reasons"><legend>Vì sao bạn báo cáo?</legend>${reasons.map(code => `<label class="check-line"><input type="radio" name="reason" value="${code}"><span>${REASONS[code]}</span></label>`).join('')}</fieldset>`
      + '<p class="advice">Nếu ai hỏi thông tin riêng hoặc rủ bạn gặp mặt, hãy kể cho cha mẹ hoặc người lớn bạn tin.</p>'
      + '<p class="subtle">Báo cáo gửi tới người vận hành. Người này không biết ai đã báo cáo.</p>'
      + '<label class="check-line"><input type="checkbox" name="block"><span>Chặn luôn người này</span></label>'
      + '<p class="subtle">Khi đã chặn, hai bên không bị ghép với nhau và không vào được phòng của nhau. Ván đang chơi vẫn tiếp tục.</p>'
      + '<p class="form-error" role="alert"></p><div class="button-row"><button class="primary">Gửi báo cáo</button><button class="secondary" value="block">Chỉ chặn</button><button type="button" class="quiet" data-safety="close">Đóng</button></div></form>';
  }
  function listHTML(list) {
    if (!list?.length) return '';
    return `<section class="panel separation" id="blocked-people"><h2>Người bạn đã chặn</h2><ul class="plain-list">${list.map(item => `<li class="person-line"><b data-no-translate>${html(item.name)}</b><span class="subtle">${item.guest ? 'Khách · tự hết sau 24 giờ' : `<span>Chặn ngày</span> ${day(item.createdAt)}`}</span><button type="button" class="quiet" data-safety="unblock" data-value="${html(item.id)}">Bỏ chặn</button></li>`).join('')}</ul>`
      + '<p class="subtle">Hai bên không bị ghép với nhau và không vào được phòng của nhau. Hồ sơ công khai của bạn thì ai có link vẫn xem được.</p></section>';
  }
  /** Under a public profile: nothing on one's own, a way to sign in for a visitor. */
  function profileLine(profile, user) {
    if (user?.publicId === profile.publicId) return '';
    return `<p class="person-line">${user ? entry({id:profile.publicId, displayName:profile.displayName}, [], 'profile') : '<a class="quiet" href="#account">Đăng nhập để báo cáo hoặc chặn</a>'}</p>`;
  }

  // ---- For the operator ----
  // What a person was reported for, the most frequent reason first.
  const tally = person => { const count = new Map(); for (const {reason} of person.reports) count.set(reason, (count.get(reason) || 0) + 1); return [...count].sort((a, b) => b[1] - a[1]); };
  /** Words to start from when a profile is hidden: its owner reads them. */
  const hideReason = person => REASONS[tally(person || {reports:[]}).find(([reason]) => NAMED.includes(reason))?.[0]] || '';
  /** Everybody who was reported, what for, and what can be done about it. */
  function reportsHTML(data) {
    const people = data?.people || [], open = people.filter(person => person.new), closed = people.filter(person => !person.new);
    const act = (text, action, person, look = 'quiet') => `<button type="button" class="${look}" data-action="${action}" data-value="${html(person.id)}">${text}</button>`;
    const by = ({by}) => by.username ? '@' + by.username : by.name;
    const card = person => {
      const marks = [person.kind === 'guest' && 'Khách', person.profileHidden && 'Hồ sơ đang ẩn', person.locked && 'Tạm khóa'].filter(Boolean);
      return `<article class="explanation-section"><p class="person-line"><b data-no-translate>${html(person.name)}</b>${person.username ? `<span class="subtle" data-no-translate>@${html(person.username)}</span>` : ''}${marks.map(mark => `<span class="pill">${mark}</span>`).join('')}</p>`
        + `<p>${person.new} báo cáo mới · ${person.reporters} người đã báo trong 90 ngày</p><p>${tally(person).map(([reason, times]) => `<span>${REASONS[reason] || html(reason)}</span>${times > 1 ? ' ×&nbsp;' + times : ''}`).join(' · ')}</p>`
        + `<details><summary>Từng báo cáo</summary><ul>${person.reports.map(report => `<li>${day(report.createdAt)} · <span>${report.place === 'room' ? 'trong phòng' : 'trên hồ sơ'}</span> · <span>${REASONS[report.reason] || html(report.reason)}</span> · <span>${STATUS[report.status] || ''}</span><br><small><span>Tên lúc đó:</span> <span data-no-translate>${html(report.shownName)}</span> · <span>Người báo:</span> <span data-no-translate>${html(by(report))}</span></small></li>`).join('')}</ul></details>`
        + `<div class="button-row">${person.role === 'user' ? act(person.profileHidden ? 'Hiện lại hồ sơ' : 'Ẩn hồ sơ', 'admin-profile', person, 'secondary') + act(person.locked ? 'Mở khóa' : 'Khóa có hạn', 'admin-lock', person, 'secondary') : ''}${person.new ? act('Đã xử lý', 'admin-reports-resolved', person) + act('Không có vấn đề', 'admin-reports-declined', person) : ''}</div></article>`;
    };
    return `<section class="panel separation" id="player-reports"><h2>Báo cáo người chơi</h2>${people.length ? '<p class="subtle">Báo cáo là ý kiến của người báo, chưa được kiểm chứng. Ẩn hồ sơ là đóng hồ sơ công khai và đổi tên trong phòng mới thành "Người chơi"; tài khoản vẫn dùng được.</p>' : ''}${open.map(card).join('') || '<p>Không có báo cáo mới.</p>'}${closed.length ? `<details><summary>Người đã xem xét</summary>${closed.map(card).join('')}</details>` : ''}</section>`;
  }

  let installed = false, about = null, list = null, asked = '', shown = '';
  function install() {
    if (installed) return; installed = true;
    const rooms = () => root.CCOnline, account = () => root.CCCloudUI?.sessionUser?.() || null, dialog = () => document.getElementById('safety-dialog');
    const profile = (action, body = {}) => root.CCCloudUI.snapshot().client.request('/api/public/' + about.id + '/' + action, {method:'POST', body});

    // ---- The people I blocked: under the lobby, and in the account ----
    const mine = () => { const [page, raw] = route(); return page === 'online' && !raw ? rooms()?.snapshot().session?.user?.id : page === 'account' ? account()?.id : null; };
    function show() {
      document.getElementById('blocked-people')?.remove();
      const main = document.getElementById('main'); if (!mine() || !list?.length || !main) return;
      main.insertAdjacentHTML('beforeend', listHTML(list)); root.CCV6UI?.refresh(false);
    }
    async function load(who) {
      asked = who; list = null;
      // Put into the page by itself: drawing the page again would empty a form that somebody is filling in.
      try { const answer = await rooms().blocked(); if (asked === who) { list = answer.blocks; show(); } } catch { /* The page works without the list. */ }
    }
    const before = render;
    render = function safetyRender() {
      before(); if (typeof booting !== 'undefined' && booting) return;
      // Another page: the dialog of the last one goes away. The list is asked for at every visit, since another device may have changed it.
      if (shown !== root.location.hash) { shown = root.location.hash; asked = ''; dialog()?.close(); }
      const who = mine(); if (!who) return;
      if (asked !== who) load(who); else show();
    };

    // ---- The dialog ----
    function open(target) {
      const box = dialog(); if (!box) return;
      about = {id:target.dataset.value, place:target.dataset.place, room:rooms()?.snapshot().room?.code};
      box.innerHTML = dialogHTML(target.dataset.who, about.place); box.showModal();
    }
    // The room was drawn again meanwhile: the keyboard goes back to the same button in the new page.
    dialog()?.addEventListener('close', () => [...document.querySelectorAll('[data-safety="open"]')].find(item => item.dataset.value === about?.id)?.focus({preventScroll:true}));
    async function send(form, only) {
      const data = new FormData(form), error = form.querySelector('.form-error'), buttons = [...form.querySelectorAll('button')];
      if (!only && !data.get('reason')) return void (error.textContent = 'Chọn một lý do trước khi gửi.');
      const inRoom = about.place === 'room', block = only || data.has('block'); error.textContent = '';
      for (const item of buttons) item.disabled = true;
      try {
        if (!only) await (inRoom ? rooms().report(about.room, about.id, data.get('reason')) : profile('report', {reason:data.get('reason')}));
        if (block) await (inRoom ? rooms().block(about.room, about.id) : profile('block'));
        dialog().close();
        toast(!block ? 'Đã gửi báo cáo cho người vận hành.' : only ? 'Đã chặn. Bạn có thể bỏ chặn ở trang Chơi trực tuyến.' : 'Đã gửi báo cáo và chặn người này.');
      } catch (failure) { error.textContent = failure.message; } finally { for (const item of buttons) item.disabled = false; }
    }
    document.addEventListener('click', async event => {
      if (event.target === dialog()) return dialog().close();   // the dark part around it
      const target = event.target.closest?.('[data-safety]'); if (!target) return;
      if (target.dataset.safety === 'open') return open(target);
      if (target.dataset.safety === 'close') return dialog().close();
      target.disabled = true;
      try { list = (await rooms().unblock(target.dataset.value)).blocks; show(); toast('Đã bỏ chặn.'); document.querySelector('#blocked-people button')?.focus(); } catch (failure) { toast(failure.message); target.disabled = false; }
    });
    document.addEventListener('submit', event => {
      const form = event.target.closest?.('[data-safety-form]'); if (!form) return;
      event.preventDefault(); send(form, event.submitter?.value === 'block');
    });
    render();
  }
  return Object.freeze({install, entry, dialogHTML, listHTML, profileLine, reportsHTML, hideReason, REASONS});
});
