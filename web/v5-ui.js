/* V5 account/admin screens. The learning state remains in app.js; this adapter owns synchronization. */
'use strict';
window.CCCloudUI = (() => {
  const guestKey = 'co-chill-v4-browser';
  let status = 'checking', ready = false, timer, refreshTimer, loading = false;
  let adminData = null, adminError = '', contentData = null, editingContent=null, accountReturn = '#home';
  const client = new CoChillCloud.Client({notify: updateStatus});
  const labels = {checking:'Đang kiểm tra kết nối',guest:'Khách · lưu trên máy này',static:'Chế độ khách · chưa có máy chủ tài khoản',loading:'Đang tải tiến độ',saved:'Đã đồng bộ',pending:'Có thay đổi chưa đồng bộ',saving:'Đang đồng bộ…',offline:'Mất kết nối · nháp vẫn ở máy này',conflict:'Có hai bản tiến độ · mở Tài khoản để gộp',expired:'Phiên đăng nhập đã kết thúc'};
  function updateStatus(value) {
    status = value;
    const bar = $('sync-status');
    if (bar) { bar.textContent = labels[value] || value; bar.dataset.status = value; }
    if (client.session.authenticated && ready) {
      try { localStorage.setItem(KEY+'-sync', JSON.stringify({v:2,revision:client.revision,dirty:!!client.pending||!!client.conflict})); } catch {}
    }
    if (value === 'expired') {
      ready = false; booting=false; adminData=null; contentData=null; editingContent=null; adminError='';
      client.session = {authenticated:false};
      KEY = guestKey; state = guestState(); selected = null;
      toast('Phiên đã kết thúc, có thể do đăng nhập trên máy khác. Đăng nhập lại để lấy tiến độ; nháp của bạn được giữ riêng trên máy này.');
      go('account');
    }
  }
  // Guest progress of this device, kept apart from every account. The first steps (beginner-ui.js) belong to it as well;
  // the theme and the other choices about how the page looks stay with the device.
  function guestState() {
    let saved = null; try { saved = JSON.parse(localStorage.getItem(guestKey)||'null'); } catch {}
    const own = CC.preferences(saved?.preferences); prefs = CC.preferences({...prefs,onboarded:own.onboarded,pieceStep:own.pieceStep});
    return CC.sanitize(saved);
  }
  // What is on screen has nothing left to send; saving it again is not a change.
  function markClean() { client.lastSaved = JSON.stringify({...state,preferences:prefs}); }
  function saveState(value) {
    if (!ready || !client.session.authenticated) return;
    client.queue({...value,preferences:prefs});
    clearTimeout(timer);
    // Browsers slow down or stop the timers of a hidden page, so a change made there does not wait.
    if (document.hidden) client.flush(); else timer = setTimeout(() => client.flush(), 700);
  }
  function sessionUser() { return client.session.authenticated ? client.session.user : null; }
  function snapshot() { return {client,status,ready}; }
  function refreshChrome() {
    // Rendering must never repeat lifecycle transitions such as expiring a session.
    const bar=$('sync-status');if(bar){bar.textContent=labels[status]||status;bar.dataset.status=status;}
    const link = $('account-link'), admin = $('admin-link'), user = sessionUser();
    if (link) link.textContent = user ? 'Tài khoản · '+user.username : 'Đăng nhập / đăng ký';
    if (admin) admin.hidden = !user || !['owner','admin','reporter','report'].includes(user.role);
    const footer = $('storage-location'); if (footer) footer.textContent = user ? 'Tài khoản · '+(labels[status]||status) : 'Khách · lưu trên thiết bị';
  }
  async function activate() {
    ready = false; loading = true; booting=true; updateStatus('loading');render();
    const user = sessionUser(); if (!user) return;
    const epoch=client.epoch, uid=user.id, storageKey='co-chill-account-'+user.id;
    const stillCurrent=()=>client.epoch===epoch&&sessionUser()?.id===uid;
    let cached = null, metadata = null;
    try { cached = JSON.parse(localStorage.getItem(storageKey)||'null'); metadata = JSON.parse(localStorage.getItem(storageKey+'-sync')||'null'); } catch {}
    // The server revision this machine's copy started from; 0 when unknown, so that a draft is never sent without
    // asking. Notes without v:2 come from older versions, which could name a newer revision than the draft's own.
    const from = cached && metadata?.v === 2 && metadata.revision || 0;
    try {
      const remote = await client.readState();
      if(!stillCurrent())return;
      KEY=storageKey;
      // A page can close after the server took its last save but before the reply arrived: equal copies are one copy.
      const copy = value => JSON.stringify([CC.sanitize(value),CC.preferences(value?.preferences)]);
      if (cached && metadata?.dirty && copy(cached) !== copy(remote.state)) {
        state = CC.sanitize(cached);
        prefs=CC.preferences(cached.preferences);
        if (from === remote.revision) client.queue({...state,preferences:prefs});
        else {
          client.conflict = {message:'Bản nháp trên máy và bản máy chủ khác nhau.'}; client.pending = JSON.stringify({...state,preferences:prefs});
          client.revision = from;   // Not the newer one just read: the next opening would take the draft for its successor.
        }
      } else {
        // An older page of this account may have saved last, without the parts it does not know.
        state = CC.sanitize(CC.keepParts(remote.state,cached||{}));
        prefs = CC.preferences(remote.state?.preferences);
      }
      state.profile.name = user.displayName || state.profile.name;
      if (!client.pending && !client.conflict) markClean();
      ready = true; updateStatus(client.conflict?'conflict':client.pending?'pending':'saved');
      localStorage.setItem(storageKey,JSON.stringify({...state,preferences:prefs}));
      if (client.pending && !client.conflict) await client.flush();
    } catch (error) {
      if(!stillCurrent()||['stale_session','stale_read'].includes(error.data?.code))return;
      if(error.status===401||error.status===403){updateStatus('expired');return;}
      // Authenticated account only; a guest never receives another account's cached state.
      KEY=storageKey;state = cached ? CC.sanitize(cached) : CC.fresh();
      prefs=CC.preferences(cached?.preferences);
      client.revision = from;
      if (cached && metadata?.dirty) client.queue({...state,preferences:prefs}); else markClean();
      ready = true; updateStatus('offline');
      toast('Chưa tải được tiến độ máy chủ. Đang giữ bản nháp trên máy; mở Tài khoản để thử lại.');
    } finally { if(stillCurrent()){loading = false; booting=false; selected = null; render();} }
  }
  async function init() {
    await client.probe();
    if (client.session.authenticated) await activate();
    else updateStatus(client.available?'guest':'static');
    if(client.available) await loadPublished();
    booting=false;
    render();
    const currentGame=activeGame();if(currentGame){tickGame(currentGame);maybeBot(currentGame);}
    refreshTimer = setInterval(checkSession, 15000);
    setInterval(checkPage, 600000);
  }
  async function checkSession() {
    if (!client.session.authenticated || document.hidden) return;
    try {
      const old = client.session.user.id, epoch=client.epoch, session = await client.request('/api/session');
      if(epoch!==client.epoch)return;
      if (!session.authenticated || session.user.id !== old) return client.expire();
      client.session = session;
      if (client.pending && !client.conflict) await client.flush();
      if(route()[0]==='admin'&&['admin','report'].includes(session.user.role))await loadAdmin();
    } catch { updateStatus('offline'); }
  }
  // Every script and style is named with its content version, so the list a page was opened with tells which Cờ Chill it runs.
  // A file can be named twice: language-start.js asks for the English texts early.
  const fileList=html=>[...new Set([...html.matchAll(/(?:src|href)="([\w-]+\.(?:js|css)\?v=[0-9a-f]{8})"/g)].map(([,file])=>file))];
  const opened=fileList(document.head?.innerHTML||'').join();
  let updated=false;
  // A page can stay open for weeks and miss what was deployed since: newer exercises, corrected faults.
  async function checkPage(mayReload){
    if(!opened||document.hidden)return;
    try{
      const reply=await fetch(location.pathname,{cache:'no-store'}),files=reply.ok?fileList(await reply.text()):[],current=files.join();
      if(!current)return;
      // All of it is in the browser's cache before a reload: a network that fails halfway must not leave half a page.
      if(current!==opened)await Promise.all(files.map(async file=>{const part=await fetch(file);if(!part.ok)throw new Error(file);await part.arrayBuffer();}));
      updated=current!==opened;$('page-update').hidden=!updated;
      // One reload by itself for each deploy at most, whatever the browser or a proxy does with the page.
      if(!updated||!mayReload||occupied()||sessionStorage.getItem('co-chill-reloaded')===current)return;
      sessionStorage.setItem('co-chill-reloaded',current);await reload();
    }catch{}   // No network: this page goes on and asks again later.
  }
  // Progress is saved at every step; what a reload would interrupt or lose is a dialog, a game, an analysis, an opening branch or unsent text.
  function occupied(){return document.hidden||!!document.querySelector('dialog[open]')||busy||!!analysisTask||!!importDraft||!!activeGame()||!!window.CCOnline?.isLive()||!!window.CCTree?.walking()||[...document.querySelectorAll('main input,main textarea')].some(field=>field.value!==field.defaultValue);}
  // Unsent work goes first, or the new page would take it for a second copy of the progress.
  async function reload(){clearTimeout(timer);await client.flush();reloading=true;location.reload();}
  async function recheckAccount() {
    if (!client.session.authenticated) return;
    await client.probe();
    if (client.available && client.session.authenticated) await activate();
    else client.expire();
  }
  async function loadPublished(){
    try{
      const data=await client.request('/api/content');
      publishedPuzzles=(data.puzzles||[]).filter(p=>{try{const pos=XQ.Position.fromFen(p.fen),legal=pos.legalMoves();return typeof p.id==='string'&&legal.includes(p.solution)&&(p.alternatives||[]).every(m=>legal.includes(m));}catch{return false;}});
      publishedLoaded=true;
    }catch{/* Bundled synthetic lessons remain available without the optional backend. */}
  }
  function authFields(label='Mật khẩu · ít nhất 10 ký tự', between='') { return `<label class="field"><span>Tên đăng nhập</span><input name="username" autocomplete="username" required minlength="3" maxlength="30" pattern="[A-Za-z0-9_.\\-]+" placeholder="Ví dụ: co_thu_07"></label>${between}<label class="field"><span>${label}</span><input name="password" type="password" autocomplete="current-password" required minlength="10" maxlength="128"></label>`; }
  // Phones must not correct or remember the code. The server reads small letters, spaces and look-alikes as well.
  const CODE_FIELD = '<label class="field"><span>Mã khôi phục</span><input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" required maxlength="40" placeholder="XXXX-XXXX-XXXX-XXXX"></label>';
  function recoverForm() { return `<details><summary>Quên mật khẩu?</summary><form data-cloud-form="recover"><p>Nhập mã khôi phục bạn đã lưu, rồi đặt mật khẩu mới.</p>${authFields('Mật khẩu mới · ít nhất 10 ký tự',CODE_FIELD).replace('current-password','new-password')}<button class="secondary" type="submit">Đặt mật khẩu mới</button><p class="form-error" role="alert"></p></form><p class="subtle">Không có mã? Hãy nhờ người đã giới thiệu Cờ Chill cho bạn chuyển lời tới người vận hành. Tài khoản mới không tự lấy lại được tiến độ cũ.</p></details>`; }
  const codeDay = at => window.CCPublic?.dayText(at)||'';
  // Open by itself until the reader has said that a code is saved.
  function codePanel(user) {
    const saved=user.recoveryCodeAt;if(user.role!=='user')return '';
    return `<details class="separation"${saved?'':' open'}><summary>Mã khôi phục</summary>${saved?`<p><span>Bạn đã lưu mã khôi phục ngày</span> ${codeDay(saved)}. <span>Cờ Chill không xem lại được mã này. Nếu bạn không tìm thấy nó nữa, hãy tạo mã mới.</span></p>`:'<p>Bạn chưa lưu mã khôi phục nào. Nếu quên mật khẩu, bạn sẽ không tự vào lại được.</p>'}<form data-cloud-form="recovery-code"><label class="field"><span>Mật khẩu hiện tại</span><input name="currentPassword" type="password" autocomplete="current-password" required></label><button class="secondary">${saved?'Tạo mã mới':'Tạo mã khôi phục'}</button><p class="form-error" role="alert"></p></form></details>`;
  }
  /* The one time a recovery code is on the screen: the server keeps only a hash, and this page forgets the code with the dialog.
   * It counts as handed over when the reader says that it is saved. Until then the next sign-in brings a new one, so a page that
   * was closed too early, or an answer that never arrived, leaves nobody without a code. */
  function showCode(code) {
    const box=$('code-dialog');
    box.innerHTML=`<div><h2 id="code-title">Mã khôi phục của bạn</h2><p>Nếu quên mật khẩu, bạn cần tên đăng nhập và mã này để vào lại. Cờ Chill không có email của bạn nên không gửi lại mã được.</p><div class="recovery-card"><p><span>Tên đăng nhập</span> <b data-no-translate>${esc(sessionUser().username)}</b></p><p class="recovery-code" data-no-translate>${esc(code)}</p></div><p>Mã chỉ hiện lần này. Hãy chép ra giấy, chụp lại hoặc tải về máy.</p><div class="button-row">${btn('Sao chép mã','cloud-code-copy','','secondary')}${btn('Tải về máy','cloud-code-save','','secondary')}</div><p class="subtle" role="status"></p><ul class="plain-list"><li>Giữ mã như giữ mật khẩu, đừng gửi cho ai. Nếu bạn còn nhỏ, hãy nhờ cha mẹ giữ giúp.</li><li>Chỉ mã mới nhất dùng được. Nếu để sau, lần đăng nhập tới bạn nhận một mã mới.</li></ul><div class="button-row">${btn('Tôi đã lưu mã','cloud-code-saved')}${btn('Để sau','cloud-code-later','','quiet')}</div></div>`;
    box.showModal();
    return new Promise(done=>{box.onclose=()=>{box.innerHTML='';$('main').focus({preventScroll:true});done();};});
  }
  function codeFile(code) {
    const t=text=>window.CCV6UI?.t(text,CCV6UI.language())||text,user=sessionUser();
    return ['Cờ Chill',t('Tên đăng nhập')+': '+user.username,t('Mã khôi phục')+': '+code,t('Ngày tạo')+': '+codeDay(new Date().toISOString()),'',t('Khi quên mật khẩu, hãy mở trang dưới đây rồi bấm "Quên mật khẩu?". Mã dùng được một lần, đừng gửi cho ai.'),location.origin+location.pathname+'#account',''].join('\r\n');
  }
  function account() {
    const user = sessionUser();
    if (!user) return `${heading('Tài khoản Cờ Chill','Giữ ván cờ và tiến độ khi đổi máy.')}<p class="notice">${esc(labels[status]||'')} · Bạn vẫn có thể <a href="#home">học với chế độ khách</a>.</p>${!client.available?'<section class="panel"><h2>Chưa kết nối máy chủ tài khoản</h2><p>Bản web tĩnh vẫn chơi và học trên máy này. Tài khoản cần chạy cùng API Cờ Chill. Nếu bạn đã mở đúng máy chủ, hãy thử kết nối lại.</p>'+btn('Thử kết nối lại','cloud-reconnect','','secondary')+'</section>':`<div class="grid-2"><section class="panel"><h2>Chào bạn trở lại</h2><form data-cloud-form="login">${authFields()}<details><summary>Tôi là quản trị viên</summary><label class="field"><span>Mã xác thực quản trị (nếu có)</span><input name="totpCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="6 chữ số"></label></details><button class="primary" type="submit">Đăng nhập →</button><p class="form-error" role="alert"></p></form>${recoverForm()}</section><section class="panel"><h2>Bắt đầu một hành trình</h2><form data-cloud-form="register">${authFields().replace('current-password','new-password')}<label class="field"><span>Tên hiển thị (không cần tên thật)</span><input name="displayName" autocomplete="nickname" maxlength="40" required></label><label class="check-line"><input type="checkbox" required><span>Tôi đã đọc <a href="#privacy">cách lưu và xóa dữ liệu</a>. Một tài khoản chỉ có một phiên đăng nhập đang hoạt động.</span></label><p class="subtle">Khi tạo tài khoản, bạn đồng ý với <a href="#terms">Điều khoản sử dụng</a>.</p><button class="primary" type="submit">Tạo tài khoản</button><p class="form-error" role="alert"></p></form><p class="subtle">Cờ Chill không hỏi email, ngày sinh hay số điện thoại. Vì vậy, tạo tài khoản xong bạn nhận một mã khôi phục để dùng khi quên mật khẩu.</p></section></div>`}`;
    return `${heading('Tài khoản của bạn','Một tài khoản, tiến độ tiếp tục trên máy bạn đang dùng.')}<div class="next-up"><div><strong>${esc(user.displayName||user.username)}</strong><p>@${esc(user.username)} · ${esc(labels[status])}</p></div>${btn('Đồng bộ ngay','cloud-sync','','secondary')}</div>${client.conflict?`<section class="panel"><h2>Hai máy đều có tiến độ mới</h2><p>Gộp hai bản giữ lại ván cờ, lượt làm bài và lịch ôn của cả hai. Chưa có gì bị thay cho đến khi bạn chọn.</p><div class="button-row">${btn('Gộp hai bản','cloud-merge')}${btn('Xuất bản nháp','cloud-export-draft','','secondary')}${btn('Dùng bản máy chủ','cloud-use-server','','secondary')}${btn('Giữ bản nháp máy này','cloud-use-draft','','secondary')}</div><p class="subtle separation">Khi gộp: thứ bạn từng xóa ở một máy có thể hiện lại; nếu hai máy đang làm dở hai bài khác nhau, bài làm gần đây hơn được giữ.</p></section>`:''}<div class="grid-2 separation"><section class="panel"><h2>Thông tin và mật khẩu</h2><form data-cloud-form="account"><label class="field"><span>Tên hiển thị</span><input name="displayName" maxlength="40" value="${esc(user.displayName)}" required></label><label class="field"><span>Tên đăng nhập</span><input name="username" value="${esc(user.username)}" minlength="3" maxlength="30" required pattern="[A-Za-z0-9_.\\-]+"></label><label class="field"><span>Mật khẩu hiện tại (khi đổi thông tin đăng nhập)</span><input name="currentPassword" type="password" autocomplete="current-password"></label><label class="field"><span>Mật khẩu mới (để trống nếu giữ)</span><input name="newPassword" type="password" autocomplete="new-password" minlength="10" maxlength="128"></label><button class="primary">Lưu thay đổi</button><p class="form-error" role="alert"></p></form>${codePanel(user)}</section><section class="panel"><h2>Dữ liệu thuộc về bạn</h2><p>Tài khoản không tự nhận dữ liệu của khách trên máy dùng chung.</p><div class="button-row">${btn('Xem / chuyển dữ liệu khách','cloud-import-guest','','secondary')}${btn('Xuất dữ liệu tài khoản','cloud-export','','secondary')}${btn('Đăng xuất','cloud-logout','','secondary')}</div><p class="subtle">Đăng xuất xóa bản nháp tài khoản khỏi trình duyệt này. Hãy đồng bộ hoặc xuất trước khi đăng xuất.</p><details class="separation"><summary>Xóa tài khoản và dữ liệu</summary><p>Xóa thật tiến độ trên máy chủ và bản nháp tài khoản trên máy này. Không giữ bản ẩn để huấn luyện. Không thể hoàn tác.</p><form data-cloud-form="delete"><label class="field"><span>Nhập mật khẩu để xác nhận</span><input name="password" type="password" autocomplete="current-password" required></label><button class="danger">Xóa tài khoản của tôi</button><p class="form-error" role="alert"></p></form></details><a class="quiet" href="#privacy">Đọc chính sách dữ liệu</a></section></div>`;
  }
  function help() { return `${heading('Trợ giúp','Bạn có thể quay lại bài đang làm bất cứ lúc nào.')}<div class="grid-2"><section class="panel"><h2>Cần bắt đầu từ đâu?</h2><div class="button-row"><a class="secondary" href="#howto">Cách học</a><a class="secondary" href="#rules">Luật đi quân</a><a class="secondary" href="#account">Tài khoản & đồng bộ</a><a class="secondary" href="#about">Khả năng và giới hạn</a></div>${state.session?btn('Tiếp tục bài đang làm','resume','','primary'):''}<h2 class="separation">Chơi bằng bàn phím</h2><ul class="plain-list"><li>Tab để vào bàn cờ, bốn phím mũi tên để đi từng ô.</li><li>Enter để chọn quân, rồi Enter ở nơi muốn đến. Esc để bỏ chọn.</li><li>Nếu bạn dùng phần mềm đọc màn hình, mỗi nước đi và lượt đi được đọc lên.</li></ul></section><section class="panel"><h2>Gửi phản hồi</h2>${feedbackForm()}</section></div>${release()?`<p class="subtle separation"><span>Phiên bản</span> <span data-no-translate>${esc(release())}</span></p>`:''}`; }
  // Plain words, dated like the privacy page. What it promises has to stay what the app really does.
  function terms() { return `${heading('Điều khoản sử dụng','Bản 01/01/2027 · viết bằng lời thường')}<article class="article"><p>Cờ Chill là trang học và chơi cờ tướng miễn phí, đang trong giai đoạn thử nghiệm. Khi dùng trang này, bạn đồng ý với các điều dưới đây. Nếu không đồng ý, bạn có thể ngừng dùng và xóa tài khoản bất cứ lúc nào.</p><h2>Ai được dùng?</h2><p>Cờ Chill dành cho người từ 8 tuổi. Người dưới 16 tuổi cần cha mẹ hoặc người giám hộ đồng ý trước khi tạo tài khoản.</p><h2>Tài khoản của bạn</h2><ul class="plain-list"><li>Giữ mật khẩu và mã khôi phục cho riêng mình, không dùng chung tài khoản.</li><li>Hãy cất mã khôi phục ở nơi an toàn. Quên mật khẩu mà không có mã thì bạn không tự vào lại được.</li><li>Tên hiển thị không được xúc phạm người khác, giả làm người khác hay chứa cách liên lạc.</li></ul><h2>Chơi đẹp</h2><ul class="plain-list"><li>Khi đấu với người khác, hãy tự nghĩ nước đi. Không dùng máy tính cờ và không nhờ người khác nhắc nước.</li><li>Không quấy rối người khác, không phá ván và không tìm cách làm hỏng trang.</li><li>Gặp người vi phạm, bạn có thể báo cáo hoặc chặn họ ngay trong phòng hay trên hồ sơ công khai.</li><li>Tài khoản vi phạm có thể bị ẩn hồ sơ hoặc khóa tạm thời. Người vận hành phải ghi lý do.</li></ul><h2>Bài học và máy cờ</h2><p>Nhiều bài do AI soạn và chưa có người chơi giỏi duyệt. Máy cờ cũng có thể nhầm. Hãy dùng bài học để luyện tập, đừng dùng Cờ Chill làm trọng tài. Mỗi bài ghi rõ đã được kiểm tới đâu.</p><a class="secondary" href="#checked">Các bài được kiểm thế nào? →</a><h2>Dữ liệu của bạn</h2><p>Ván cờ, câu trả lời và ghi chú là của bạn. Bạn có thể xuất hoặc xóa bản của mình. Ván online đã kết thúc vẫn được giữ cho đối thủ. Trang quyền riêng tư nói rõ Cờ Chill lưu gì và ai xem được.</p><a class="secondary" href="#privacy">Dữ liệu và quyền riêng tư</a><h2>Khi trang gặp lỗi</h2><p>Trang có thể lỗi, tạm ngừng hoặc thay đổi trong lúc thử nghiệm. Nếu có dữ liệu bạn muốn giữ chắc chắn, hãy xuất một bản về máy.</p><h2>Khi điều khoản thay đổi</h2><p>Ngày ở đầu trang này cho biết bản đang áp dụng.</p><h2>Liên hệ</h2><p>Bạn gửi phản hồi trong mục Trợ giúp khi đã đăng nhập. Nếu không đăng nhập được, hãy nhờ người đã giới thiệu Cờ Chill cho bạn chuyển lời tới người vận hành.</p><p class="subtle">Trang này chưa được luật sư xem.</p></article>`; }
  // What can be wrong with an explanation. The stored text stays Vietnamese, for the owner who reads it.
  const REASONS = ['Lời giải nói sai nước đi hoặc quân cờ','Tôi thấy có nước khác tốt hơn','Tôi đọc không hiểu','Lý do khác'];
  /* Report the explanation on the screen: one tap on a reason, a few words if the learner likes. fen: the position, only
   * for a move of the learner's own game, because the owner cannot look that one up by its id. */
  function reportForm({puzzleId,fen=''}) {
    return `<details class="separation"><summary>Báo lời giải sai hoặc khó hiểu</summary>${sessionUser()?`<form data-cloud-form="report"><fieldset class="report-reasons"><legend>Lời giải này có vấn đề gì?</legend>${REASONS.map(text=>`<label class="check-line"><input type="radio" name="reason" value="${text}" required><span>${text}</span></label>`).join('')}</fieldset><label class="field"><span>Viết thêm nếu muốn</span><textarea name="message" rows="2" maxlength="2000" data-no-translate></textarea></label><input type="hidden" name="puzzleId" value="${esc(puzzleId)}"><input type="hidden" name="fen" value="${esc(fen)}"><p class="subtle">${fen?'Gửi kèm mã bài và thế cờ của nước này. Không gửi câu trả lời của bạn hay cả ván.':'Gửi kèm mã bài. Không gửi câu trả lời của bạn.'}</p><button class="secondary">Gửi báo cáo</button><p class="form-error" role="alert"></p></form>`:'<p><a href="#account">Đăng nhập để gửi phản hồi cho quản trị.</a></p>'}</details>`;
  }
  // The page says which release it is itself: one left open since before an update is still the older one.
  function release() { return document.querySelector('meta[name="version"]')?.content || ''; }
  function reported(route) { return [String(route||'').slice(0,180),release()].filter(Boolean).join(' · '); }
  function feedbackForm(context,puzzleId='') { return `<form data-cloud-form="feedback"><label class="field"><span>Vấn đề bạn gặp</span><select name="category"><option value="content">Câu hỏi / lời giải</option><option value="rules">Luật hoặc nước đi</option><option value="interface">Giao diện / thao tác</option><option value="account">Tài khoản / đồng bộ</option><option value="other">Khác</option></select></label><label class="field"><span>Mô tả · điều xảy ra và điều bạn mong đợi</span><textarea name="message" rows="3" maxlength="3000" required></textarea></label><input type="hidden" name="context" value="${esc(context||location.hash)}"><input type="hidden" name="puzzleId" value="${esc(puzzleId)}"><p class="subtle">Chỉ gửi mô tả, mã trang/bài và số phiên bản; không tự đính kèm câu trả lời riêng, mật khẩu hay toàn bộ ván.</p><button class="secondary" ${!sessionUser()?'disabled':''}>Gửi phản hồi</button>${!sessionUser()?'<p><a href="#account">Đăng nhập để gửi phản hồi cho quản trị.</a></p>':''}<p class="form-error" role="alert"></p></form>`; }
  function privacy() { return `${heading('Dữ liệu và quyền riêng tư','Chính sách bản thử V6 · 01/01/2027')}<article class="article"><h2>Khi chơi với chế độ khách</h2><p>Tiến độ học của khách được lưu trong trình duyệt. Khi chọn chơi trực tuyến, tên khách, danh tính phòng, nước đi và lời nhắn định sẵn được lưu trên máy chủ để hai bên cùng chơi. Cookie phòng có hạn 24 giờ. Sau 30 ngày, người vận hành dọn phòng cũ; trong ván đã kết thúc, khách được ẩn danh nếu đối thủ là tài khoản, hoặc ván bị xóa nếu cả hai là khách. Xóa dữ liệu trình duyệt có thể làm mất quyền quay lại phiên khách.</p><h2>Khi tạo tài khoản</h2><p>Máy chủ lưu tên đăng nhập, tên hiển thị, mật khẩu và mã khôi phục đã băm, ngày bạn lưu mã, phiên đăng nhập, tiến độ bạn đồng bộ và phản hồi bạn chủ động gửi. Không yêu cầu tên thật, số điện thoại hay ngày sinh. Mỗi lần đăng nhập mới kết thúc phiên cũ.</p><p>Đã băm nghĩa là máy chủ không giữ mật khẩu hay mã ở dạng đọc được. Nếu bạn mất cả hai, người vận hành xác nhận bạn là chủ tài khoản rồi đưa bạn một mã mới; mật khẩu mới do bạn tự đặt.</p><h2>Ai được xem?</h2><p>Trong phòng online, người chơi và người xem thấy tên hiển thị, nước đi và lời nhắn định sẵn của nhau. Tên giữ nguyên như lúc bạn vào phòng. Ở phòng công khai, ai chỉ vào xem thì hiện là "Người xem" kèm một con số, không hiện tên.</p><p>Chủ website và vai trò đọc báo cáo xem danh sách tài khoản, thống kê hoạt động và biên bản ván phục vụ vận hành. Màn quản trị không cung cấp nội dung câu trả lời riêng hay mật khẩu. Số liệu là hoạt động được thiết bị gửi lên, chưa phải Elo hoặc hiệu quả học tập đã kiểm định.</p><h2>Hồ sơ công khai</h2><p>Tài khoản mới có hồ sơ công khai tắt sẵn. Khi bạn bật, ai có link mã ngẫu nhiên đều xem được tên hiển thị, tháng tham gia và các ván online đã kết thúc. Tài khoản đã chọn trước đây giữ nguyên lựa chọn; tài khoản chưa từng chọn vẫn riêng tư cho tới khi bạn chọn. Hồ sơ không hiện tên đăng nhập, tiến độ học hay câu trả lời. Khi bạn để riêng tư, trên hồ sơ công khai của người khác bạn hiện là "Người chơi ẩn"; người đã chơi với bạn vẫn thấy tên hiển thị của bạn. Đổi bất cứ lúc nào trong Tài khoản.</p><h2>Chia sẻ ván</h2><p>Khi bạn tạo link cho một ván đã xong, máy chủ lưu mã link, ván nào và lúc nào. Nếu ván không chơi online, máy chủ lưu thêm các nước đi, kết quả, bạn cầm màu nào và cấp máy. Ai có link đều xem được, không cần tài khoản.</p><p>Tên hiển thị chỉ hiện khi chủ tên đang để hồ sơ công khai. Nếu không, trang ghi "Người chia sẻ", "Người chơi ẩn" hoặc "Khách". Ghi chú, câu trả lời và phần học không bao giờ có trong đó. Người đã chơi online với bạn cũng có thể chia sẻ ván đó theo cùng cách này.</p><p>Link hết dùng được khi bạn tắt link, xóa ván hoặc xóa tài khoản. Người xem có thể đã chép ván về trước đó. Thẻ xem trước trong tin nhắn chỉ có hình bàn cờ lúc hết ván, kết quả và số nước, không có tên ai. Ứng dụng nhắn tin có thể vẫn giữ thẻ đó sau khi link đã tắt.</p>${window.CCUsage?.policy()||''}<h2>Báo cáo và chặn</h2><p>Khi bạn báo cáo một người chơi, máy chủ lưu: ai báo, báo về ai, tên người đó lúc ấy, lý do bạn chọn, ở ván nào hay trên hồ sơ, và lúc nào. Chỉ người vận hành đọc được. Người bị báo cáo không biết ai đã báo. Báo cáo được xóa sau 90 ngày. Nếu bạn xóa tài khoản, báo cáo bạn đã gửi vẫn còn nhưng không ghi ai gửi.</p><p>Khi bạn chặn một người, máy chủ lưu hai bên và tên người đó lúc ấy, cho tới khi bạn bỏ chặn hoặc một trong hai tài khoản bị xóa. Chặn một khách thì tự hết sau 24 giờ. Người bị chặn không được thông báo.</p><p>Bản xuất dữ liệu có danh sách bạn chặn và các báo cáo bạn đã gửi. Báo cáo người khác gửi về bạn không có trong đó, để giữ kín người báo.</p><p>Người vận hành có thể ẩn một tên hoặc một hồ sơ không phù hợp. Khi đó không ai xem được hồ sơ, trong phòng mới bạn hiện là "Người chơi", và bạn đọc được lý do trong Tài khoản.</p><h2>Quyền lựa chọn</h2><p>Bạn có thể xuất dữ liệu, xóa lịch sử hoặc xóa tài khoản. Xóa tài khoản xóa dữ liệu hoạt động trên máy chủ; bản sao lưu được xử lý như ở mục Bản sao lưu bên dưới. Ván online đã kết thúc với người có tài khoản được giữ cho họ dưới tên "Người chơi đã xóa"; bản họ đã lưu trước đó còn tên bạn cho tới khi họ tải lại ván online. Nếu đối thủ là khách, ván bị xóa khỏi máy chủ, nhưng bản trong trình duyệt của họ vẫn giữ tên bạn. Dữ liệu không được dùng để huấn luyện AI hoặc gửi đến nhà cung cấp LLM. Chưa tự động xóa tài khoản không hoạt động sau một năm.</p><h2>Yêu cầu xóa</h2><p>Bạn tự xóa tài khoản trong Tài khoản; thao tác này cần mật khẩu. Nếu không còn đăng nhập được, hoặc cha mẹ hay người giám hộ muốn xóa tài khoản của con, hãy gửi yêu cầu theo cách ở mục Liên hệ. Người vận hành xác nhận yêu cầu rồi xóa trong vòng 7 ngày.</p><h2>Bản sao lưu</h2><p>Máy chủ sao lưu cơ sở dữ liệu mỗi ngày, mỗi bản giữ 14 ngày. Sau khi tài khoản bị xóa, dữ liệu cũ vẫn còn trong các bản sao lưu cho tới khi chúng tự xóa, chậm nhất 14 ngày sau ngày xóa. Chỉ người vận hành đọc được bản sao lưu, và chỉ dùng để khôi phục khi máy chủ hỏng; nếu phải khôi phục, các yêu cầu xóa đã nhận sẽ được làm lại.</p><h2>Độ tuổi</h2><p>Cờ Chill dành cho người từ 8 tuổi. Người dưới 16 tuổi cần cha mẹ hoặc người giám hộ đồng ý trước khi tạo tài khoản, theo quy định của pháp luật Việt Nam về bảo vệ dữ liệu cá nhân. Cờ Chill không hỏi tuổi hay ngày sinh nên không tự kiểm tra được điều này. Trang này mô tả cách ứng dụng đang xử lý dữ liệu; đây không phải giấy chứng nhận tuân thủ pháp luật.</p><h2>Liên hệ</h2><p>Muốn hỏi về dữ liệu, yêu cầu xóa tài khoản hoặc báo lỗi, bạn gửi phản hồi trong mục Trợ giúp khi đã đăng nhập. Nếu không đăng nhập được, hãy nhờ người đã giới thiệu Cờ Chill cho bạn (ví dụ huấn luyện viên) chuyển lời tới người vận hành.</p><h2>Độ bền dữ liệu</h2><p>Chỉ báo “Đã đồng bộ” sau xác nhận của máy chủ. Nếu mất mạng, bản nháp ở lại máy này. Chủ website cần dùng lưu trữ bền vững và sao lưu khi mở công khai. Website chưa có email, quảng cáo, thanh toán hoặc thông báo đẩy.</p><a class="primary" href="#account">Mở tài khoản và dữ liệu →</a></article>`; }
  // The list of accounts holds the newest fifty; somebody who was reported may be older.
  const reportedPerson=id=>adminData.reports?.people.find(p=>p.id===id),adminPerson=id=>adminData.users.find(u=>String(u.id)===id)||reportedPerson(id);
  // quiet: the page stays where it is until the new numbers are here.
  async function loadAdmin(quiet=false) {
    const epoch=client.epoch,uid=sessionUser()?.id;
    adminError = ''; if(!quiet){adminData = null; render();}
    try {
      const owner=sessionUser()?.role==='admin',[stats,users,feedback,reports] = await Promise.all([client.request('/api/admin/stats'),client.request('/api/admin/users'),owner?client.request('/api/admin/feedback'):{feedback:[]},owner?client.request('/api/admin/player-reports'):null]);
      if(epoch!==client.epoch||uid!==sessionUser()?.id)return;
      adminData = {stats,users:users.users,feedback:feedback.feedback||feedback.items||[],reports};
    } catch(e) { if(epoch===client.epoch&&uid===sessionUser()?.id){adminError = e.message;adminData = null;} }
    if (epoch===client.epoch&&uid===sessionUser()?.id&&route()[0]==='admin') render();
  }
  function admin() {
    const user = sessionUser();
    if (!user || !['owner','admin','reporter','report'].includes(user.role)) return heading('Quản trị')+empty('Bạn chưa có quyền quản trị','Quyền được cấp bởi chủ website ở máy chủ.','account','Mở tài khoản');
    if (!adminData) return heading('Quản trị Cờ Chill','Số liệu lấy từ máy chủ · giờ Việt Nam')+`<section class="panel"><p>${esc(adminError||'Bấm làm mới để lấy số liệu hiện tại.')}</p>${btn('Làm mới dữ liệu','admin-refresh','','secondary')}</section>`;
    const {stats,users,feedback,reports} = adminData, totals=stats.totals||{};
    return `${heading('Quản trị Cờ Chill','Thống kê ghi nhận từ tài khoản đã đồng bộ · UTC+7')}<div class="button-row">${btn('Làm mới dữ liệu','admin-refresh','','secondary')}<a class="secondary" href="#editor">Biên tập bài học</a></div><div class="stat-grid">${[[stats.accounts,'tài khoản'],[stats.newAccounts,'tài khoản mới trong kỳ'],[stats.activeAccounts,'tài khoản hoạt động'],[totals.games||0,'ván đã đồng bộ'],[totals.learningAttempts||0,'lượt học'],[totals.reviews||0,'lượt ôn']].map(([n,t])=>`<div class="stat"><b>${Number(n)||0}</b><span>${t}</span></div>`).join('')}</div><p class="notice">${esc(stats.notice||'Số liệu do thiết bị đồng bộ, chưa được xác minh độc lập.')} Không dùng tài khoản thử để tuyên bố tác động sản phẩm.</p>${window.CCUsage?.table(stats.usage)||''}${reports?CCSafety.reportsHTML(reports):''}<section class="panel separation"><h2>Tài khoản</h2><div class="table-scroll"><table><thead><tr><th>Tài khoản</th><th>Đăng ký</th><th>Hoạt động</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>${users.map(u=>`<tr><td><b>${esc(u.displayName||u.username)}</b><br><small>@${esc(u.username)} · ${esc(u.role)}</small></td><td>${date(u.createdAt)}</td><td>${Number(u.metrics?.games)||0} ván · ${Number(u.metrics?.learningAttempts)||0} lượt học</td><td>${u.locked?'Tạm khóa':'Hoạt động'}${u.testAccount?' · test':''}${u.profileHidden?'<br><small>Hồ sơ đang ẩn</small>':''}</td><td>${btn('Chi tiết','admin-user',String(u.id),'quiet')}${user.role==='admin'&&u.id!==user.id?btn(u.locked?'Mở khóa':'Khóa có hạn','admin-lock',String(u.id),'quiet'):''}${user.role==='admin'&&u.role==='user'?btn(u.profileHidden?'Hiện lại hồ sơ':'Ẩn hồ sơ','admin-profile',String(u.id),'quiet'):''}</td></tr>`).join('')}</tbody></table></div><div id="admin-user-detail"></div></section><section class="panel separation"><h2>Phản hồi</h2>${feedback.length?feedback.map(f=>`<article class="explanation-section"><p><b>${esc(f.category)} · ${esc(f.status)}</b> · ${date(f.createdAt)}</p><p>${esc(f.message)}</p><small>${esc(typeof f.context==='string'?f.context:JSON.stringify(f.context||{}))}</small>${user.role==='admin'?`<div class="button-row">${btn('Đang xem xét','feedback-review',String(f.id),'quiet')}${btn('Đã xử lý','feedback-resolve',String(f.id),'quiet')}</div>`:''}</article>`).join(''):'<p>Chưa có phản hồi.</p>'}</section>`;
  }
  function editor() {
    if (sessionUser()?.role!=='admin') return heading('Biên tập')+empty('Chỉ chủ website được biên tập','Đăng nhập tài khoản quản trị.','account');
    return `${heading('Biên tập bài học','Kiểm tra luật trước; duyệt nội dung và nguồn trước khi xuất bản.','admin')}<p class="notice">Nước hợp lệ chưa đủ chứng minh lời giải tối ưu. Lưu nháp, kiểm tra với engine và tự duyệt trước khi xuất bản.</p><div class="grid-2"><section class="panel"><h2>${editingContent?'Sửa bản nháp':'Thế cờ mới'}</h2><form data-cloud-form="content"><label class="field"><span>Tiêu đề</span><input name="title" required maxlength="120"></label><label class="field"><span>FEN · đầy đủ hai Tướng và bên đi</span><textarea name="fen" required rows="3"></textarea></label><label class="field"><span>Nước mẫu (ký pháp, ví dụ P2-5)</span><input name="solution" required></label><label class="field"><span>Các nước khác chấp nhận (cách nhau bằng dấu phẩy)</span><input name="alternatives"></label><label class="field"><span>Kỹ năng</span><select name="skill">${Object.entries(SKILLS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>${[['what','Nhận định thế cờ'],['why','Lý do và căn cứ'],['how','Cách suy nghĩ lần sau'],['source','Nguồn và quyền sử dụng']].map(([k,l])=>`<label class="field"><span>${l}</span><textarea name="${k}" required rows="2" maxlength="3000"></textarea></label>`).join('')}<button class="primary">Lưu bản nháp đã kiểm tra luật</button><p class="form-error" role="alert"></p></form></section><section class="panel"><h2>Nội dung đang quản lý</h2>${btn('Tải danh sách','content-list','','secondary')}<div id="content-list">${contentData?contentData.map(p=>`<article class="explanation-section"><b>${esc(p.title)}</b><p>${esc(p.status)} · phiên bản ${p.version}</p><div class="button-row">${btn('Xem / sửa','content-edit',p.id,'secondary')}${btn('Duyệt & xuất bản','content-publish',p.id,'secondary')}${btn('Tạm gỡ để kiểm tra','content-withdraw',p.id,'quiet')}</div></article>`).join(''):'<p>Chưa tải nội dung.</p>'}</div></section></div>`;
  }
  async function signOut(deleted = false) {
    const oldKey = KEY;
    if (!deleted) await client.logout();
    else {client.epoch++;client.session={authenticated:false};client.pending=null;client.conflict=null;}
    clearTimeout(timer); ready=false; adminData=null; contentData=null; adminError='';
    localStorage.removeItem(oldKey); localStorage.removeItem(oldKey+'-sync');
    KEY=guestKey; state=guestState(); selected=null;
    updateStatus('guest'); go('account');
  }
  document.addEventListener('submit', async event => {
    const form=event.target, kind=form.dataset.cloudForm; if(!kind)return;
    event.preventDefault();const error=form.querySelector('.form-error'), submit=form.querySelector('[type=submit],button');
    const data=Object.fromEntries(new FormData(form));error.textContent='';if(submit)submit.disabled=true;
    try {
      if (['login','register','recover'].includes(kind)) {
        ready=false;adminData=null;contentData=null;const {recoveryCode}=await client.authenticate(kind,data);
        if(recoveryCode)await showCode(recoveryCode);
        if(updated)return await reload();if(!client.session.authenticated)return;   // signed in elsewhere while the code was on the screen
        await activate();if(client.session.authenticated){go(client.conflict?'account':accountReturn.replace(/^#/,''));toast(client.conflict?'Hai máy đều có tiến độ mới. Bấm Gộp hai bản để giữ cả hai.':kind==='recover'?'Đã đặt mật khẩu mới và đăng nhập.':'Đã đăng nhập. Tiến độ được lưu riêng theo tài khoản.');}
      }
      if (kind==='account') { if(!data.newPassword)delete data.newPassword;if(!data.currentPassword)delete data.currentPassword;const {recoveryCode,...result}=await client.request('/api/account',{method:'PATCH',body:data});if(result.csrf)client.session=result;else client.session.user=result.user;state.profile.name=result.user.displayName;save();if(recoveryCode)await showCode(recoveryCode);render();toast('Đã cập nhật tài khoản.'); }
      if (kind==='recovery-code') {const {recoveryCode,user}=await client.request('/api/account/recovery-code',{method:'POST',body:data});client.session.user=user;await showCode(recoveryCode);render();}
      if (kind==='delete') {if(!confirm('Xóa vĩnh viễn tài khoản và tiến độ trên máy chủ?'))return;await client.request('/api/account',{method:'DELETE',body:{password:data.password}});await signOut(true);toast('Đã xóa tài khoản và dữ liệu.');}
      if (kind==='feedback') { await client.request('/api/feedback',{method:'POST',body:{category:data.category,message:data.message,context:{route:reported(data.context),puzzleId:data.puzzleId||state.session?.puzzleId||null}}});form.reset();toast('Đã gửi phản hồi cho quản trị. Câu trả lời học tập không bị đính kèm.'); }
      if (kind==='report') {
        const words=String(data.message||'').trim();if(!REASONS.includes(data.reason))throw new Error('Chọn một lý do trước khi gửi.');if(data.reason===REASONS.at(-1)&&!words)throw new Error('Viết vài chữ để quản trị hiểu vấn đề.');
        await client.request('/api/feedback',{method:'POST',body:{category:'content',message:[data.reason,words,data.fen&&'FEN: '+data.fen].filter(Boolean).join(' · '),context:{route:reported(location.hash),puzzleId:data.puzzleId}}});form.reset();toast('Đã gửi. Cảm ơn bạn đã giúp lời giải tốt hơn.');
      }
      if (kind==='content') {const contentPos=XQ.Position.fromFen(String(data.fen).trim());data.solution=CC.parseNotation(contentPos,data.solution);data.alternatives=data.alternatives.split(/[\s,]+/).filter(Boolean).map(text=>CC.parseNotation(contentPos,text));data.status='draft';if(editingContent)data.version=editingContent.version;await client.request('/api/admin/content'+(editingContent?'/'+encodeURIComponent(editingContent.id):''),{method:editingContent?'PATCH':'POST',body:data});editingContent=null;const result=await client.request('/api/admin/content');contentData=result.content||[];await loadPublished();render();toast('Đã lưu nháp. Chưa xuất bản cho người học.');}
    } catch(e) {
      // The code works once: when nobody answered, it may be used up and the new password already set.
      error.textContent=kind==='recover'&&!(e.status<500)?'Chưa nhận được trả lời của máy chủ. Mật khẩu mới có thể đã được đặt: hãy thử đăng nhập bằng mật khẩu đó trước.':e.message||'Chưa thực hiện được. Hãy thử lại.';
    } finally {if(submit)submit.disabled=false;}
  });
  document.addEventListener('click', async event => {
    const target=event.target.closest('[data-action]');if(!target)return;
    const action=target.dataset.action, value=target.dataset.value;
    if(!/^(cloud-|admin-|feedback-|content-)/.test(action))return;
    target.disabled=true;
    try {
      if(action==='cloud-reload')await reload();
      if(action==='cloud-code-saved')await client.request('/api/account/recovery-code',{method:'POST',body:{saved:true}}).then(({user})=>{client.session.user=user;},()=>{});
      if(action==='cloud-code-saved'||action==='cloud-code-later')$('code-dialog').close();
      if(action==='cloud-code-copy'||action==='cloud-code-save'){
        const box=$('code-dialog'),code=box.querySelector('.recovery-code').textContent;let said='Đã tải về. Hãy giữ file ở nơi chỉ bạn mở được.';
        if(action==='cloud-code-save')download('co-chill-ma-khoi-phuc.txt',codeFile(code),'text/plain;charset=utf-8');
        else try{await navigator.clipboard.writeText(code);said='Đã chép mã. Hãy dán vào nơi chỉ bạn xem được.';}catch{said='Không chép tự động được. Hãy tự chép mã ra giấy.';}
        box.querySelector('[role=status]').textContent=said;
      }
      if(action==='cloud-reconnect'){await client.probe();if(client.session.authenticated)await activate();else updateStatus(client.available?'guest':'static');render();}
      if(action==='cloud-sync'){if(client.conflict)go('account');else if(!client.stateReady){await activate();}else {await client.flush();render();}}
      if(action==='cloud-export-draft')download('co-chill-nhap-ca-nhan.json',JSON.stringify(CC.safeExport(state),null,2));
      if(action==='cloud-use-server'){
        if(!confirm('Thay bản nháp trên máy bằng bản máy chủ? Hãy xuất nháp trước nếu cần.'))return;
        const epoch=client.epoch,storageKey=KEY,remote=await client.useServer();
        if(epoch!==client.epoch||storageKey!==KEY)return;
        state=CC.sanitize(remote);prefs=CC.preferences(remote?.preferences);markClean();
        localStorage.setItem(storageKey,JSON.stringify({...state,preferences:prefs}));render();
      }
      if(action==='cloud-merge'){
        const epoch=client.epoch,storageKey=KEY,draft=state;
        const merged=await client.mergeDraft(server=>{
          const both={...CCImport.mergeCopies(server,draft),profile:{name:sessionUser().displayName},preferences:prefs};
          if(new Blob([JSON.stringify(both)]).size>2*1024*1024)throw new Error('Gộp xong vượt quá 2 MB nên chưa lưu được. Hãy xuất bản nháp, dùng bản máy chủ rồi nhập lại phần cần giữ.');
          return both;
        });
        if(epoch!==client.epoch||storageKey!==KEY)return;
        state=CC.sanitize(merged);
        localStorage.setItem(storageKey,JSON.stringify({...state,preferences:prefs}));selected=null;render();
        toast(client.conflict?'Máy khác vừa lưu thêm. Hãy bấm Gộp hai bản lần nữa.':client.pending?'Đã gộp trên máy này. Tài khoản sẽ được cập nhật khi có mạng.':'Đã gộp hai bản tiến độ.');
      }
      if(action==='cloud-use-draft'){if(!confirm('Ghi bản nháp máy này lên máy chủ, thay phiên bản hiện tại?'))return;await client.useDraft({...state,preferences:prefs});render();}
      if(action==='cloud-logout'){if(client.pending&&!await client.flush()&&!confirm('Chưa đồng bộ được. Đăng xuất sẽ xóa nháp tài khoản trên máy này. Bạn đã xuất bản sao và vẫn muốn tiếp tục?'))return;await signOut();}
      if(action==='cloud-export'){const data=await client.request('/api/export');download('co-chill-tai-khoan.json',JSON.stringify(data,null,2));}
      if(action==='cloud-import-guest'){
        const guest=CC.sanitize(JSON.parse(localStorage.getItem(guestKey)||'null'));
        const used=copy=>{const all=CC.withCarried(copy);return !!(all.games.length||Object.keys(all.records).length||all.session||all.lineSession||all.lineAttempts.length||all.lessonViews.length||all.starred.length);};
        if(!used(guest))return toast('Không có dữ liệu khách để chuyển.');
        if(used(state))return toast('Tài khoản đã có tiến độ. Hãy xuất hai bản để đối chiếu; chưa tự hợp nhất vì có thể trùng hoặc khác chủ.');
        if(!confirm(`Dữ liệu khách trên máy này có ${guest.games.length} ván và ${Object.keys(guest.records).length} bài đã luyện, ${guest.lineAttempts?.length||0} lượt nhiều bước. Xác nhận đây là dữ liệu của bạn và chuyển vào tài khoản?`))return;
        state=guest;state.profile.name=sessionUser().displayName;save();await client.flush();render();
      }
      if(action==='admin-refresh')await loadAdmin();
      if(action==='admin-user'){const d=await client.request('/api/admin/users/'+encodeURIComponent(value));$('admin-user-detail').innerHTML=`<h3>${esc(d.user.username)}</h3><pre>${esc(JSON.stringify(d.metrics,null,2))}</pre><p>Không hiển thị câu trả lời tự do riêng tư.</p>${(d.games||[]).slice(0,20).map(g=>`<details><summary>${esc(g.title||g.id)}</summary><pre>${esc(JSON.stringify(g,null,2))}</pre></details>`).join('')}`;}
      if(action==='admin-lock'){const user=adminPerson(value);const reason=user.locked?'Mở khóa theo duyệt của chủ website':prompt('Lý do tạm khóa 24 giờ (người chơi sẽ được thông báo):');if(!reason)return;if(!confirm(`${user.locked?'Mở khóa':'Tạm khóa 24 giờ'} @${user.username}?`))return;await client.request('/api/admin/users/'+encodeURIComponent(value)+'/lock',{method:'POST',body:{locked:!user.locked,reason,until:new Date(Date.now()+86400000).toISOString()}});await loadAdmin(true);}
      if(action==='admin-profile'){
        const person=adminPerson(value),hidden=!person.profileHidden,reason=hidden?prompt('Lý do ẩn hồ sơ (người chơi đọc được trong Tài khoản):',CCSafety.hideReason(reportedPerson(value))):'';
        if(hidden?!reason:!confirm(`Hiện lại hồ sơ @${person.username}?`))return;
        await client.request('/api/admin/users/'+encodeURIComponent(value)+'/profile',{method:'POST',body:{hidden,reason}});await loadAdmin(true);
      }
      // Only the reports that were on the screen: one that arrived meanwhile stays new.
      if(action==='admin-reports-resolved'||action==='admin-reports-declined'){
        const reports=await client.request('/api/admin/player-reports',{method:'PATCH',body:{reports:reportedPerson(value).reports.filter(r=>r.status==='new').map(r=>r.id),status:action.slice(14)}});
        if(adminData){adminData.reports=reports;render();}
      }
      if(action==='feedback-review'||action==='feedback-resolve'){await client.request('/api/admin/feedback/'+encodeURIComponent(value),{method:'PATCH',body:{status:action==='feedback-review'?'reviewing':'resolved'}});await loadAdmin();}
      if(action==='content-edit'){editingContent=contentData?.find(p=>p.id===value)||null;render();const form=document.querySelector('[data-cloud-form=content]');if(editingContent&&form){for(const key of ['title','fen','solution','skill','what','why','how','source'])form.elements[key].value=editingContent[key]||'';const savedMove=move=>{try{return CC.notateMove(editingContent.fen,move);}catch{return '';}};form.elements.solution.value=savedMove(editingContent.solution);form.elements.alternatives.value=(editingContent.alternatives||[]).map(savedMove).filter(Boolean).join(', ');form.scrollIntoView({block:'start'});}}
      if(action==='content-list'){const epoch=client.epoch,d=await client.request('/api/admin/content');if(epoch!==client.epoch)return;contentData=d.content||[];render();}
      if(action==='content-publish'||action==='content-withdraw'){if(!confirm(action==='content-publish'?'Bạn đã duyệt nhận định, nước mẫu và quyền dùng nguồn? Xuất bản cho người học?':'Tạm gỡ bài này khỏi danh sách luyện?'))return;const current=contentData?.find(p=>p.id===value);if(!current)throw new Error('Tải lại nội dung trước khi thay đổi.');const epoch=client.epoch;await client.request('/api/admin/content/'+encodeURIComponent(value),{method:'PATCH',body:{status:action==='content-publish'?'published':'withdrawn',version:current.version}});const d=await client.request('/api/admin/content');if(epoch!==client.epoch)return;contentData=d.content||[];await loadPublished();render();}
    } catch(e) {toast(e.message);} finally {target.disabled=false;}
  });
  document.addEventListener('click',e=>{const a=e.target.closest('a[href="#account"]');if(a&&route()[0]!=='account')accountReturn=location.hash||'#home';});
  window.addEventListener('online',()=>{if(client.session.authenticated)client.flush();});
  // A phone can freeze a page right after hiding it: send unsaved work now. On return, check the session at once.
  document.addEventListener('visibilitychange',async()=>{
    if(document.hidden){clearTimeout(timer);client.flush();return;}
    const user=sessionUser()?.id;await checkSession();
    checkPage(user===sessionUser()?.id);   // Not when the session just ended: the page says why, and reloads after the sign-in.
  });
  // Tabs of one account share this machine's copy, and app.js has already taken the state another tab wrote.
  window.addEventListener('storage',event=>{
    if(!ready||!client.session.authenticated)return;
    if(event.key===KEY&&event.newValue===null){
      // That tab signed out, or cleared its data. This tab is empty now and must never send that as the account's
      // progress: it saves nothing until the server says who is signed in, once the other tab has had time to save.
      ready=false;booting=true;clearTimeout(timer);render();setTimeout(recheckAccount,1500);return;
    }
    if(event.key!==KEY+'-sync'||client.pending||client.conflict)return;
    try{
      const sync=JSON.parse(event.newValue);if(!sync||sync.dirty||!(sync.revision>client.revision))return;
      const saved=CC.preferences(JSON.parse(localStorage.getItem(KEY)||'null')?.preferences),changed=JSON.stringify(saved)!==JSON.stringify(prefs);
      client.revision=sync.revision;prefs=saved;markClean();if(changed)render();
    }catch{}
  });
  window.addEventListener('hashchange',()=>{if(route()[0]==='admin'&&['admin','report'].includes(sessionUser()?.role))loadAdmin();});
  return {init,save:saveState,refreshChrome,snapshot,sessionUser,account,admin,editor,help,privacy,terms,feedbackForm,reportForm,loadAdmin};
})();
CCCloudUI.init();
