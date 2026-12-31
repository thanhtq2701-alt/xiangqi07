'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Online=require('../web/online-play.js'),XQ=require('../web/xiangqi.js');
const tests=[],test=(name,fn)=>tests.push({name,fn});
const code='012345ABCD';
const initialRoom=(extra={})=>({code,gameId:'game1',ownerId:'guest_a',players:{w:{id:'guest_a',displayName:'A'},b:{id:'guest_b',displayName:'B'}},spectators:[],side:'w',status:'waiting',revision:0,options:{preset:'rapid',seconds:600,increment:5},ready:[],fen:XQ.START_FEN,initialFen:XQ.START_FEN,moves:[],clock:{w:600000,b:600000},serverNow:100,result:{over:false},messages:[],chatOptions:{hello:'Chào bạn!'},rematch:[],...extra});
const response=(data,status=200)=>({ok:status<400,status,headers:{get:()=> 'application/json'},json:async()=>data});
async function settle(){for(let i=0;i<80;i++)await Promise.resolve();}
function harness({hash='#online',memberRoom=null,responder=null,booting=false}={}){
  const events={},requests=[],elements=new Map(),timers=[],storage=new Map();let cloudEpoch=0,user=null,room=memberRoom;
  const session={authenticated:false,guest:true,user:{id:'guest_a',displayName:'A'},csrf:'test-csrf'};
  const element=id=>{if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:''});return elements.get(id);};
  const sandbox={console,XQ,AbortController,crypto:require('node:crypto').webcrypto,Date,Math,Set,Map,
    document:{events,addEventListener:(kind,fn)=>(events[kind]??=[]).push(fn),getElementById:element,querySelector:()=>null},location:{hash},
    state:{games:[]},booting,boardFlipped:false,
    CCCloudUI:{snapshot:()=>({client:{epoch:cloudEpoch}}),sessionUser:()=>user},
    esc:v=>String(v??'').replace(/[<>"&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;','&':'&amp;'}[c])),
    heading:t=>'<h1>'+t+'</h1>',empty:(t,c,l)=>t+' '+c+' '+l,
    boardHTML:()=>'<div data-square="a3">board</div>',notationTable:()=>'<table>notation</table>',activeGame:()=>null,
    reasonText:require('../web/public-profile.js').reasonText,render:()=>{element('main').innerHTML='legacy';},save:()=>{sandbox.saved=(sandbox.saved||0)+1;},toast:msg=>{sandbox.toastText=msg;},
    $:element,route:()=>sandbox.location.hash.slice(1).split('/'),go:value=>{sandbox.location.hash='#'+value;sandbox.render();},
    setInterval:fn=>timers.push(fn),setTimeout:()=>1,clearTimeout(){},addEventListener(){},confirm:()=>true,
    sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},FormData:class extends Map{constructor(form){super(Object.entries(form.values));}},
    fetch:async(url,options)=>{requests.push({url,options});if(responder){const answer=await responder(url,options);if(answer)return answer;}
      if(url==='/api/rooms/session')return response(session);
      if(url==='/api/rooms')return response({rooms:[],mine:room?[{code}]:[]});
      if(url==='/api/rooms/history')return response({games:[]});
      if(url==='/api/rooms/'+code)return room?response(room):response({error:'not member'},403);
      if(url.endsWith('/join')||url.endsWith('/watch')){room=initialRoom({side:url.endsWith('/watch')?null:'w'});return response(room);}
      if(url.endsWith('/move')){const data=JSON.parse(options.body);room={...room,fen:XQ.Position.fromFen(room.fen).play(data.move).fen(),moves:[...room.moves,data.move],revision:room.revision+1};return response(room);}
      throw new Error('Unexpected request '+url);
    }};
  sandbox.window=sandbox;vm.createContext(sandbox);vm.runInContext(fs.readFileSync(require.resolve('../web/online-play.js'),'utf8'),sandbox);
  return {sandbox,api:sandbox.CCOnline,requests,element,timers,storage,
    switchAccount:()=>{cloudEpoch++;user={id:'other'};sandbox.render();},
    async submit(type,values,submitter='join'){const form={dataset:{onlineForm:type},values};await events.submit[0]({target:{closest:()=>form},submitter:{value:submitter},preventDefault(){},stopImmediatePropagation(){}});await settle();},
    async click(action,value){const target={dataset:{onlineAction:action,value}};await events.click[0]({target:{closest:s=>s==='[data-online-action]'?target:null},preventDefault(){},stopImmediatePropagation(){}});await settle();},
    async square(value){const target={dataset:{square:value}};await events.click[0]({target:{closest:s=>s==='[data-square]'?target:null},preventDefault(){},stopImmediatePropagation(){}});await settle();}};
}
test('room codes reject paths, HTML and invalid lengths',()=>{assert.equal(Online.code(' abcdef1234 '),'ABCDEF1234');for(const bad of ['../rooms','<script>','123','A'.repeat(11)])assert.equal(Online.code(bad),null);});
test('clock labels convert authoritative milliseconds, including zero',()=>{assert.equal(Online.clockLabel(61000),'1:01');assert.equal(Online.clockLabel(-1),'0:00');assert.match(Online.PRESETS.blitz,/5 phút \+ 3/);});
test('finished history reconstructs legal board, turn and before/after',()=>{const g=Online.historyGame({id:'online-g1',gameId:'g1',mode:'online',serverVerified:true,player:'w',initialFen:XQ.START_FEN,moves:[{move:'a3a4',side:'w'}],status:{over:true,winner:'b',reason:'resigned'},endedAt:1790000000,opponent:'B'},XQ);assert.equal(g.moves[0].before,XQ.START_FEN);assert.equal(g.fen,XQ.Position.fromFen(XQ.START_FEN).play('a3a4').fen());assert.equal(g.clock.enabled,false);assert.equal(g.status.over,true);});
test('history refuses unverified, unfinished, wrong-turn and illegal moves',()=>{const base={id:'online-g1',gameId:'g1',mode:'online',serverVerified:true,player:'w',initialFen:XQ.START_FEN,moves:[],status:{over:true},endedAt:1790000000};for(const patch of [{serverVerified:false},{status:{over:false}},{moves:[{move:'a3a4',side:'b'}]},{moves:[{move:'a3a8',side:'w'}]}])assert.throws(()=>Online.historyGame({...base,...patch},XQ));});
test('opening an invite never silently joins a seat; watch is explicit and CSRF protected',async()=>{const app=harness({hash:'#online/'+code});await settle();assert.equal(app.requests.some(r=>r.options.method==='POST'),false);assert.match(app.element('main').innerHTML,/Vào chơi/);await app.submit('join',{code},'watch');const sent=app.requests.find(r=>r.url.endsWith('/watch'));assert.equal(sent.options.headers['X-CSRF-Token'],'test-csrf');assert.equal(sent.options.credentials,'same-origin');assert.equal(app.api.snapshot().room.side,null);});
test('lobby with a waiting player room offers return and leave instead of room forms',async()=>{const app=harness({memberRoom:initialRoom()});await settle();app.sandbox.location.hash='#online';app.sandbox.render();const html=app.element('main').innerHTML;assert.match(html,new RegExp(`Bạn đang có phòng ${code} · Chờ hai người sẵn sàng`));assert.match(html,/data-online-action="return-room"/);assert.match(html,/data-online-action="leave"/);assert.doesNotMatch(html,/data-online-form="(?:create|join|match)"/);assert.doesNotMatch(html,/Quay lại phòng 012345ABCD/);});
test('unjoined invite link is neutral when its room differs from the remembered room',async()=>{const app=harness({hash:'#online/'+code});app.storage.set('co-chill-room:guest_a','ABCDEF1234');await settle();let html=app.element('main').innerHTML;assert.match(html,new RegExp(`Bạn được mời vào phòng ${code}\\. Chọn Vào chơi để tham gia hoặc Xem ván để theo dõi\\.`));assert.match(html,/<p class="subtle" role="status">/);assert.doesNotMatch(html,/role="alert"/);const returned=harness({hash:'#online/'+code});returned.storage.set('co-chill-room:guest_a',code);await settle();html=returned.element('main').innerHTML;assert.match(html,/Bạn chưa vào phòng này hoặc đã rời phòng/);assert.doesNotMatch(html,/Bạn được mời vào phòng/);});
test('live room blocks coaching routes and preserves local board orientation',async()=>{const app=harness({hash:'#online/'+code,memberRoom:initialRoom({status:'playing'})});await settle();for(const page of ['learn','line','practice','lesson','lessons','replay','van','moments','path','editor'])assert.equal(app.api.blocks(page),true,page);assert.equal(app.api.blocks('settings'),false);assert.equal(app.sandbox.boardFlipped,false);app.sandbox.location.hash='#learn';app.sandbox.render();assert.match(app.element('main').innerHTML,/trực tuyến đang diễn ra/);});
test('a move carries revision and nonce; board changes only after server response',async()=>{const app=harness({hash:'#online/'+code,memberRoom:initialRoom({status:'playing'})});await settle();await app.square('a3');await app.square('a4');const sent=app.requests.find(r=>r.url.endsWith('/move')),body=JSON.parse(sent.options.body);assert.equal(body.move,'a3a4');assert.equal(body.expectedRevision,0);assert.match(body.nonce,/^move_/);assert.equal(app.api.snapshot().room.moves[0],'a3a4');assert.equal('fen' in body,false);});
test('a redraw of the room waits while a mouse button is down, so that the click is not lost',async()=>{
  const app=harness({hash:'#online/'+code,memberRoom:initialRoom({status:'playing'})});await settle();
  const later=[],main=app.element('main'),fire=type=>(app.sandbox.document.events[type]||[]).forEach(fn=>fn({}));let now=Date.now();
  app.sandbox.setTimeout=(fn,ms)=>{if(!ms)later.push(fn);return 1;};app.sandbox.Date=class extends Date{static now(){return now;}};
  const poll=async()=>{main.innerHTML='pressed page';await app.api.refresh({quiet:true});await settle();return main.innerHTML!=='pressed page';};
  assert.equal(await poll(),true,'nothing pressed: drawn at once');
  fire('pointerdown');assert.equal(await poll(),false,'the pressed button stays in the page');
  fire('pointerup');assert.equal(main.innerHTML,'pressed page','the click comes after the release');assert.equal(later.length,1);later.pop()();assert.match(main.innerHTML,/board/,'and then the page is drawn');
  fire('pointerdown');fire('pointercancel');assert.equal(later.length,0,'nothing was waiting');assert.equal(await poll(),true);
  fire('pointerdown');now+=3100;assert.equal(await poll(),true,'a release that never came does not stop the page');
});
test('without a connection the online page says so in words that a player can read',async()=>{
  const app=harness({hash:'#online/'+code,responder:async()=>{throw new TypeError('Failed to fetch');}});await settle();
  assert.match(app.element('main').innerHTML,/Máy chủ chưa trả lời\. Hãy kiểm tra mạng rồi thử lại\./);assert.doesNotMatch(app.element('main').innerHTML,/Failed to fetch/);
});
test('opening the lobby while the page is asking the server in the background does not leave it waiting for ever',async()=>{
  // The first background look comes two seconds after the start. On a slow connection it is easy to open the lobby during it (found 30/12/2026).
  for(const [hash,ready] of [['#online',/data-online-form="create"/],['#online/'+code,/Bạn được mời vào phòng/]]){
    let answer;const app=harness({hash:'#home',booting:true,responder:async url=>url==='/api/rooms/session'&&!answer?new Promise(done=>{answer=()=>done(null);}):null});
    await settle();app.sandbox.booting=false;for(const tick of app.timers)tick();await settle();assert.ok(answer,'the background look is under way');
    app.sandbox.go(hash.slice(1));await settle();assert.match(app.element('main').innerHTML,/Đang kiểm tra máy chủ/);
    answer();await settle();assert.match(app.element('main').innerHTML,ready);
    assert.ok(app.requests.length<8,'asked again once, not in a circle');assert.equal(app.requests.some(r=>r.options.method==='POST'),false);
  }
});
test('spectators cannot send moves',async()=>{const app=harness({hash:'#online/'+code,memberRoom:initialRoom({status:'playing',side:null})});await settle();await app.square('a3');await app.square('a4');assert.equal(app.requests.some(r=>r.url.endsWith('/move')),false);});

test('direct reload into learning restores server membership and blocks every curriculum route',async()=>{const app=harness({hash:'#lessons',memberRoom:initialRoom({status:'playing'})});await settle();assert.equal(app.api.isLive(),true);for(const page of ['course','chapter','chapter-lesson'])assert.equal(app.api.blocks(page),true);assert.match(app.element('main').innerHTML,/trực tuyến đang diễn ra/);});

test('quiet startup refresh restores an invite room after account boot finishes',async()=>{const app=harness({hash:'#online/'+code,memberRoom:initialRoom({status:'playing'}),booting:true});await settle();assert.equal(app.requests.length,0);app.sandbox.booting=false;await app.api.refresh({quiet:true});await settle();assert.equal(app.api.isLive(),true);assert.equal(app.api.snapshot().room.code,code);});
test('the lobby and an invite link ask the server as soon as the account check ends',async()=>{
  // Reloading #online used to say that a server is needed, and stay so, while the server was running (found 23/12/2026).
  for(const [hash,ready] of [['#online',/data-online-form="create"/],['#online/'+code,/Bạn được mời vào phòng/]]){
    const app=harness({hash,booting:true}),html=()=>app.element('main').innerHTML;await settle();assert.equal(app.requests.length,0);
    app.sandbox.booting=false;app.sandbox.render();
    assert.match(html(),/Đang kiểm tra máy chủ/);assert.doesNotMatch(html(),/Cần máy chủ/);
    await settle();assert.match(html(),ready);
    assert.equal(app.requests.some(r=>r.options.method==='POST'),false,'opening a page takes no seat');
  }
});
test('a name being typed on an invite page is not erased by polling',async()=>{
  const app=harness({hash:'#online/'+code,booting:true,responder:async url=>url==='/api/rooms/session'?response({authenticated:false,guest:false,user:null,csrf:null}):null});
  await settle();app.sandbox.booting=false;app.sandbox.render();await settle();
  assert.match(app.element('main').innerHTML,/Chọn tên để vào phòng/);
  app.element('main').innerHTML='typed name';assert.ok(app.timers.length);
  for(const tick of app.timers){tick();await settle();}
  assert.equal(app.element('main').innerHTML,'typed name');
});
test('without a server the page asks once and drawing it again asks no more',async()=>{
  const app=harness({responder:async()=>({ok:true,status:200,headers:{get:()=> 'text/html'},json:async()=>({})})});await settle();
  assert.equal(app.requests.length,1);
  for(let i=0;i<3;i++){app.sandbox.render();await settle();}
  assert.equal(app.requests.length,1);assert.match(app.element('main').innerHTML,/Cần máy chủ Cờ Chill để mở phòng/);
});
test('background polling does not erase account forms or lobby drafts',async()=>{const app=harness({hash:'#online/'+code,memberRoom:initialRoom({status:'playing'})});await settle();app.sandbox.location.hash='#account';app.element('main').innerHTML='typed account draft';await app.api.refresh({quiet:true});assert.equal(app.element('main').innerHTML,'typed account draft');app.sandbox.location.hash='#online';app.element('main').innerHTML='typed room draft';await app.api.refresh({quiet:true});assert.equal(app.element('main').innerHTML,'typed room draft');});
test('changing accounts immediately discards previous room identity and board',async()=>{const app=harness({hash:'#online/'+code,memberRoom:initialRoom({status:'playing'})});await settle();assert.ok(app.api.snapshot().room);app.switchAccount();assert.equal(app.api.snapshot().room,null);assert.equal(app.api.snapshot().session,null);assert.equal(app.api.isLive(),false);});
test('static hosting is labeled unavailable rather than pretending a server exists',async()=>{const app=harness({responder:async()=>({ok:true,status:200,headers:{get:()=> 'text/html'},json:async()=>({})})});await settle();assert.match(app.api.snapshot().problem,/chưa chạy máy chủ phòng cờ/);assert.equal(app.api.snapshot().session,null);});
test('players in a live game poll every tick; spectators and waiting rooms poll about half as often',async()=>{
  const polls=app=>app.requests.filter(r=>r.url==='/api/rooms/'+code).length;
  for(const [label,extra,expected] of [['player',{status:'playing'},2],['paused player',{status:'paused'},2],['spectator',{status:'playing',side:null},1],['waiting room',{status:'waiting'},1]]){
    const app=harness({hash:'#online/'+code,memberRoom:initialRoom(extra)});await settle();const before=polls(app);
    app.timers[0]();await settle();app.timers[0]();await settle();
    assert.equal(polls(app)-before,expected,label);}
});
test('a finished room says why the game ended in words, never with the code from the server',async()=>{
  for(const [reason,winner,text] of [['resigned','b','Đen thắng · Xin thua'],['timeout','w','Đỏ thắng · Hết giờ'],['disconnected','w','Đỏ thắng · Mất kết nối'],['draw_agreed',null,'Ván đã kết thúc · Hòa thỏa thuận'],['room_closed',null,'Ván đã kết thúc · Phòng đã đóng'],['Chiếu hết','w','Đỏ thắng · Chiếu hết']]){
    const app=harness({hash:'#online/'+code,memberRoom:initialRoom({status:'finished',result:{over:true,winner,reason}})});await settle();
    assert.equal(app.element('main').innerHTML.match(/<p class="notice">([^<]*)<\/p>/)[1],text);
  }
});
test('a finished room starts with the result, for each player and for a spectator, with both names',async()=>{
  for(const [side,winner,title] of [['w','w','Bạn thắng ván này'],['b','w','Bạn thua ván này'],[null,'w','Đỏ thắng'],['w',null,null]]){
    const app=harness({hash:'#online/'+code,memberRoom:initialRoom({status:'finished',side,result:{over:true,winner,reason:winner?'resigned':'draw_agreed'}})});await settle();
    const html=app.element('main').innerHTML,banner=html.match(/<section class="panel game-result( won| lost)?"><div><h2>([^<]+)<\/h2>[\s\S]*?<\/section>/);
    assert.ok(banner&&html.indexOf('game-result')<html.indexOf('data-square'),'the result comes before the board');
    if(title)assert.equal(banner[2],title);assert.equal(banner[1]||'',side&&winner?(side===winner?' won':' lost'):'');
    assert.equal(/href="#moments\/online-game1"/.test(banner[0]),!!side,'only a player goes on to review the game');
    for(const name of ['A','B'])assert.match(html,new RegExp('<b>'+name+'</b>|>'+name+'<'),'both names stay on the page');
  }
});
test('a tap that cannot be a move explains itself and sends nothing',async()=>{
  const app=harness({hash:'#online/'+code,memberRoom:initialRoom({status:'playing'})}),hints=[];app.sandbox.CC=require('../web/game-tools.js');app.sandbox.tapHint=(piece,turn)=>hints.push(piece+turn);await settle();
  await app.square('a9');await app.square('e4');assert.deepEqual(hints,['rw','.w'],'nothing is chosen yet');
  await app.square('b0');await app.square('b1');assert.match(app.sandbox.toastText,/Mã/,'the reason names the piece');
  assert.equal(app.requests.some(r=>r.url.endsWith('/move')),false);
});
test('loading finished games again renames only a deleted opponent, and saves only then',async()=>{
  const record=(id,opponent)=>({id:'online-'+id,gameId:id,mode:'online',serverVerified:true,player:'w',initialFen:XQ.START_FEN,moves:[{move:'a3a4',side:'w'}],status:{over:true,winner:'b',reason:'resigned'},endedAt:1790000000,opponent});
  let games=[record('g1','An'),record('g2','Bình')];
  const app=harness({responder:async url=>url==='/api/rooms/history'?response({games}):null});await settle();
  const titles=()=>app.sandbox.state.games.map(g=>g.title);
  await app.click('history');assert.deepEqual(titles(),['Giao hữu với An','Giao hữu với Bình']);
  const saved=app.sandbox.saved;games=[record('g1','Người chơi đã xóa'),record('g2','Tên mới của Bình')];
  await app.click('history');assert.deepEqual(titles(),['Giao hữu với Người chơi đã xóa','Giao hữu với Bình']);assert.equal(app.sandbox.saved,saved+1);
  await app.click('history');assert.equal(app.sandbox.saved,saved+1);assert.equal(titles().length,2);
});
test('deleting a guest session says what the opponent keeps; cancelling sends nothing',async()=>{
  // The server keeps a finished game for an account, without the guest's name, and deletes it when both are guests.
  const app=harness();await settle();let asked='';app.sandbox.confirm=message=>{asked=message;return false;};
  await app.click('delete-guest');
  assert.equal(app.requests.some(r=>r.options.method==='DELETE'),false);
  assert.doesNotMatch(asked,/của đối thủ cũng bị xóa/);
  assert.match(asked,/đối thủ có tài khoản, ván đã xong vẫn được giữ cho họ và tên bạn đổi thành "Người chơi đã xóa"/);
  assert.match(asked,/Ván giữa hai khách bị xóa/);
  assert.match(asked,/đối thủ đã lưu trước đó vẫn còn tên bạn/);
  // The game is gone from the server when the opponent is a guest too, so the copy in their browser is never renamed.
  assert.match(asked,/Nếu đối thủ là khách, bản trong trình duyệt của họ vẫn giữ tên bạn\./);
});
test('confirming the deletion sends JSON, which the server requires, then asks for a name again',async()=>{
  let guest=true;
  const app=harness({responder:async(url,{method,headers,body})=>{
    if(url==='/api/rooms/session'&&!guest)return response({authenticated:false,guest:false,user:null,csrf:null});
    if(url!=='/api/rooms/guest'||method!=='DELETE')return null;
    if(headers['Content-Type']!=='application/json'||!body)return response({error:'Yêu cầu cần JSON.'},415);
    guest=false;return response({deleted:true,guest:false});
  }});
  await settle();await app.click('delete-guest');
  const html=app.element('main').innerHTML;
  assert.equal(guest,false,'the server accepted the request');
  assert.doesNotMatch(html,/role="alert"/);assert.match(html,/Chọn tên để vào phòng/);
});
test('the last move in a room is told in words, from the position this page showed before',async()=>{
  const start=XQ.Position.fromFen(XQ.START_FEN),after=moves=>({moves,fen:moves.reduce((p,m)=>p.play(m),start).fen(),revision:moves.length}),told=[];
  let room=initialRoom({status:'playing',...after(['h2e2'])});
  const app=harness({hash:'#online/'+code,memberRoom:room,responder:async url=>url==='/api/rooms/'+code?response(room):null});
  app.sandbox.CCSteps=require('../web/lesson-steps.js');app.sandbox.boardHTML=(p,options)=>{told.push(options.said);return '<div data-square="a3">board</div>';};
  const see=async next=>{room=initialRoom({status:'playing',...next});for(const tick of app.timers)tick();await settle();return told.at(-1);};
  await settle();app.sandbox.render();await settle();
  assert.equal(told.at(-1),'','a page that has just opened does not know the position before');
  assert.equal(await see(after(['h2e2','h9g7'])),'Đen đi Mã.');
  app.sandbox.render();assert.equal(told.at(-1),'Đen đi Mã.','the words stay while the position stays');
  assert.equal(await see(after(['h2e2','h9g7','e2e6','g7e6'])),'Đen dùng Mã ăn Pháo.','two moves in one answer: the last one');
  assert.equal(await see(after(['h2e2','h9g7'])),'','a move taken back is not a move');
  assert.equal(await see({...after(['h2e2','h9g7','b2b3']),fen:XQ.START_FEN}),'','words that do not lead to the position of the server are not shown');
});
test('everybody else in the room can be reported or blocked, and only after a block no rematch is offered',async()=>{
  const finished=(extra={})=>initialRoom({status:'finished',result:{over:true,winner:'b',reason:'resigned'},spectators:[{id:'guest_c',displayName:'Người xem 1'},{id:'guest_a',displayName:'A'}],blocked:[],...extra});
  const app=harness({hash:'#online/'+code,memberRoom:finished()}),html=()=>app.element('main').innerHTML;app.sandbox.CCSafety={entry:(person,blocked)=>`[safety ${person.id}${blocked.includes(person.id)?' blocked':''}]`};await settle();app.sandbox.render();
  assert.deepEqual(html().match(/\[safety [^\]]*\]/g),['[safety guest_b]','[safety guest_c]'],'not the reader');assert.match(html(),/data-online-action="rematch"/);
  const after=harness({hash:'#online/'+code,memberRoom:finished({blocked:['guest_b']})});after.sandbox.CCSafety=app.sandbox.CCSafety;await settle();after.sandbox.render();
  assert.match(after.element('main').innerHTML,/\[safety guest_b blocked\]/);assert.doesNotMatch(after.element('main').innerHTML,/data-online-action="rematch"/);assert.match(after.element('main').innerHTML,/Bạn đã chặn người này\./);
});
test('after the game a player with an account can share it; a guest, somebody who watched, and a game without a move get no link',async()=>{
  const link=/<a class="quiet" href="#share\/online-game1">Chia sẻ ván này<\/a>/,page=async(guest,extra={})=>{const app=harness({hash:'#online/'+code,memberRoom:initialRoom({status:'finished',result:{over:true,winner:'b',reason:'resigned'},moves:['h2e2'],...extra}),responder:async url=>url==='/api/rooms/session'?response({authenticated:!guest,guest,user:{id:'guest_a',displayName:'A'},csrf:'test-csrf'}):null});await settle();app.sandbox.render();return app.element('main').innerHTML;};
  assert.match(await page(false),link);assert.match(await page(true),/Xem lại ván của tôi/);assert.doesNotMatch(await page(true),/#share/);assert.doesNotMatch(await page(false,{moves:[]}),/#share/);assert.doesNotMatch(await page(false,{side:null}),/#share/);
});
test('a report and a block name the person and carry the CSRF token; whoever leaves the room by a block is back in the lobby',async()=>{
  let answer={blocked:true,room:initialRoom({revision:4,players:{w:{id:'guest_a',displayName:'A'},b:null},blocked:[]})};
  const app=harness({hash:'#online/'+code,memberRoom:initialRoom({blocked:[]}),responder:async url=>/\/(report|block)$/.test(url)?response(url.endsWith('/block')?answer:{sent:true}):url.includes('/blocks')?response({blocks:[]}):null});await settle();
  await app.api.report(code,'guest_b','name');await app.api.block(code,'guest_b');const sent=app.requests.filter(r=>r.options.method==='POST');
  assert.deepEqual(sent.map(r=>[r.url,JSON.parse(r.options.body),r.options.headers['X-CSRF-Token']]),[['/api/rooms/'+code+'/report',{userId:'guest_b',reason:'name'},'test-csrf'],['/api/rooms/'+code+'/block',{userId:'guest_b'},'test-csrf']]);
  assert.equal(app.api.snapshot().room.revision,4,'the room without that person');assert.equal(app.sandbox.location.hash,'#online/'+code);
  answer={blocked:true,room:null};await app.api.block(code,'guest_b');assert.equal(app.api.snapshot().room,null);assert.equal(app.sandbox.location.hash,'#online');assert.equal(app.storage.get('co-chill-room:guest_a'),'');
});
test('unblocking from the account page asks for the room session first, because it needs its CSRF token',async()=>{
  const app=harness({hash:'#account',booting:true,responder:async url=>url.includes('/blocks/')?response({blocks:[]}):null});await settle();assert.equal(app.requests.length,0);
  assert.deepEqual(JSON.parse(JSON.stringify(await app.api.unblock('b1'))),{blocks:[]});const last=app.requests.at(-1);assert.deepEqual([last.url,last.options.method,last.options.body,last.options.headers['X-CSRF-Token']],['/api/rooms/blocks/b1','DELETE','{}','test-csrf']);
});
(async()=>{let failed=0;for(const {name,fn} of tests){try{await fn();console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name,e);}}console.log(`${tests.length-failed}/${tests.length} V6 online UI checks passed`);process.exitCode=failed?1:0;})();
