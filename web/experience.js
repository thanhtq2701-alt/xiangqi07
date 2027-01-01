(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CC = Object.assign(root.CC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  // The first letter of the name, or the piece of a badge (next-practice.js): a chapter of the course, or the learner's own moves.
  const AVATARS = ['name','opening-foundation','rook','cannon','horse','pawn','kingSafety','coordination','end-basic','own'];
  const DEFAULT_PREFS = {theme:'warm',board:'wood',avatar:'name',pieces:'han',font:'normal',sound:false,volume:'normal',sidebar:false,autoFlip:true,showTargets:true,level:'intermediate',tone:'neutral',breakAfter:'45',botLevel:2,botAutoLevel:true,botLevelSince:0,onboarded:false,pieceStep:0};
  function preferences(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const result = {...DEFAULT_PREFS};
    for (const [key, choices] of Object.entries({theme:['warm','cool','dark'],board:['wood','dark','paper','jade'],avatar:AVATARS,pieces:['han','vi'],font:['normal','large'],level:['new','beginner','intermediate'],tone:['neutral','friendly'],volume:['low','normal','high'],breakAfter:['30','45','60','off']})) {
      if (choices.includes(raw[key])) result[key]=raw[key];
    }
    result.sound=raw.sound===true;result.sidebar=raw.sidebar===true;
    // On unless the learner switched it off: older saved preferences have no key.
    result.autoFlip=raw.autoFlip!==false;result.showTargets=raw.showTargets!==false;
    // First steps for newcomers (beginner-ui.js): asked where they stand, and how many pieces they have met.
    result.onboarded=raw.onboarded===true;
    if (Number.isInteger(raw.pieceStep) && raw.pieceStep >= 0 && raw.pieceStep <= 8) result.pieceStep=raw.pieceStep;
    // Server bot level (docs/BOT_LEVELS.md): new players start at level 2; automatic level
    // change is on unless switched off (owner decisions 21/11/2026).
    if (Number.isInteger(raw.botLevel) && raw.botLevel >= 1 && raw.botLevel <= 7) result.botLevel=raw.botLevel;
    result.botAutoLevel=raw.botAutoLevel!==false;
    if (Number.isFinite(raw.botLevelSince) && raw.botLevelSince >= 0) result.botLevelSince=raw.botLevelSince;
    return result;
  }
  // The 10-game rule: among the last 10 finished server-bot games at the current level
  // since the level was last set, 7+ wins move up one level and 6+ losses move down one.
  // Unfinished games, games that still need rule verification and other levels do not count.
  // Returns null when there is no change. A heuristic step, not a rating.
  function botLevelStep(games, prefs) {
    const level = prefs.botLevel, since = prefs.botLevelSince || 0;
    const counted = (Array.isArray(games) ? games : []).filter(g => g && g.mode === 'bot' && g.engineChoice === 'server' && g.level === level
      && g.status && g.status.over === true && !g.status.needsVerification && Number(g.createdAt) > since)
      .sort((a, b) => Number(a.createdAt) - Number(b.createdAt)).slice(-10);
    if (counted.length < 10) return null;
    const wins = counted.filter(g => g.status.winner === g.player).length;
    const losses = counted.filter(g => g.status.winner && g.status.winner !== g.player).length;
    if (wins >= 7 && level < 7) return {from: level, level: level + 1, wins, losses};
    if (losses >= 6 && level > 1) return {from: level, level: level - 1, wins, losses};
    return null;
  }
  const PROMPTS = [
    'Bên nào đang thuận lợi hơn? Hãy nêu một điều bạn nhìn thấy trên bàn.',
    'Quân hoặc vị trí nào cần chú ý? Có quân đang bị đe dọa hoặc đường đi bị cản không?',
    'Bạn muốn đạt điều gì với nước định đi? Đối thủ có thể đáp lại ra sao?'
  ];
  // Quick answers for each question: one tap writes the text into the answer, which stays editable.
  const CHOICES = [
    ['Đỏ thuận lợi hơn','Đen thuận lợi hơn','Hai bên ngang nhau','Tôi chưa chắc'],
    ['Quân của tôi đang bị đe dọa','Có quân đối thủ ăn được','Tướng của tôi chưa an toàn','Tướng đối thủ đang yếu','Chưa thấy gì đặc biệt'],
    ['Ăn một quân','Chiếu Tướng','Giữ an toàn cho Tướng','Cứu quân đang bị đe dọa','Đưa quân tới chỗ tốt hơn']
  ];
  const HINTS = [
    'Nhìn lần lượt hai Tướng, số quân và vị trí các quân. Chỉ viết điều bạn quan sát được; chưa cần kết luận thắng thua.',
    'Chọn một quân để kiểm tra: nó có đang bị tấn công, có quân bảo vệ, hoặc có quân khác chặn đường không?',
    'Nêu một mục tiêu như bảo vệ Tướng, bảo vệ quân hoặc cải thiện vị trí. Sau đó thử nghĩ một phản ứng hợp lệ của đối thủ.'
  ];
  function reflectionCheck(session, puzzle) {
    const missing= [0,1,2].filter(i=>!String(session.answers?.[i]||'').trim());
    if (missing.length || !session.candidate) return {ready:false,missing,needsMove:!session.candidate};
    // This checks only the candidate, never claims to grade free-form reasoning.
    const matches=session.candidate===puzzle.solution||(puzzle.alternatives||[]).includes(session.candidate);
    const attempts=Math.min(3,Math.max(0,Math.floor(Number(session.submissionCount)||0))+1);
    return {ready:true,matches,attempts,reveal:matches,park:!matches&&attempts>=3,assisted:session.assisted===true||attempts>1||!matches};
  }
  function safeExport(state) {
    // Exports deliberately contain no hidden solutions, generated moments or answer key snapshots.
    const list=value=>Array.isArray(value)?value:[], string=value=>typeof value==='string'?value:'',count=value=>Number.isInteger(value)?value:0;
    const answers=value=>list(value).slice(0,3).map(string);
    const pending=value=>value?{status:string(value.status),parkedAt:string(value.parkedAt),dueAt:string(value.dueAt),
      answers:answers(value.session?.answers),candidate:string(value.session?.candidate),
      firstAnswers:Array.isArray(value.session?.firstAnswers)?answers(value.session.firstAnswers):null,
      firstCandidate:string(value.session?.firstCandidate)}:null;
    const status=value=>({over:value?.over===true,winner:['w','b'].includes(value?.winner)?value.winner:null,
      reason:string(value?.reason),needsVerification:value?.needsVerification===true});
    // Work this page cannot check (learning.js, sanitize) is the learner's all the same.
    const carried=state.carried||{},line=state.lineSession||carried.lineSession;
    return {format:'co-chill-personal-export',version:1,exportedAt:new Date().toISOString(),
      profile:{name:string(state.profile?.name)},
      games:list(state.games).filter(Boolean).map(g=>({id:string(g.id),title:string(g.title),createdAt:Number.isFinite(g.createdAt)?g.createdAt:null,initialFen:string(g.initialFen),player:string(g.player),mode:string(g.mode),status:status(g.status),moves:list(g.moves).map(m=>string(typeof m==='string'?m:m?.move)),
        notes:list(g.notes).filter(Boolean).map(n=>({ply:Number.isInteger(n.ply)?n.ply:null,text:string(n.text),at:string(n.at)}))})),
      records:Object.values(state.records||{}).filter(Boolean).map(r=>({puzzleId:string(r.puzzleId),skill:string(r.skill),dueAt:string(r.dueAt),pendingReview:pending(r.pendingReview),attempts:list(r.attempts).filter(Boolean).map(a=>({startedAt:string(a.startedAt),completedAt:string(a.completedAt),answers:answers(a.answers),candidate:string(a.candidate),firstAnswers:Array.isArray(a.firstAnswers)?answers(a.firstAnswers):null,firstCandidate:string(a.firstCandidate),success:a.success===true,assisted:a.assisted===true,hints:count(a.hints),firstExposure:a.firstExposure===true,source:string(a.source)}))})),
      draft:state.session?{puzzleId:string(state.session.puzzleId),stage:string(state.session.stage),answers:answers(state.session.answers),candidate:string(state.session.candidate),firstAnswers:Array.isArray(state.session.firstAnswers)?answers(state.session.firstAnswers):null,firstCandidate:string(state.session.firstCandidate),hints:count(state.session.hints),summaryNote:string(state.session.summaryNote),summaryChecks:list(state.session.summaryChecks).map(string)}:null,
      lineDraft:line?{exerciseId:string(line.exerciseId),version:line.version,stage:string(line.stage),nodeId:string(line.nodeId),answers:answers(line.answers),firstAnswers:answers(line.firstAnswers),candidate:string(line.candidate),history:list(line.history).map(h=>({move:string(h.move),reply:string(h.reply),at:string(h.at)})),pendingReviewAt:string(line.pendingReviewAt),hints:Object.values(line.hints||{}).reduce((sum,level)=>sum+count(level),0)}:null,
      lineAttempts:[...list(state.lineAttempts),...list(carried.lineAttempts)].map(a=>({id:string(a.id),puzzleId:string(a.puzzleId),version:a.version,startedAt:string(a.startedAt),completedAt:string(a.completedAt),dueAt:string(a.dueAt),answers:answers(a.answers),candidate:string(a.candidate),success:a.success===true,assisted:a.assisted===true,hints:count(a.hints),firstExposure:a.firstExposure===true,learnerDecisions:a.learnerDecisions,history:list(a.history).map(h=>({move:string(h.move),reply:string(h.reply),at:string(h.at)}))})),
      lessonViews:[...list(state.lessonViews),...list(carried.lessonViews)].map(v=>({id:string(v.id),at:string(v.at),kind:'viewed'})),
      summaries:list(state.summaries).filter(Boolean).map(s=>({id:string(s.id),kind:'self_report',sessionId:string(s.sessionId),at:string(s.at),checks:list(s.checks).map(string),note:string(s.note)})),
      starred:list(state.starred).filter(Boolean).map(s=>({id:string(s.id),at:string(s.at)}))};
  }
  function evidence(records,skill) {
    const attempts=Object.values(records||{}).filter(r=>!skill||r.skill===skill).flatMap(r=>r.attempts||[]);
    // First encounters only: repeated practice must not inflate unseen accuracy.
    // Older records never recorded prior exposure; do not invent that evidence.
    const firsts=Object.values(records||{}).filter(r=>!skill||r.skill===skill).map(r=>(r.attempts||[])[0]).filter(a=>a&&a.firstExposure===true&&!a.assisted);
    return {count:attempts.length,eligible:attempts.length>=6,firstCount:firsts.length,
      firstEligible:firsts.length>=6,firstCorrect:firsts.filter(a=>a.success&&!a.assisted).length,
      independent:attempts.filter(a=>a.success&&!a.assisted).length,assisted:attempts.filter(a=>a.assisted).length};
  }
  function applyClockMove(clock,side,now) {
    const next={...clock};
    if (!next.enabled) return {clock:next,expired:false};
    const remaining=Number(next[side])-Math.max(0,now-Number(next.last));
    if (remaining<=0) return {clock:{...next,[side]:0,last:now},expired:true};
    next[side]=remaining+Math.max(0,Number(next.increment)||0);next.last=now;
    return {clock:next,expired:false};
  }
  return {DEFAULT_PREFS,PROMPTS,CHOICES,HINTS,preferences,botLevelStep,reflectionCheck,safeExport,evidence,applyClockMove};
});
