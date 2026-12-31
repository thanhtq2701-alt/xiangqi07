'use strict';
// Contract and lifecycle tests. Real browser typography/layout is checked separately.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const UI=require('../web/v6-ui.js');require('../web/i18n-en-ui.js');   // the English words: v6-ui.js has none of its own
const Cloud=require('../web/cloud-client.js');
const XQ=require('../web/xiangqi.js');
const CC={...require('../web/learning.js'),...require('../web/experience.js'),...require('../web/game-tools.js')};
const tests=[];const test=(name,fn)=>tests.push({name,fn});
const response=data=>({ok:true,status:200,headers:{get:()=> 'application/json'},json:async()=>data});
const account=id=>({authenticated:true,user:{id,username:'user_'+id,displayName:'Player '+id,role:'user'},csrf:'test-csrf'});
async function settle(){for(let i=0;i<40;i++)await Promise.resolve();}
function harness({session={authenticated:false},available=true,initialHash='#home',initialSearch='',initialStorage={},initialLanguage='vi',answer=null,scripts=[],english=[],opening=false}={}){
  const listeners={},elements=new Map(),storage=new Map(Object.entries(initialStorage)),writes=[],replaced=[];
  function element(id){if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',hidden:false,dataset:{},classList:{toggle(){}},setAttribute(){},focus(){}});return elements.get(id);}
  const fetcher=async(url,options={})=>{
    if(answer){const reply=await answer(url,options);if(reply)return reply;}
    if(url==='/api/session')return available?response(session):{ok:false,status:404,headers:{get:()=> 'text/html'},text:async()=>'<html></html>'};
    if(url==='/api/content')return response({puzzles:[]});
    if(url==='/api/state'&&options.method==='GET')return response({revision:0,state:CC.fresh()});
    if(url==='/api/state'&&options.method==='PUT')return response({revision:1});
    throw new Error('Unexpected test request '+url);
  };
  const asked=[],marks=new Set(opening?['opening-en']:[]),tags=english.map(src=>({getAttribute:()=>src}));
  const document={getElementById:element,documentElement:{dataset:{},lang:initialLanguage,classList:{contains:name=>marks.has(name),remove:name=>marks.delete(name)}},body:{classList:{toggle(){}}},querySelector:()=>null,querySelectorAll:selector=>selector==='script[data-english]'?tags:[],
    createElement:()=>({remove(){}}),head:{appendChild:script=>asked.push(script)},addEventListener:(kind,fn)=>(listeners[kind]??=[]).push(fn),hidden:false};
  const location={hash:initialHash,search:initialSearch,href:'https://example.test/'+initialSearch+initialHash};
  const sandbox={CC,XQ,FIXTURES:[],document,location,history:{state:null,replaceState:(state,title,url)=>replaced.push(String(url))},URL,URLSearchParams,console,Date,AbortController,
    CoChillCloud:{...Cloud,Client:class extends Cloud.Client{constructor(options){super({...options,fetcher});}}},
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>{writes.push({key,value});storage.set(key,value);},removeItem:key=>storage.delete(key)},
    setInterval(){},setTimeout(){return 1;},clearTimeout(){},confirm:()=>true,
    FormData:class extends Map{constructor(form){super(form.data||[]);}getAll(key){const v=this.get(key);return v===undefined?[]:[v];}},
    addEventListener(){},scrollTo(){}};
  sandbox.window=sandbox;vm.createContext(sandbox);
  for(const name of [...scripts,'app.js','v5-ui.js','v6-ui.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../web',name),'utf8'),sandbox,{filename:name});
  const texts=new Map(),arrive=()=>{sandbox.CCContentEN={x:{vi:'Xin chào quân Xe',en:'Hello, Chariot'}};sandbox.CCI18nEN={addEntries:pairs=>{for(const [vi,en] of pairs)texts.set(vi,en);},translate:text=>texts.get(text)||text};for(const script of asked)script.onload?.();};
  return {asked,marks,arrive,fail:()=>{for(const script of asked)script.onerror?.();},run:s=>vm.runInContext(s,sandbox),api:sandbox.CCV6UI,storage,writes,replaced,element,document,client:()=>sandbox.CCCloudUI.snapshot().client,
    async dispatch(kind,event){for(const listener of listeners[kind]||[])await listener(event);}};
}

test('entry is a presentation choice and never masks real account/help/privacy routes',()=>{
  assert.equal(UI.shouldShowEntry({}),true);
  for(const page of ['account','help','privacy','terms','position','van','u'])assert.equal(UI.shouldShowEntry({page}),false,page);
  assert.equal(UI.shouldShowEntry({booting:true}),false);
  assert.equal(UI.shouldShowEntry({user:{id:'A'}}),false);
  assert.equal(UI.shouldShowEntry({guest:true,page:'learn'}),false);
});
test('language keys isolate guest and account identities',()=>{
  assert.notEqual(UI.languageKey(null),UI.languageKey({id:'A'}));
  assert.notEqual(UI.languageKey({id:'A'}),UI.languageKey({id:'B'}));
  assert.equal(UI.languageKey({id:'a/b'}).endsWith('account:a%2Fb'),true);
});
test('only declared shell strings translate, lesson prose remains unchanged',()=>{
  assert.equal(UI.t('Trang chủ','en'),'Home');
  assert.equal(UI.t('  Đăng nhập  ','en'),'  Sign in  ');
  assert.equal(UI.t('27 hình cờ · 4 kỹ năng','en'),'27 positions · 4 skills');
  assert.equal(UI.t('Kiểm tra chân Mã trước khi chọn đường tiến.','en'),'Kiểm tra chân Mã trước khi chọn đường tiến.');
  assert.equal(UI.t('Trang chủ','vi'),'Trang chủ');
});
test('preview entry disables account creation when no service exists',()=>{
  const unavailable=UI.entryHTML(false),available=UI.entryHTML(true);
  assert.match(unavailable,/<button[^>]+disabled>Đăng nhập hoặc tạo tài khoản/);
  assert.doesNotMatch(unavailable,/<a href="#account"/);
  assert.match(unavailable,/data-v6-action="guest"/);
  assert.match(available,/<a href="#account"/);
  assert.doesNotMatch(available,/Google|OAuth/);
});
test('all three theme controls submit normal preference values',()=>{
  const html=UI.themePicker('cool');
  for(const theme of ['warm','cool','dark'])assert.match(html,new RegExp('name="theme" value="'+theme+'"'));
  assert.match(html,/value="cool" checked/);
  assert.equal((html.match(/ checked/g)||[]).length,1);
});
test('first visit gates home, guest choice persists without creating an account',async()=>{
  const app=harness({available:false});await settle();
  assert.match(app.element('main').innerHTML,/v6-entry/);
  const button={dataset:{v6Action:'guest'},closest(){return this;}};
  await app.dispatch('click',{target:{closest:selector=>selector==='[data-v6-action]'?button:null},preventDefault(){}});
  assert.equal(app.storage.get(UI.ENTRY_KEY),'guest');
  assert.match(app.element('main').innerHTML,/v6-home/);
  assert.equal(app.client().session.authenticated,false);
});
test('choosing guest keeps the page that a link opened, such as a room invite',async()=>{
  // The button used to lead home, so a friend who opened an invite for the first time lost the room (found 23/12/2026).
  const choose=async initialHash=>{
    const app=harness({initialHash});await settle();assert.match(app.element('main').innerHTML,/v6-entry/);
    const button={dataset:{v6Action:'guest'},closest(){return this;}};
    await app.dispatch('click',{target:{closest:selector=>selector==='[data-v6-action]'?button:null},preventDefault(){}});
    assert.equal(app.storage.get(UI.ENTRY_KEY),'guest');return app;
  };
  assert.equal((await choose('#online/012345ABCD')).run('location.hash'),'#online/012345ABCD');
  const lessons=await choose('#lessons');assert.equal(lessons.run('location.hash'),'#lessons');
  assert.doesNotMatch(lessons.element('main').innerHTML,/v6-entry|v6-home/);
  assert.equal((await choose('')).run('location.hash'),'home','without a link the home page opens, as before');
});
test('saved guest choice keeps the home cover and four actions on reload',async()=>{
  const app=harness({initialStorage:{[UI.ENTRY_KEY]:'guest'}});await settle();
  const html=app.element('main').innerHTML;
  assert.match(html,/v6-cover/);
  assert.doesNotMatch(html,/class="home-intro"/);
  for(const href of ['#play','#lessons','#mistakes','#review'])assert.ok(html.includes('href="'+href+'"'));
});
test('language changes preserve live learning state and do not call save or send passwords',async()=>{
  const app=harness({session:account('A'),initialHash:'#account'});await settle();
  app.run("state.session={puzzleId:'test-draft',stage:'reflect',answers:['Private answer','',''],candidate:'a0a1'};selected='a0';");
  const before=app.run('JSON.stringify(state.session)'),count=app.writes.length;
  assert.equal(app.api.setLanguage('en'),true);
  assert.equal(app.run('JSON.stringify(state.session)'),before);
  assert.equal(app.run('selected'),'a0');
  assert.equal(app.document.documentElement.lang,'en');
  const writes=app.writes.slice(count);
  assert.equal(writes.length,1);assert.equal(writes[0].key,UI.languageKey({id:'A'}));assert.equal(writes[0].value,'en');
  assert.equal(app.api.setLanguage('injected'),false);
});
test('one account does not inherit another account language',async()=>{
  const app=harness({session:account('A'),initialHash:'#account'});await settle();app.api.setLanguage('en');
  app.client().session=account('B');app.api.refresh();
  assert.equal(app.api.language(),'vi');
  app.client().session=account('A');app.api.refresh();
  assert.equal(app.api.language(),'en');
  app.client().session={authenticated:false};app.api.refresh();
  assert.equal(app.api.language(),'vi');
});
// language-start.js opens the page in English before anybody is known.
test('while the account is being checked the page keeps the language it was opened in; nothing is saved for it',async()=>{
  const key=UI.languageKey({id:'A'}),app=harness({session:account('A'),initialStorage:{[key]:'en'},initialLanguage:'en'});
  assert.equal(app.run('booting'),true);assert.equal(app.api.language(),'en','no Vietnamese in between');await settle();assert.equal(app.api.language(),'en');
  app.client().session={authenticated:false};app.api.refresh();assert.equal(app.api.language(),'vi','a guest does not inherit it');
  assert.deepEqual(app.writes.filter(w=>w.key.startsWith('co-chill-interface-language')),[],'no key shared between accounts');
  const other=harness({session:account('B'),initialLanguage:'en'});await settle();assert.equal(other.api.language(),'vi','an account that never chose English');
});
// A link shared with English readers: https://cochill.vn/?lang=en
test('a link with ?lang=en opens in English for this visit and saves nothing',async()=>{
  const guest=harness({initialSearch:'?lang=en'});await settle();
  assert.equal(guest.api.language(),'en');assert.equal(guest.document.documentElement.lang,'en');
  assert.deepEqual(guest.writes.filter(w=>w.key.startsWith('co-chill-interface-language')),[],'a link never changes a saved language');
  const key=UI.languageKey({id:'A'}),signedIn=harness({session:account('A'),initialSearch:'?from=readme&lang=en',initialStorage:{[key]:'vi'}});await settle();
  assert.equal(signedIn.api.language(),'en','the link still wins once the session has loaded');
  assert.equal(signedIn.storage.get(key),'vi');
  assert.equal(harness({initialSearch:'?lang=vi',initialStorage:{[UI.languageKey(null)]:'en'}}).api.language(),'vi');
});
test('only en and vi are accepted from a link; anything else keeps the saved language or Vietnamese',()=>{
  for(const initialSearch of ['','?lang=','?lang=EN','?lang=en-US','?lang=fr','?lang=%3Cb%3E','?language=en']){
    assert.equal(harness({initialSearch}).api.language(),'vi',initialSearch);
    assert.equal(harness({initialSearch,initialStorage:{[UI.languageKey(null)]:'en'}}).api.language(),'en',initialSearch);
  }
});
test('pressing VI or EN takes over from the link and cleans the address, so a reload keeps the choice',async()=>{
  const app=harness({initialSearch:'?lang=en&from=readme',initialHash:'#lessons'});await settle();
  assert.equal(app.api.language(),'en');
  assert.equal(app.api.setLanguage('vi'),true);app.api.refresh();
  assert.equal(app.api.language(),'vi');assert.equal(app.storage.get(UI.languageKey(null)),'vi');
  assert.deepEqual(app.replaced,['https://example.test/?from=readme#lessons']);
  app.client().session=account('B');app.api.refresh();
  assert.equal(app.api.language(),'vi','the link no longer applies to an account that signs in later');
});
// The English texts are two files that only an English reader downloads.
const TAGS=['content-en.js?v=1','i18n-en-ui.js?v=2'];
test('pressing EN downloads the texts, leaves the page in Vietnamese until they are here, then turns it',async()=>{
  const app=harness({english:TAGS});await settle();assert.deepEqual(app.asked,[],'a Vietnamese reader asks for nothing');
  assert.equal(app.api.setLanguage('en'),true);assert.deepEqual(app.asked.map(x=>x.src),TAGS);assert.equal(app.api.language(),'vi');assert.equal(app.document.documentElement.lang,'vi');
  assert.equal(app.storage.get(UI.languageKey(null)),'en','the choice is kept');app.api.setLanguage('en');app.api.refresh();assert.equal(app.asked.length,2,'asked once');
  app.arrive();await settle();assert.equal(app.api.language(),'en');assert.equal(app.document.documentElement.lang,'en');assert.equal(app.api.t('Xin chào quân Xe'),'Hello, Chariot');
  app.api.setLanguage('vi');app.api.setLanguage('en');assert.equal(app.api.language(),'en');assert.equal(app.asked.length,2,'not again');
});
test('whoever goes back to Vietnamese while the texts are on their way stays there',async()=>{
  const app=harness({english:TAGS});await settle();app.api.setLanguage('en');app.api.setLanguage('vi');app.arrive();await settle();
  assert.equal(app.api.language(),'vi');assert.equal(app.document.documentElement.lang,'vi');
});
test('without a connection the page stays readable in Vietnamese, says so in English, and EN can be pressed again',async()=>{
  const app=harness({english:TAGS});await settle();app.api.setLanguage('en');app.fail();await settle();
  assert.equal(app.api.language(),'vi');assert.match(app.element('toast').textContent,/^English could not be loaded/);
  app.api.refresh();assert.equal(app.asked.length,2,'the page does not ask again with every change');
  app.api.setLanguage('en');assert.equal(app.asked.length,4);app.arrive();await settle();assert.equal(app.api.language(),'en');
});
test('a page that opens in English stays covered until its texts are here, and is uncovered when they never come',async()=>{
  const open=()=>harness({english:TAGS,initialSearch:'?lang=en',initialLanguage:'en',opening:true});
  const app=open();await settle();assert.equal(app.marks.has('opening-en'),true);assert.equal(app.document.documentElement.lang,'en');app.arrive();await settle();
  assert.equal(app.marks.has('opening-en'),false);assert.equal(app.api.language(),'en');
  const lost=open();await settle();lost.fail();await settle();assert.equal(lost.marks.has('opening-en'),false);assert.equal(lost.api.language(),'vi');assert.equal(lost.document.documentElement.lang,'vi');
});
test('explanations that were opened in Vietnamese get their English too',async()=>{
  const app=harness({english:TAGS});await settle();app.run("window.CCCurriculum={chapters:[{id:'rook'},{id:'pawn'}],textPairs:id=>id==='rook'?[['Lời giải đã mở','An opened explanation']]:[]}");
  app.api.setLanguage('en');app.arrive();await settle();assert.equal(app.api.t('Lời giải đã mở'),'An opened explanation');
});
test('the start screen stands alone, even when another layer added its list above it',async()=>{
  // online-play.js refreshes before v6-learning-ui.js adds the list of #lessons, #review or #profile (found 22/12/2026).
  const app=harness({initialHash:'#lessons'});await settle();
  const main=app.element('main'),entry=main.innerHTML;assert.match(entry,/^<section class="v6-entry">/);
  main.querySelector=selector=>selector==='.v6-entry'&&main.innerHTML.includes('class="v6-entry"')?{}:null;
  main.children=[{},{}];main.innerHTML='<section>Học theo chương</section>'+entry;app.api.refresh();
  assert.equal(main.innerHTML,entry);
  main.children=[{}];main.innerHTML=entry+'<!-- same page -->';app.api.refresh();
  assert.equal(main.innerHTML,entry+'<!-- same page -->','a start screen that is already alone is not rebuilt');
});
test('the start screen names the game in English and offers the guest start first',()=>{
  assert.match(UI.t('Một không gian để chơi, suy nghĩ và tiến bộ.','en'),/Xiangqi \(Chinese chess\)/);
  assert.equal(UI.t('Chơi cờ','en'),'Play Xiangqi');
  for(const html of [UI.entryHTML(true),UI.entryHTML(false)])
    assert.ok(html.indexOf('data-v6-action="guest"')<html.indexOf('Đăng nhập hoặc tạo tài khoản'),'on a phone only the first card fits the first screen');
});
test('theme preview preserves settings values and queues account sync',async()=>{
  const app=harness({session:account('A'),initialHash:'#settings'});await settle();
  assert.match(app.element('main').innerHTML,/v6-theme-picker/);
  const form={data:[['theme','dark'],['pieces','vi'],['font','large'],['level','beginner'],['tone','friendly'],['sound','on']]};
  const target={name:'theme',closest:selector=>selector==='#settings-form'||selector==='form'?form:null};
  await app.dispatch('change',{target});
  assert.equal(app.run('prefs.theme'),'dark');assert.equal(app.run('prefs.pieces'),'vi');assert.equal(app.run('prefs.font'),'large');
  assert.equal(JSON.parse(app.client().pending).preferences.theme,'dark');
});
test('a section that the reader opened stays open when the same page is drawn again, and not on another page',async()=>{
  // The page is rebuilt on every change; before 28/12/2026 choosing the bot level closed the section it was in.
  const app=harness({initialStorage:{[UI.ENTRY_KEY]:'guest'},initialHash:'#play'});await settle();
  let sections=[];const draw=()=>sections=['Chọn máy','Nhập ván'].map(name=>({open:false,querySelector:()=>({textContent:name})}));
  const main=app.element('main');main.querySelectorAll=selector=>selector==='details'?sections:[];main.querySelector=()=>null;
  Object.defineProperty(main,'innerHTML',{configurable:true,get(){return this.html||'';},set(value){this.html=value;draw();}});
  app.run('render()');sections[1].open=true;app.run('render()');assert.deepEqual(sections.map(s=>s.open),[false,true]);
  app.run("location.hash='#settings';render()");assert.deepEqual(sections.map(s=>s.open),[false,false]);
});
test('theme preview keeps the choices that are not in the form',async()=>{
  // Found 28/12/2026: previewing a theme reset the bot level, and turned automatic board flipping back on.
  const app=harness({initialHash:'#settings'});await settle();
  app.run('prefs=CC.preferences({...prefs,botLevel:5,botAutoLevel:false,botLevelSince:1234});');
  const form={data:[['theme','dark'],['pieces','han'],['font','normal'],['level','beginner'],['tone','neutral']]};
  await app.dispatch('change',{target:{name:'theme',closest:selector=>selector==='#settings-form'||selector==='form'?form:null}});
  assert.equal(app.run('prefs.theme'),'dark');
  assert.equal(app.run('[prefs.botLevel,prefs.botAutoLevel,prefs.botLevelSince,prefs.autoFlip].join()'),'5,false,1234,false');
});

// Bot levels (J3, docs/BOT_LEVELS.md): level 2 by default, automatic change on, any level selectable.
const botGame=(i,result,level=2)=>({id:'b'+i,mode:'bot',engineChoice:'server',level,player:'w',createdAt:1000+i,moves:[],status:{over:true,winner:result==='win'?'w':result==='loss'?'b':null}});
test('bot setup offers seven uncalibrated levels, level 2 first, automatic change on',()=>{
  const app=harness();app.run("mode='bot'");const html=app.run('playSetup()');
  assert.equal((html.match(/<option value="[1-7]"[^>]*>Cấp [1-7]<\/option>/g)||[]).length,7);
  assert.match(html,/<option value="2" selected>Cấp 2<\/option>/);
  assert.match(html,/name="autoLevel" checked/);
  assert.doesNotMatch(html,/name="depth"|Mức tìm kiếm cơ bản/,'the basic search depth choice was removed (owner, 21/11/2026)');
  assert.match(html,/chưa hiệu chỉnh, không phải Elo/);
  assert.doesNotMatch(html.match(/<select name="level">.*?<\/select>/)[0],/Elo|\d{3,4}/,'levels are not ratings');
});
test('ten games with 7 wins move the level up once and say so; switched off, nothing changes',()=>{
  const app=harness();app.run("mode='bot'");
  app.run(`state.games=${JSON.stringify([...Array(10)].map((_,i)=>botGame(i,i<7?'win':'loss')))}`);
  const html=app.run('playSetup()');
  assert.equal(app.run('prefs.botLevel'),3);
  assert.ok(app.run('prefs.botLevelSince')>1000);
  assert.match(html,/Đã đổi sang cấp 3 sau 10 ván gần nhất ở cấp 2: 7 thắng, 3 thua\./);
  assert.match(html,/<option value="3" selected>Cấp 3<\/option>/);
  app.run('playSetup()');assert.equal(app.run('prefs.botLevel'),3,'the same games are not counted twice');
  const off=harness();off.run("mode='bot';prefs=CC.preferences({botAutoLevel:false})");
  off.run(`state.games=${JSON.stringify([...Array(10)].map((_,i)=>botGame(i,'loss')))}`);off.run('playSetup()');
  assert.equal(off.run('prefs.botLevel'),2);
});
test('a server bot game keeps its level and asks the server for that level',async()=>{
  const sent=[];
  const app=harness({session:account('A'),scripts:['engine-client.js'],answer:async(url,options)=>{if(url==='/api/engine/analyze'){sent.push(JSON.parse(options.body));return response({best_move:'h7e7',engine:'co-chill-uci-1',engine_name:'Test',fallback:false,status:'ready',warnings:[],bot:{level:5}});}}});
  await settle();app.run("mode='bot'");
  app.run("newGame({color:'b',engineChoice:'server',level:5,autoLevel:true})");await settle();
  assert.equal(app.run('state.games.at(-1).level'),5);
  assert.equal(app.run('prefs.botLevel'),5,'choosing a level makes it the current level');
  assert.equal(sent.length,1);assert.equal(sent[0].level,5);assert.equal(sent[0].purpose,'bot');
  assert.equal(app.run('state.games.at(-1).engineLabel'),'Cấp 5 · chưa hiệu chỉnh');
  app.run("state.games=[];newGame({color:'w',engineChoice:'local',level:4,autoLevel:false})");
  assert.equal(app.run('state.games.at(-1).level'),undefined,'the basic engine has no level');
  assert.equal(app.run('prefs.botAutoLevel'),false);
});

test('play again keeps the server bot, its level and the time control; the setup form remembers the server',async()=>{
  const app=harness({session:account('A'),scripts:['engine-client.js'],answer:async url=>{if(url==='/api/engine/analyze')return response({best_move:'h7e7',engine:'co-chill-uci-1',engine_name:'Test',fallback:false,status:'ready',warnings:[],bot:{level:2}});}});
  await settle();app.run("mode='bot'");
  app.run("newGame({color:'w',seconds:300,increment:3,engineChoice:'server',level:2,autoLevel:true})");await settle();
  assert.equal(app.run('state.games.at(-1).clock.initial'),300000);
  app.run("state.games.at(-1).status={over:true,winner:'b',reason:'Hết thời gian'}");
  const rematch=id=>app.dispatch('click',{target:{closest:selector=>selector==='[data-action]'?{dataset:{action:'rematch',value:id}}:null}});
  await rematch(app.run('state.games.at(-1).id'));await settle();
  const again=JSON.parse(app.run('JSON.stringify(state.games.at(-1))'));
  assert.equal(app.run('state.games.length'),2);
  assert.equal(again.engineChoice,'server','a lost server game is not replayed against the basic engine');
  assert.equal(again.level,2);
  assert.deepEqual([again.clock.initial,again.clock.increment],[300000,3000]);
  app.run("state.games.at(-1).status={over:true,winner:'w',reason:'Chiếu hết'}");
  assert.match(app.run('playSetup()'),/<option value="server" selected>/);
  app.run("state.games.push({id:'old',mode:'bot',engineChoice:'local',depth:1,player:'w',createdAt:1,moves:[],clock:{enabled:true,increment:5000},status:{over:true,winner:'b'}})");
  await rematch('old');await settle();
  const old=JSON.parse(app.run('JSON.stringify(state.games.at(-1))'));
  assert.equal(old.engineChoice,'local');
  assert.deepEqual([old.clock.initial,old.clock.increment],[600000,5000],'games saved before clock.initial replay as 10+5');
});
test('a save still running when the learner moves makes the server bot wait instead of pausing the game',async()=>{
  let hold=false,release=null,revision=0;const asked=[];
  const app=harness({session:account('A'),scripts:['engine-client.js'],answer:async(url,options)=>{
    if(url==='/api/state'&&options.method==='PUT'){if(hold){hold=false;await new Promise(done=>{release=done;});}return response({revision:++revision});}
    if(url==='/api/engine/analyze'){asked.push(JSON.parse(options.body));return response({best_move:'h9g7',engine:'co-chill-uci-1',engine_name:'Test',fallback:false,status:'ready',warnings:[],bot:{level:3}});}
  }});
  await settle();app.run("mode='bot'");
  app.run("newGame({color:'w',engineChoice:'server',level:3,autoLevel:true})");await settle();
  hold=true;app.run('save();CCCloudUI.snapshot().client.flush()');await settle();
  assert.ok(release,'the earlier save is still on its way');
  app.run("moveGame(state.games.at(-1),'h2e2')");await settle();
  assert.equal(asked.length,0,'the bot waits until the game is saved');
  release();for(let i=0;i<5;i++)await settle();
  assert.notEqual(app.run('state.games.at(-1).technicalPause'),true,'no technical pause');
  assert.equal(asked.length,1);
  assert.equal(app.run('state.games.at(-1).moves.map(m=>m.move).join()'),'h2e2,h9g7');
});

(async()=>{let passed=0;for(const {name,fn} of tests){try{await fn();passed++;console.log('PASS '+name);}catch(error){console.error('FAIL '+name);throw error;}}console.log(`${passed}/${tests.length} V6 UI checks passed.`);})().catch(error=>{console.error(error);process.exitCode=1;});
