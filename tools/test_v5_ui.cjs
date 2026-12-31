'use strict';
// Runs the real app + account screen handlers with a minimal DOM and controlled
// HTTP responses. Browser layout checks are separate from these race regressions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Cloud = require('../web/cloud-client.js');
const XQ = require('../web/xiangqi.js');
const CC = {...require('../web/learning.js'), ...require('../web/experience.js'), ...require('../web/game-tools.js')};
const {reasonText} = require('../web/public-profile.js'), english = require('../web/i18n-en-ui.js'), shell = require('../web/v6-ui.js');
const inEnglish = text => english.translate(text, s => shell.t(s, 'en'));
const tests=[]; const test=(name,fn)=>tests.push({name,fn});
const response=data=>({ok:true,status:200,headers:{get:()=> 'application/json'},json:async()=>data});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
async function settle(){for(let i=0;i<30;i++)await Promise.resolve();}

function harness({guest=CC.fresh(),session={authenticated:false},remote=CC.fresh(),stateRead=null,initialHash='#account',initialStorage={},answer=null}={}){
  const listeners={},elements=new Map(),storage=new Map(),writes=[],intervals=[];
  storage.set('co-chill-v4-browser',JSON.stringify(guest));
  for(const [key,value] of Object.entries(initialStorage))storage.set(key,JSON.stringify(value));
  function element(id){if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',hidden:false,dataset:{},classList:{toggle(){}},setAttribute(){},focus(){}});return elements.get(id);}
  let revision=0;
  const fetcher=async(url,options={})=>{
    const own=answer?.(url,options);if(own)return response(own);
    if(url==='/api/session')return response(session);
    if(url==='/api/content')return response({puzzles:[]});
    if(url==='/api/state'&&options.method==='GET')return stateRead?stateRead.promise:response({revision,state:remote});
    if(url==='/api/state'&&options.method==='PUT'){remote=JSON.parse(options.body).state;return response({revision:++revision});}
    throw new Error('Unexpected test request '+url+' '+options.method);
  };
  const document={getElementById:element,documentElement:{dataset:{}},body:{classList:{toggle(){}}},querySelector:()=>null,querySelectorAll:()=>[],addEventListener:(name,fn)=>(listeners[name]??=[]).push(fn),hidden:false};
  const sandbox={CC,XQ,CCSteps:require('../web/lesson-steps.js'),FIXTURES:[],document,location:{hash:initialHash},console,Date,AbortController,
    CoChillCloud:{...Cloud,Client:class extends Cloud.Client{constructor(options){super({...options,fetcher});}}},
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>{writes.push({key,value});storage.set(key,value);},removeItem:key=>storage.delete(key)},
    setInterval(callback,delay){intervals.push({callback,delay});},setTimeout(){return 1;},clearTimeout(){},confirm:()=>true,
    FormData:class extends Map{constructor(form){super(form.data||[]);}getAll(key){const value=this.get(key);return value===undefined?[]:[value];}},
    addEventListener(){},scrollTo(){}};
  sandbox.window=sandbox;vm.createContext(sandbox);
  for(const file of ['app.js','v5-ui.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../web',file),'utf8'),sandbox,{filename:file});
  return {run:source=>vm.runInContext(source,sandbox),storage,writes,element,client:()=>sandbox.CCCloudUI.snapshot().client,tick:()=>intervals.filter(i=>i.delay===300).forEach(i=>i.callback()),
    async dispatch(kind,event){for(const listener of listeners[kind]||[])await listener(event);}};
}

test('a game title with markup, such as an opponent name, stays text on the game page',async()=>{
  const app=harness({initialHash:'#home'});await settle();
  const html=app.run(`gameView({id:'online-x',title:'Giao hữu với <meta http-equiv=refresh content=0;url=/api/health>',mode:'online',player:'w',depth:1,initialFen:XQ.START_FEN,fen:XQ.START_FEN,moves:[],status:{over:true,winner:'w',reason:'resigned'},clock:{w:0,b:0,last:0,enabled:false,increment:0},createdAt:'2026-12-23T00:00:00.000Z'})`);
  assert.doesNotMatch(html,/<meta/);assert.match(html,/Giao hữu với &lt;meta http-equiv=refresh/);
});
test('the button that ends a game early reads Resign in English, and the result reads Resigned',async()=>{
  const app=harness({initialHash:'#home'});await settle();
  const html=app.run(`gameView({id:'b1',title:'Ván với máy',mode:'bot',player:'w',depth:1,initialFen:XQ.START_FEN,fen:XQ.START_FEN,moves:[],status:{over:false,winner:null,reason:''},clock:{enabled:false},createdAt:'2026-12-23T00:00:00Z'})`);
  assert.equal(inEnglish(html.match(/data-action="resign"[^>]*>([^<]+)</)[1]),'Resign');
  assert.equal(inEnglish('Xin thua'),'Resigned');
});
test('a saved online game shows its result in words, on its page and in the list',async()=>{
  // The server sends codes such as "resigned"; they were shown as they are, in both languages (found 23/12/2026).
  const app=harness({initialHash:'#home'});await settle();app.run('window').CCPublic={reasonText};
  app.run(`state.games.push({id:'online-g1',title:'Giao hữu với Bình',createdAt:'2026-12-23T00:00:00Z',mode:'online',player:'w',depth:1,initialFen:XQ.START_FEN,fen:XQ.START_FEN,moves:[],status:{over:true,winner:'w',reason:'resigned'},clock:{enabled:false}});location.hash='#mistakes';render();`);
  for(const html of [app.element('main').innerHTML,app.run('gameView(state.games[0])')]){assert.match(html,/Giao hữu với Bình/);assert.match(html,/Xin thua/);assert.doesNotMatch(html,/resigned/);}
});
test('two players on one device: the board follows the side to move unless auto-flip is off',async()=>{
  const app=harness({initialHash:'#home'});await settle();
  app.run(`state.games.push({id:'local1',title:'Ván hai người một máy',createdAt:Date.now(),mode:'local',player:'w',initialFen:XQ.START_FEN,fen:XQ.START_FEN,moves:[],status:{over:false,winner:null,reason:''},clock:{enabled:false}});location.hash='#game/local1';render();`);
  const main=()=>app.element('main').innerHTML;
  assert.equal(app.run('boardFlipped'),false);
  assert.match(main(),/id="auto-flip-toggle" checked/);
  assert.doesNotMatch(main(),/data-action="flip-board"/,'manual flip is hidden while the board turns by itself');
  app.run(`moveGame(state.games[0],'h2e2')`);
  assert.equal(app.run('boardFlipped'),true,'Black to move: Black at the bottom');
  assert.match(main(),/Đen ở dưới/);
  app.run(`moveGame(state.games[0],'h9g7')`);
  assert.equal(app.run('boardFlipped'),false);
  await app.dispatch('change',{target:{id:'auto-flip-toggle',checked:false}});
  assert.equal(app.run('prefs.autoFlip'),false);
  assert.equal(JSON.parse(app.storage.get('co-chill-v4-browser')).preferences.autoFlip,false,'the choice is saved');
  assert.match(main(),/data-action="flip-board"/,'manual flip is back');
  app.run(`moveGame(state.games[0],'h0g2')`);
  assert.equal(app.run('boardFlipped'),false,'no automatic flip when turned off');
});
test('two players on one device agree on a draw: one side offers it, the other one answers',async()=>{
  // The button did nothing: its name was taken by the arrows of an answer, higher up in the same list (found 30/12/2026).
  const app=harness({initialHash:'#home'});await settle();const main=()=>app.element('main').innerHTML;
  app.run(`state.games.push({id:'local1',title:'Ván hai người một máy',createdAt:Date.now(),mode:'local',player:'w',initialFen:XQ.START_FEN,fen:XQ.START_FEN,moves:[],status:{over:false,winner:null,reason:''},clock:{enabled:false}});location.hash='#game/local1';render();`);
  const press=async label=>{const button=main().match(new RegExp(`<button[^>]*data-action="([^"]*)" data-value="([^"]*)"[^>]*>${label}</button>`));assert.ok(button,label);await app.dispatch('click',{target:{closest:selector=>selector==='[data-action]'?{dataset:{action:button[1],value:button[2]}}:null}});};
  await press('Thỏa thuận hòa');assert.match(main(),/Đỏ đề nghị hòa\. Bên còn lại xác nhận trong 15 giây/);
  await press('Từ chối');assert.doesNotMatch(main(),/đề nghị hòa/);assert.equal(app.run('state.games[0].status.over'),false,'the game goes on');
  await press('Thỏa thuận hòa');await press('Đồng ý hòa');assert.deepEqual({...app.run('state.games[0].status')},{over:true,winner:null,reason:'Hai bên đồng ý hòa'});assert.match(main(),/Hai bên đồng ý hòa/);
});
test('a position that comes back is announced the third time, where it can be seen, and ends the game the fourth time',async()=>{
  const app=harness({initialHash:'#home'});await settle();const main=()=>app.element('main').innerHTML,notice=()=>main().match(/<p class="notice" role="status">([^<]*)<\/p>/)?.[1]||'';
  const start=()=>app.run(`state.games.push({id:'again'+state.games.length,title:'Ván hai người một máy',createdAt:Date.now(),mode:'local',player:'w',initialFen:XQ.START_FEN,fen:XQ.START_FEN,moves:[],status:{over:false,winner:null,reason:''},clock:{enabled:false}});location.hash='#game/'+state.games.at(-1).id;render();`);
  const play=(moves,rounds=1)=>{for(let i=0;i<rounds;i++)for(const move of moves.split(' '))app.run(`moveGame(state.games.at(-1),'${move}')`);return {...app.run('state.games.at(-1).status')};};
  const horses='b0a2 b9a7 a2b0 a7b9',cannon='b2b3 h7d7 b3b2 d7h7',message=()=>{const box=app.element('toast'),text=box.hidden?'':box.textContent;box.hidden=true;return text;};
  start();message();play(horses+' b0a2 b9a7 a2b0');assert.equal(notice(),'');assert.equal(message(),'');play('a7b9');assert.equal(notice(),'Thế cờ này đã xuất hiện 3 lần. Thêm một lần như vậy nữa là hòa.');assert.equal(message(),notice(),'also as a message, because the text can be below the edge of the screen');
  assert.ok(main().indexOf('data-action="draw-offer"')<main().indexOf(notice())&&main().indexOf(notice())<main().indexOf('<h3>Biên bản</h3>'),'neither the board nor a button moves under a finger');
  // Another game with as many moves, opened in between.
  app.run(`{const g=state.games.at(-1),other={...g,id:'other',moves:[]};let p=XQ.Position.fromFen(XQ.START_FEN);for(const move of 'a3a4 a6a5 c3c4 c6c5 e3e4 e6e5 g3g4 g6g5'.split(' ')){const before=p.fen(),side=p.turn;p=p.play(move);other.moves.push({move,before,after:p.fen(),side});}other.fen=p.fen();state.games.unshift(other);location.hash='#game/other';render();}`);
  assert.equal(notice(),'');app.run(`location.hash='#game/'+state.games.at(-1).id;render();`);
  play('b0a2');assert.equal(notice(),'Thế cờ này đã xuất hiện 3 lần. Thêm một lần như vậy nữa là hòa.');assert.equal(message(),'','the same words are said once');play('a6a5');assert.equal(notice(),'','another position');
  start();const {over,winner,needsVerification,reason}=play(horses,3);assert.deepEqual([over,winner,needsVerification],[true,null,false]);assert.equal(notice(),'','the result says it now');
  assert.match(main(),new RegExp(`<h2>Ván đã kết thúc</h2><p><span>${reason}</span>`));assert.match(reason,/^Hòa: thế cờ này đã xuất hiện 4 lần/);
  start();play(cannon,2);assert.match(notice(),/^Đỏ đe dọa bắt cùng một quân ở mọi nước và thế cờ này đã xuất hiện 3 lần: có thể là đuổi dai/);assert.equal(play(cannon).needsVerification,true);assert.match(main(),/<h2>Cần kiểm chứng phán quyết<\/h2>/);
});
test('every name of a button is handled in one place only',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../web/app.js'),'utf8'),start=source.indexOf('switch(a){'),names=[...source.slice(start,source.indexOf("document.addEventListener('change'",start)).matchAll(/case'([\w-]+)':/g)].map(m=>m[1]);
  assert.ok(names.length>60);assert.deepEqual(names.filter((name,i)=>names.indexOf(name)!==i),[],'the second one would never be reached');
});
test('auto-flip leaves bot games and the settings form choice alone',async()=>{
  const app=harness({initialHash:'#home'});await settle();
  app.run(`state.games.push({id:'bot1',title:'Ván với máy',createdAt:Date.now(),mode:'bot',player:'w',depth:1,initialFen:XQ.START_FEN,fen:'rheakaehr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RHEAKAEHR b',moves:[],status:{over:false,winner:null,reason:''},clock:{enabled:false}});boardFlipped=false;location.hash='#game/bot1';busy=true;render();`);
  assert.equal(app.run('boardFlipped'),false);
  assert.doesNotMatch(app.element('main').innerHTML,/auto-flip-toggle/);
  await app.dispatch('submit',{target:{id:'settings-form',dataset:{},data:[['theme','warm'],['pieces','han'],['font','normal'],['level','beginner'],['tone','neutral']]},preventDefault(){}});
  assert.equal(app.run('prefs.autoFlip'),false,'unchecked box in Settings turns it off');
  await app.dispatch('submit',{target:{id:'settings-form',dataset:{},data:[['theme','warm'],['autoFlip','on']]},preventDefault(){}});
  assert.equal(app.run('prefs.autoFlip'),true);
});
test('after signing out, or when the session ends, the first steps are those of the guest, not of the account',async()=>{
  // One computer, several people: a guest must not see that somebody else has already met the seven pieces.
  for(const end of ['cloud-logout','expired']){
    const user={id:'u1',username:'player1',displayName:'Player 1',role:'user'};
    const app=harness({session:{authenticated:true,user,csrf:'c'},remote:{...CC.fresh(),preferences:CC.preferences({theme:'dark',onboarded:true,pieceStep:7})},guest:{...CC.fresh(),preferences:CC.preferences({pieceStep:2})}});await settle();
    assert.equal(app.run('[prefs.onboarded,prefs.pieceStep,prefs.theme].join()'),'true,7,dark',end);
    if(end==='expired')app.client().notify('expired');
    else{app.client().logout=async()=>{app.client().session={authenticated:false};};await app.dispatch('click',{target:{closest:selector=>selector==='[data-action]'?{dataset:{action:end,value:''}}:null},preventDefault(){},stopImmediatePropagation(){}});}
    await settle();assert.equal(app.run('!!CCCloudUI.sessionUser()'),false,end+': signed out');
    assert.equal(app.run('[prefs.onboarded,prefs.pieceStep,prefs.theme].join()'),'false,2,dark',end);
  }
});
test('saving Settings keeps the choices that are not in the form',async()=>{
  // Found 28/12/2026: the preferences were rebuilt from the form alone, so saving Settings reset the bot level to 2.
  const app=harness({initialHash:'#settings'});await settle();
  app.run(`prefs=CC.preferences({...prefs,botLevel:5,botAutoLevel:false,botLevelSince:1234});`);
  await app.dispatch('submit',{target:{id:'settings-form',dataset:{},data:[['theme','cool'],['pieces','vi'],['font','normal'],['level','beginner'],['tone','neutral'],['autoFlip','on']]},preventDefault(){}});
  assert.equal(app.run('prefs.theme'),'cool');
  assert.equal(app.run('[prefs.botLevel,prefs.botAutoLevel,prefs.botLevelSince].join()'),'5,false,1234');
});
test('session expiry renders the account page without recursive expiry transitions',async()=>{
  const app=harness();await settle();
  assert.doesNotThrow(()=>app.client().expire());
  assert.equal(app.run('location.hash'),'#account');
  assert.match(app.element('main').innerHTML,/Tài khoản Cờ Chill/);
  assert.equal(app.run('KEY'),'co-chill-v4-browser');
  assert.equal(app.client().session.authenticated,false);
  for(let i=0;i<3;i++)assert.doesNotThrow(()=>app.run('render()'));
});

test('pending account activation never writes guest state into the account cache',async()=>{
  const guest=CC.fresh();guest.profile.name='Private guest marker';
  guest.games=[{id:'guest-live',mode:'local',player:'w',initialFen:XQ.START_FEN,fen:XQ.START_FEN,moves:[],status:{over:false},clock:{enabled:true,w:1,b:1000,last:Date.now()-10000,increment:0}}];
  const hold=deferred(),session={authenticated:true,user:{id:'B',username:'account_b',displayName:'Account B',role:'user'},csrf:'test-csrf'};
  const app=harness({guest,session,stateRead:hold});await settle();
  assert.equal(app.run('booting'),true);
  assert.equal(app.run('KEY'),'co-chill-v4-browser');
  app.run('save();');app.tick();
  assert.equal(app.storage.has('co-chill-account-B'),false);
  assert.equal(app.run('state.games[0].status.over'),false);
  const server=CC.fresh();server.profile.name='Account B';
  hold.resolve(response({revision:3,state:server}));await settle();
  assert.equal(app.run('booting'),false);
  assert.equal(app.run('KEY'),'co-chill-account-B');
  const saved=app.storage.get('co-chill-account-B');
  assert.ok(saved);assert.equal(saved.includes('Private guest marker'),false);assert.equal(saved.includes('guest-live'),false);
  assert.equal(app.run('state.profile.name'),'Account B');
});

test('saving account settings immediately queues preferences for synchronization',async()=>{
  const session={authenticated:true,user:{id:'A',username:'account_a',displayName:'Account A',role:'user'},csrf:'test-csrf'};
  const app=harness({session});await settle();
  await app.dispatch('submit',{target:{id:'settings-form',dataset:{},data:[['theme','dark'],['pieces','vi'],['font','large'],['level','beginner'],['tone','friendly'],['sound','on']]},preventDefault(){}});
  const pending=app.client().pending;
  assert.ok(pending,'Settings save must queue cloud data without waiting for an unrelated game or learning action.');
  const data=JSON.parse(pending);assert.equal(data.preferences.theme,'dark');assert.equal(data.preferences.font,'large');assert.equal(data.preferences.pieces,'vi');
  assert.equal(JSON.parse(app.storage.get('co-chill-account-A')).preferences.theme,'dark');
});

test('an account read completed after expiry cannot revive the session or write its cache',async()=>{
  const hold=deferred(),session={authenticated:true,user:{id:'A',username:'account_a',displayName:'Account A',role:'user'},csrf:'test-csrf'};
  const app=harness({session,stateRead:hold});await settle();
  app.client().expire();
  const oldAccount=CC.fresh();oldAccount.profile.name='Expired private marker';
  hold.resolve(response({revision:4,state:oldAccount}));await settle();
  assert.equal(app.client().session.authenticated,false);
  assert.equal(app.run('KEY'),'co-chill-v4-browser');
  assert.equal(app.storage.has('co-chill-account-A'),false);
  assert.notEqual(app.run('state.profile.name'),'Expired private marker');
  assert.equal(app.run('booting'),false);
});

test('offline account activation restores its own cached preferences',async()=>{
  const hold=deferred(),session={authenticated:true,user:{id:'A',username:'account_a',displayName:'Account A',role:'user'},csrf:'test-csrf'};
  const cached={...CC.fresh(),preferences:{theme:'dark',font:'large',pieces:'vi'}};
  const app=harness({session,stateRead:hold,initialStorage:{'co-chill-account-A':cached}});await settle();
  hold.reject(new Error('Test connection unavailable'));await settle();
  assert.equal(app.run('KEY'),'co-chill-account-A');
  assert.equal(app.run('prefs.theme'),'dark');
  assert.equal(app.run('prefs.font'),'large');
  assert.equal(app.client().stateReady,false);
});

test('choosing the server copy restores and caches server preferences together with progress',async()=>{
  const session={authenticated:true,user:{id:'A',username:'account_a',displayName:'Account A',role:'user'},csrf:'test-csrf'};
  const server={...CC.fresh(),preferences:{theme:'dark',font:'large',pieces:'vi'}};
  const app=harness({session,remote:server});await settle();
  app.run("prefs=CC.preferences({theme:'warm',font:'normal',pieces:'han'});");
  const target={dataset:{action:'cloud-use-server'},disabled:false};
  await app.dispatch('click',{target:{closest:selector=>selector==='[data-action]'?target:null}});
  assert.equal(app.run('prefs.theme'),'dark');
  assert.equal(app.run('prefs.font'),'large');
  assert.equal(JSON.parse(app.storage.get('co-chill-account-A')).preferences.theme,'dark');
});

test('an account without saved preferences starts with defaults rather than another profile theme',async()=>{
  const session={authenticated:true,user:{id:'B',username:'account_b',displayName:'Account B',role:'user'},csrf:'test-csrf'};
  const app=harness({session,initialStorage:{'co-chill-preferences-v1':{theme:'dark',font:'large',pieces:'vi'}}});await settle();
  assert.equal(app.run('prefs.theme'),CC.DEFAULT_PREFS.theme);
  assert.equal(app.run('prefs.font'),CC.DEFAULT_PREFS.font);
  assert.equal(app.run('prefs.pieces'),CC.DEFAULT_PREFS.pieces);
});

function publishedPuzzle(version=1){return {id:'custom-test',version,status:'published',title:'Owner-reviewed test',skill:'cannon',fen:XQ.START_FEN,solution:'h2e2',alternatives:[],what:'VERSIONED_ANSWER_SECRET',why:'SOURCE_REASON_SECRET',how:'NEXT_STEP_SECRET',source:'Original synthetic test'};}

test('guest transfer recognizes V6-only drafts and refuses overwriting V6 account progress',async()=>{
  const C=require('../web/curriculum.js'),L=require('../web/line-practice.js');
  const guest=CC.fresh();guest.lineSession=L.create(C.exercises[0]);
  const session={authenticated:true,user:{id:'A',username:'account_a',displayName:'Account A',role:'user'},csrf:'test-csrf'};
  const target={dataset:{action:'cloud-import-guest'},disabled:false};
  const event={target:{closest:selector=>selector==='[data-action]'?target:null}};
  const empty=harness({guest,session});await settle();await empty.dispatch('click',event);
  assert.equal(empty.run('state.lineSession.exerciseId'),C.exercises[0].id);
  const remote=CC.fresh();remote.lineSession=L.create(C.exercises[1]);
  const occupied=harness({guest,session,remote});await settle();await occupied.dispatch('click',event);
  assert.equal(occupied.run('state.lineSession.exerciseId'),C.exercises[1].id);
  assert.match(occupied.element('toast').textContent,/đã có tiến độ/);
});

test('custom lesson version survives saved draft migration',()=>{
  const puzzle=publishedPuzzle(7),state=CC.fresh();state.session=CC.createSession(puzzle);
  state.session.answers=['Private answer 1','Private answer 2','Private answer 3'];
  const roundtrip=CC.sanitize(JSON.parse(JSON.stringify(state)));
  assert.equal(roundtrip.session.puzzle.version,7);
  assert.deepEqual(roundtrip.session.answers,state.session.answers);
});

test('a changed custom lesson pauses the old draft without revealing or completing it',async()=>{
  const app=harness();await settle();
  app.run(`state.session=CC.createSession(${JSON.stringify(publishedPuzzle(1))});state.session.answers=['Old draft 1','Old draft 2','Old draft 3'];publishedPuzzles=[${JSON.stringify(publishedPuzzle(2))}];publishedLoaded=true;location.hash='#learn';render();`);
  const html=app.element('main').innerHTML;
  assert.match(html,/Bài có nội dung mới/);
  assert.doesNotMatch(html,/VERSIONED_ANSWER_SECRET|reflection-form|data-action="finish"/);
  assert.equal(app.run('state.session.puzzle.version'),1);
  assert.equal(app.run('state.session.answers[0]'),'Old draft 1');
  assert.equal(app.run('Object.keys(state.records).length'),0);
});

test('the home start button opens the sample exercise directly, without choosing a level for the learner',async()=>{
  const app=harness({initialHash:'#home'});await settle();
  const sample=new Function(fs.readFileSync(path.join(__dirname,'../web/fixtures.js'),'utf8')+';return FIXTURES;')()[0];
  app.run(`FIXTURES.push(${JSON.stringify(sample)});render();`);
  const first=app.run('puzzleBank()[0].id');
  assert.ok(app.element('main').innerHTML.includes(`<button class="primary" data-action="start" data-value="${first}">Bắt đầu chơi →</button>`));
  const target={dataset:{action:'start',value:first},disabled:false};
  await app.dispatch('click',{target:{closest:selector=>selector==='[data-action]'?target:null}});
  assert.equal(app.run('location.hash').replace(/^#/,''),'learn','the stub location does not add the # a browser adds');
  assert.equal(app.run('state.session.puzzleId'),first);
  assert.equal(app.run('state.session.stage'),'reflect');
  assert.equal(app.run('prefs.level'),'intermediate','the hint level stays the default until the learner picks one');
});

test('the opening tab leads to the two lessons and has its own exercises, which the other tabs leave out',async()=>{
  const C=require('../web/curriculum.js'),all=new Function(fs.readFileSync(path.join(__dirname,'../web/fixtures.js'),'utf8')+';return FIXTURES;')(),app=harness({initialHash:'#lessons'});await settle();
  app.run('window.CCCurriculum='+JSON.stringify({lessons:C.lessons}));app.run(`FIXTURES.push(...${JSON.stringify(all)});`);
  const tab=phase=>{app.run(`lessonPhase='${phase}';render();`);const html=app.element('main').innerHTML;return {html,started:[...html.matchAll(/data-action="start" data-value="([^"]+)"/g)].map(m=>m[1]).sort()};};
  const opening=tab('opening'),ids=fits=>all.filter(fits).map(p=>p.id).sort();
  assert.deepEqual(opening.started,ids(p=>p.phase==='opening'));for(const id of ['opening-central-cannon','opening-screen-horses'])assert.ok(opening.html.includes(`href="#chapter-lesson/${id}"`),id);
  for(const phase of ['middle','end'])assert.deepEqual(tab(phase).started,ids(p=>p.phase!=='opening'));
});

test('the menu has the same five entries everywhere, and every other page of an entry is a tab',async()=>{
  const page=fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8'),links=name=>[...page.match(new RegExp(`<nav class="${name}[\\s\\S]*?</nav>`))[0].matchAll(/href="#([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(links('desktop-nav'),['home','play','lessons','review','profile']);assert.deepEqual(links('mobile-nav'),links('desktop-nav'));
  const app=harness({initialHash:'#lessons'});await settle();app.run(`FIXTURES.push(${JSON.stringify(new Function(fs.readFileSync(path.join(__dirname,'../web/fixtures.js'),'utf8')+';return FIXTURES;')()[0])});`);const tabs=()=>[...app.element('page-tabs').innerHTML.matchAll(/href="#([^"]+)"( aria-current="page")?/g)].map(m=>m[1]+(m[2]?'*':''));
  for(const group of [['lessons','path','find','rules'],['profile','mistakes','settings','account']])for(const now of group){app.run(`location.hash='#${now}';render();`);assert.deepEqual(tabs(),group.map(key=>key===now?key+'*':key));assert.equal(app.element('page-tabs').hidden,false);assert.ok(app.run(`MENU['${now}']||'${now}'`)===group[0]);}
  for(const now of ['home','play','review','learn','line/x','moments/x','about']){app.run(`location.hash='#${now}';render();`);assert.equal(app.element('page-tabs').hidden,true,now);assert.deepEqual(tabs(),[]);}
});

test('a basic exercise says which AI wrote it, and the link to the piece rules comes before the board',async()=>{
  // "Bài tự dựng" read as if the owner had made it, and the link stood below the board (found 23/12/2026).
  const app=harness({initialHash:'#home'});await settle();
  const basic=new Function(fs.readFileSync(path.join(__dirname,'../web/fixtures.js'),'utf8')+';return FIXTURES;')();
  const shown=puzzle=>{app.run(`FIXTURES.splice(0,FIXTURES.length,${JSON.stringify(puzzle)});state.session=CC.createSession(FIXTURES[0]);location.hash='#learn';render();`);return app.element('main').innerHTML;};
  for(const puzzle of basic){
    const html=shown(puzzle),link=html.indexOf('href="#rules"');
    assert.ok(html.includes(`Bài do AI (${puzzle.source==='synthetic-codex-v1'?'Codex':'Claude'}) soạn · chưa được chuyên gia duyệt sư phạm.`),puzzle.id);
    assert.ok(link>0&&link<html.indexOf('data-square='),'the link comes before the board');
    assert.equal(html.indexOf('href="#rules"',link+1),-1,'one link is enough');
  }
  app.run(`publishedPuzzles=[${JSON.stringify(publishedPuzzle())}];`);
  const own=shown(publishedPuzzle());assert.match(own,/Bài do chủ website biên tập và duyệt/);assert.doesNotMatch(own,/Codex/);
  for(const page of ['about','howto'])assert.match(app.run(page+'()'),/do AI \(Codex\) soạn/,page);
});

test('the privacy page says whose copy of a finished game keeps a deleted name',async()=>{
  // The server deletes a game once no account is left in it, so a guest's saved copy is never renamed (found 23/12/2026).
  const app=harness({initialHash:'#privacy'});await settle();const html=app.element('main').innerHTML;
  assert.match(html,/Ván online đã kết thúc với người có tài khoản được giữ cho họ dưới tên "Người chơi đã xóa"/);
  assert.match(html,/Nếu đối thủ là khách, ván bị xóa khỏi máy chủ, nhưng bản trong trình duyệt của họ vẫn giữ tên bạn\./);
});

test('the privacy page and the terms say what a report and a block keep, for how long, and who reads it',async()=>{
  const app=harness({initialHash:'#privacy'});await settle();const html=app.element('main').innerHTML,limit=fs.readFileSync(path.join(__dirname,'../app/player_safety.py'),'utf8').match(/^REPORT_DAYS = (\d+)$/m)[1];
  assert.match(html,new RegExp(`Báo cáo được xóa sau ${limit} ngày\\.`));assert.match(html,/Chỉ người vận hành đọc được\. Người bị báo cáo không biết ai đã báo\./);assert.match(html,/Báo cáo người khác gửi về bạn không có trong đó/);
  assert.match(html,/Người vận hành có thể ẩn một tên hoặc một hồ sơ không phù hợp/);assert.match(app.run('CCCloudUI.terms()'),/bạn có thể báo cáo hoặc chặn họ ngay trong phòng hay trên hồ sơ công khai/);
});

// The recovery code. The server is played by `reply`; the dialog closes when the reader presses one of its last two buttons.
const learner={id:'u1',username:'player1',displayName:'Lan',role:'user',recoveryCodeAt:null},CODE='K7MP-4RTX-92HC-VT6N',SAVED='2026-12-30T18:00:00Z';
const signedIn=(more={})=>({authenticated:true,csrf:'c',user:{...learner,...more}});
async function codePage({session,reply=()=>null,hash='#account',english:inEnglishPage=false}={}){
  const sent=[],app=harness({session,initialHash:hash,answer:(url,{method,body})=>{
    if(method==='GET'||url==='/api/state')return null;const data=JSON.parse(body);sent.push([url.replace('/api/',''),data]);
    return reply(url,data)||(data.saved?{recoveryCode:null,user:{...learner,recoveryCodeAt:SAVED}}:signedIn());}});
  const box=app.run('window'),dialog=app.element('code-dialog'),status={textContent:''},files=[],copied=[],errors={};let open=false;
  Object.assign(dialog,{showModal(){open=true;},close(){open=false;this.onclose();},querySelector:q=>q==='[role=status]'?status:q==='.recovery-code'?{textContent:dialog.innerHTML.match(/recovery-code"[^>]*>([^<]*)</)[1]}:null});
  box.CCPublic=require('../web/public-profile.js');box.navigator={clipboard:{writeText:async text=>{copied.push(text);}}};box.document.querySelector=q=>q==='dialog[open]'&&open?dialog:null;
  if(inEnglishPage)box.CCV6UI={language:()=>'en',t:inEnglish};app.run('download=(...file)=>window.files.push(file)');box.files=files;await settle();
  return {app,sent,box,dialog,status,files,copied,isOpen:()=>open,html:()=>app.element('main').innerHTML,toast:()=>app.element('toast').textContent,
    send(kind,values){const error=errors[kind]={textContent:''},form={dataset:{cloudForm:kind},data:Object.entries(values),reset(){},querySelector:q=>q==='.form-error'?error:null};const done=app.dispatch('submit',{target:form,preventDefault(){}});return settle().then(()=>({done,error}));},
    async press(action){const target={dataset:{action,value:''},disabled:false};await app.dispatch('click',{target:{closest:q=>q==='[data-action]'?target:null}});await settle();}};
}
const guestForms=html=>Object.fromEntries([...html.matchAll(/<form data-cloud-form="(\w+)">([\s\S]*?)<\/form>/g)].map(m=>[m[1],m[2]]));
test('a visitor finds the way back under the sign-in form, and learns why there is a code before making an account',async()=>{
  const p=await codePage({session:{authenticated:false}}),forms=guestForms(p.html());assert.deepEqual(Object.keys(forms),['login','recover','register']);
  assert.deepEqual([...forms.recover.matchAll(/name="(\w+)"/g)].map(m=>m[1]),['username','code','password']);assert.match(forms.recover,/name="password" type="password" autocomplete="new-password" required minlength="10"/);
  assert.match(forms.recover,/name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" required/);assert.doesNotMatch(p.html(),/chưa có email khôi phục|không tự lấy lại mật khẩu/);
  assert.match(p.html(),/tạo tài khoản xong bạn nhận một mã khôi phục để dùng khi quên mật khẩu/);assert.match(p.html(),/Không có mã\? Hãy nhờ người đã giới thiệu Cờ Chill/);
});
test('after signing up the code is on the screen before anything else happens, and nothing keeps it afterwards',async()=>{
  for(const [button,said] of [['cloud-code-saved',true],['cloud-code-later',false]]){
    const p=await codePage({session:{authenticated:false},reply:(url,data)=>url.includes('register')?{...signedIn(),recoveryCode:CODE}:null}),{done}=await p.send('register',{username:'player1',password:'long-password',displayName:'Lan'});
    assert.equal(p.isOpen(),true);assert.match(p.dialog.innerHTML,new RegExp(`<span>Tên đăng nhập</span> <b data-no-translate>player1</b></p><p class="recovery-code" data-no-translate>${CODE}</p>`));assert.equal(p.app.run('location.hash'),'#account','the page waits');assert.equal(p.app.run('CCCloudUI.snapshot().ready'),false);
    assert.match(p.dialog.innerHTML,/Mã chỉ hiện lần này/);assert.match(p.dialog.innerHTML,/hãy nhờ cha mẹ giữ giúp/);assert.match(p.dialog.innerHTML,/Chỉ mã mới nhất dùng được\. Nếu để sau, lần đăng nhập tới bạn nhận một mã mới\./);
    await p.press(button);await done;assert.equal(p.isOpen(),false);assert.equal(p.dialog.innerHTML,'');assert.equal(p.app.run('location.hash').replace('#',''),'home');assert.match(p.toast(),/Đã đăng nhập/);
    assert.deepEqual(p.sent.slice(1),said?[['account/recovery-code',{saved:true}]]:[],button);assert.equal(p.app.run('CCCloudUI.sessionUser().recoveryCodeAt'),said?SAVED:null);
    assert.equal(p.app.run('JSON.stringify([state,CCCloudUI.snapshot().client.session])').includes('K7MP'),false);assert.equal([...p.app.storage.values()].join().includes('K7MP'),false);
  }
});
test('a sign-in shows a code only when the server sends one',async()=>{
  const plain=await codePage({session:{authenticated:false}}),{done}=await plain.send('login',{username:'player1',password:'long-password'});await done;assert.equal(plain.isOpen(),false);assert.equal(plain.app.run('location.hash').replace('#',''),'home');
  const first=await codePage({session:{authenticated:false},reply:url=>url.includes('login')?{...signedIn(),recoveryCode:CODE}:null});await first.send('login',{username:'player1',password:'long-password'});assert.equal(first.isOpen(),true);
});
test('a forgotten password: a wrong code says so, the right one signs in and shows the next code',async()=>{
  const p=await codePage({session:{authenticated:false},reply:url=>url.includes('recover')?{...signedIn(),recoveryCode:'2222-3333-4444-5555'}:null}),{done}=await p.send('recover',{username:'player1',code:CODE,password:'another-long-password'});
  assert.deepEqual(p.sent,[['auth/recover',{username:'player1',code:CODE,password:'another-long-password'}]]);assert.match(p.dialog.innerHTML,/2222-3333-4444-5555/);await p.press('cloud-code-saved');await done;assert.equal(p.toast(),'Đã đặt mật khẩu mới và đăng nhập.');
  // An answer that never came is not a wrong code: the password may be changed and the code used up. The same for a server that breaks off.
  for(const [status,said] of [[undefined,/Chưa nhận được trả lời của máy chủ\. Mật khẩu mới có thể đã được đặt/],[502,/Chưa nhận được trả lời/],[401,/^Tên đăng nhập hoặc mã khôi phục chưa đúng\.$/]]){
    const q=await codePage({session:{authenticated:false}});q.app.client().authenticate=async()=>{throw Object.assign(new Error('Tên đăng nhập hoặc mã khôi phục chưa đúng.'),{status});};
    const {done,error}=await q.send('recover',{username:'player1',code:'x',password:'another-long-password'});await done;assert.match(error.textContent,said);assert.equal(q.isOpen(),false);
    const again=await q.send('login',{username:'player1',password:'x'});await again.done;assert.equal(again.error.textContent,'Tên đăng nhập hoặc mã khôi phục chưa đúng.','other forms show what came back');
  }
});
test('the account page says whether a code is saved, makes a new one for the password, and shows it once',async()=>{
  const none=await codePage({session:signedIn()});assert.match(none.html(),/<details class="separation" open><summary>Mã khôi phục<\/summary><p>Bạn chưa lưu mã khôi phục nào\./);assert.match(none.html(),/>Tạo mã khôi phục</);
  const p=await codePage({session:signedIn({recoveryCodeAt:SAVED}),reply:(url,data)=>data.currentPassword?{recoveryCode:CODE,user:learner}:null});
  assert.match(p.html(),/<details class="separation"><summary>Mã khôi phục<\/summary><p><span>Bạn đã lưu mã khôi phục ngày<\/span> 31\/12\/2026\./,'the day in Vietnam');assert.match(p.html(),/>Tạo mã mới</);assert.doesNotMatch(p.html(),/K7MP/);
  const {done}=await p.send('recovery-code',{currentPassword:'long-password'});assert.deepEqual(p.sent,[['account/recovery-code',{currentPassword:'long-password'}]]);assert.equal(p.isOpen(),true);
  await p.press('cloud-code-later');await done;assert.match(p.html(),/Bạn chưa lưu mã khôi phục nào/,'the old one has ended');assert.equal(p.sent.length,1);
  const staff=await codePage({session:signedIn({role:'admin'})});assert.doesNotMatch(staff.html(),/recovery-code|Mã khôi phục/);
});
test('a new password brings a new code, a new name does not',async()=>{
  for(const [values,shown] of [[{displayName:'Mai',username:'player1',currentPassword:'long-password',newPassword:'another-long-password'},true],[{displayName:'Mai',username:'player1',currentPassword:'',newPassword:''},false]]){
    const p=await codePage({session:signedIn({recoveryCodeAt:SAVED}),reply:(url,data)=>url.endsWith('/account')?data.newPassword?{...signedIn({displayName:'Mai'}),csrf:'c2',recoveryCode:CODE}:{user:{...learner,displayName:'Mai',recoveryCodeAt:SAVED}}:null}),{done}=await p.send('account',values);
    assert.equal(p.isOpen(),shown);if(shown)await p.press('cloud-code-saved');await done;assert.equal(p.toast(),'Đã cập nhật tài khoản.');assert.equal(p.app.run('state.profile.name'),'Mai');
    assert.equal(p.app.client().session.csrf,shown?'c2':'c');assert.equal('recoveryCode' in p.app.client().session,false);assert.match(p.html(),/Bạn đã lưu mã khôi phục ngày/);
  }
});
test('the code can be copied or saved as a file, and a copy that fails says what to do',async()=>{
  const p=await codePage({session:signedIn(),reply:(url,data)=>data.currentPassword?{recoveryCode:CODE,user:learner}:null});await p.send('recovery-code',{currentPassword:'x'});
  await p.press('cloud-code-copy');assert.deepEqual(p.copied,[CODE]);assert.match(p.status.textContent,/^Đã chép mã\./);
  p.box.navigator.clipboard.writeText=async()=>{throw new Error('denied');};await p.press('cloud-code-copy');assert.equal(p.status.textContent,'Không chép tự động được. Hãy tự chép mã ra giấy.');
  p.app.run("location.origin='https://example.test';location.pathname='/'");await p.press('cloud-code-save');const [name,text,type]=p.files[0];assert.equal(name,'co-chill-ma-khoi-phuc.txt');assert.equal(type,'text/plain;charset=utf-8');assert.match(p.status.textContent,/^Đã tải về\./);
  assert.match(text,/^Cờ Chill\r\nTên đăng nhập: player1\r\nMã khôi phục: K7MP-4RTX-92HC-VT6N\r\nNgày tạo: \d\d\/\d\d\/20\d\d\r\n\r\nKhi quên mật khẩu, [^\n]+\r\nhttps:\/\/example\.test\/#account\r\n$/);assert.equal(p.isOpen(),true,'still there');
  const en=await codePage({session:signedIn(),english:true,reply:(url,data)=>data.currentPassword?{recoveryCode:CODE,user:learner}:null});await en.send('recovery-code',{currentPassword:'x'});await en.press('cloud-code-save');
  assert.match(en.files[0][1],/^Cờ Chill\r\nUsername: player1\r\nRecovery code: K7MP-4RTX-92HC-VT6N\r\nMade on: /);assert.doesNotMatch(en.files[0][1].replace(/Cờ Chill/g,''),/[^\x00-\x7F]/);
});
test('the privacy page says what a link to a game keeps, whose names it shows and when it ends',async()=>{
  const app=harness({initialHash:'#privacy'});await settle();const html=app.element('main').innerHTML,part=html.slice(html.indexOf('<h2>Chia sẻ ván</h2>'),html.indexOf('<h2>Báo cáo và chặn</h2>'));assert.ok(part.length>400);
  for(const words of [/Nếu ván không chơi online, máy chủ lưu thêm các nước đi, kết quả, bạn cầm màu nào và cấp máy\./,/Ai có link đều xem được, không cần tài khoản\./,/Tên hiển thị chỉ hiện khi chủ tên đang để hồ sơ công khai\./,/Ghi chú, câu trả lời và phần học không bao giờ có trong đó\./,
    /Người đã chơi online với bạn cũng có thể chia sẻ ván đó/,/Link hết dùng được khi bạn tắt link, xóa ván hoặc xóa tài khoản\./,/Người xem có thể đã chép ván về trước đó\./,/Thẻ xem trước trong tin nhắn chỉ có hình bàn cờ lúc hết ván, kết quả và số nước, không có tên ai\./,/Ứng dụng nhắn tin có thể vẫn giữ thẻ đó sau khi link đã tắt\./])assert.match(part,words);
});
test('the terms and the privacy page say what a recovery code is for and what the server keeps of it',async()=>{
  const p=await codePage({session:{authenticated:false},hash:'#privacy'}),privacy=p.html(),terms=p.app.run('CCCloudUI.terms()');
  assert.match(privacy,/mật khẩu và mã khôi phục đã băm, ngày bạn lưu mã/);assert.match(privacy,/người vận hành xác nhận bạn là chủ tài khoản rồi đưa bạn một mã mới; mật khẩu mới do bạn tự đặt/);
  assert.match(terms,/Giữ mật khẩu và mã khôi phục cho riêng mình/);assert.match(terms,/Quên mật khẩu mà không có mã thì bạn không tự vào lại được\./);
});

const Safety=require('../web/player-safety.js'),reportOf=(id,status)=>({id,reason:'name',place:'room',status,createdAt:'2026-12-30T10:00:00Z',shownName:'Tên xấu',by:{kind:'account',username:'binh',name:'Bình'}});
/** The administration page with one account in its list, and a reported person who is not in it. */
async function adminPage(role='admin'){
  const sent=[],asked=[],reports={new:1,people:[{id:'old',kind:'account',name:'Tên xấu',username:'ten_xau',role:'user',locked:false,profileHidden:null,new:1,reporters:1,reports:[reportOf('r1','new'),reportOf('r2','declined')]}]};
  const app=harness({session:{authenticated:true,csrf:'x',user:{id:'boss',username:'boss',displayName:'Chủ',role}},initialHash:'#admin',answer:(url,{method,body})=>{
    if(!url.startsWith('/api/admin/'))return null;if(method!=='GET'){sent.push([url,method,JSON.parse(body)]);return url.endsWith('player-reports')?{new:0,people:[{...reports.people[0],new:0,reports:[reportOf('r1','resolved')]}]}:{ok:true};}
    asked.push(url);return url.endsWith('stats')?{accounts:2,totals:{}}:url.endsWith('users')?{users:[{id:'u1',username:'an',displayName:'An',role:'user',createdAt:'2026-12-30T10:00:00Z',locked:false,profileHidden:true}]}:url.endsWith('feedback')?{feedback:[]}:reports;}});
  await settle();const box=app.run('window');box.CCSafety=Safety;box.asks=[];box.prompt=(text,value)=>{box.asks.push([text,value]);return box.reply;};box.confirm=text=>{box.asks.push([text]);return box.reply;};
  await app.run('CCCloudUI.loadAdmin()');await settle();const html=()=>app.element('main').innerHTML;
  return {app,box,sent,asked,html,press:async(action,value)=>{const target={dataset:{action,value},disabled:false,closest:()=>target};await app.dispatch('click',{target});await settle();}};
}
test('the operator sees the reports above the accounts, and the read-only role never asks for them',async()=>{
  const a=await adminPage();assert.ok(a.html().indexOf('id="player-reports"')>0&&a.html().indexOf('id="player-reports"')<a.html().indexOf('<h2>Tài khoản</h2>'));assert.match(a.html(),/data-action="admin-profile" data-value="u1">Hiện lại hồ sơ</);assert.match(a.html(),/Hồ sơ đang ẩn/);
  const b=await adminPage('report');assert.ok(b.asked.length);assert.equal(b.asked.some(url=>url.includes('player-reports')),false);assert.doesNotMatch(b.html(),/player-reports|admin-profile|admin-lock/);
});
test('hiding a profile needs a reason, also for somebody who is not in the list of accounts; showing it again needs a yes',async()=>{
  const a=await adminPage();a.box.reply=null;await a.press('admin-profile','old');assert.deepEqual([...a.box.asks[0]],['Lý do ẩn hồ sơ (người chơi đọc được trong Tài khoản):','Tên không phù hợp hoặc xúc phạm']);assert.deepEqual(a.sent,[],'cancelled');
  a.box.reply='Tên xúc phạm';await a.press('admin-profile','old');assert.deepEqual(a.sent,[['/api/admin/users/old/profile','POST',{hidden:true,reason:'Tên xúc phạm'}]]);assert.match(a.html(),/player-reports/);
  a.box.reply=false;await a.press('admin-profile','u1');assert.deepEqual([...a.box.asks.at(-1)],['Hiện lại hồ sơ @an?']);assert.equal(a.sent.length,1);a.box.reply=true;await a.press('admin-profile','u1');assert.deepEqual(a.sent.at(-1),['/api/admin/users/u1/profile','POST',{hidden:false,reason:''}]);
  a.box.reply='Phá ván';a.box.confirm=()=>true;await a.press('admin-lock','old');assert.equal(a.sent.at(-1)[0],'/api/admin/users/old/lock');assert.equal(a.sent.at(-1)[2].reason,'Phá ván');
});
test('closing reports sends only the new ones that were on the screen, and the page stays where it is',async()=>{
  const a=await adminPage(),asked=a.asked.length;await a.press('admin-reports-resolved','old');assert.deepEqual(a.sent,[['/api/admin/player-reports','PATCH',{reports:['r1'],status:'resolved'}]]);
  assert.match(a.html(),/Không có báo cáo mới/);assert.match(a.html(),/Người đã xem xét/);assert.equal(a.asked.length,asked,'the answer has the new list');
  const b=await adminPage();await b.press('admin-reports-declined','old');assert.equal(b.sent[0][2].status,'declined');
});

test('a withdrawn custom lesson keeps its draft but removes grading controls',async()=>{
  const app=harness();await settle();
  app.run(`state.session=CC.createSession(${JSON.stringify(publishedPuzzle())});publishedPuzzles=[];publishedLoaded=true;location.hash='#learn';render();`);
  assert.match(app.element('main').innerHTML,/Bài đang được kiểm tra lại/);
  assert.doesNotMatch(app.element('main').innerHTML,/VERSIONED_ANSWER_SECRET|reflection-form|data-action="finish"/);
  assert.equal(app.run('state.session.puzzleId'),'custom-test');
  assert.equal(app.run('state.session.stage'),'reflect');
});

// A saved mistake of the learner's own game, opened at its explanation.
const ownMistake={id:'g1-p6',title:'Nước 4 của bạn',fen:XQ.START_FEN,solution:'b2e2',alternatives:[],skill:'material',source:'game-local',gameId:'g1',ply:6,kind:'loss',loss:300,what:'a',why:'b',how:'c',engine:{name:'Máy trên thiết bị',fallback:true,depth:4}};
const openStage=(app,stage)=>{app.run(`state.session={...CC.createSession(${JSON.stringify(ownMistake)}),stage:'${stage}'};state.games=[{id:'g1',title:'Ván',mode:'bot',player:'w',initialFen:XQ.START_FEN,fen:XQ.START_FEN,moves:[],status:{over:true},clock:{enabled:false},moments:[${JSON.stringify(ownMistake)}]}];location.hash='#learn';render();`);return app.element('main').innerHTML;};
test('the report and the copied position belong to the explanation, never to the question before it',async()=>{
  const app=harness({session:{authenticated:true,csrf:'x',user:{id:'u1',username:'u1',displayName:'An',role:'player'}}});await settle();
  const before=openStage(app,'reflect');assert.doesNotMatch(before,/copy-fen|data-cloud-form="report"/);assert.match(before,/Báo vấn đề về hình này/);
  const after=openStage(app,'explain');assert.match(after,/data-cloud-form="report"/);assert.match(after,/data-action="copy-fen" data-value="rnbakabnr[^"]* w - - 0 1"/);assert.match(after,/name="fen" value="rheakaehr/);
  assert.doesNotMatch(app.run("CCCloudUI.reportForm({puzzleId:'loose-rook'})"),/name="fen" value="[^"]/,'an exercise of the app is known by its id');
});
test('a report sends the reason, the words, the exercise and the position, nothing else; a guest is asked to sign in',async()=>{
  const app=harness({session:{authenticated:true,csrf:'x',user:{id:'u1',username:'u1',displayName:'An',role:'player'}}});await settle();openStage(app,'explain');
  const sent=[];app.client().request=async(url,options)=>{sent.push([url,options.method,JSON.parse(JSON.stringify(options.body))]);return {};};
  const error={textContent:''},send=async fields=>{app.run('window').FormData=class{*[Symbol.iterator](){yield* Object.entries(fields);}};
    await app.dispatch('submit',{target:{dataset:{cloudForm:'report'},reset(){},querySelector:q=>q==='.form-error'?error:{}},preventDefault(){}});await settle();};
  await send({reason:'Lý do khác',message:' ',puzzleId:'g1-p6',fen:''});assert.equal(sent.length,0);assert.match(error.textContent,/Viết vài chữ/);
  await send({reason:'made up',message:'x',puzzleId:'g1-p6',fen:''});assert.equal(sent.length,0);assert.match(error.textContent,/Chọn một lý do/);
  await send({reason:'Tôi đọc không hiểu',message:' Vì sao Mã đi? ',puzzleId:'g1-p6',fen:XQ.START_FEN});
  assert.deepEqual(sent,[['/api/feedback','POST',{category:'content',message:'Tôi đọc không hiểu · Vì sao Mã đi? · FEN: '+XQ.START_FEN,context:{route:'#learn',puzzleId:'g1-p6'}}]]);
  app.run(`document.querySelector=q=>q==='meta[name="version"]'?{content:'2026.12.1'}:null`);
  await send({reason:'Tôi đọc không hiểu',message:'',puzzleId:'g1-p6',fen:''});assert.equal(sent.at(-1)[2].context.route,'#learn · 2026.12.1','the release that the page itself is');
  app.run("location.hash='#help';render()");assert.match(app.element('main').innerHTML,/Phiên bản<\/span> <span data-no-translate>2026\.12\.1</);
  const guest=harness({initialHash:'#home'});await settle();const html=guest.run("CCCloudUI.reportForm({puzzleId:'x'})");assert.doesNotMatch(html,/<form/);assert.match(html,/href="#account"/);
});

(async()=>{let failed=0;for(const {name,fn} of tests){try{await fn();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${tests.length-failed}/${tests.length} V5 UI regression tests passed`);process.exitCode=failed?1:0;})();
