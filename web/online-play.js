/* V6 friendly online rooms. The server owns identity, moves, clock and results.
 * No engine/coaching payload is requested while a room is live. */
(function (root, factory) {
  'use strict';
  const api=factory(root);
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root){root.CCOnline=api;if(root.document&&typeof render==='function')api.install();}
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const LIVE=new Set(['playing','paused']);
  const PROTECTED=new Set(['learn','line','practice','lesson','lessons','find','similar','model','tree','opening','moments','replay','van','review','path','rules','pieces','howto','editor','course','chapter','chapter-lesson']);
  const PRESETS={rapid:'10 phút + 5 giây',blitz:'5 phút + 3 giây',bullet:'1 phút',untimed:'Không giới hạn'};
  const LABELS={waiting:'Chờ hai người sẵn sàng',playing:'Ván đang diễn ra',paused:'Ván tạm dừng · cả hai cần sẵn sàng lại',finished:'Ván đã kết thúc'};
  let session=null,room=null,listing=null,problem='',parted='',working=false,loading=false,chosen=null,epoch=0,authKey='',lastSession=0,lastHistory='',flipped=false,installed=false,lastPoll=0,looked=false;
  // Players in a live or paused game poll every 2 s; spectators, waiting rooms and finished games
  // every ~4 s (load measured 20/11/2026). Clocks and the 30 s disconnect rule are unchanged.
  function slowPoll(){return !!room&&(!room.side||!['playing','paused'].includes(room.status));}
  function code(value){const s=String(value||'').trim().toUpperCase();return /^[0-9A-F]{10}$/.test(s)?s:null;}
  function isLive(){return !!room&&LIVE.has(room.status);}
  function blocks(page){return isLive()&&PROTECTED.has(page);}
  function millis(value){return Math.max(0,Math.ceil(Number(value||0)/1000));}
  function clockLabel(value){const s=millis(value);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
  const gameTitle=record=>'Giao hữu với '+String(record.opponent||'người chơi').slice(0,60);
  function historyGame(record,XQ){
    if(!record||record.serverVerified!==true||record.mode!=='online'||record.id!=='online-'+record.gameId||!record.status?.over||!['w','b'].includes(record.player)||!Array.isArray(record.moves)||record.moves.length>600)throw new Error('Biên bản máy chủ không hợp lệ.');
    let p=XQ.Position.fromFen(record.initialFen);const moves=[];
    for(const entry of record.moves){if(entry.side!==p.turn)throw new Error('Biên bản sai lượt.');const before=p.fen(),side=p.turn;p=p.play(entry.move);moves.push({move:entry.move,before,after:p.fen(),side});}
    const date=Number(record.endedAt)*1000;if(!Number.isFinite(date)||date<946684800000)throw new Error('Biên bản thiếu thời gian.');
    return {id:record.id,title:gameTitle(record),createdAt:new Date(date).toISOString(),mode:'online',player:record.player,depth:1,initialFen:record.initialFen,fen:p.fen(),moves,status:{...record.status},clock:{w:0,b:0,last:date,enabled:false,increment:0},invalidMoves:[],serverVerified:true,roomCode:record.roomCode};
  }
  function currentAuth(){const c=root.CCCloudUI?.snapshot?.();return String(c?.client?.epoch||0)+':'+String(root.CCCloudUI?.sessionUser?.()?.id||'guest');}
  // What a look at the server had to say goes away when the next look works. The reason why an action was refused stays until the
  // next action or page.
  function tell(words){if(words||looked){problem=words;looked=!!words;}}
  function calm(){problem='';looked=false;}
  function syncAuth(){const key=currentAuth();if(key!==authKey){authKey=key;epoch++;session=null;room=null;listing=null;chosen=null;lastSession=0;lastHistory='';calm();parted='';}return epoch;}
  function remember(value){try{if(session?.user)sessionStorage.setItem('co-chill-room:'+session.user.id,value||'');}catch{}}
  function remembered(){try{return code(sessionStorage.getItem('co-chill-room:'+session.user.id));}catch{return null;}}
  async function request(path,method='GET',body){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
    try{
      const headers={Accept:'application/json'};if(body!==undefined)headers['Content-Type']='application/json';if(method!=='GET'&&session?.csrf)headers['X-CSRF-Token']=session.csrf;
      const response=await fetch('/api/rooms'+path,{method,credentials:'same-origin',cache:'no-store',headers,body:body===undefined?undefined:JSON.stringify(body),signal:controller.signal});
      if(!(response.headers.get('content-type')||'').includes('application/json'))throw new Error('Nơi này chưa chạy máy chủ phòng cờ. Mở bản Python cùng API để chơi trực tuyến.');
      const data=await response.json();if(!response.ok){const e=new Error(data.error||'Không kết nối được phòng cờ.');e.status=response.status;throw e;}return data;
    }catch(e){if(e.name==='AbortError')throw new Error('Máy chủ phản hồi chậm. Hãy đợi trạng thái mới; không tự gửi lặp nước.');throw e.name==='TypeError'?new Error('Máy chủ chưa trả lời. Hãy kiểm tra mạng rồi thử lại.'):e;}finally{clearTimeout(timer);}
  }
  async function identity(){const token=syncAuth(),value=await request('/session');if(token!==epoch)return false;if(session?.user?.id!==value.user?.id){room=null;listing=null;chosen=null;lastHistory='';}session=value;lastSession=Date.now();return true;}
  function accept(value){if(!code(value?.code)||!value.gameId||!LABELS[value.status])throw new Error('Trạng thái phòng không hợp lệ.');if(room?.gameId!==value.gameId||room?.fen!==value.fen)chosen=null;if(room?.gameId!==value.gameId)flipped=value.side==='b';if(value.repetition&&value.repetition!==room?.repetition)toast(value.repetition);
    // On a phone the button that starts the game is far below the board.
    if(value.status==='playing'&&(room?.status!=='playing'||room.gameId!==value.gameId)&&route()[0]==='online')setTimeout(()=>{root.scrollTo?.(0,0);root.showBoard?.();},0);
    // Counted for the people who play, not for those who watch.
    if(value.side&&value.status==='playing'&&value.moves?.length<2)root.used?.('start');if(value.side&&value.status==='finished'&&room?.gameId===value.gameId&&room.status==='playing')root.used?.('finish');
    room=value;parted='';remember(room.code);}
  async function importHistory(){
    if(!session?.user)return;const token=epoch,uid=session.user.id,records=await request('/history');if(token!==epoch||session?.user?.id!==uid)return;
    // Auth changes are checked again before writing to the active learner's store.
    if(currentAuth()!==authKey)return;
    let added=0;for(const raw of records.games||[]){const saved=state.games.find(g=>g.id===raw.id);
      // A saved game keeps the opponent's name until the server says that player was deleted.
      if(saved){if(raw.opponent==='Người chơi đã xóa'&&saved.title!==gameTitle(raw)){saved.title=gameTitle(raw);added++;}continue;}
      try{state.games.push(historyGame(raw,XQ));added++;}catch{problem='Một biên bản không vượt qua kiểm tra luật; bản gốc vẫn ở máy chủ.';}}
    if(added)save();
  }
  // The browser forgets a mouse click when the page is drawn again between press and release, so a redraw waits for the release.
  let pressedAt=0,held=false,missed=false;
  function redraw(){if(Date.now()-pressedAt<3000)held=true;else render();}
  function released(){pressedAt=0;if(held){held=false;setTimeout(()=>render(),0);}}
  async function refresh({quiet=false}={}){
    // A page that opens while a background look is under way still needs its own, or it would wait for ever.
    if(loading){if(loading==='quiet'&&!quiet)missed=true;return;}
    if(working||typeof booting!=='undefined'&&booting)return;
    const token=syncAuth(),[page,raw]=route();if(page!=='online'&&!room&&session)return;
    if(quiet&&!room&&session)return;
    const wasLive=isLive(),stood=room?.status;let note='';loading=quiet?'quiet':'full';try{
      if(!session||Date.now()-lastSession>10000){if(!await identity())return;}
      if(!session.user){tell('');return;}
      const target=page==='online'&&raw?code(raw):room?.code||remembered();
      if(page==='online'&&raw&&!target)throw new Error('Mã phòng gồm 10 ký tự 0–9 hoặc A–F.');
      if(target){
        try{const value=await request('/'+target);if(token!==epoch)return;accept(value);}
        catch(e){if(token!==epoch)return;if(e.status===403||e.status===404){room=null;if(page!=='online'||!raw||target===remembered()){remember('');if(page==='online'&&raw){parted=target;note='Bạn chưa vào phòng này hoặc đã rời phòng. Hãy chọn Vào chơi hoặc Xem ván.';}}}else throw e;}
      }
      if((page==='online'&&!raw&&!quiet)||(!room&&page!=='online')){const value=await request('');if(token!==epoch)return;listing=value;
        if(!room&&value.mine?.[0]){const valueRoom=await request('/'+value.mine[0].code);if(token!==epoch)return;accept(valueRoom);}}
      if(room?.status==='finished'&&lastHistory!==room.gameId){await importHistory();if(token!==epoch)return;lastHistory=room.gameId;}
      tell(note);
    }catch(e){if(token===epoch){tell(e.message);if(e.status===401){session=null;room=null;lastSession=0;}}}
    finally{loading=false;const [currentPage,currentCode]=route();if(missed&&!working){missed=false;refresh();}if(!quiet||(currentPage==='online'&&(currentCode||stood!==room?.status))||wasLive!==isLive())redraw();}
  }
  function button(label,action,value='',style='secondary',disabled=false){return `<button type="button" class="${style}" data-online-action="${action}" data-value="${esc(value)}" ${disabled||working?'disabled':''}>${esc(label)}</button>`;}
  function presetSelect(){return `<select name="preset">${Object.entries(PRESETS).map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select>`;}
  // Nothing above a button or a board may appear or go away while the server is asked: the next press would miss. So the line about an
  // action on its way or a lost connection lies above the page, and in a room what went wrong stands below the buttons.
  function trouble(){return problem?`<p class="notice" role="alert">${esc(problem)}</p>`:'';}
  function floating(){const words=working?'Đang gửi tới máy chủ…':room&&problem&&looked?'Mất kết nối, đang thử lại…':'';return words?`<p class="floating${working?' sending':''}" role="status">${words}</p>`:'';}
  function guestHTML(){return `<section class="panel"><h2>Chọn tên để vào phòng</h2><p>Khách chơi giao hữu bằng phiên máy chủ 24 giờ. Tiến độ học khách vẫn ở trình duyệt; đăng nhập để giữ tiến độ khi đổi máy.</p><form data-online-form="guest"><label class="field"><span>Tên hiển thị</span><input name="displayName" minlength="2" maxlength="60" required autocomplete="nickname"></label><button class="primary" ${working?'disabled':''}>Vào bằng tên khách</button> <a class="quiet" href="#account">Đăng nhập tài khoản</a></form></section>`;}
  function joinHTML(value=''){return `<form data-online-form="join"><label class="field"><span>Mã phòng</span><input name="code" value="${esc(value)}" required pattern="[0-9a-fA-F]{10}" maxlength="10" placeholder="10 ký tự" autocomplete="off"></label><div class="button-row"><button class="primary" name="role" value="join">Vào chơi</button><button class="secondary" name="role" value="watch">Xem ván</button></div></form>`;}
  function lobbyHTML(){
    const hasSeat=!!room?.side&&['waiting','playing','paused'].includes(room.status);
    const roomCard=hasSeat?`<section class="panel active-room"><h2>Bạn đang có phòng ${esc(room.code)} · ${esc(LABELS[room.status])}</h2><div class="button-row">${button('Quay lại phòng','return-room',room.code,'primary')}${room.status==='waiting'?button('Rời phòng','leave','','quiet'):''}</div></section>`:'';
    const roomChoices=hasSeat?'':`<div class="grid-2"><section class="panel"><h2>Mời một người bạn</h2><form data-online-form="create"><label class="field"><span>Thời gian</span>${presetSelect()}</label><label class="field"><span>Hiển thị phòng</span><select name="visibility"><option value="private">Riêng · vào bằng mã</option><option value="public">Cộng đồng</option></select></label><details><summary>Tự chọn đồng hồ</summary><label class="field"><span>Số phút mỗi bên · để trống dùng mức trên; 0 là không giờ</span><input name="minutes" type="number" min="0" max="60" step="1"></label><label class="field"><span>Giây cộng mỗi nước</span><input name="increment" type="number" min="0" max="30" value="0"></label></details><button class="primary" ${working?'disabled':''}>Tạo phòng</button></form></section><section class="panel"><h2>Vào phòng có sẵn</h2>${joinHTML()}<hr><form data-online-form="match"><label class="field"><span>Ghép theo thời gian · chưa ghép theo sức cờ</span>${presetSelect()}</label><button class="secondary" ${working?'disabled':''}>Tìm người chơi</button></form></section></div><section class="panel separation"><h2>Phòng cộng đồng</h2>${button('Làm mới','refresh')}${(listing?.rooms||[]).map(r=>`<div class="button-row"><b>${esc(r.code)}</b><span>${esc(LABELS[r.status])} · ${esc(PRESETS[r.options.preset]||'Tự chọn')}</span>${r.openSeat?button('Vào chơi','join',r.code):''}${button('Xem ván','watch',r.code,'quiet')}</div>`).join('')||'<p>Chưa có phòng công cộng. Bạn có thể tạo phòng hoặc tìm người chơi.</p>'}<div class="button-row">${button('Tải ván đã hoàn tất của tôi','history','', 'quiet')}${session?.guest?button('Xóa phiên khách trên máy chủ','delete-guest','','quiet'):''}</div></section>`;
    return `${heading('Chơi trực tuyến','Giao hữu · máy chủ xác nhận nước và đồng hồ','play')}${trouble()}${!session?`<section class="panel"><p>${loading?'Đang kiểm tra máy chủ…':'Cần máy chủ Cờ Chill để mở phòng.'}</p>${button('Thử kết nối lại','refresh')}</section>`:!session.user?guestHTML():`<p class="subtle"><span data-no-translate>${esc(session.user.displayName)}</span> · ${session.guest?'Phiên khách 24 giờ':'Tài khoản'} · Chưa xếp hạng sức cờ</p>${roomCard}${roomChoices}`}`;
  }
  function offerHTML(kind,offer){if(!offer)return '';const mine=offer.by===session.user.id,label=kind==='draw'?'hòa':'đi lại';return `<div class="notice offer${!mine&&room.side?' asks':''}"><p role="status">${mine?'Bạn':'Đối thủ'} đề nghị ${label}${kind==='draw'?' · hiệu lực 15 giây':''}.</p>${!mine&&room.side?`<div>${button('Đồng ý',kind+'-accept')}${button('Từ chối',kind+'-decline','','quiet')}</div>`:''}</div>`;}
  // The last move in words, as in a game on this device. The server sends the moves without positions, so they are told from
  // the position this page showed before; a page that has just opened says nothing until the next move.
  let told=null;
  function lastSaid(){
    if(told?.game!==room.gameId||told.count!==room.moves.length||told.fen!==room.fen){
      const fresh=told?.game===room.gameId&&room.moves.length>told.count?room.moves.slice(told.count):[];let text='';
      if(fresh.length&&fresh.length<5)try{let p=XQ.Position.fromFen(told.fen);for(const move of fresh){const step=CCSteps.half(p,move);text=CCSteps.say(p.turn==='w'?'Đỏ':'Đen',step);p=step.next;}if(p.fen()!==room.fen)text='';}catch{text='';}
      told={game:room.gameId,count:room.moves.length,fen:room.fen,text};
    }
    return told.text;
  }
  function roomHTML(){
    const target=code(route()[1]);if(!session?.user)return lobbyHTML();
    if(!room||room.code!==target)return heading('Vào phòng',target&&target!==parted&&target!==remembered()?`Bạn được mời vào phòng ${target}. Chọn Vào chơi để tham gia hoặc Xem ván để theo dõi.`:'Chọn vai trò trước khi tham gia.','online')+`<section class="panel">${joinHTML(target||'')}${trouble()}</section>`;
    const p=XQ.Position.fromFen(room.fen),mine=room.side,canMove=room.status==='playing'&&mine===p.turn&&!working;
    const old=boardFlipped;boardFlipped=flipped;let board;try{board=boardHTML(p,{interactive:canMove,chosen,last:room.moves.at(-1),said:lastSaid()});}finally{boardFlipped=old;}
    board=board.replace(/data-action="flip-board"/g,'data-online-action="flip"');
    // As in a local game: the two clocks next to the board, the tools below them.
    const cut=board.indexOf('<div class="board-tools">'),tools=cut<0?'':board.slice(cut);if(cut>=0)board=board.slice(0,cut);
    const player=s=>`<span><b>${s==='w'?'Đỏ':'Đen'} · ${room.players[s]?.displayName?`<span data-no-translate>${esc(room.players[s].displayName)}</span>`:'Chờ người chơi'}</b>${room.players[s]?.id===session.user.id?' · Bạn':''}</span><strong class="clock${room.status==='playing'&&p.turn===s?' active':''}">${room.options.seconds?clockLabel(room.clock[s]):'∞'}</strong>`;
    const result=room.result?.winner?(room.result.winner==='w'?'Đỏ':'Đen')+' thắng':'Ván đã kết thúc';
    const own=mine&&room.result?.winner,over=room.status==='finished'?`<section class="panel game-result${own?room.result.winner===mine?' won':' lost':''}"><div><h2>${own?room.result.winner===mine?'Bạn thắng ván này':'Bạn thua ván này':result}</h2><p>${own?`<span>${result}</span> · `:''}<span>${esc(reasonText(room.result.reason))}</span></p></div>${mine?`<div class="button-row"><a class="primary" href="#moments/online-${esc(room.gameId)}">Xem lại ván của tôi →</a>${others().some(s=>room.blocked?.includes(room.players[s].id))?'<span>Bạn đã chặn người này.</span>':room.rematch.includes(session.user.id)?'<span>Đã mời tái đấu; chờ đối thủ.</span>':button('Mời tái đấu · đổi màu','rematch')}${session.guest||!room.moves.length?'':`<a class="quiet" href="#share/online-${esc(room.gameId)}">Chia sẻ ván này</a>`}</div>`:''}</section>`:'';
    const turnLine=room.status==='playing'?`<p class="subtle" role="status">${mine?`Đến lượt ${mine===p.turn?'bạn':'đối thủ'}`:`${p.turn==='w'?'Đỏ':'Đen'} đến lượt`}</p>`:'';
    const missingOpponent=room.status==='waiting'&&(!room.players.w||!room.players.b);
    const readyButton=mine&&['waiting','paused'].includes(room.status)?`${button(room.ready.includes(session.user.id)?'Đã sẵn sàng · chờ đối thủ':'Sẵn sàng','ready','','primary',room.ready.includes(session.user.id)||!room.players.w||!room.players.b)}${missingOpponent?'<small class="subtle">Chờ đối thủ vào phòng</small>':''}`:'';
    const playActions=mine&&room.status==='playing'?`<div class="button-row">${button('Đề nghị hòa','draw')}${button('Xin đi lại','takeback','','quiet',!room.moves.length)}</div>`:'';
    const playerActions=`<div class="button-row">${readyButton}${mine&&isLive()?button('Đầu hàng','resign','','quiet'):button('Rời phòng','leave','','quiet')}</div>`;
    return `${heading('Phòng '+room.code,'Chia sẻ mã hoặc địa chỉ trang này để mời bạn.','online')}${room.status==='waiting'?`<div class="button-row">${button('Sao chép link mời','copy-invite')}</div>`:''}${over}<div class="learn-grid"><div class="board-panel">${turnLine}<div class="board-meta">${player(flipped?'w':'b')}</div>${board}<div class="board-meta">${player(flipped?'b':'w')}</div>${tools}<p class="subtle">Đồng hồ cập nhật từ máy chủ. Giữ trang mở và mạng ổn định; mất kết nối 30 giây có thể bị xử thua.</p></div><section class="panel game-panel"><h2>${esc(LABELS[room.status])}</h2><p>${mine?'Bạn cầm '+(mine==='w'?'Đỏ':'Đen'):'Bạn đang xem ván'}${room.status==='playing'?' · '+(p.turn==='w'?'Đỏ':'Đen')+' đến lượt':''}</p>${room.status==='paused'?'<p>Máy chủ đã tạm dừng. Cả hai xác nhận để tiếp tục, không tự ghi thắng/thua khi cùng mất kết nối.</p>':''}${room.status==='finished'?`<p class="notice">${result} · ${esc(reasonText(room.result.reason))}</p>`:''}${playActions}${playerActions}${trouble()}${offerHTML('draw',room.drawOffer)}${offerHTML('takeback',room.takebackOffer)}${room.repetition?`<p class="notice" role="status">${esc(room.repetition)}</p>`:''}<h3>Biên bản</h3>${notationTable({initialFen:room.initialFen,moves:room.moves.map(move=>({move}))})}<p class="subtle"><span>Không mở hướng dẫn hoặc phân tích khi đang chơi/xem ván sống.</span> <span>${esc(room.rulesNotice||'')}</span></p></section></div><section class="panel separation"><h2>Lời nhắn trong phòng</h2><div class="button-row">${Object.entries(room.chatOptions||{}).map(([id,text])=>button(text,'chat',id,'secondary')).join('')}</div><p class="subtle">Chỉ lời nhắn trung tính; chưa có chat tự do.</p>${(room.messages||[]).slice(-8).map(m=>`<p><b>${esc(m.displayName)}:</b> ${esc(m.message)}</p>`).join('')}${others().map(s=>`<p class="person-line"><span>${s==='w'?'Đỏ':'Đen'} · <b data-no-translate>${esc(room.players[s].displayName)}</b></span>${safety(room.players[s])}</p>`).join('')}<details><summary>Người xem · ${(room.spectators||[]).length}</summary>${(room.spectators||[]).map(s=>`<p class="person-line"><span>${esc(s.displayName)}</span>${room.ownerId===session.user.id?button('Mời rời phòng','kick',s.id,'quiet'):''}${s.id===session.user.id?'':safety(s)}</p>`).join('')}</details></section>`;
  }
  // The seats of the other people, and the button to report or block one of them (player-safety.js).
  const others=()=>['w','b'].filter(s=>room.players[s]&&room.players[s].id!==session.user.id);
  const safety=person=>root.CCSafety?.entry(person,room.blocked)||'';
  const report=(target,id,reason)=>request('/'+target+'/report','POST',{userId:id,reason});
  // After a block the server may have taken this person out of a room where no game has started.
  async function block(target,id){const token=epoch,value=await request('/'+target+'/block','POST',{userId:id});if(token!==epoch)return;if(value.room)accept(value.room);else{room=null;remember('');go('online');}redraw();}
  async function unblock(id){if(!session)await identity();return request('/blocks/'+id,'DELETE',{});}
  function guardHTML(){return empty('Ván trực tuyến đang diễn ra','Hoàn tất ván hoặc rời phần xem trước khi mở nội dung học.','online/'+room.code,'Quay lại phòng');}
  // What was asked before the player acted is out of date from then on, even if the answer comes last: a new epoch drops it.
  async function mutate(task){if(working)return;syncAuth();const token=++epoch;if(loading==='full')missed=true;working=true;calm();render();
    try{await task(token);}catch(e){if(token===epoch){problem=e.message;toast(problem);}}finally{working=false;if(missed&&!loading){missed=false;refresh();}redraw();}}
  async function action(name,data={}){if(!room)return;const target=room.code;await mutate(async token=>{const value=await request('/'+target+'/'+name,'POST',data);if(token!==epoch)return;accept(value);chosen=null;if(name==='leave'){room=null;remember('');go('online');}if(value.status==='finished'){await importHistory();if(token===epoch)lastHistory=value.gameId;}});}
  async function join(target,watch=false){if(activeGame())throw new Error('Kết thúc ván trên thiết bị trước khi vào phòng trực tuyến.');target=code(target);if(!target)throw new Error('Mã phòng gồm 10 ký tự 0–9 hoặc A–F.');const token=epoch,value=await request('/'+target+'/'+(watch?'watch':'join'),'POST',{});if(token!==epoch)return;accept(value);go('online/'+room.code);}
  // An answer of the server draws the page again. What somebody is typing or has chosen in a form of the same page stays, and so
  // does the cursor (keyboard.js leaves text fields alone).
  let drawn='';
  function written(){
    const parts=()=>[...document.querySelectorAll('[data-online-form] :is(input,select,details)')].map(item=>[item.closest('form').dataset.onlineForm+' '+(item.name||'details'),item]);
    const own=document.activeElement,changed=item=>item===own||(item.name?item.value!==(item.defaultValue??item.options[0].value):item.open);
    const kept=parts().filter(([,item])=>changed(item)).map(([key,item])=>({key,value:item.value,cursor:item===own&&[item.selectionStart,item.selectionEnd]}));
    return ()=>{const now=kept.length?new Map(parts()):null;for(const {key,value,cursor} of kept){const item=now.get(key);if(!item)continue;if(!item.name){item.open=true;continue;}
      item.value=value;if(cursor){item.focus({preventScroll:true});if(cursor[0]!=null)item.setSelectionRange(...cursor);}}};
  }
  function install(){if(installed)return;installed=true;const previous=render;
    render=function onlineRender(){syncAuth();const putBack=drawn===root.location.hash?written():null;drawn=root.location.hash;previous();if(booting)return;const [page,id]=route();if(blocks(page))$('main').innerHTML=guardHTML();else if(page==='online'){if(!session&&!problem)refresh();$('main').innerHTML=(id?roomHTML():lobbyHTML())+floating();putBack?.();root.showMove?.();document.title='Chơi trực tuyến · Cờ Chill';}else if(page==='play'){const card=document.querySelector('[data-action="mode"][data-value="online"]');if(card){card.disabled=false;card.dataset.onlineAction='lobby';card.removeAttribute('data-action');const text=card.querySelector('span:last-child');if(text)text.textContent='Phòng mời bạn · ghép cộng đồng';}}root.CCV6UI?.refresh(false);};
    document.addEventListener('pointerdown',()=>{pressedAt=Date.now();},true);
    for(const type of ['pointerup','pointercancel'])document.addEventListener(type,released,true);
    document.addEventListener('click',async event=>{
      const target=event.target.closest?.('[data-online-action]'),square=event.target.closest?.('[data-square]');
      if(square&&route()[0]==='online'){
        event.preventDefault();event.stopImmediatePropagation();if(!room||working||room.status!=='playing')return;const p=XQ.Position.fromFen(room.fen);if(p.turn!==room.side)return;
        const sq=square.dataset.square,piece=p.board[XQ.index(sq)];if(piece!=='.'&&XQ.side(piece)===room.side){chosen=chosen===sq?null:sq;render();return;}if(!chosen){root.tapHint?.(piece,p.turn);return;}
        const move=chosen+sq;if(!p.legalMoves().includes(move)){toast(root.CC?.illegalMoveReason?.(p,move)||'Nước đi chưa hợp lệ. Chọn lại quân hoặc ô đích.');return;}
        const nonce='move_'+(root.crypto?.randomUUID?.()||Date.now().toString(36)+'_'+Math.random().toString(36).slice(2));await action('move',{move,expectedRevision:room.revision,nonce});return;
      }
      if(!target)return;event.preventDefault();event.stopImmediatePropagation();const name=target.dataset.onlineAction,value=target.dataset.value;
      if(name==='lobby'){go('online');refresh();return;}if(name==='refresh'){calm();await refresh();return;}if(name==='flip'){flipped=!flipped;render();return;}
      if(name==='return-room'){go('online/'+code(value));refresh();return;}
      if(name==='copy-invite'){const href=root.location.href;try{const clipboard=root.navigator?.clipboard;if(typeof clipboard?.writeText!=='function')throw new Error('clipboard unavailable');await clipboard.writeText(href);toast('Đã sao chép link mời');}catch{toast('Không thể sao chép tự động. Hãy tự chép link: '+href);}return;}
      if(name==='resign'&&!confirm('Đầu hàng ván trực tuyến này? Kết quả sẽ được ghi là thua.'))return;
      if(name==='delete-guest'&&!confirm('Xóa phiên khách và dữ liệu phòng có tên khách này trên máy chủ? Nếu đối thủ có tài khoản, ván đã xong vẫn được giữ cho họ và tên bạn đổi thành "Người chơi đã xóa". Ván giữa hai khách bị xóa. Bản ván đối thủ đã lưu trước đó vẫn còn tên bạn cho tới khi họ tải lại ván online. Nếu đối thủ là khách, bản trong trình duyệt của họ vẫn giữ tên bạn.'))return;
      if(['join','watch','history','delete-guest'].includes(name)){await mutate(async token=>{if(name==='history')await importHistory();else if(name==='delete-guest'){await request('/guest','DELETE',{});if(token===epoch){remember('');session=null;room=null;listing=null;lastSession=0;}}else await join(value,name==='watch');});if(name==='delete-guest')refresh();return;}
      await action(name,name==='resign'?{confirm:true}:name==='chat'?{message:value}:name==='kick'?{userId:value}:{});
    },true);
    document.addEventListener('submit',async event=>{
      const form=event.target.closest?.('[data-online-form]');if(!form)return;event.preventDefault();event.stopImmediatePropagation();const data=new FormData(form),type=form.dataset.onlineForm,watch=event.submitter?.value==='watch';
      await mutate(async token=>{
        if(type==='guest'){const value=await request('/guest','POST',{displayName:data.get('displayName')});if(token!==epoch)return;session=value;lastSession=Date.now();return;}
        if(type==='join'){await join(data.get('code'),watch);return;}
        if(activeGame())throw new Error('Kết thúc ván trên thiết bị trước khi vào một ván trực tuyến.');
        const input={preset:data.get('preset')};if(type==='create'){input.visibility=data.get('visibility');if(String(data.get('minutes')||'').trim()!==''){input.seconds=Number(data.get('minutes'))*60;input.increment=Number(data.get('increment'));}}
        const value=await request(type==='match'?'/match':'','POST',input);if(token!==epoch)return;accept(value);go('online/'+room.code);
      });
      if(type==='guest')refresh();
    },true);
    root.addEventListener('hashchange',()=>{calm();if(route()[0]!=='online')return;if(loading)missed=true;else refresh();});
    root.addEventListener('online',refresh);setInterval(()=>{if(slowPoll()&&Date.now()-lastPoll<3900)return;lastPoll=Date.now();refresh({quiet:true});},2000);render();refresh();
  }
  return {install,isLive,blocks,guardHTML,refresh,code,clockLabel,historyGame,PRESETS,report,block,unblock,blocked:()=>request('/blocks'),snapshot:()=>({session,room,listing,problem,working})};
});
