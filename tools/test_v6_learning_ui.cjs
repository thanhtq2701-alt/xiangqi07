'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const UI=require('../web/v6-learning-ui.js'),C=require('../web/curriculum.js'),L=require('../web/line-practice.js'),XQ=require('../web/xiangqi.js'),CC=require('../web/learning.js');
const fixtures=new Function(fs.readFileSync(require.resolve('../web/fixtures.js'),'utf8')+';return FIXTURES;')();
const tests=[],test=(name,fn)=>tests.push({name,fn});
// A copy of the curriculum where some chapters have no multi-move exercise yet, so the honest
// "waiting" notes stay tested now that every real chapter has imported exercises.
function withoutExercises(ids){const chapters=C.chapters.map(c=>ids.includes(c.id)?{...c,exerciseIds:[]}:c),find=id=>chapters.find(c=>c.id===id)||null;return {...C,chapters,findChapter:find,chapterProgress:(id,records)=>{const p=C.chapterProgress(id,records);return p&&ids.includes(id)?{...p,completed:0,total:0,needsMoreContent:true}:p;}};}
function harness({basic=false,curriculum=C,cloud=null,english=null,arrows=null,hints=require('../web/hints.js')}={}){
 const listeners={},main={innerHTML:''},store=[];let live=false,local=false,basicStarted=null;
 const document={head:{appendChild(){}},createElement:()=>({}),querySelector:()=>null,addEventListener:(type,fn)=>(listeners[type]??=[]).push(fn)};
 const sandbox={CCCurriculum:curriculum,CCLine:L,CCSteps:require('../web/lesson-steps.js'),XQ,document,console,Date,confirm:()=>true,
  CCOnline:{isLive:()=>live,guardHTML:()=>'<div>ONLINE GUARD</div>'},
  FormData:class extends Map{constructor(form){super(form.data||[]);}getAll(key){return [...this.entries()].filter(([k])=>k===key).map(([,v])=>v);}},
  main,store,CC:Object.assign({},CC,require('../web/game-tools.js')),localGame:()=>local};sandbox.window=sandbox;
 if(basic)Object.assign(sandbox,{CCBasicPuzzles:key=>fixtures.filter(p=>(p.chapterId||p.skill)===key).map(({id,title,goal,skill})=>({id,title,goal,skill})),CCRecommendBasicPuzzle:(skill,excludeId)=>CC.recommend(fixtures,{},skill,excludeId)?.puzzle||null,CCStartBasicPuzzle:(id,related)=>{basicStarted={id,related};return true;}});
 // A signed-in learner: the account client and the engine evidence checks of the real page.
 if(cloud)Object.assign(sandbox,{CCCloudUI:{snapshot:()=>({client:cloud})},CoChillEngine:require('../web/engine-client.js')});
 // The English dictionary of the page: entries added when a chapter's explanation texts load.
 if(english)sandbox.CCI18nEN={addEntries:pairs=>english.push(...pairs)};
 if(arrows)sandbox.CCArrows=arrows;if(hints)sandbox.CCHints=hints;
 vm.createContext(sandbox);
 vm.runInContext(`let state=CC.fresh(),booting=false,boardFlipped=false;let hash='#home';const $=()=>main;function route(){return hash.slice(1).split('/');}function go(value){hash='#'+value;render();}function save(){store.push(JSON.parse(JSON.stringify(state)));}function home(){return 'BASE HOME';}function render(){main.innerHTML=route()[0]==='home'?home():'BASE '+route()[0];}function activeGame(){return localGame()?{id:'game-test'}:null;}function heading(t,s='',back=''){return '<h1>'+t+'</h1><p>'+s+'</p>';}function empty(t,s,link){return '<h3>'+t+'</h3><p>'+s+'</p>';}function date(t){return String(t);}function toast(){}function boardHTML(p,o={}){return '<div data-fen="'+p.fen()+'" data-flipped="'+boardFlipped+'" data-focus="'+(o.focus||[])+'">BOARD</div>';}`,sandbox);
 vm.runInContext(fs.readFileSync(require.resolve('../web/v6-learning-ui.js'),'utf8'),sandbox);
 const run=code=>vm.runInContext(code,sandbox);
 return {run,store,html:()=>main.innerHTML,live:value=>live=value,local:value=>local=value,basicStarted:()=>basicStarted,
  action(name,value='',textContent=''){const target={dataset:{lineAction:name,value},textContent};for(const fn of listeners.click||[])fn({target:{closest:q=>q==='[data-line-action]'?target:null},preventDefault(){},stopImmediatePropagation(){}});},
  square(square){const target={dataset:{square}};for(const fn of listeners.click||[])fn({target:{closest:q=>q==='[data-square]'?target:null},preventDefault(){},stopImmediatePropagation(){}});},
  input(i,value){for(const fn of listeners.input||[])fn({target:{dataset:{lineAnswer:String(i)},value}});},
  submit(type,data=[]){const form={dataset:{lineForm:type},data};for(const fn of listeners.submit||[])fn({target:{closest:()=>form},preventDefault(){},stopImmediatePropagation(){}});}
 };
}
function begun(){const a=harness();a.run(`go('line/${C.exercises[0].id}')`);a.action('start',C.exercises[0].id);return a;}
function choose(a,move){a.square(move.slice(0,2));a.square(move.slice(2));}
function answer(a){a.input(0,'Quan sát đường thoát.');a.input(1,'Chiếu hết trong giới hạn.');a.input(2,'Tướng có thể chạy hoặc Sĩ che.');}

test('curriculum routes expose separate courses and honest chapter threshold',()=>{const a=harness();a.run("go('path')");for(const c of C.courses)assert.ok(a.html().includes(c.title));assert.match(a.html(),/Chưa đủ 10 hình/);const b=harness({curriculum:withoutExercises(['cannon'])});b.run("go('chapter/cannon')");assert.match(b.html(),/đang chờ biên soạn/);a.run("go('chapter/cannon')");assert.doesNotMatch(a.html(),/đang chờ biên soạn/);for(const id of C.findChapter('cannon').exerciseIds)assert.ok(a.html().includes(`href="#line/${id}"`),id);});
test('an opening lesson shows the learner\'s side at the bottom and ends with playing on from there',()=>{for(const [id,side] of [['opening-central-cannon','w'],['opening-screen-horses','b'],['pawn-basics','']]){const a=harness(),l=C.findLesson(id),start=/data-action="play-from" data-value="([^"]+)"/;a.run('globalThis.playFrom=(pos,color)=>`<button data-action="play-from" data-value="${color}|${pos.fen()}"></button>`');a.run(`go('chapter-lesson/${id}')`);
 const turned=()=>a.html().match(/data-flipped="(true|false)"/)[1];assert.equal(turned(),String(side==='b'));a.action('flip');assert.equal(turned(),String(side!=='b'),'the button still turns the board');
 let guard=60;while(!/data-line-action="section-next" data-value="" disabled/.test(a.html())){assert.doesNotMatch(a.html(),start,'only at the end');a.action(/data-line-action="ply-next"/.test(a.html())?'ply-next':'section-next');assert.ok(--guard);}
 const found=a.html().match(start)?.[1];if(!side){assert.equal(found,undefined);continue;}const last=l.sections.at(-1);assert.equal(found,side+'|'+last.moves.reduce((p,m)=>p.play(m),XQ.Position.fromFen(last.fen)).fen());}});
test('lesson navigation replays legal diagram and records view without mastery',()=>{const a=harness();const l=C.lessons[0];a.run(`go('chapter-lesson/${l.id}')`);const initial=a.html();a.action('ply-next');assert.notEqual(a.html(),initial);a.action('viewed',l.id);assert.equal(a.run('state.lessonViews.length'),1);assert.equal(a.run('state.lineAttempts.length'),0);a.action('viewed',l.id);assert.equal(a.run('state.lessonViews.length'),1);});
test('before reflection no explanation and forged reveal action stays gated',()=>{const a=begun();assert.doesNotMatch(a.html(),/GIẢI THÍCH CÓ CĂN CỨ/);a.action('reveal');assert.equal(a.run('state.lineSession.stage'),'reflect');answer(a);a.action('reveal');assert.equal(a.run('state.lineSession.stage'),'reflect');});
test('candidate + reflection submit advances multiple decisions and saves once on finish',()=>{const a=begun();answer(a);let count=0;while(a.run('state.lineSession.stage')!=='explain'){const id=a.run('state.lineSession.nodeId');choose(a,C.exercises[0].nodes[id].choices[0].move);a.action('submit');assert.ok(++count<=4);}assert.ok(count>=3);assert.equal(a.run('state.lineAttempts.length'),0);assert.match(a.html(),/GIẢI THÍCH CÓ CĂN CỨ/);a.action('example-next');assert.match(a.html(),/1\/7 nửa nước/);a.action('finish');a.action('finish');assert.equal(a.run('state.lineAttempts.length'),1);assert.ok(a.run('Date.parse(state.lineSession.dueAt)>Date.parse(state.lineSession.completedAt)'));const saved=a.run('JSON.stringify(state)');const restored=CC.sanitize(JSON.parse(saved));assert.equal(restored.lineAttempts.length,1);assert.equal(restored.lineSession.stage,'finished');});
// The question on the screen: the only part of the form that is not hidden.
const asked=a=>[...a.html().matchAll(/<div class="ask-step">([\s\S]*?)<\/div>(?=<div class="(?:ask-step|step-nav)")/g)].map(m=>m[1]);
test('one question at a time: back and forward keep every answer, and a missing answer opens its question',()=>{
 const a=begun();assert.equal(asked(a).length,1);assert.match(asked(a)[0],/<span>Câu<\/span> 1\/3/);
 a.input(0,'Tôi thấy Tướng bí.');a.action('question','2');assert.match(asked(a)[0],/<span>Câu<\/span> 3\/3/);assert.match(a.html(),/Tôi thấy Tướng bí\./);
 a.action('question','3');assert.match(asked(a)[0],/Đi thử nước của bạn trên bàn cờ/);
 choose(a,C.exercises[0].nodes.n0.choices[0].move);a.submit('reflection',[['answer0','Tôi thấy Tướng bí.'],['answer1',''],['answer2','']]);
 assert.equal(a.run('state.lineSession.stage'),'reflect');assert.match(asked(a)[0],/<span>Câu<\/span> 2\/3/,'the first empty answer is opened');assert.equal(a.run('state.lineSession.answers[0]'),'Tôi thấy Tướng bí.');
});
test('a quick answer is written down and can be taken back; after the first answers were sent it changes nothing',()=>{
 const a=begun();a.action('choose','0','Tướng đối thủ đang yếu');assert.equal(a.run('state.lineSession.answers[0]'),'Tướng đối thủ đang yếu.');assert.match(a.html(),/aria-pressed="true">Tướng đối thủ đang yếu</);
 a.action('choose','0','Tướng đối thủ đang yếu');assert.equal(a.run('state.lineSession.answers[0]'),'');
 answer(a);choose(a,C.exercises[0].nodes.n0.choices[0].move);a.action('submit');assert.ok(a.run('state.lineSession.firstAnswers'));const kept=a.run('state.lineSession.answers.join()');a.action('choose','0','Tướng đối thủ đang yếu');assert.equal(a.run('state.lineSession.answers.join()'),kept);
});
test('after each decision the reply of the opponent is told in words, as the rules have it',()=>{
 const S=require('../web/lesson-steps.js'),a=begun();answer(a);const e=C.exercises[0],node=e.nodes.n0,main=node.choices[0];choose(a,main.move);a.action('submit');
 const said=S.say('Đối thủ',S.half(XQ.Position.fromFen(node.fen).play(main.move),main.reply));assert.ok(a.html().includes(`<h3>${said}</h3>`),said);
});
test('an exercise that starts on its own page opens at the board, not where the page before it was scrolled to',()=>{
 const a=begun(),calls=[],page=a.run('window');page.scrollTo=(x,y)=>calls.push([x,y]);page.showBoard=()=>calls.push('board');
 a.action('start',C.exercises[0].id);assert.deepEqual(calls,[[0,0],'board']);
});
test('a finished exercise brings its message into view, and another try starts at the board',()=>{
 const a=begun(),calls=[],page=a.run('window'),e=C.exercises[0];Object.assign(page,{scrollTo:()=>calls.push('top'),showBoard:()=>calls.push('board'),showNews:()=>calls.push('news')});
 answer(a);for(let node=e.nodes.n0;node;node=node.choices[0].next?e.nodes[node.choices[0].next]:null){choose(a,node.choices[0].move);a.action('submit');}
 assert.equal(a.run('state.lineSession.stage'),'explain');assert.deepEqual(calls,[]);a.action('finish');assert.equal(a.run('state.lineSession.stage'),'finished');assert.deepEqual(calls,['news']);
 calls.length=0;a.action('retry');assert.deepEqual(calls,['top','board']);
});
test('a tap that chooses nothing gives a hint, and a move against the rules says why',()=>{
 const a=begun(),hints=[];a.run('window').tapHint=(piece,turn)=>hints.push(turn);const e=C.exercises[0],p=XQ.Position.fromFen(e.fen),own=e.learner,squares=p.board.map((piece,i)=>[piece,XQ.square(i)]);
 a.square(squares.find(([piece])=>piece==='.')[1]);assert.deepEqual(hints,[own]);
 const from=squares.find(([piece,sq])=>piece!=='.'&&XQ.side(piece)===own&&p.legalMoves().some(m=>m.startsWith(sq)))[1],to=squares.find(([piece,sq])=>piece==='.'&&!p.legalMoves().includes(from+sq))[1];
 a.square(from);a.square(to);const reason=require('../web/game-tools.js').illegalMoveReason(p,from+to);assert.ok(reason.length>10);assert.ok(a.html().includes(reason),reason);assert.equal(a.run('state.lineSession.candidate'),null);
});
test('one Next button walks through a lesson: the moves of a picture, then the next picture',()=>{
 const l=C.lessons.find(l=>l.sections.length>1&&l.sections[0].moves.length>1),a=harness();a.run(`go('chapter-lesson/${l.id}')`);
 const total=l.sections.reduce((n,s)=>n+s.moves.length,0)+l.sections.length-1,button=label=>a.html().match(new RegExp(`data-line-action="([a-z-]+)" data-value="" (disabled)?>${label}`));
 assert.equal(button('← Trước')[2],'disabled');let steps=0;while(!button('Tiếp →')[2]){a.action(button('Tiếp →')[1]);assert.ok(++steps<=total);}assert.equal(steps,total);
 while(!button('← Trước')[2]){a.action(button('← Trước')[1]);assert.ok(--steps>-total);}assert.match(a.html(),new RegExp(`<span>Hình</span> 1/${l.sections.length} · <span>nước</span> 0/${l.sections[0].moves.length}`));
});
// Help in steps (hints.js): where to look, then which piece.
const Hints=require('../web/hints.js'),circles=a=>a.html().match(/data-focus="([^"]*)"/)[1],hintBox=a=>{const html=a.html(),start=html.indexOf('<div class="hint-box"');let depth=0;if(start>=0)for(const tag of html.slice(start).matchAll(/<(\/?)div\b/g)){depth+=tag[1]?-1:1;if(!depth)return html.slice(start,start+tag.index);}return null;},offers=(a,action)=>new RegExp(`data-line-action="${action}"`).test(a.html());
test('the first hint says where to look and circles it; the piece waits for the three answers',()=>{
 const a=begun(),e=C.exercises[0],[where,which]=Hints.ofLine(e,'n0');assert.equal(hintBox(a),null);assert.equal(circles(a),'');assert.ok(offers(a,'hint'));
 a.action('hint');assert.deepEqual(a.run('state.lineSession.hints'),{n0:1});assert.equal(a.run('state.lineSession.assisted'),true);assert.equal(JSON.stringify(a.store.at(-1).lineSession.hints),'{"n0":1}','saved at once');assert.equal(circles(a),where.focus.join());
 for(const sentence of where.text)assert.ok(hintBox(a).includes(sentence),sentence);assert.match(hintBox(a),/Gợi ý 1\/2: nhìn vào đâu/);assert.match(hintBox(a),/Trả lời đủ ba câu để mở gợi ý 2\./);assert.match(hintBox(a),/Tính là lượt có gợi ý/);assert.ok(!offers(a,'hint'));
 a.action('hint');assert.deepEqual(a.run('state.lineSession.hints'),{n0:1},'a forged press opens nothing');for(const sentence of which.text.slice(0,1))assert.ok(!a.html().includes(sentence));
 answer(a);a.run('render()');assert.ok(offers(a,'hint'));a.action('hint');assert.deepEqual(a.run('state.lineSession.hints'),{n0:2});assert.equal(circles(a),which.focus.join());assert.ok(hintBox(a).includes(which.text[0]));assert.match(hintBox(a),/Gợi ý 2\/2: quân nào/);assert.match(hintBox(a),/Chọn một nước trên bàn để mở lời giải\./);assert.ok(!offers(a,'reveal'));
 a.action('hint-view','1');assert.equal(circles(a),where.focus.join());a.action('hint-view','2');assert.equal(circles(a),which.focus.join());assert.deepEqual(a.run('state.lineSession.hints'),{n0:2},'looking back opens nothing');
 choose(a,e.nodes.n0.choices[0].move);assert.match(hintBox(a),/data-line-action="reveal"[^>]*>Xem lời giải</,'the explanation is the third step');assert.equal(a.html().match(/data-line-action="reveal"/g).length,1,'offered in one place');
});
test('the next question folds the hint away, keeps its circles, and the explanation stays within reach',()=>{
 const a=begun(),e=C.exercises[0],[where,which]=Hints.ofLine(e,'n0');a.action('hint');a.action('question','1');
 assert.equal(hintBox(a),null);assert.equal(circles(a),where.focus.join());assert.match(a.html(),/data-line-action="hint-view" data-value="1"[^>]*>Xem lại gợi ý</);assert.ok(!offers(a,'hint'));
 a.action('hint-view','1');assert.ok(hintBox(a).includes(where.text[0]));answer(a);a.action('hint');assert.ok(hintBox(a).includes(which.text[0]),'a new step is open at once');
 choose(a,e.nodes.n0.choices[0].move);a.action('question','3');assert.equal(hintBox(a),null);assert.equal(circles(a),which.focus.join());assert.match(a.html(),/data-value="2"[^>]*>Xem lại gợi ý</);assert.equal(a.html().match(/data-line-action="reveal"/g).length,1);
 a.action('submit');assert.match(a.html(),/>Gợi ý</,'the next decision has its own hints');a.action('hint');assert.match(hintBox(a),/Gợi ý 1\/2/);
});
test('a new decision starts with closed hints, and the finished exercise says how many were opened',()=>{
 const a=begun(),e=C.exercises[0];a.action('hint');answer(a);a.action('hint');choose(a,e.nodes.n0.choices[0].move);a.action('submit');assert.equal(a.run('state.lineSession.nodeId'),'n1');assert.equal(hintBox(a),null);assert.equal(circles(a),'');assert.ok(offers(a,'hint'));
 a.action('hint');const [where]=Hints.ofLine(e,'n1');assert.equal(circles(a),where.focus.join());assert.match(hintBox(a),/Gợi ý 1\/2/);assert.ok(offers(a,'hint'),'the answers were given before the first decision');
 let count=0;while(a.run('state.lineSession.stage')!=='explain'){choose(a,e.nodes[a.run('state.lineSession.nodeId')].choices[0].move);a.action('submit');assert.ok(++count<5);}
 assert.equal(hintBox(a),null);assert.ok(!offers(a,'hint'));a.action('hint');assert.equal(a.run('state.lineSession.stage'),'explain');a.action('finish');assert.equal(a.run('state.lineAttempts[0].hints'),3);assert.equal(a.run('state.lineAttempts[0].intervalDays'),2);assert.match(a.html(),/Lượt có hỗ trợ hoặc đã xem lời giải\./);assert.match(a.html(),/Bạn đã mở 3 gợi ý\./);
 const b=begun();answer(b);while(b.run('state.lineSession.stage')!=='explain'){choose(b,e.nodes[b.run('state.lineSession.nodeId')].choices[0].move);b.action('submit');}b.action('finish');assert.doesNotMatch(b.html(),/gợi ý\./);
});
test('hints stay closed in a live game and while Pikafish checks a move, and a page without the file says so',()=>{
 const a=begun();a.live(true);a.action('hint');a.live(false);a.local(true);a.action('hint');a.local(false);assert.equal(a.run('state.lineSession.hints'),undefined);
 const late=harness({hints:null});late.run(`go('line/${C.exercises[0].id}')`);late.action('start',C.exercises[0].id);late.action('hint');assert.match(late.html(),/id="line-feedback"[^>]*>Gợi ý chưa tải xong\./);assert.equal(late.run('state.lineSession.hints'),undefined,'nothing is counted when nothing could be shown');assert.equal(late.run('state.lineSession.assisted'),false);
 late.run("state.lineSession=CCLine.hint(CCCurriculum.findExercise(state.lineSession.exerciseId),state.lineSession)");late.run('render()');assert.match(hintBox(late),/Gợi ý chưa tải xong\. Nếu chờ lâu/);assert.equal(circles(late),'');
});

test('the candidate move is shown in standard notation, never machine coordinates',()=>{const a=begun();answer(a);const e=C.exercises[0],move=e.nodes[e.root].choices[0].move;assert.match(a.html(),/Nước ứng viên: <b>chưa chọn<\/b>/);choose(a,move);assert.equal(a.run('state.lineSession.candidate'),move);const expected=require('../web/game-tools.js').notateMove(e.nodes[e.root].fen,move);assert.ok(a.html().includes(`Nước ứng viên: <b>${expected}</b>`),a.html());assert.equal(a.html().includes(`<b>${move}</b>`),false);});
test('three failed choices park at root and preserve reflection without completing',()=>{const a=begun();answer(a);const wrong=C.exercises[0].nodes[C.exercises[0].root].rejectedMoves[0];for(let i=0;i<3;i++){choose(a,wrong);a.action('submit');}assert.equal(a.run('state.lineSession.stage'),'parked');assert.equal(a.run('state.lineAttempts.length'),0);assert.match(a.html(),/Ngày mai/);a.action('resume');assert.equal(a.run('state.lineSession.stage'),'parked');assert.ok(a.run('state.lineSession.firstAnswers[0]'));});
test('explicit reveal requires reflected legal candidate and retry remains assisted',()=>{const a=begun();answer(a);choose(a,C.exercises[0].nodes.n0.choices[0].move);a.action('reveal');assert.equal(a.run('state.lineSession.stage'),'explain');assert.equal(a.run('state.lineSession.assisted'),true);a.action('finish');assert.equal(a.run('state.lineAttempts.length'),0);a.action('retry');assert.equal(a.run('state.lineSession.assisted'),true);assert.equal(a.run('state.lineSession.history.length'),0);});
test('the card of an unfinished exercise is fully English in English mode, also when its title has a separator',()=>{
 const E=require('../web/i18n-en-ui.js'),V6=require('../web/v6-ui.js'),content=require('../web/content-en.js');E.addEntries(Object.values(content).map(x=>[x.vi,x.en]));
 const card=a=>a.html().match(/<div class="next-up">.*?<\/a><\/div>/)[0].split(/<[^>]*>/).map(s=>E.translate(s,x=>V6.t(x,'en')).trim()).filter(Boolean);
 const e=C.exercises.find(x=>C.isReleased(x)&&x.title.includes(' · ')),title=content[`exercises#${e.id}.title`].en,a=harness();
 a.run(`go('line/${e.id}')`);a.action('start',e.id);a.run("go('path')");
 assert.deepEqual(card(a),['Multi-move exercise in progress',title,'· Draft and position saved','Continue →']);
 a.run("state.lineSession={...state.lineSession,stage:'parked',pendingReviewAt:'14:30 02/11'};go('path')");
 assert.deepEqual(card(a),['Position scheduled to continue',title,'· Due 14:30 02/11','Continue →']);});
test('live online and local games block every new teaching route and mutation',()=>{const a=begun();for(const online of [true,false]){a.live(online);a.local(!online);for(const route of ['path','course/middle','chapter/rook','chapter-lesson/rook-support','line/'+C.exercises[0].id,'lessons','review']){a.run('go('+JSON.stringify(route)+')');assert.match(a.html(),online?/ONLINE GUARD/:/Ván đang diễn ra/);}a.action('reveal');assert.equal(a.run('state.lineSession.stage'),'reflect');}});
test('chapters offer same-skill basic positions, and chapters without them keep the honest waiting note',()=>{const a=harness({basic:true,curriculum:withoutExercises(['cannon','opening-foundation'])}),cannon=fixtures.filter(p=>!p.chapterId&&p.skill==='cannon');a.run("go('chapter/cannon')");assert.match(a.html(),/Hình cơ bản cùng kỹ năng/);for(const p of cannon)assert.ok(a.html().includes(`data-value="${p.id}"`),p.id);assert.equal((a.html().match(/data-line-action="start-basic"/g)||[]).length,cannon.length);assert.match(a.html(),/Chưa có bài nhiều lượt được kiểm chứng/);assert.doesNotMatch(a.html(),/đang chờ biên soạn/);a.action('start-basic',cannon[0].id);assert.deepEqual(a.basicStarted(),{id:cannon[0].id,related:false});for(const [chapter,own] of [['opening-foundation',5],['pawn',5]]){a.run(`go('chapter/${chapter}')`);assert.deepEqual([...a.html().matchAll(/data-line-action="start-basic" data-value="([^"]+)"/g)].map(m=>m[1]),fixtures.filter(p=>p.chapterId===chapter).map(p=>p.id));assert.equal(fixtures.filter(p=>p.chapterId===chapter).length,own);}const none=harness({curriculum:withoutExercises(['opening-foundation'])});none.run("go('chapter/opening-foundation')");assert.doesNotMatch(none.html(),/Hình cơ bản cùng kỹ năng/);assert.match(none.html(),/đang chờ biên soạn/);a.run("go('chapter/rook')");assert.match(a.html(),/Hình cơ bản cùng kỹ năng/);assert.doesNotMatch(a.html(),/Chưa có bài nhiều lượt được kiểm chứng/);});
test('finished line offers a same-skill basic position first and keeps the related line exercise',()=>{const a=harness({basic:true}),e=C.exercises[0],expected=CC.recommend(fixtures,{},e.skill,e.id).puzzle;const solved=L.reveal(e,L.create(e,{firstExposure:true}),{assisted:true});a.run(`state.lineSession=${JSON.stringify({...solved,stage:'finished',completedAt:new Date().toISOString(),dueAt:new Date(Date.now()+86400000).toISOString()})};go('line/${e.id}')`);assert.ok(a.html().includes(`class="primary" data-line-action="related-basic" data-value="${expected.id}"`),a.html());assert.ok(a.html().includes(`class="secondary" data-line-action="related" data-value="${C.exercises[1].id}"`));a.action('related-basic',expected.id);assert.deepEqual(a.basicStarted(),{id:expected.id,related:true});});
test('basic practice actions are blocked during live games',()=>{const a=harness({basic:true});for(const online of [true,false]){a.live(online);a.local(!online);a.run("go('chapter/cannon')");a.action('start-basic','cannon-file');a.action('related-basic','cannon-file');assert.equal(a.basicStarted(),null);}});
test('related selection excludes current and does not label exposures in presentation',()=>{const e=C.exercises[0];assert.equal(UI.relatedExercise(e.id,[]).id,C.exercises[1].id);const a=harness();a.run("go('lessons')");assert.doesNotMatch(a.html(),/Chưa gặp|Đã gặp|unseen|seen/);});
test('due queue uses latest completion for each exercise, not every historical due',()=>{const id=C.exercises[0].id;const now=Date.now();const rows=[{puzzleId:id,success:true,completedAt:new Date(now-20000).toISOString(),dueAt:new Date(now-10000).toISOString()},{puzzleId:id,success:true,completedAt:new Date(now-1000).toISOString(),dueAt:new Date(now+10000).toISOString()}];assert.equal(UI.latestAttempts(rows).length,1);assert.equal(UI.dueAttempts(rows,now).length,0);});
test('learner text is escaped before rendering and draft writes use shared save boundary',()=>{const a=begun();a.input(0,'<img src=x onerror=alert(1)>');a.run('render()');assert.match(a.html(),/&lt;img/);assert.doesNotMatch(a.html(),/<img src=x/);assert.equal(a.store.at(-1).lineSession.answers[0],'<img src=x onerror=alert(1)>');});

// Imported exercises (curriculum-pack.js): orientation, spoiler gating, author explanation, library.
function startLine(id){const a=harness();a.run(`go('line/${id}')`);a.action('start',id);return a;}
function solveLine(a,e,pick=node=>node.choices[0].move){answer(a);for(let i=0;a.run('state.lineSession.stage')!=='explain';i++){assert.ok(i<=e.decisions,'too many decisions');const id=a.run('state.lineSession.nodeId');choose(a,pick(e.nodes[id]));a.action('submit');}}
test('a Black-to-move exercise shows Black at the bottom from the start, and the flip button still works',()=>{const e=C.findExercise('mid-opening-06'),a=harness();assert.equal(e.learner,'b');a.run(`go('line/${e.id}')`);assert.match(a.html(),/data-flipped="true"/);assert.match(a.html(),/Đen đi trước\./);a.action('start',e.id);assert.match(a.html(),/data-flipped="true"/);assert.match(a.html(),/Bạn cầm Đen · 0 quyết định đã đi/);a.action('flip');assert.match(a.html(),/data-flipped="false"/);a.action('flip');assert.match(a.html(),/data-flipped="true"/);
 const red=C.findExercise('mid-opening-01');a.action('flip');a.run(`go('line/${red.id}')`);a.action('start',red.id);assert.match(a.html(),/data-flipped="false"/,'starting another exercise resets the manual flip');assert.match(a.html(),/Bạn cầm Đỏ/);
 const b=startLine(e.id);answer(b);choose(b,'g7e6');assert.ok(b.html().includes('Nước ứng viên: <b>M7.5</b>'),'notation is counted from Black');b.action('submit');assert.equal(b.run('state.lineSession.nodeId'),'n1');assert.match(b.html(),/data-flipped="true"/);});
test('author explanations stay hidden until reflection and appear move by move afterwards',()=>{const e=C.findExercise('mid-opening-06'),t=C.exerciseTexts(e),secret=[t.idea,t.assessment,t.urgency,...Object.values(t.nodes).flatMap(n=>[n.watchOut,...(n.choices||[]).map(c=>c.reason)])].filter(Boolean);assert.ok(secret.length>=6,'the chapter texts of '+e.id);const a=harness();a.run(`go('line/${e.id}')`);for(const text of secret)assert.equal(a.html().includes(text),false,'before start: '+text);a.action('start',e.id);for(const text of secret)assert.equal(a.html().includes(text),false,'before reflection: '+text);a.action('reveal');assert.equal(a.run('state.lineSession.stage'),'reflect');
 solveLine(a,e);const html=a.html();assert.match(html,/GIẢI THÍCH CÓ CĂN CỨ/);for(const heading of ['Nhận định thế cờ','Ý tưởng chính','Vì sao phải hành động ngay','Từng lượt trong lời giải'])assert.ok(html.includes(heading),heading);for(const text of secret)assert.ok(html.includes(UI.html(text)),'after solving: '+text);
 assert.ok(html.includes('<span>Nước của bạn:</span> <b>M7.5</b>'));assert.ok(html.includes('<span>Đối thủ đáp:</span> <b>X2.9</b>'));assert.match(html,/Cần lưu ý:/);assert.doesNotMatch(html,/aria-current="step"/);
 // The walk opens with two short texts about the starting position, then plays one half-move per step.
 assert.match(html,/<h3>Thế cờ ban đầu<\/h3>/);a.action('example-next');assert.match(a.html(),/<h3>Vì sao phải hành động ngay<\/h3><p>/);assert.match(a.html(),/: 0\/5 nửa nước/);assert.doesNotMatch(a.html(),/aria-current="step"/);
 a.action('example-next');assert.match(a.html(),/: 1\/5 nửa nước/);assert.match(a.html(),/<li class="current" aria-current="step"><p><span>Nước của bạn:<\/span> <b>M7\.5<\/b>/);a.action('example-next');a.action('example-next');assert.match(a.html(),/<li class="current" aria-current="step"><p><span>Nước của bạn:<\/span> <b>M5\/7<\/b>/);
 for(const move of e.exampleLine)assert.equal(html.includes('>'+move+'<'),false,'no machine coordinates: '+move);a.action('finish');assert.equal(a.run('state.lineAttempts.length'),1);assert.equal(a.run('state.lineAttempts[0].puzzleId'),e.id);});
test('accepted alternatives and rule-found mates are named in the explanation',()=>{const hard=C.findExercise('hard-pawn-03'),a=startLine(hard.id),note=C.exerciseTexts(hard).nodes.n5.choices[1].note;assert.ok(typeof note==='string'&&note.length>10);solveLine(a,hard,node=>node.id==='n5'?'f7f8':node.choices[0].move);assert.equal(a.run('state.lineSession.history.at(-1).move'),'f7f8');assert.ok(a.html().includes(UI.html(note)));
 const pawn=C.findExercise('hard-pawn-01'),b=startLine(pawn.id);solveLine(b,pawn);assert.match(b.html(),/Nước chiếu hết khác cũng được chấp nhận \(bộ luật kiểm tra\):<\/span> <b>B5[.-][14]<\/b>, <b>B5[.-][14]<\/b>/);});
test('a legal move outside an imported tree waits for verification in the interface',()=>{const e=C.findExercise('mid-opening-01'),a=startLine(e.id);answer(a);const other=XQ.Position.fromFen(e.fen).legalMoves().find(m=>!e.nodes.n0.choices.some(c=>c.move===m));choose(a,other);a.action('submit');assert.equal(a.run('state.lineSession.stage'),'awaiting_verification');assert.equal(a.run('state.lineSession.failureCount'),0);assert.match(a.html(),/Chưa chấm sai/);assert.match(a.html(),/Chưa có bằng chứng để đánh giá nhánh này\./);choose(a,e.nodes.n0.choices[0].move);a.action('submit');assert.equal(a.run('state.lineSession.nodeId'),'n1');assert.match(a.html(),/kiểm tra lại quân nào đang bị bắt/,'capture exercises get a capture reminder');assert.doesNotMatch(a.html(),/kiểm tra lại đường thoát/);});
// The curriculum as the page sees it on a given day: Claude-written exercises open on their day (releaseOn).
function curriculumOn(clock){const now=Date.parse(clock),FixedDate=class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}},sandbox={XQ,CCCurriculumPack:require('../web/curriculum-pack.js'),Date:FixedDate};vm.createContext(sandbox);vm.runInContext(fs.readFileSync(require.resolve('../web/curriculum.js'),'utf8'),sandbox);return sandbox.CCCurriculum;}
// Seen on 6/12/2026, before the first Claude batch opened, so the counts stay the owner's (Soldier 5, Opening 10)
// whatever today's date is; opening by day is tested in test_curriculum_pack.cjs.
test('the library groups multi-move exercises by chapter and cards show objective and side',()=>{const a=harness({curriculum:curriculumOn('2026-12-06T00:00:00Z')});a.run("go('lessons')");assert.equal((a.html().match(/href="#line\//g)||[]).length,0,'no 72-card wall on the library page');for(const c of C.chapters)assert.ok(a.html().includes(`href="#chapter/${c.id}"`),c.id);assert.match(a.html(),/Bài nhiều lượt: <b>5<\/b>/);a.run("go('chapter/opening-foundation')");assert.equal((a.html().match(/href="#line\//g)||[]).length,10);assert.match(a.html(),/<span class="tiny-badge">Ăn quân<\/span> <span class="tiny-badge">Cầm Đen<\/span>/);assert.doesNotMatch(a.html(),/chưa đủ 10 hình khác nhau cho mỗi chương/);a.run("go('chapter/pawn')");assert.match(a.html(),/<span class="tiny-badge">Chiếu hết<\/span>/);assert.match(a.html(),/chưa đủ 10 hình khác nhau cho mỗi chương/);assert.ok(a.html().includes('兵'));});
test('the Soldier lesson links each practice exercise by its title',()=>{const a=harness();a.run("go('chapter-lesson/pawn-basics')");for(const id of ['mid-pawn-01','mid-pawn-02']){const e=C.findExercise(id);assert.ok(a.html().includes(`href="#line/${id}"><span>${e.title}</span> →`),id);}assert.match(a.html(),/Tự luyện nhiều lượt/);a.action('section-next');a.action('section-next');a.action('section-next');assert.match(a.html(),/Hai Tốt và mặt Tướng/);a.run("go('chapter/pawn')");assert.match(a.html(),/href="#chapter-lesson\/pawn-basics"/);});
// A move outside the reviewed tree of mid-opening-01 (win material), the author's move and a legal reply.
function offTree(){const e=C.findExercise('mid-opening-01'),node=e.nodes.n0,pos=XQ.Position.fromFen(node.fen),author=node.choices[0].move,move=pos.legalMoves().find(m=>!node.choices.some(c=>c.move===m));return {e,node,pos,author,move,reply:pos.play(move).legalMoves()[0]};}
function engineResult(t,score){const line=(move,value,pv)=>({move,score:value,score_type:'cp',pv,depth:20,bound:'exact',perspective:t.pos.turn});return {fallback:false,status:'ready',engine_name:'Pikafish',turn:t.pos.turn,best_move:t.author,candidates:[line(t.author,450,[t.author])],selected:line(t.move,score,[t.move,t.reply])};}
const settled=()=>new Promise(r=>setTimeout(r,10)),read=(a,code)=>JSON.parse(a.run(`JSON.stringify(${code})`)),GT=require('../web/game-tools.js');
test('an exercise before its opening day is never suggested and its link says it is not open yet',()=>{const hidden=C.findExercise('mid-opening-02');
 const seenAllBut=JSON.stringify(C.exercises.filter(e=>e.id!==hidden.id).map(e=>({puzzleId:e.id}))),related=a=>a.run(`CCLearningUI.relatedExercise('mid-opening-01',${seenAllBut})?.id`);
 assert.equal(related(harness()),hidden.id,'open: the only unseen exercise is suggested first');
 const a=harness({curriculum:{...C,isReleased:e=>e.id!==hidden.id}});assert.notEqual(related(a),hidden.id,'not open: never suggested');
 a.run(`go('line/${hidden.id}')`);assert.match(a.html(),/Bài này chưa mở/);a.action('start',hidden.id);assert.equal(a.run('state.lineSession'),null);});
test('an exercise can be marked with ★ before it starts, while it runs and after it',()=>{
 const a=harness(),id=C.exercises[0].id,star=`<i data-star="${id}"></i>`,count=()=>a.html().split(star).length-1;a.run(`window.CCPractice={star:id=>'<i data-star="'+id+'"></i>'};go('line/${id}')`);assert.equal(count(),1);
 a.action('start',id);assert.equal(count(),1);answer(a);while(a.run('state.lineSession.stage')!=='explain'){choose(a,C.exercises[0].nodes[a.run('state.lineSession.nodeId')].choices[0].move);a.action('submit');}
 a.run("state.lineSession.example=0;render()");assert.equal(count(),1);
});
test('an exercise reports its own id: a problem with the position before the explanation, the explanation itself after it',()=>{
 const e=C.exercises[0],a=begun();a.run("window.CCCloudUI={snapshot:()=>null,feedbackForm:(route,id)=>'FEEDBACK '+route+' '+id,reportForm:({puzzleId})=>'REPORT '+puzzleId};window.copyFen=()=>'COPY';window.playFrom=(pos,color)=>'PLAY '+color;render()");
 assert.ok(a.html().includes(`FEEDBACK #line/${e.id} ${e.id}`));assert.doesNotMatch(a.html(),/REPORT|COPY|PLAY/);
 solveLine(a,e);assert.equal(a.run('state.lineSession.stage'),'explain');assert.ok(a.html().includes('REPORT '+e.id));assert.match(a.html(),/COPY/);assert.ok(a.html().includes('PLAY '+e.learner));assert.doesNotMatch(a.html(),/FEEDBACK/);});
test('a guest keeps the waiting note and is told that signing in lets Pikafish check the move',()=>{const t=offTree(),a=startLine(t.e.id);answer(a);choose(a,t.move);a.action('submit');assert.equal(a.run('state.lineSession.stage'),'awaiting_verification');assert.match(a.html(),/Chưa chấm sai/);assert.match(a.html(),/Đăng nhập để Pikafish trên máy chủ kiểm tra nước ngoài nhánh này\./);assert.doesNotMatch(a.html(),/data-line-action="check"/);
 const b=harness();b.run(`state.lineSession=${a.run('JSON.stringify(state.lineSession)')};go('line/${t.e.id}')`);assert.match(b.html(),/data-line-action="check"/,'a draft reopened later can still ask Pikafish');
 b.action('check');assert.match(b.html(),/Đăng nhập để Pikafish/);assert.equal(b.run('state.lineSession.stage'),'awaiting_verification');});
test('a signed-in learner gets a Pikafish verdict that never shows the best move',async()=>{const t=offTree(),requests=[];let score=100;
 const cloud={session:{authenticated:true},pending:false,flush:async()=>true,request:async(path,{body})=>{requests.push({path,body});return engineResult(t,score);}};
 const a=harness({cloud});a.run(`go('line/${t.e.id}')`);a.action('start',t.e.id);answer(a);choose(a,t.move);a.action('submit');
 assert.match(a.html(),/Pikafish trên máy chủ đang kiểm tra nước này…/);await settled();
 assert.deepEqual(JSON.parse(JSON.stringify(requests)),[{path:'/api/engine/analyze',body:{purpose:'line-check',fen:t.node.fen,selectedMove:t.move,mode:'deep',requireStrong:true}}]);
 assert.deepEqual(read(a,'[state.lineSession.stage,state.lineSession.failureCount]'),['reflect',1]);
 const reply=GT.notateMove(t.pos.play(t.move).fen(),t.reply),author=GT.notateMove(t.node.fen,t.author);
 assert.match(a.html(),/Chưa đạt: theo Pikafish, nước này kém nước tốt nhất hơn 2 Tốt\./);assert.ok(a.html().includes(`<span>Đối thủ có thể đáp:</span> <b>${reply}</b>`),a.html());
 if(author!==reply)assert.equal(a.html().includes(author),false,'the best move stays hidden');assert.match(a.html(),/tìm kiếm có giới hạn; không phải chứng minh/);
 score=420;choose(a,t.move);a.action('submit');await settled();
 assert.deepEqual(read(a,'[state.lineSession.stage,state.lineSession.failureCount,state.lineSession.candidate]'),['reflect',1,null]);
 assert.match(a.html(),/giữ ưu thế gần bằng nước tốt nhất\./);assert.match(a.html(),/Không tính lần sai\./);
 assert.match(a.html(),/Bài đi theo nhánh soạn sẵn; hãy tìm nhánh đó\./,'true for every exercise, whoever wrote it');});
test('the Lessons page claims nothing untrue about who made the exercises or their language',()=>{
 // Most positions come from games that Pikafish played, and every exercise has English now (found 23/12/2026).
 const a=harness();a.run("go('lessons')");assert.match(a.html(),/<p class="subtle">Bài có kiểm tra luật; mức khó dự kiến/);assert.doesNotMatch(a.html(),/tự dựng|vẫn bằng tiếng Việt/);});
test('the note under a solution is true for every exercise, whoever wrote it',()=>{
 // It said "by template", also under the owner's exercises and those that Claude wrote (found 23/12/2026).
 const claude=C.exercises.find(e=>C.isReleased(e)&&/Claude/.test(e.verification));
 for(const e of [C.exercises[0],C.findExercise('mid-opening-01'),claude]){const a=startLine(e.id);solveLine(a,e);assert.match(a.html(),/Lời giải soạn sẵn; chưa chấm chất lượng câu trả lời tự do bằng AI\./,e.id);}});
test('while Pikafish checks a move no hint opens, and after the verdict the hints go on where they were',async()=>{const t=offTree();let reply;
 const cloud={session:{authenticated:true},pending:false,flush:async()=>true,request:()=>new Promise(resolve=>{reply=()=>resolve(engineResult(t,100));})};
 const a=harness({cloud});a.run(`go('line/${t.e.id}')`);a.action('start',t.e.id);answer(a);choose(a,t.move);a.action('submit');await settled();
 assert.match(a.html(),/đang kiểm tra nước này…/);assert.ok(!offers(a,'hint'));a.action('hint');assert.equal(a.run('state.lineSession.hints'),undefined);
 reply();await settled();assert.equal(a.run('state.lineSession.stage'),'reflect');assert.ok(offers(a,'hint'));a.action('hint');assert.deepEqual(a.run('state.lineSession.hints'),{n0:1});
 choose(a,t.move);a.action('submit');await settled();assert.match(a.html(),/đang kiểm tra nước này…/);assert.match(hintBox(a),/Gợi ý 1\/2/,'what was opened stays open');assert.ok(!offers(a,'hint'));a.action('hint');assert.deepEqual(a.run('state.lineSession.hints'),{n0:1});
 reply();await settled();assert.equal(a.run('state.lineSession.failureCount'),2);assert.ok(offers(a,'hint'));a.action('hint');assert.deepEqual(a.run('state.lineSession.hints'),{n0:2});
 choose(a,t.move);a.action('submit');await settled();assert.match(hintBox(a),/Gợi ý 2\/2/);});
test('when Pikafish is busy the move keeps waiting and can be checked again',async()=>{const t=offTree();let busy=true;
 const cloud={session:{authenticated:true},pending:false,flush:async()=>true,request:async()=>{if(busy)throw new Error('Máy phân tích đang bận. Bản nháp của bạn vẫn được giữ.');return engineResult(t,100);}};
 const a=harness({cloud});a.run(`go('line/${t.e.id}')`);a.action('start',t.e.id);answer(a);choose(a,t.move);a.action('submit');await settled();
 assert.equal(a.run('state.lineSession.stage'),'awaiting_verification');assert.equal(a.run('state.lineSession.failureCount'),0);
 assert.match(a.html(),/Máy phân tích đang bận/);assert.match(a.html(),/data-line-action="check"/);
 busy=false;a.action('check');await settled();assert.deepEqual(read(a,'[state.lineSession.stage,state.lineSession.failureCount]'),['reflect',1]);});
// The page's curriculum: explanation texts arrive per chapter through a script tag that the test delivers or fails.
function browserCurriculum(){const scripts=[],document={head:{appendChild:s=>scripts.push(s)},createElement:()=>({})},sandbox={XQ,CCCurriculumPack:require('../web/curriculum-pack.js'),document,Date};vm.createContext(sandbox);vm.runInContext(fs.readFileSync(require.resolve('../web/curriculum.js'),'utf8'),sandbox);
 return {curriculum:sandbox.CCCurriculum,scripts,deliver(i,chapterId){vm.runInContext(fs.readFileSync(require.resolve(`../web/curriculum-text-${chapterId}.js`),'utf8'),sandbox);scripts[i].onload();}};}
test('the explanation waits for its chapter texts, adds their English, and a failed load can be tried again',async()=>{const b=browserCurriculum(),english=[],pack=require('../web/curriculum-pack.js');
 const e=b.curriculum.findExercise('mid-opening-06'),t=C.exerciseTexts(C.findExercise(e.id)),a=harness({curriculum:b.curriculum,english});
 a.run(`go('line/${e.id}')`);assert.deepEqual(b.scripts.map(s=>s.src),[`curriculum-text-opening-foundation.js?v=${pack.texts['opening-foundation'].version}`],'asked for as soon as the exercise is shown');
 a.action('start',e.id);solveLine(a,e);assert.equal(b.scripts.length,1,'one request while it loads');
 assert.match(a.html(),/Đang tải lời giải…/);assert.equal(a.html().includes(UI.html(t.idea)),false);
 b.deliver(0,'opening-foundation');await settled();
 assert.doesNotMatch(a.html(),/Đang tải lời giải/);for(const text of [t.assessment,t.idea,t.urgency,t.nodes.n0.choices[0].reason])assert.ok(a.html().includes(UI.html(text)),text);
 assert.ok(english.some(([vi,en])=>vi===t.idea&&typeof en==='string'&&en.length>10),'the chapter English joins the dictionary');
 const rook=b.curriculum.exercises.find(x=>x.chapterId==='rook'&&x.learner==='w'),r=C.exerciseTexts(C.findExercise(rook.id));
 a.action('start',rook.id);assert.equal(b.scripts.length,2);b.scripts[1].onerror();await settled();solveLine(a,rook);
 assert.match(a.html(),/Chưa tải được lời giải của bài này\./);assert.match(a.html(),/data-line-action="load-texts" data-value="rook"/);assert.equal(a.html().includes(UI.html(r.idea)),false);
 a.action('load-texts','rook');assert.equal(b.scripts.length,3,'tried again');assert.match(a.html(),/Đang tải lời giải…/);
 b.deliver(2,'rook');await settled();assert.ok(a.html().includes(UI.html(r.idea)));assert.equal(a.run('state.lineSession.stage'),'explain','the session is untouched');});
test('an arrow drawn on the board answers the open question of a multi-move exercise; the move is chosen as before',()=>{
 const Arrows=require('../web/answer-arrows.js'),a=harness({arrows:Arrows}),e=C.exercises[0],pos=XQ.Position.fromFen(e.fen),[first,second]=pos.legalMoves();a.run(`go('line/${e.id}')`);a.action('start',e.id);
 assert.equal((a.html().match(/data-line-action="draw"/g)||[]).length,1,'only at the open question');a.action('draw');choose(a,first);
 assert.equal(a.run('state.lineSession.answers[0]'),Arrows.words(pos,first)+'.');assert.equal(a.run('state.lineSession.candidate'),null);assert.match(a.html(),new RegExp(`data-line-action="erase" data-value="${first}"`));
 a.action('question','1');choose(a,second);assert.equal(a.run('state.lineSession.candidate'),second);assert.equal(a.run('state.lineSession.answers[1]'),'');
 a.action('question','0');a.action('erase',first);assert.equal(a.run('state.lineSession.answers[0]'),'');
 answer(a);choose(a,e.nodes.n0.choices[0].move);a.action('submit');const kept=a.run('state.lineSession.answers.join()');a.action('draw');a.action('erase',first);assert.equal(a.run('state.lineSession.answers.join()'),kept,'sent answers do not change');assert.doesNotMatch(a.html(),/data-line-action="draw"/);
});
(async()=>{let failed=0;for(const {name,fn} of tests){try{await fn();console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name+'\n'+e.stack);}}
console.log(`${tests.length-failed}/${tests.length} V6 learning UI tests passed`);if(failed)process.exitCode=1;})();
