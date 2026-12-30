/* V6 presentation layer. Rules, reflection gates and authentication stay in their owners. */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CCV6UI = api;
  if (typeof document !== 'undefined' && typeof render === 'function') api.install();
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const ENTRY_KEY = 'co-chill-entry-v6';
  const LANGUAGE_PREFIX = 'co-chill-interface-language-v6:';
  const dictionary = {
    'Trang chủ':'Home', 'Chơi':'Play', 'Chơi cờ':'Play Xiangqi', 'Bài học':'Lessons',
    'Ván của tôi':'My games', 'Ôn tập':'Review', 'Hành trình học':'Learning journey',
    'Tiến độ':'Progress', 'Cách học & luật':'How to learn & rules', 'Cài đặt':'Settings',
    'Về Cờ Chill':'About Cờ Chill', 'Của tôi':'My space', 'Góc của bạn':'Your space',
    'Tiến độ & hồ sơ':'Progress & profile', 'CHƠI · SUY NGHĨ · TIẾN BỘ':'PLAY · REFLECT · IMPROVE',
    'Mỗi lần hiểu thêm một chút.':'Learn a little more each time.',
    'Đăng nhập / đăng ký':'Sign in / register', 'Quản trị':'Administration', 'Trợ giúp':'Help',
    'Cài đặt & dữ liệu':'Settings & data',
    '♪ Âm thanh bật':'♪ Sound on', '♪ Âm thanh tắt':'♪ Sound off',
    '← Quay lại':'← Back', 'Bản thử nghiệm':'Preview', 'Đăng nhập':'Sign in',
    'Tạo tài khoản':'Create an account', 'Tài khoản Cờ Chill':'Cờ Chill account',
    'Giữ ván cờ và tiến độ khi đổi máy.':'Keep your games and progress across devices.',
    'Chào bạn trở lại':'Welcome back', 'Bắt đầu một hành trình':'Start your journey',
    'Tên đăng nhập':'Username', 'Mật khẩu':'Password', 'Tên hiển thị':'Display name',
    'Mật khẩu · ít nhất 10 ký tự':'Password · at least 10 characters',
    'Ví dụ: co_thu_07':'Example: co_thu_07', '6 chữ số':'6 digits',
    'Tên hiển thị (không cần tên thật)':'Display name (your real name is not required)',
    'Mã xác thực quản trị (nếu có)':'Administrator verification code (if applicable)',
    'Quên mật khẩu?':'Forgot your password?', 'Đăng nhập →':'Sign in →',
    'Chưa kết nối máy chủ tài khoản':'Account service is unavailable',
    'Bản web tĩnh vẫn chơi và học trên máy này. Tài khoản cần chạy cùng API Cờ Chill. Nếu bạn đã mở đúng máy chủ, hãy thử kết nối lại.':'You can play and learn on this device. Accounts need the Cờ Chill account service. If this is the main website, try reconnecting.',
    'học với chế độ khách':'learn as a guest',
    'Chưa dùng email hoặc tài khoản mạng xã hội. Không yêu cầu ngày sinh hay số điện thoại.':'This version uses a username and password. Your date of birth and phone number are not required.',
    'Tôi đã đọc':'I have read', 'cách lưu và xóa dữ liệu':'how data is saved and deleted',
    '. Một tài khoản chỉ có một phiên đăng nhập đang hoạt động.':'. Each account can have one active sign-in session.',
    'Bản này chưa có email khôi phục. Liên hệ chủ website để xác minh quyền sở hữu; không tạo tài khoản mới với kỳ vọng tự nhận lại dữ liệu cũ.':'Email recovery is not available in this version. Contact the website owner to verify ownership; a new account will not automatically recover old progress.',
    'Thử kết nối lại':'Try again', 'Đăng xuất':'Sign out', 'Đồng bộ ngay':'Sync now',
    'Xuất dữ liệu tài khoản':'Export account data', 'Xuất dữ liệu cá nhân':'Export my data',
    'Xem / chuyển dữ liệu khách':'Review / transfer guest data',
    'Xóa tài khoản và dữ liệu':'Delete account and data', 'Xóa tài khoản của tôi':'Delete my account',
    'Nhập mật khẩu để xác nhận':'Enter your password to confirm',
    'Chọn cách hiển thị thoải mái cho bạn.':'Make this space comfortable for you.',
    'Giao diện và bàn cờ':'Appearance & board', 'Chủ đề':'Theme', 'Sáng ấm':'Warm light',
    'Trắng lạnh':'Cool light', 'Tối':'Dark', 'Tên quân':'Piece labels', 'Chữ Hán':'Chinese characters',
    'Tiếng Việt':'Vietnamese', 'Cỡ chữ':'Text size', 'Dễ đọc':'Standard', 'Lớn hơn':'Larger',
    'Mức tự chọn':'Preferred level', 'Chưa biết chơi':'New to Xiangqi', 'Mới biết luật':'Learning the rules',
    'Đã biết chơi':'Familiar with the game', 'Giọng hướng dẫn':'Coaching tone',
    'Trung tính':'Neutral', 'Bạn học cùng':'Study companion', 'Bật âm thanh nhẹ':'Enable gentle sounds',
    'Lưu tùy chọn':'Save preferences', 'Dữ liệu và quyền riêng tư':'Data & privacy',
    'Khách lưu trên trình duyệt. Khi đăng nhập, tiến độ được đồng bộ vào tài khoản; xem trạng thái lưu ở đầu trang.':'Guest progress stays in this browser. When signed in, progress syncs to your account; check the save status at the top.',
    'Không gửi ván hoặc câu trả lời để huấn luyện. Bản xuất không chứa đáp án ẩn của bài tập.':'Games and answers are not sent for training. Exports do not include hidden puzzle solutions.',
    'File xuất đọc được và nhập lại được vào Cờ Chill; không kèm đáp án ẩn. Xóa dữ liệu không thể hoàn tác.':'The export can be read and imported back into Cờ Chill; it contains no hidden answers. Deleting data cannot be undone.',
    'Âm thanh được tổng hợp trên thiết bị. Không sử dụng âm thanh từ ứng dụng khác.':'Sounds are generated on your device. No audio from other apps is used.',
    'Tài khoản, xuất và xóa dữ liệu':'Account, export & delete data',
    'Xóa lịch sử học và lịch ôn':'Delete learning history & review schedule',
    'Xóa toàn bộ dữ liệu':'Delete all data', 'Quay về hồ sơ →':'Back to profile →',
    'Giao diện và dữ liệu →':'Appearance & data →', 'Tài khoản & đồng bộ →':'Account & sync →',
    'Góc cá nhân':'Personal space', 'Lưu tên':'Save name', 'Tiến độ của bạn':'Your progress',
    'Ngôn ngữ giao diện':'Interface language',
    'Nền giấy dó, sơn đỏ và gỗ bàn cờ.':'Rice paper, lacquer red and board wood.',
    'Sắc xanh trầm trên nền xám lạnh.':'Muted blue on a cool slate background.',
    'Nền tối dịu, quân cờ dễ phân biệt.':'A calm dark surface with distinct pieces.',
    'Chọn màu để xem ngay. Tùy chọn được lưu cùng hồ sơ hiện tại.':'Preview a theme instantly. Preferences are saved for the current profile.',
    'Chọn cách bắt đầu':'Choose how to begin', 'Chơi một ván, học từ nước đi của mình.':'Play a game. Learn from your own moves.',
    'Một không gian để chơi, suy nghĩ và tiến bộ.':'A space to play Xiangqi (Chinese chess), reflect and improve.',
    'Tiếp tục với tài khoản':'Continue with an account', 'Đăng nhập hoặc tạo tài khoản':'Sign in or create an account',
    'Lưu tiến độ và tiếp tục trên thiết bị khác.':'Save your progress and continue on another device.',
    'Tiếp tục với tư cách khách':'Continue as a guest', 'Bắt đầu ngay trên thiết bị này.':'Start here on this device.',
    'Tiến độ khách được lưu trong trình duyệt này.':'Guest progress is saved in this browser.',
    'Bản xem trước chưa có dịch vụ tài khoản. Bạn có thể chơi và học với chế độ khách.':'Account services are not available in this preview. You can play and learn as a guest.',
    'Cách lưu dữ liệu':'How data is saved', 'Chơi · Suy nghĩ · Tiến bộ':'Play · Reflect · Improve',
    'Ván của bạn đang tiếp tục':'Your game is in progress', 'Bài học của bạn vẫn ở đây':'Your lesson is waiting',
    'Bắt đầu bằng một thế cờ nhỏ':'Start with a position', 'Tiếp tục ván →':'Continue game →',
    'Ôn hôm nay →':'Review today →', 'Tiếp tục →':'Continue →', 'Bắt đầu chơi →':'Start playing →',
    'Ôn một chút, rồi tiếp tục hành trình.':'Review a position, then continue your journey.',
    'Câu trả lời và bước đang làm đã được giữ lại.':'Your answers and current step have been saved.',
    'Khoảng 3–5 phút · Không cần tài khoản':'About 3–5 minutes · No account required',
    'Một ván với máy, hoặc cùng một người bạn trên thiết bị này.':'Play the computer or a friend on this device.',
    'Từ ý tưởng khai cuộc đến cách nhìn một thế cờ.':'From opening ideas to understanding a position.',
    'Trở lại những khoảnh khắc đáng học từ ván của bạn.':'Return to learning moments from your own games.',
    'Tiếp tục bài đang dở và luyện lại khi đến hẹn.':'Resume unfinished work and revisit it when due.',
    'Máy nhẹ · Hai người':'Basic bot · Two players', 'Theo nhịp của bạn':'At your own pace',
    'hình đã luyện':'positions practised', 'ván đã lưu':'games saved', 'lần tự nhìn lại':'session reflections',
    'Không có lời giải trước khi bạn suy nghĩ.':'Reflect before seeing the answer.',
    'Tìm hiểu cách học ↗':'Explore the learning flow ↗',
    'Học một ý tưởng, rồi đặt nó vào một thế cờ cụ thể.':'Learn an idea, then use it on the board.',
    'Khai cuộc':'Opening', 'Trung cuộc':'Middlegame', 'Tàn cuộc':'Endgame', 'Luyện':'Practise',
    'Xem hướng dẫn →':'View lesson →', 'Chọn bài':'Choose a lesson', 'Xem luật':'View rules',
    'Mở lịch ôn':'Open reviews', 'Cần học tiếp':'Continue learning', 'Đến hạn ôn':'Due for review',
    'Cơ bản':'Basic', 'Trung cấp':'Intermediate', 'Nâng cao':'Advanced',
    'Độ khó':'Difficulty', 'Chiến thuật':'Tactic', 'Tất cả':'All',
    'Gửi suy nghĩ & nước đi':'Submit reflection & move', 'Gửi câu trả lời':'Submit answers',
    'Tạm dừng':'Pause', 'Thử lại':'Retry', 'Xem lời giải':'View explanation',
    'Nước trước':'Previous move', 'Nước tiếp':'Next move', 'Lật bàn':'Flip board',
    'Đầu hàng':'Resign', 'Xin thua':'Resign', 'Cầu hòa':'Offer a draw', 'Xin hòa':'Offer a draw',
    'Đồng ý hòa':'Accept draw', 'Từ chối':'Decline', 'Tái đấu':'Rematch',
    'Chơi với máy':'Play the computer', 'Hai người một máy':'Two players on one device',
    'Trực tuyến':'Online', 'Tạo phòng':'Create room', 'Vào phòng':'Join room',
    'Mã phòng':'Room code', 'Phòng cộng đồng':'Community lobby', 'Ký phổ':'Moves',
    'Bắt đầu ván':'Start game', 'Thời gian':'Time control', 'Màu quân':'Your side',
    'Đỏ':'Red', 'Đen':'Black', 'Ngẫu nhiên':'Random', 'Không giới hạn':'Unlimited',
    'Gửi phản hồi':'Send feedback', 'Vấn đề bạn gặp':'What happened?',
    'Câu hỏi / lời giải':'Question / explanation', 'Luật hoặc nước đi':'Rules or moves',
    'Giao diện / thao tác':'Interface / interaction', 'Tài khoản / đồng bộ':'Account / sync',
    'Khác':'Other', 'Mô tả · điều xảy ra và điều bạn mong đợi':'Describe what happened and what you expected',
    'Đang kiểm tra kết nối':'Checking connection', 'Khách · lưu trên máy này':'Guest · saved on this device',
    'Chế độ khách · chưa có máy chủ tài khoản':'Guest mode · account service unavailable',
    'Đang tải tiến độ':'Loading progress', 'Đã đồng bộ':'Synced',
    'Có thay đổi chưa đồng bộ':'Changes waiting to sync', 'Đang đồng bộ…':'Syncing…',
    'Mất kết nối · nháp vẫn ở máy này':'Offline · draft kept on this device',
    'Có hai bản tiến độ · mở Tài khoản để gộp':'Two copies of your progress · open Account to merge them',
    'Phiên đăng nhập đã kết thúc':'Your sign-in session has ended',
    'Khách · lưu trên thiết bị':'Guest · saved on this device',
    'Đang mở Cờ Chill và kiểm tra phiên đăng nhập…':'Opening Cờ Chill and checking your session…',
    'Đến nội dung chính':'Skip to content', 'Bật / tắt âm thanh':'Toggle sound',
    'Điều hướng chính':'Main navigation',
    'Điều hướng điện thoại':'Mobile navigation', 'Bốn khu vực chính':'Four main areas'
  };
  const icons = {
    play:'<path d="M7 3h10v4h-2v3l4 8v3H5v-3l4-8V7H7zM5 18h14M9 7h6"/>',
    lessons:'<path d="M12 5C8 2 4 3 3 4v16c3-1 6-1 9 1 3-2 6-2 9-1V4c-1-1-5-2-9 1zm0 0v16M6 8h3M15 8h3"/>',
    history:'<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2"/>',
    review:'<path d="M8 3h8v3H8zM8 5H5v16h14V5h-3M8 12l2 2 5-5M8 18h8"/>',
    user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
    guest:'<circle cx="12" cy="9" r="4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2M4 3l2 2M20 3l-2 2"/>',
    pencil:'<path d="m4 16 11-11 4 4L8 20H4zM13 7l4 4M16 4l1-1a2 2 0 0 1 3 3l-1 1"/>',
    question:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 5M12 17h.01"/>',
    language:'<path d="M3 5h11M8 3v2M5 5c0 5 3 8 7 10M12 5c0 5-3 8-7 10M13 21l4-11 4 11M15 17h4"/>',
    palette:'<circle cx="12" cy="12" r="9"/><circle cx="8" cy="8" r="1"/><circle cx="14" cy="6" r="1"/><circle cx="18" cy="11" r="1"/><path d="M6 14h4v5"/>'
  };
  let installed = false, language = 'vi', scope = 'guest', guestSelected = false, linked = null;
  const memoryLanguages = new Map(), originalText = new WeakMap(), originalAttributes = new WeakMap();
  let originalTitle = null, decorating = false, shownPage = null;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const languageKey = user => LANGUAGE_PREFIX + (user?.id ? 'account:'+encodeURIComponent(String(user.id)) : 'guest');
  const shouldShowEntry = ({booting=false,user=null,guest=false,page='home'}={}) => !booting && !user && !guest && !['account','privacy','terms','position','help'].includes(page);
  function icon(name) { return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${icons[name] || icons.question}</svg>`; }
  function legacyTranslate(text) {
    const raw = String(text), trimmed = raw.trim();
    let result = dictionary[trimmed];
    if (!result) {
      let m;
      if ((m=trimmed.match(/^(\d+) hình cờ · (\d+) kỹ năng$/))) result=`${m[1]} positions · ${m[2]} skills`;
      else if (trimmed.startsWith('Tài khoản · ')) result='Account · '+translate(trimmed.slice(12),'en');
    }
    return result ? raw.replace(trimmed,result) : raw;
  }
  function translate(text, lang = language) {
    if (lang !== 'en') return text;
    const english = root.CCI18nEN;
    return english ? english.translate(text, legacyTranslate) : legacyTranslate(text);
  }
  function storageRead(key) { try { return root.localStorage?.getItem(key); } catch { return null; } }
  function storageWrite(key,value) { try { root.localStorage?.setItem(key,value); return true; } catch { return false; } }
  function currentUser() { return root.CCCloudUI?.sessionUser?.() || null; }
  // ?lang=en or ?lang=vi in the address, for a link shared with other readers: it wins for this visit and saves nothing.
  function linkLanguage() {
    try { const value=new URLSearchParams(root.location.search).get('lang'); return ['vi','en'].includes(value) ? value : null; } catch { return null; }
  }
  // Pressing VI or EN takes over: the address drops ?lang, so a reload keeps that choice.
  function forgetLink() {
    if (!linked) return;
    linked=null;
    try { const url=new URL(root.location.href); url.searchParams.delete('lang'); root.history.replaceState(root.history.state,'',url); } catch {}
  }
  // The English texts are a quarter of what the page would download, so they come only when English is chosen. index.html
  // names the two files with their versions, in script elements that a browser does not run. Until they are here the page
  // stays in Vietnamese; a page that opens in English is covered in the meantime (language-start.js).
  let englishTask=null, englishFailedAt=0;
  const covered=()=>!!document.documentElement?.classList?.contains?.('opening-en');
  const uncover=()=>document.documentElement?.classList?.remove?.('opening-en');
  const englishFiles=()=>[...(root.document?.querySelectorAll?.('script[data-english]')||[])].map(tag=>tag.getAttribute('src'));
  const englishMissing=()=>!(root.CCI18nEN&&root.CCContentEN)&&englishFiles().length>0;
  function addEnglish() {
    if(root.CCI18nEN&&root.CCContentEN)root.CCI18nEN.addEntries([...Object.values(root.CCContentEN).map(entry=>[entry.vi,entry.en]),...(root.CCModel?.pairs()||[]),...(root.CCTree?.pairs()||[]),...(root.CCCurriculum?.chapters||[]).flatMap(chapter=>root.CCCurriculum.textPairs?.(chapter.id)||[])]);
  }
  function loadEnglish(pressed=false) {
    if(englishTask||(!pressed&&Date.now()-englishFailedAt<60000))return;
    englishTask=Promise.all(englishFiles().map(src=>new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src=src;script.onload=resolve;script.onerror=()=>reject(new Error('Could not load '+src));document.head.appendChild(script);
    }))).then(()=>{if(englishMissing())throw new Error('The English texts are incomplete');addEnglish();}).catch(()=>{
      englishFailedAt=Date.now();
      if(typeof toast==='function')toast('English could not be loaded. Check your connection, then press EN again.');
    }).then(()=>{englishTask=null;uncover();refresh();showLetters();});
  }
  // The language to show now for the one that is wanted.
  function available(wanted,pressed=false) {
    if(wanted!=='en'||!englishMissing())return wanted;
    loadEnglish(pressed);return covered()?'en':'vi';
  }
  function showLetters() { root.document?.querySelectorAll?.('[data-letter]').forEach(label=>{label.textContent=language==='en'?label.dataset.letter:label.dataset.name;}); }
  function readLanguage() {
    const nextScope = languageKey(currentUser());
    // While the account is still being checked the page keeps the language it was opened in (language-start.js).
    const checking = typeof booting !== 'undefined' && booting && document.documentElement?.lang === 'en';
    const stored = linked || memoryLanguages.get(nextScope) || (checking ? 'en' : storageRead(nextScope));
    scope = nextScope; language = available(stored === 'en' ? 'en' : 'vi');
    if (document.documentElement) document.documentElement.lang=language;
    return language;
  }
  function setLanguage(value) {
    if (!['vi','en'].includes(value)) return false;
    forgetLink();
    scope=languageKey(currentUser()); memoryLanguages.set(scope,value); storageWrite(scope,value); language=available(value,true);
    refresh(false);
    const said=document.getElementById('said'); if(said)said.textContent='';   // spoken in the other language
    showLetters();
    return true;
  }
  function textNodes(node) {
    if (!node) return;
    if (node.nodeType===1 && (node.hasAttribute('data-no-translate') || /^(SCRIPT|STYLE)$/.test(node.tagName))) return;
    if (node.nodeType===3) {
      const previous=originalText.get(node), raw=node.nodeValue;
      const source=previous && raw===previous.displayed ? previous.source : raw;
      const displayed=translate(source);
      if (displayed!==raw) node.nodeValue=displayed;
      originalText.set(node,{source,displayed}); return;
    }
    if (node.nodeType===1) {
      translateAttributes(node);
      if(/^(INPUT|TEXTAREA)$/.test(node.tagName))return;
    }
    for (const child of Array.from(node.childNodes || [])) textNodes(child);
  }
  function translateAttributes(node) {
    const memory=originalAttributes.get(node)||{};
    for (const attribute of ['aria-label','title','placeholder','alt']) {
      const raw=node.getAttribute(attribute); if (!raw) continue;
      const previous=memory[attribute], source=previous && raw===previous.displayed?previous.source:raw, displayed=translate(source);
      if(raw!==displayed)node.setAttribute(attribute,displayed);
      memory[attribute]={source,displayed};
    }
    originalAttributes.set(node,memory);
  }
  function translateElement(node) {
    if (!node?.getAttribute || node.closest?.('[data-no-translate]')) return;
    textNodes(node);
  }
  function markUserText(node, value, prefix='') {
    if(!node||!value||!document.createElement||!node.replaceChildren)return;
    if(typeof node.querySelectorAll==='function'&&[...node.querySelectorAll('[data-no-translate]')].some(item=>item.textContent===value))return;
    const raw=node.textContent, start=prefix+value;
    if(!raw.startsWith(start))return;
    const marker=document.createElement('span');
    marker.setAttribute('data-no-translate','');
    marker.textContent=value;
    const suffix=raw.slice(start.length);
    node.replaceChildren();
    if(prefix)node.append(document.createTextNode(prefix));
    node.append(marker,document.createTextNode(suffix));
  }
  function markUserContent(main) {
    const page=typeof route==='function'?route()[0]:'';
    const user=currentUser();
    if(user?.username)markUserText(document.getElementById('account-link'),user.username,'Tài khoản · ');
    if (page==='account') {
      markUserText(main.querySelector?.('div.next-up > div > strong'),user?.displayName||user?.username||'');
      markUserText(main.querySelector?.('div.next-up > div > p'),user?.username||'','@');
    }
    if (page==='admin') {
      main.querySelectorAll?.('.table-scroll tbody td:first-child b, .table-scroll tbody td:first-child small')
        .forEach(node => { if(!node.hasAttribute('data-no-translate'))node.setAttribute('data-no-translate',''); });
      const feedback=[...(main.querySelectorAll?.('section.panel')||[])].find(section => section.querySelector('h2')?.textContent.trim()==='Phản hồi');
      feedback?.querySelectorAll('article.explanation-section > p:nth-of-type(2), article.explanation-section > small')
        .forEach(node => { if(!node.hasAttribute('data-no-translate'))node.setAttribute('data-no-translate',''); });
    }
  }
  function translateTitle() {
    const raw=document.title, source=originalTitle&&raw===originalTitle.displayed?originalTitle.source:raw, displayed=translate(source);
    if(raw!==displayed)document.title=displayed;
    originalTitle={source,displayed};
  }
  function decorationRoots() {
    return ['#main','#page-tabs','header','#sidebar','.mobile-nav','footer','.account-strip','#storage-warning','#toast','.skip-link','#board-help','#safety-dialog']
      .map(selector=>document.querySelector(selector)).filter(Boolean);
  }
  function languageControls() {
    return `<span class="v6-language-control" role="group" aria-label="Ngôn ngữ giao diện">${icon('language')}<button type="button" data-v6-action="language" data-value="vi" lang="vi" aria-pressed="${language==='vi'}" aria-label="VI · Tiếng Việt">VI</button><button type="button" data-v6-action="language" data-value="en" lang="en" aria-pressed="${language==='en'}" aria-label="EN · English">EN</button></span>`;
  }
  function cover() {
    return '<div class="v6-cover"><img src="cover-co-chill.webp?v=d64c4ead" width="1200" height="800" alt="Cờ Chill · bàn cờ tướng và quân cờ" fetchpriority="high"></div>';
  }
  // Pet Chill, the mascot: decorative, so screen readers skip it.
  function mascot(mood='happy') {
    return `<img class="pet-chill" src="${mood==='think'?'pet-chill-think.svg?v=56abc932':'pet-chill.svg?v=61f375a1'}" width="120" height="120" alt="" aria-hidden="true">`;
  }
  // The first screen answers three questions before it asks for anything: what this is, who it is for, how to start.
  function entryHTML(available) {
    const forWhom=[['P','Bạn chưa biết chơi','Học từng quân cờ bằng hình, đi thử ngay trên bàn.'],['H','Bạn hay thua mà không rõ vì sao','Sau ván, thấy đúng nước làm mình mất quân.'],['R','Bạn muốn tiến bộ đều','Nước từng đi hỏng quay lại đúng lúc để ôn.']];
    return `<section class="v6-entry"><div class="v8-entry-top"><div class="v8-entry-copy"><p class="eyebrow">CỜ CHILL · HỌC CỜ TƯỚNG</p><h1>Học cờ tướng từ chính nước bạn đi sai.</h1><p class="lead">Chơi một ván. Cờ Chill tìm nước đáng học nhất trong ván đó, để bạn tự nghĩ ra nước tốt hơn trước khi xem lời giải.</p><button type="button" class="primary" data-v6-action="guest">Bắt đầu ngay →</button><p class="subtle">Miễn phí, không cần tài khoản. Tiến độ khách được lưu trong trình duyệt này.</p><p class="v8-entry-account"><span>Muốn học trên nhiều thiết bị?</span> ${available?'<a href="#account" class="secondary">Đăng nhập hoặc tạo tài khoản</a>':'<button class="secondary" type="button" disabled>Đăng nhập hoặc tạo tài khoản</button>'}</p>${!available?'<p class="v6-entry-notice" role="status">Bản xem trước chưa có dịch vụ tài khoản. Bạn có thể chơi và học với chế độ khách.</p>':''}</div><div class="demo" data-demo></div></div><ul class="v8-entry-for">${forWhom.map(([piece,title,copy])=>`<li>${root.CCPieces?.picture(piece,'han')||''}<p><b>${title}</b> <span>${copy}</span></p></li>`).join('')}</ul><div class="v6-entry-footer"><a href="#privacy">Cách lưu dữ liệu</a><a href="#help">Trợ giúp</a></div></section>`;
  }
  function themePicker(selected) {
    const descriptions={warm:'Nền giấy dó, sơn đỏ và gỗ bàn cờ.',cool:'Sắc xanh trầm trên nền xám lạnh.',dark:'Nền tối dịu, quân cờ dễ phân biệt.'};
    const labels={warm:'Sáng ấm',cool:'Trắng lạnh',dark:'Tối'};
    return `<fieldset class="v6-theme-fieldset"><legend>Chủ đề</legend><div class="v6-theme-picker">${['warm','cool','dark'].map(theme=>`<label class="v6-theme-option"><input type="radio" name="theme" value="${theme}" ${selected===theme?'checked':''}><span class="v6-theme-preview ${theme}" aria-hidden="true"><span class="v6-preview-sidebar"></span><span class="v6-preview-card"></span><span class="v6-preview-button"></span></span><strong>${labels[theme]}</strong><small>${descriptions[theme]}</small></label>`).join('')}</div><p class="subtle">Chọn màu để xem ngay. Tùy chọn được lưu cùng hồ sơ hiện tại.</p></fieldset>`;
  }
  function decorateMain() {
    if(decorating)return;
    decorating=true;
    try {
    const main=document.getElementById('main');
    if (!main) return;
    const page=typeof route==='function'?route()[0]:'home';
    const gated=shouldShowEntry({booting:typeof booting!=='undefined'&&booting,user:currentUser(),guest:guestSelected,page});
    document.body?.classList?.toggle('v6-entry-active',gated);
    // Another layer may have added its list to the page after the start screen went up: the start screen stands alone.
    if (gated && !(main.querySelector?.('.v6-entry') && main.children?.length===1)) {
      const available=!!root.CCCloudUI?.snapshot?.().client?.available;
      main.innerHTML=entryHTML(available);
      document.title='Chọn cách bắt đầu · Cờ Chill';
    }
    root.CCBeginner?.demo?.();
    markUserContent(main);
    for(const element of decorationRoots())translateElement(element);
    for(const element of document.querySelectorAll('[data-v6-action="language"]'))element.setAttribute('aria-pressed',String(element.dataset.value===(englishTask&&!covered()?memoryLanguages.get(scope)||language:language)));
    translateTitle();
    } finally {
      decorating=false;
    }
  }
  function refresh(reload=true) {
    if (reload) readLanguage();
    else if (document.documentElement) document.documentElement.lang=language;
    decorateMain();
  }
  function install() {
    if (installed) return; installed=true;
    guestSelected=storageRead(ENTRY_KEY)==='guest'; linked=linkLanguage(); readLanguage();
    const baseHome=home, baseSettings=settings, baseRender=render;
    home=function v6Home() {
      // The first visit asks one question instead of showing everything (beginner-ui.js).
      const welcome=root.CCBeginner?.welcome?.();
      if(welcome)return `<div class="v6-home v7-home">${welcome}</div>`;
      const old=baseHome();
      const rest=old.replace(/<section class="home-intro">[\s\S]*?<\/section>/,'');
      let cardIndex=0;
      // Each area gets a carved piece: 俥 play, 書 lessons, 譜 game records, 習 review.
      const decorated=rest.replace(/<span class="tile-symbol">[\s\S]*?<\/span>/g,()=>`<span class="tile-symbol v7-medal" aria-hidden="true">${['俥','書','譜','習'][cardIndex++]}</span>`);
      const grid=decorated.indexOf('<section class="home-grid"'),bottom=decorated.indexOf('<div class="home-bottom">');
      if(grid<0||bottom<0)return `<div class="v6-home">${cover()}<div class="v6-home-content">${decorated}</div></div>`;
      // v6-learning-ui appends the unfinished multi-move exercise after the stats; it joins the main column.
      const resume=decorated.indexOf('<div class="next-up">',bottom),end=resume<0?decorated.length:resume;
      const level=typeof prefs!=='undefined'&&Number.isInteger(prefs.botLevel)?prefs.botLevel:2,auto=typeof prefs==='undefined'||prefs.botAutoLevel!==false;
      const levels=[1,2,3,4,5,6,7].map(n=>`<span class="${n<level?'done':n===level?'current':''}">${n}</span>`).join(''),levelLabel='Cấp '+level;
      const rail=`<aside class="v7-home-rail"><section class="panel v7-rail-card"><div class="v7-rail-head"><h2>Máy của bạn</h2><span class="pill">chưa hiệu chỉnh</span></div><div class="v7-levels" role="img" aria-label="${levelLabel}">${levels}</div><p class="subtle"><span>${auto?'Tự đổi cấp: bật.':'Tự đổi cấp: tắt.'}</span> <span>Cấp dùng cho máy chủ, cần tài khoản.</span></p><a class="secondary" href="#play">Chơi với máy →</a></section><section class="panel v7-rail-card v7-online"><span class="v7-medal" aria-hidden="true">對</span><div><h2>Chơi trực tuyến</h2><p class="subtle">Phòng mời bạn · ghép cộng đồng</p></div><a class="primary" href="#online">Tìm người chơi →</a></section><section class="panel v7-rail-card v7-stats">${decorated.slice(bottom,end)}</section></aside>`;
      return `<div class="v6-home v7-home"><section class="v7-hero">${cover()}<div class="v7-hero-body"><span class="v7-hero-pet">${mascot()}</span><section class="v6-home-copy"><p class="eyebrow">Chơi · Suy nghĩ · Tiến bộ</p><h1>Chơi một ván, học từ nước đi của mình.</h1></section></div></section><div class="v6-home-content v7-home-layout"><div class="v7-home-main">${decorated.slice(0,grid)}${decorated.slice(end)}${decorated.slice(grid,bottom)}</div>${rail}</div></div>`;
    };
    settings=function v6Settings() {
      const old=baseSettings();
      const theme=typeof prefs!=='undefined'?prefs.theme:'warm';
      const updated=old.replace(/<label class="field"><span>Chủ đề<\/span><select name="theme"[\s\S]*?<\/select><\/label>/,themePicker(theme));
      return updated.replace('<div class="settings-grid grid-2">',`<section class="v6-language-panel panel"><div><h2>Ngôn ngữ giao diện</h2><p class="subtle">Chọn ngôn ngữ cho toàn bộ giao diện và bài học.</p></div>${languageControls()}</section><div class="settings-grid grid-2">`);
    };
    // The page is rebuilt on every change: a section that the reader opened stays open while the page is the same.
    render=function v6Render(){
      const sections=()=>[...(document.getElementById('main')?.querySelectorAll?.('details')||[])],name=item=>item.querySelector('summary')?.textContent,page=root.location?.hash;
      const open=new Map(page===shownPage?sections().map(item=>[name(item),item.open]):[]);
      baseRender();refresh();shownPage=page;
      for(const item of sections())if(open.has(name(item)))item.open=open.get(name(item));
    };
    if(root.confirm){
      const confirmDialog=root.confirm.bind(root);
      root.confirm=message=>confirmDialog(translate(message));
    }
    if(root.alert){
      const alertDialog=root.alert.bind(root);
      root.alert=message=>alertDialog(translate(message));
    }
    if(root.prompt){
      const promptDialog=root.prompt.bind(root);
      root.prompt=(message,value)=>promptDialog(translate(message),value);
    }
    const header=document.querySelector('.header-actions');
    if(header&&!document.getElementById('v6-header-language')){
      const control=document.createElement('div');control.id='v6-header-language';control.innerHTML=languageControls();header.prepend(control);
    }
    document.addEventListener('click',event=>{
      const button=event.target.closest?.('[data-v6-action]'); if(!button)return;
      const action=button.dataset.v6Action;
      if(action==='language'){event.preventDefault();setLanguage(button.dataset.value);}
      if(action==='guest'){
        event.preventDefault(); if(typeof booting!=='undefined'&&booting)return;
        // Stay on the page that a link opened, such as a room invite.
        guestSelected=true;storageWrite(ENTRY_KEY,'guest');go(route().join('/'));root.scrollTo?.(0,0);
      }
    });
    document.addEventListener('change',event=>{
      if(!['theme','board','pieces'].includes(event.target.name)||!event.target.closest?.('#settings-form'))return;
      const form=event.target.closest('form'),data=new FormData(form);
      prefs=CC.preferences({...prefs,...Object.fromEntries(data.entries()),sound:data.has('sound'),autoFlip:data.has('autoFlip'),showTargets:data.has('showTargets')});
      const name=event.target.name;save();render();document.querySelector(`#settings-form [name="${name}"]`)?.focus();
    });
    root.addEventListener?.('storage',event=>{
      if(event.key===languageKey(currentUser()))refresh();
      if(event.key===ENTRY_KEY){guestSelected=event.newValue==='guest';render();}
    });
    if(typeof MutationObserver!=='undefined'){
      const observer=new MutationObserver(()=>{
        if(decorating)return;
        decorating=true;
        try {
          const main=document.getElementById('main');
          if(main)markUserContent(main);
          for(const node of decorationRoots())translateElement(node);
          translateTitle();
        } finally {
          decorating=false;
        }
      });
      for(const node of decorationRoots())observer.observe(node,{childList:true,characterData:true,attributes:true,attributeFilter:['aria-label','title','placeholder','alt'],subtree:true});
      const title=document.querySelector('head title');
      if(title)observer.observe(title,{childList:true,characterData:true,subtree:true});
    }
    addEnglish();
    render();
    if(!englishTask)uncover();
  }
  return {install,refresh,setLanguage,language:()=>language,t:translate,icon,mascot,languageKey,shouldShowEntry,entryHTML,themePicker,ENTRY_KEY};
});
