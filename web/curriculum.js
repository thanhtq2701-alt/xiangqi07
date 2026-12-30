/* Authored pilot curriculum. Diagrams show legal moves; only the explicitly
 * proof-checked mating exercises are scored. No expert or Pikafish claim.
 * Browser: CCCurriculum. Node: require('./curriculum.js'). */
(function(root,factory){'use strict';const node=typeof module!=='undefined'&&module.exports;const api=factory(node?require('./xiangqi.js'):root.XQ,node?require('./curriculum-pack.js'):root.CCCurriculumPack,root,node?file=>require('./'+file):null);if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CCCurriculum=api;})(typeof globalThis!=='undefined'?globalThis:this,function(XQ,PACK,root,requireText){
 'use strict';
 const start=XQ.START_FEN;
 const rook='4k4/9/r8/8p/9/4P4/9/R8/9/4K4 w';
 const cannon='4k4/9/1r7/8p/9/1H2P4/9/1C7/9/4K4 w';
 const horse='4k4/9/9/p8/3r5/4P4/2H6/9/9/4K4 w';
 const horseBlocked='3k5/9/9/9/3r5/2P6/2H6/9/9/4K4 w';
 const safety='4k4/9/9/8p/9/4P4/9/R8/9/r3K4 w';
 const safetyBlock='3k5/4r4/9/9/9/9/9/R8/9/4K4 w';
 const rookBlocked='3k5/9/9/9/9/9/R1P3r2/9/9/4K4 w';
 const palace='3aka3/9/9/6R2/9/3R5/9/9/9/3K5 w';
 const pawnRiver='3k5/9/9/9/6P2/9/2P6/9/9/4K4 w';
 const pawnCapture='5k3/9/9/4c4/3hP4/4r4/9/9/9/3K5 w';
 const pawnLastRank='P4k3/9/9/9/9/9/9/9/9/3K5 w';
 const pawnNet='3k5/2P6/3P5/9/9/9/9/9/9/4K4 w';
 // The Central Cannon against the Screen Horses, as on the public pages. Every move was among the first four choices of
 // Pikafish 2026-09-06 (700,000 nodes, on the owner's computer, 29/12/2026).
 const openingLine=['h2e2','h9g7','h0g2','i9h9','i0h0','b9c7','c3c4','g6g5','h0h6','h7i7'];
 // The positions after so many of those moves, written out: playing them here took a slow phone half a second at every
 // start. tools/test_startup.cjs plays the moves and compares.
 const afterOpening=count=>({
  1:'rheakaehr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RHEAKAEHR b',
  2:'rheakae1r/9/1c4hc1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RHEAKAEHR w',
  4:'rheakaer1/9/1c4hc1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C1H2/9/RHEAKAE1R w',
  6:'r1eakaer1/9/1ch3hc1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C1H2/9/RHEAKAER1 w',
  8:'r1eakaer1/9/1ch3hc1/p1p1p3p/6p2/2P6/P3P1P1P/1C2C1H2/9/RHEAKAER1 w'
 })[count];
 const inFirstChoices='Pikafish xếp mỗi nước này trong bốn lựa chọn đầu của nó. Đó không phải cách chơi duy nhất.';
 const courses=[
  {id:'opening',title:'Khai cuộc',description:'Phát triển quân và đọc phản ứng đầu ván.',chapterIds:['opening-foundation']},
  {id:'middle',title:'Trung cuộc',description:'Khám phá Xe, Pháo, Mã, Tốt, an toàn Tướng và phối hợp.',chapterIds:['rook','cannon','horse','pawn','kingSafety','coordination']},
  {id:'end',title:'Tàn cuộc',description:'Bắt đầu bằng việc kiểm tra đường thoát và kết thúc ván.',chapterIds:['end-basic']}
 ];
 const chapters=[
  {id:'opening-foundation',courseId:'opening',title:'Bắt đầu có kế hoạch',icon:'開',summary:'Một nước mở đầu chưa quyết định cả ván.',lessonIds:['opening-central-cannon','opening-screen-horses','opening-development'],exerciseIds:[],fixtureSkills:[]},
  {id:'rook',courseId:'middle',title:'Xe',icon:'俥',summary:'Đường mở, vật cản và phối hợp hai Xe.',lessonIds:['rook-open-file','rook-support'],exerciseIds:['v6-rooks-palace-a'],fixtureSkills:['material']},
  {id:'cannon',courseId:'middle',title:'Pháo',icon:'炮',summary:'Quan sát ngòi trước và sau mỗi trao đổi.',lessonIds:['cannon-screen'],exerciseIds:[],fixtureSkills:['cannon']},
  {id:'horse',courseId:'middle',title:'Mã',icon:'傌',summary:'Nhìn chân Mã và cả những đường đi lùi.',lessonIds:['horse-path'],exerciseIds:[],fixtureSkills:['horse']},
  {id:'pawn',courseId:'middle',title:'Tốt',icon:'兵',summary:'Tốt qua sông, nước Tốt êm và lưới chiếu bằng Tốt.',lessonIds:['pawn-basics'],exerciseIds:[],fixtureSkills:[]},
  {id:'kingSafety',courseId:'middle',title:'An toàn Tướng',icon:'帥',summary:'Giải chiếu trước khi tiếp tục kế hoạch.',lessonIds:['king-first'],exerciseIds:[],fixtureSkills:['safety']},
  {id:'coordination',courseId:'middle',title:'Phối hợp quân',icon:'合',summary:'Một quân khống chế, quân còn lại kết thúc.',lessonIds:['rooks-palace'],exerciseIds:['v6-rooks-palace-a','v6-rooks-palace-b'],fixtureSkills:[]},
  {id:'end-basic',courseId:'end',title:'Đường thoát của Tướng',icon:'終',summary:'Phân biệt hết nước hợp lệ và chiếu hết.',lessonIds:['end-escape'],exerciseIds:[],fixtureSkills:['safety']}
 ];
 const section=(title,text,fen,moves=[],caption='Minh họa hợp lệ; không phải đánh giá nước tối ưu.',focus)=>({title,text,fen,moves,caption,...(focus?{focus}:{})});
 const lessons=[
  {id:'opening-development',chapterId:'opening-foundation',phase:'opening',title:'Mở đường rồi quan sát đối thủ',summary:'Phát triển quân bằng một ý tưởng, luôn chừa chỗ cho phản ứng của bên kia.',difficulty:'beginner',sections:[
   section('Đưa Pháo vào giữa','Pháo không ăn quân đi theo hàng hoặc cột trống. Sau nước mở đầu, hãy đọc lại vị trí thay vì coi cả chuỗi tiếp theo là bắt buộc.',start,['h2e2','b9c7','h0g2']),
   section('Nhìn một hướng triển khai khác','Tiến Tốt có thể mở không gian nhưng cũng thay đổi các ô được bảo vệ. Đây là một diễn biến minh họa, không phải khai cuộc được khẳng định ưu thế.',start,['c3c4','g6g5','b0c2'])],exerciseIds:[]},
  {id:'opening-central-cannon',chapterId:'opening-foundation',phase:'opening',title:'Năm nước đầu của Pháo đầu',summary:'Mỗi nước làm một việc. Xem xong, bạn tự chơi tiếp với máy.',difficulty:'beginner',source:'Cờ Chill tự biên soạn 2026-12-29',play:'w',sections:[
   section('Nước 1: Pháo vào giữa','Pháo lấy Tốt giữa của mình làm ngòi để dọa ăn Tốt giữa của Đen. Đen đưa Mã ra giữ Tốt.',start,openingLine.slice(0,2),inFirstChoices),
   section('Tốt có quân giữ thì đừng vội ăn','Nếu Pháo ăn Tốt ngay, Mã ăn lại Pháo. Đỏ mất một Pháo để lấy một Tốt.',afterOpening(2),['e2e6','g7e6'],'Minh họa bằng bộ luật: cho thấy quân nào ăn được quân nào.'),
   section('Khi Đen quên giữ Tốt','Lần này Đen đi Xe và để Tốt giữa không ai giữ. Pháo ăn Tốt mà không quân nào ăn lại được.',afterOpening(1),['i9i8','e2e6'],'Minh họa bằng bộ luật: cho thấy quân nào ăn được quân nào.'),
   section('Nước 2: Mã ra','Mã giữ Tốt giữa của mình và nhường đường cho Xe. Đen đưa Xe ra khỏi góc.',afterOpening(2),openingLine.slice(2,4),inFirstChoices),
   section('Nước 3: Xe ra cột trống','Pháo và Mã đã rời cột 2, nên Xe sang đó là có đường tiến. Đen đưa nốt Mã còn lại ra.',afterOpening(4),openingLine.slice(4,6),inFirstChoices),
   section('Nước 4: mở đường cho Mã còn lại','Tốt cột 7 tiến một bước. Khi Mã kia ra, Tốt này không còn cản chân nó. Đen cũng mở đường cho Mã của mình.',afterOpening(6),openingLine.slice(6,8),inFirstChoices),
   section('Nước 5: Xe sang sông','Xe qua sông và bắt đầu gây sức ép. Đen đưa Pháo ra biên để Xe nhìn thẳng Xe Đỏ. Đi hết hình này, bạn có thể tự chơi tiếp.',afterOpening(8),openingLine.slice(8,10),inFirstChoices)],exerciseIds:[]},
  {id:'opening-screen-horses',chapterId:'opening-foundation',phase:'opening',title:'Bình phong mã: đỡ Pháo đầu',summary:'Bạn cầm Đen. Hai Mã cùng giữ Tốt giữa.',difficulty:'beginner',source:'Cờ Chill tự biên soạn 2026-12-29',play:'b',sections:[
   section('Giữ Tốt giữa trước','Đỏ đưa Pháo vào giữa để dọa ăn Tốt. Việc gấp nhất của Đen là đưa một Mã ra giữ.',start,openingLine.slice(0,2),inFirstChoices,['e6']),
   section('Đưa Xe ra khỏi góc','Mã đã nhường chỗ, nên Xe sang được cột bên cạnh.',afterOpening(2),openingLine.slice(2,4),inFirstChoices),
   section('Hai Mã thành hình','Hai Mã đứng hai bên như tấm bình phong. Nếu Đỏ ăn Tốt giữa, con nào cũng ăn lại được.',afterOpening(4),openingLine.slice(4,6),inFirstChoices,['e6']),
   section('Mở đường cho Mã','Tốt đứng ngay trước Mã nên Mã không tiến lên được. Tốt tiến một bước thì Mã có thêm hai chỗ để đi.',afterOpening(6),openingLine.slice(6,8),inFirstChoices),
   section('Khi Xe Đỏ sang sông','Pháo tránh ra biên để Xe Đen nhìn thẳng Xe Đỏ và mời đổi Xe. Làm vậy để bớt sức ép. Đi hết hình này, bạn có thể tự chơi tiếp.',afterOpening(8),openingLine.slice(8,10),inFirstChoices)],exerciseIds:[]},
  {id:'rook-open-file',chapterId:'rook',phase:'middle',title:'Theo dõi cả đường Xe',summary:'Đường trống, vật cản và quân bảo vệ phải được đọc cùng nhau.',difficulty:'beginner',sections:[
   section('Đọc từ điểm đi đến điểm đến','Ở hình này, các ô giữa hai Xe đều trống. Nước ăn quân được bộ luật cho phép; khi áp dụng vào ván đầy đủ vẫn phải kiểm tra nước đáp của đối thủ.',rook,['a2a7']),
   section('Từ một đường đến hai đường','Hai Xe có thể chia nhau khống chế hàng và cột. Ở hình tiếp theo, hãy quan sát đường dọc của Tướng Đỏ trước khi mở bài nhiều lượt.',palace,[]),
   section('Xe không nhảy qua quân','Tốt 7 của Đỏ đứng trên đường ngang của Xe 9. Xe không đi xuyên qua quân mình, nên không thể bắt Xe 7 của Đen ở cuối hàng; theo hàng ngang, bộ luật chỉ cho Xe 9 đi một ô (X9-8).',rookBlocked,[],undefined,['a3','c3','g3'])],exerciseIds:['v6-rooks-palace-a']},
  {id:'rook-support',chapterId:'rook',phase:'middle',title:'Quân nào giữ đường thoát',summary:'Đừng chỉ nhìn quân đang chiếu; kiểm tra quân nào đang bảo vệ nó.',difficulty:'intermediate',sections:[
   section('Quan sát nhiệm vụ của từng Xe','Hình này dùng hai Xe và đường khống chế của Tướng. Khi một Xe đổi hàng, đường thoát và quân Sĩ có thể thay đổi; phải tính lại sau mỗi phản ứng.',palace,['d4d9','e9e8','d9d8']),
   section('Đổi hướng để tiếp tục ép','Đây là đoạn tiếp theo của một chuỗi được kiểm tra bằng luật. Bài luyện riêng sẽ yêu cầu bạn tự thực hiện từng quyết định thay vì chỉ xem nước chạy.',palace,['d4d9','e9e8','d9d8','e8e9','g6e6','f9e8','d8d9'],'Chuỗi tự dựng đã kiểm tra chiếu hết; chưa qua chuyên gia hoặc Pikafish.')],exerciseIds:['v6-rooks-palace-a']},
  {id:'cannon-screen',chapterId:'cannon',phase:'middle',title:'Ngòi Pháo có thể thay đổi',summary:'Đếm ngòi ở thế hiện tại, rồi đếm lại sau phản ứng đối thủ.',difficulty:'beginner',sections:[
   section('Đúng một quân ở giữa','Mã 8 đứng giữa Pháo 8 và Xe 2 của Đen, nên làm ngòi cho Pháo. Khi ăn quân, Pháo cần đúng một ngòi; khi đi không ăn, Pháo cần đường trống.',cannon,['b2b7'],undefined,['b2','b4','b7']),
   section('Đừng ghi nhớ chỉ một hình','Quân ngòi có thể thuộc bên nào. Điều phải giữ lại là cách đếm vật cản và kiểm tra an toàn Tướng; bài Pháo nhiều lượt sẽ được bổ sung sau khi có cây đáp án được xác minh.',cannon,[]),
   section('Đếm lại sau khi ngòi rời đường','Mã 8 đi M8.7. Giữa Pháo 8 và Xe 2 của Đen không còn quân nào, nên Pháo không còn ăn được Xe; ngược lại, đường trống cho Xe Đen ăn Pháo (X2.5). Một nước hợp lệ có thể thay đổi hoàn toàn đường Pháo.',cannon,['b4c6'],undefined,['b2','b4','b7'])],exerciseIds:[]},
  {id:'horse-path',chapterId:'horse',phase:'middle',title:'Mã đi được khi chân còn trống',summary:'Kiểm tra chân Mã trước, sau đó mới nhìn mục tiêu.',difficulty:'beginner',sections:[
   section('Tách chân Mã khỏi ô đến','Mã 7 muốn tới ô có Xe Đen (M7.6) phải đi qua chân Mã, là ô sát phía trên nó. Ô chân phải trống; một mục tiêu có vẻ gần không đồng nghĩa có đường đi hợp lệ.',horse,['c3d5'],undefined,['c3','c4','d5']),
   section('Nhìn lại sau mỗi nước đáp','Một quân vừa di chuyển có thể mở hoặc chặn chân Mã. Đừng suy ra đòn đôi chỉ từ hình dạng quân; phải xác minh cả hai mục tiêu và phản ứng đối thủ.',horse,[]),
   section('Chân Mã bị chặn','Tốt 7 của Đỏ đứng ngay trên Mã 7, đúng ô chân Mã. Vì vậy M7.6 không hợp lệ dù Xe Đen đang ở ô đến; hãy kiểm tra chân Mã trước khi tính quân bị ăn.',horseBlocked,[],undefined,['c3','c4','d5'])],exerciseIds:[]},
  {id:'king-first',chapterId:'kingSafety',phase:'middle',title:'Giải chiếu trước khi làm việc khác',summary:'Nước hợp lệ phải giữ Tướng an toàn.',difficulty:'beginner',sections:[
   section('Nhìn đường chiếu','Xe 1 của Đen đang chiếu Tướng Đỏ theo hàng ngang. Xe 9 có thể bắt quân đang chiếu (X9/2). Trước khi chọn, hãy kiểm tra cả đường giữa hai quân.',safety,['a2a0'],undefined,['a0','e0','a2']),
   section('Kiểm tra lại toàn bàn','Bắt quân chiếu, che đường hoặc di chuyển Tướng chỉ là các loại ý tưởng. Mỗi nước cụ thể vẫn phải qua luật; không có nút chữa chiếu dùng được cho mọi hình.',safety,[]),
   section('Một cách giải chiếu là chắn đường','Xe 5 của Đen đang chiếu Tướng Đỏ theo cột giữa. Ở hình này bộ luật chỉ còn hai nước hợp lệ: Xe 9 chắn đường chiếu (X9-5) hoặc Tướng sang ngang (Tg5-4). Sau X9-5, Tướng Đỏ không còn bị chiếu.',safetyBlock,['a2e2'],undefined,['e8','e0','a2'])],exerciseIds:[]},
  {id:'rooks-palace',chapterId:'coordination',phase:'middle',title:'Hai Xe cùng ép trong cung',summary:'Theo dõi cả đường thoát và khả năng Sĩ che chiếu.',difficulty:'intermediate',sections:[
   section('Một quân tiến và một quân giữ','Bài luyện gắn với hình này có nhiều quyết định. Mục tiêu cụ thể là chiếu liên tục tới chiếu hết trong giới hạn bài, không phải khẳng định đây là kế hoạch duy nhất trong mọi thế tương tự.',palace,[]),
   section('Một phản ứng cần tính','Sau khi Xe bắt Sĩ, Tướng có thể đổi hàng. Người học phải tự đi tiếp; nước đầu đúng chưa hoàn thành cả bài.',palace,['d4d9','e9e8'])],exerciseIds:['v6-rooks-palace-a','v6-rooks-palace-b']},
  {id:'end-escape',chapterId:'end-basic',phase:'end',title:'Đếm đường thoát trước kết luận',summary:'Ít quân không tự chứng minh thắng hoặc hòa.',difficulty:'beginner',sections:[
   section('Kiểm tra ba điều','Tướng có đang bị chiếu không, có nước giải chiếu hợp lệ không, và bên đi còn nước hợp lệ nào khác không? Bộ luật mới quyết định trạng thái ván.',palace,['d4d9','e9e8','d9d8','e8e9','g6e6','f9e8','d8d9'],'Ví dụ chiếu hết cụ thể; không thay cho giáo trình tàn cuộc đầy đủ.')],exerciseIds:[]},
  {id:'pawn-basics',chapterId:'pawn',phase:'middle',title:'Tốt: tiến trước, qua sông mới đi ngang',summary:'Đếm hướng đi của Tốt trước và sau khi qua sông, rồi xem Tốt phối hợp với Tướng.',difficulty:'beginner',source:'Cờ Chill tự biên soạn 2026-11-20',sections:[
   section('Trước sông chỉ có một hướng','Tốt 7 của Đỏ chưa qua sông nên chỉ có một nước: tiến một bước (B7.1). Tốt 3 đã qua sông nên đi được ba hướng: tiến (B3.1) hoặc sang ngang (B3-4, B3-2). Tốt không bao giờ lùi.',pawnRiver,['g5f5'],undefined,['c3','g5']),
   section('Ăn quân theo đúng hướng đi','Tốt 5 của Đỏ đã qua sông. Nó ăn được Pháo ở phía trước (B5.1) hoặc Mã bên cạnh (B5-6), vì Tốt ăn quân theo đúng hướng nó đi. Xe Đen đứng ngay sau lưng thì Tốt không ăn được: Tốt không lùi.',pawnCapture,['e5d5'],undefined,['e6','d5','e4']),
   section('Đến hàng cuối chỉ còn đi ngang','Tốt 9 của Đỏ đã xuống hàng cuối bên Đen. Từ đây nó không tiến được nữa, chỉ còn đi ngang (B9-8).',pawnLastRank,['a9b9'],undefined,['a9']),
   section('Hai Tốt và mặt Tướng cùng làm lưới','Tướng Đen ở lộ 4 không được bước sang lộ 5 vì sẽ đối mặt Tướng Đỏ. Tốt 7 của Đỏ giữ ô ngay trước Tướng Đen. Sau B6.1, Tướng Đen bị chiếu, không ăn được Tốt (Tốt 7 bảo vệ) và không còn nước hợp lệ: chiếu hết.',pawnNet,['d7d8'],'Ví dụ chiếu hết cụ thể, đã kiểm tra bằng bộ luật; không phải giáo trình tàn cuộc đầy đủ.',['c8','d7','e0'])],exerciseIds:['mid-pawn-01','mid-pawn-02']}
 ];
 const exercises=[
  {
    "id": "v6-rooks-palace-a",
    "version": 1,
    "format": "line-v1",
    "title": "Hai Xe khép vòng vây",
    "phase": "middle",
    "chapterId": "coordination",
    "skill": "safety",
    "pieceTags": [
      "rook",
      "king"
    ],
    "familyId": "two-rooks-palace-checking",
    "difficulty": "intermediate",
    "difficultyLabel": "Trung cấp · mức dự kiến",
    "goal": "Phối hợp hai Xe trên cùng một lộ để chiếu liên tục và chiếu hết trong tối đa 4 lượt đi của Đỏ.",
    "learner": "w",
    "fen": "3aka3/5R3/5R3/9/9/9/9/9/9/3K5 w",
    "root": "n0",
    "nodes": {
      "n0": {
        "id": "n0",
        "fen": "3aka3/5R3/5R3/9/9/9/9/9/9/3K5 w",
        "remaining": 4,
        "choices": [
          {
            "move": "f8f9",
            "reply": "e9e8",
            "next": "n1"
          }
        ],
        "rejectedMoves": [
          "f8g8",
          "f8h8",
          "f8i8",
          "f8e8",
          "f8d8",
          "f8c8",
          "f8b8",
          "f8a8",
          "f7g7",
          "f7h7",
          "f7i7",
          "f7e7",
          "f7d7",
          "f7c7",
          "f7b7",
          "f7a7",
          "f7f6",
          "f7f5",
          "f7f4",
          "f7f3",
          "f7f2",
          "f7f1",
          "f7f0",
          "d0d1"
        ]
      },
      "n1": {
        "id": "n1",
        "fen": "3a1R3/4k4/5R3/9/9/9/9/9/9/3K5 w",
        "remaining": 3,
        "choices": [
          {
            "move": "f9f8",
            "reply": "e8e9",
            "next": "n2"
          },
          {
            "move": "f7f8",
            "reply": "e8e7",
            "next": "n4"
          }
        ],
        "rejectedMoves": [
          "f9g9",
          "f9h9",
          "f9i9",
          "f9e9",
          "f9d9",
          "f7g7",
          "f7h7",
          "f7i7",
          "f7e7",
          "f7d7",
          "f7c7",
          "f7b7",
          "f7a7",
          "f7f6",
          "f7f5",
          "f7f4",
          "f7f3",
          "f7f2",
          "f7f1",
          "f7f0",
          "d0d1"
        ]
      },
      "n2": {
        "id": "n2",
        "fen": "3ak4/5R3/5R3/9/9/9/9/9/9/3K5 w",
        "remaining": 2,
        "choices": [
          {
            "move": "f7e7",
            "reply": "d9e8",
            "next": "n3"
          }
        ],
        "rejectedMoves": [
          "f8g8",
          "f8h8",
          "f8i8",
          "f8e8",
          "f8d8",
          "f8c8",
          "f8b8",
          "f8a8",
          "f8f9",
          "f7g7",
          "f7h7",
          "f7i7",
          "f7d7",
          "f7c7",
          "f7b7",
          "f7a7",
          "f7f6",
          "f7f5",
          "f7f4",
          "f7f3",
          "f7f2",
          "f7f1",
          "f7f0",
          "d0d1"
        ]
      },
      "n3": {
        "id": "n3",
        "fen": "4k4/4aR3/4R4/9/9/9/9/9/9/3K5 w",
        "remaining": 1,
        "choices": [
          {
            "move": "e7e8",
            "reply": null,
            "next": null
          }
        ],
        "rejectedMoves": [
          "f8g8",
          "f8h8",
          "f8i8",
          "f8e8",
          "f8f7",
          "f8f6",
          "f8f5",
          "f8f4",
          "f8f3",
          "f8f2",
          "f8f1",
          "f8f0",
          "f8f9",
          "e7f7",
          "e7g7",
          "e7h7",
          "e7i7",
          "e7d7",
          "e7c7",
          "e7b7",
          "e7a7",
          "e7e6",
          "e7e5",
          "e7e4",
          "e7e3",
          "e7e2",
          "e7e1",
          "e7e0",
          "d0e0",
          "d0d1"
        ]
      },
      "n4": {
        "id": "n4",
        "fen": "3a1R3/5R3/4k4/9/9/9/9/9/9/3K5 w",
        "remaining": 2,
        "choices": [
          {
            "move": "f9e9",
            "reply": "d9e8",
            "next": "n5"
          }
        ],
        "rejectedMoves": [
          "f9g9",
          "f9h9",
          "f9i9",
          "f9d9",
          "f8g8",
          "f8h8",
          "f8i8",
          "f8e8",
          "f8d8",
          "f8c8",
          "f8b8",
          "f8a8",
          "f8f7",
          "f8f6",
          "f8f5",
          "f8f4",
          "f8f3",
          "f8f2",
          "f8f1",
          "f8f0",
          "d0d1"
        ]
      },
      "n5": {
        "id": "n5",
        "fen": "4R4/4aR3/4k4/9/9/9/9/9/9/3K5 w",
        "remaining": 1,
        "choices": [
          {
            "move": "e9e8",
            "reply": null,
            "next": null
          }
        ],
        "rejectedMoves": [
          "e9f9",
          "e9g9",
          "e9h9",
          "e9i9",
          "e9d9",
          "e9c9",
          "e9b9",
          "e9a9",
          "f8g8",
          "f8h8",
          "f8i8",
          "f8e8",
          "f8f7",
          "f8f6",
          "f8f5",
          "f8f4",
          "f8f3",
          "f8f2",
          "f8f1",
          "f8f0",
          "f8f9",
          "d0d1"
        ]
      }
    },
    "exampleLine": [
      "f8f9",
      "e9e8",
      "f9f8",
      "e8e9",
      "f7e7",
      "d9e8",
      "e7e8"
    ],
    "decisions": 4,
    "source": "Cờ Chill tự dựng 2026-10-25",
    "proof": {
      "method": "exhaustive-checking-mate",
      "maximumPlies": 7,
      "defender": "all-legal-replies",
      "engine": "XQ legal rules",
      "expertReviewed": false,
      "pikafishVerified": false,
      "examined": 75
    },
    "verification": "Thế tự dựng. Đã kiểm tra đầy đủ phản ứng hợp lệ của Đen trong mục tiêu chiếu liên tục tối đa 4 lượt Đỏ; không phải kết quả Pikafish hay bài chuyên gia duyệt.",
    "what": "Hai Xe phối hợp ép Tướng trong cung, tận dụng đường khống chế của Tướng Đỏ.",
    "why": "Mỗi nước được chấp nhận tiếp tục chiếu và giữ được kết quả chiếu hết trong giới hạn bài trước mọi phản ứng hợp lệ của Đen. Đường trả lời được chọn để kéo dài khả năng chống đỡ trong mục tiêu này.",
    "how": "Đếm đường thoát của Tướng, kiểm tra khả năng bắt quân đang chiếu và nhìn cả quân phòng thủ trước khi đổi Xe hoặc chuyển hướng tấn công."
  },
  {
    "id": "v6-rooks-palace-b",
    "version": 1,
    "format": "line-v1",
    "title": "Đổi hướng trong cung",
    "phase": "middle",
    "chapterId": "coordination",
    "skill": "safety",
    "pieceTags": [
      "rook",
      "king"
    ],
    "familyId": "two-rooks-palace-checking",
    "difficulty": "intermediate",
    "difficultyLabel": "Trung cấp · mức dự kiến",
    "goal": "Từ hai Xe trên hàng cuối, bắt Sĩ rồi đuổi Tướng bằng các nước chiếu liên tiếp để chiếu hết trong tối đa 4 lượt đi của Đỏ.",
    "learner": "w",
    "fen": "R1Raka3/9/9/9/9/9/9/9/9/3K5 w",
    "root": "n0",
    "nodes": {
      "n0": {
        "id": "n0",
        "fen": "R1Raka3/9/9/9/9/9/9/9/9/3K5 w",
        "remaining": 4,
        "choices": [
          {
            "move": "c9d9",
            "reply": "e9e8",
            "next": "n1"
          }
        ],
        "rejectedMoves": [
          "a9b9",
          "a9a8",
          "a9a7",
          "a9a6",
          "a9a5",
          "a9a4",
          "a9a3",
          "a9a2",
          "a9a1",
          "a9a0",
          "c9b9",
          "c9c8",
          "c9c7",
          "c9c6",
          "c9c5",
          "c9c4",
          "c9c3",
          "c9c2",
          "c9c1",
          "c9c0",
          "d0d1"
        ]
      },
      "n1": {
        "id": "n1",
        "fen": "R2R1a3/4k4/9/9/9/9/9/9/9/3K5 w",
        "remaining": 3,
        "choices": [
          {
            "move": "a9a8",
            "reply": "e8e7",
            "next": "n2"
          },
          {
            "move": "d9e9",
            "reply": "e8f8",
            "next": "n3"
          },
          {
            "move": "d9d8",
            "reply": "e8e7",
            "next": "n5"
          }
        ],
        "rejectedMoves": [
          "a9b9",
          "a9c9",
          "a9a7",
          "a9a6",
          "a9a5",
          "a9a4",
          "a9a3",
          "a9a2",
          "a9a1",
          "a9a0",
          "d9f9",
          "d9c9",
          "d9b9",
          "d9d7",
          "d9d6",
          "d9d5",
          "d9d4",
          "d9d3",
          "d9d2",
          "d9d1",
          "d0d1"
        ]
      },
      "n2": {
        "id": "n2",
        "fen": "3R1a3/R8/4k4/9/9/9/9/9/9/3K5 w",
        "remaining": 2,
        "choices": [
          {
            "move": "d9d7",
            "reply": null,
            "next": null
          }
        ],
        "rejectedMoves": [
          "d9e9",
          "d9f9",
          "d9c9",
          "d9b9",
          "d9a9",
          "d9d8",
          "d9d6",
          "d9d5",
          "d9d4",
          "d9d3",
          "d9d2",
          "d9d1",
          "a8b8",
          "a8c8",
          "a8d8",
          "a8e8",
          "a8f8",
          "a8g8",
          "a8h8",
          "a8i8",
          "a8a7",
          "a8a6",
          "a8a5",
          "a8a4",
          "a8a3",
          "a8a2",
          "a8a1",
          "a8a0",
          "a8a9",
          "d0d1"
        ]
      },
      "n3": {
        "id": "n3",
        "fen": "R3Ra3/5k3/9/9/9/9/9/9/9/3K5 w",
        "remaining": 2,
        "choices": [
          {
            "move": "e9f9",
            "reply": "f8e8",
            "next": "n4"
          }
        ],
        "rejectedMoves": [
          "a9b9",
          "a9c9",
          "a9d9",
          "a9a8",
          "a9a7",
          "a9a6",
          "a9a5",
          "a9a4",
          "a9a3",
          "a9a2",
          "a9a1",
          "a9a0",
          "e9d9",
          "e9c9",
          "e9b9",
          "e9e8",
          "e9e7",
          "e9e6",
          "e9e5",
          "e9e4",
          "e9e3",
          "e9e2",
          "e9e1",
          "e9e0",
          "d0e0",
          "d0d1"
        ]
      },
      "n4": {
        "id": "n4",
        "fen": "R4R3/4k4/9/9/9/9/9/9/9/3K5 w",
        "remaining": 1,
        "choices": [
          {
            "move": "a9e9",
            "reply": null,
            "next": null
          }
        ],
        "rejectedMoves": [
          "a9b9",
          "a9c9",
          "a9d9",
          "a9a8",
          "a9a7",
          "a9a6",
          "a9a5",
          "a9a4",
          "a9a3",
          "a9a2",
          "a9a1",
          "a9a0",
          "f9g9",
          "f9h9",
          "f9i9",
          "f9e9",
          "f9d9",
          "f9c9",
          "f9b9",
          "f9f8",
          "f9f7",
          "f9f6",
          "f9f5",
          "f9f4",
          "f9f3",
          "f9f2",
          "f9f1",
          "f9f0",
          "d0d1"
        ]
      },
      "n5": {
        "id": "n5",
        "fen": "R4a3/3R5/4k4/9/9/9/9/9/9/3K5 w",
        "remaining": 2,
        "choices": [
          {
            "move": "a9a7",
            "reply": null,
            "next": null
          }
        ],
        "rejectedMoves": [
          "a9b9",
          "a9c9",
          "a9d9",
          "a9e9",
          "a9f9",
          "a9a8",
          "a9a6",
          "a9a5",
          "a9a4",
          "a9a3",
          "a9a2",
          "a9a1",
          "a9a0",
          "d8e8",
          "d8f8",
          "d8g8",
          "d8h8",
          "d8i8",
          "d8c8",
          "d8b8",
          "d8a8",
          "d8d7",
          "d8d6",
          "d8d5",
          "d8d4",
          "d8d3",
          "d8d2",
          "d8d1",
          "d8d9",
          "d0d1"
        ]
      }
    },
    "exampleLine": [
      "c9d9",
      "e9e8",
      "d9e9",
      "e8f8",
      "e9f9",
      "f8e8",
      "a9e9"
    ],
    "decisions": 4,
    "source": "Cờ Chill tự dựng 2026-10-25",
    "proof": {
      "method": "exhaustive-checking-mate",
      "maximumPlies": 7,
      "defender": "all-legal-replies",
      "engine": "XQ legal rules",
      "expertReviewed": false,
      "pikafishVerified": false,
      "examined": 70
    },
    "verification": "Thế tự dựng. Đã kiểm tra đầy đủ phản ứng hợp lệ của Đen trong mục tiêu chiếu liên tục tối đa 4 lượt Đỏ; không phải kết quả Pikafish hay bài chuyên gia duyệt.",
    "what": "Hai Xe phối hợp ép Tướng trong cung, tận dụng đường khống chế của Tướng Đỏ.",
    "why": "Mỗi nước được chấp nhận tiếp tục chiếu và giữ được kết quả chiếu hết trong giới hạn bài trước mọi phản ứng hợp lệ của Đen. Đường trả lời được chọn để kéo dài khả năng chống đỡ trong mục tiêu này.",
    "how": "Đếm đường thoát của Tướng, kiểm tra khả năng bắt quân đang chiếu và nhìn cả quân phòng thủ trước khi đổi Xe hoặc chuyển hướng tấn công."
  }
];
 // Exercises generated from the owner's workbook (web/curriculum-pack.js, built by
 // tools/import_curriculum_xlsx.py). The authored exercises above stay first and unchanged.
 // Claude-written exercises open on their releaseOn day, Vietnam time (owner decision 05/12/2026). Until then they stay out of
 // chapters and suggestions, but findExercise still finds them: a draft or attempt synced from a device whose clock is ahead is kept.
 const today=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10);
 function isReleased(exercise,day=today()){return !exercise?.releaseOn||exercise.releaseOn<=day;}
 for(const exercise of Array.isArray(PACK?.exercises)?PACK.exercises:[]){const chapter=chapters.find(c=>c.id===exercise.chapterId);if(!chapter)throw new Error('Unknown exercise chapter '+exercise.chapterId);if(exercises.some(x=>x.id===exercise.id))throw new Error('Duplicate exercise id '+exercise.id);exercises.push(exercise);}
 // A page can stay open past midnight, so a chapter's list of open exercises is looked up again on every new day.
 for(const chapter of chapters){const first=chapter.exerciseIds,later=exercises.filter(e=>e.chapterId===chapter.id&&!first.includes(e.id));let day='',ids;Object.defineProperty(chapter,'exerciseIds',{enumerable:true,get(){const now=today();if(now!==day){day=now;ids=Object.freeze([...first,...later.filter(e=>isReleased(e,now)).map(e=>e.id)]);}return ids;}});}
 // The explanation texts of those exercises (assessment, idea, urgency, move reasons, notes, watch-outs) live in one file
 // per chapter, web/curriculum-text-<chapter>.js, written with the pack, which names each file with its content version.
 // The trees above are always loaded, so a saved draft or attempt replays without them. The browser loads a chapter file
 // when an exercise of the chapter opens; Node loads every file at once.
 const textFiles=PACK?.texts&&typeof PACK.texts==='object'?PACK.texts:{},texts={},loading={},packIds=new Set((Array.isArray(PACK?.exercises)?PACK.exercises:[]).map(e=>e.id));
 function storeTexts(chapterId,data){if(!data||data.chapterId!==chapterId||!data.exercises||typeof data.exercises!=='object')throw new Error('Explanation texts of chapter '+chapterId+' are missing or invalid');texts[chapterId]=freeze(data);return true;}
 if(requireText)for(const [chapterId,meta] of Object.entries(textFiles))storeTexts(chapterId,requireText(meta.file));
 function hasTexts(exercise){return !!exercise&&packIds.has(exercise.id)&&!!textFiles[exercise.chapterId];}
 function textsReady(exercise){return !hasTexts(exercise)||!!texts[exercise.chapterId];}
 function exerciseTexts(exercise){return hasTexts(exercise)?texts[exercise.chapterId]?.exercises?.[exercise.id]||null:null;}
 function loadTexts(chapterId){const meta=textFiles[chapterId];if(!meta||texts[chapterId])return Promise.resolve(true);if(loading[chapterId])return loading[chapterId];const doc=root?.document;if(!doc?.createElement)return Promise.reject(new Error('No document to load explanation texts'));
  loading[chapterId]=new Promise((resolve,reject)=>{const script=doc.createElement('script');script.src=meta.file+'?v='+meta.version;script.async=true;script.onload=()=>{try{resolve(storeTexts(chapterId,root.CCCurriculumTexts?.[chapterId]));}catch(error){reject(error);}};script.onerror=()=>reject(new Error('Could not load '+meta.file));doc.head.appendChild(script);}).finally(()=>{delete loading[chapterId];});
  return loading[chapterId];}
 // [Vietnamese, English] pairs of a loaded chapter, for the English interface: the same field paths as the pack's en.
 function textPairs(chapterId){const data=texts[chapterId],pairs=[];if(!data)return pairs;for(const [id,text] of Object.entries(data.exercises)){const english=data.en?.[id]||{};(function walk(path,value){if(typeof value==='string'){if(typeof english[path]==='string')pairs.push([value,english[path]]);return;}if(Array.isArray(value))value.forEach((item,i)=>walk(`${path}[${i}]`,item));else if(value&&typeof value==='object')for(const k of Object.keys(value))walk(path?`${path}.${k}`:k,value[k]);})('',text);}return pairs;}
 for(const lesson of lessons){lesson.source=lesson.source||'Cờ Chill tự biên soạn 2026-10-25';lesson.verification='Minh họa được phát lại qua bộ luật; không có đánh giá tối ưu hoặc chứng nhận chuyên gia.';}
 function findLesson(id){return lessons.find(x=>x.id===id)||null;}
 function findExercise(id){return exercises.find(x=>x.id===id)||null;}
 function findChapter(id){return chapters.find(x=>x.id===id)||null;}
 function chapterProgress(chapterId,records){const chapter=findChapter(chapterId);if(!chapter)return null;const attempts=Array.isArray(records)?records:Object.values(records||{}).flatMap(r=>Array.isArray(r?.attempts)?r.attempts:r?[r]:[]);const completed=new Set(attempts.filter(a=>a&&a.success===true&&a.completedAt&&chapter.exerciseIds.includes(a.puzzleId||a.exerciseId)).map(a=>a.puzzleId||a.exerciseId));return {completed:completed.size,total:chapter.exerciseIds.length,required:10,level:completed.size>=10?2:1,thresholdMet:completed.size>=10,needsMoreContent:chapter.exerciseIds.length<10};}
 function validate(){for(const chapter of chapters)if(!Array.isArray(chapter.fixtureSkills)||chapter.fixtureSkills.some(skill=>!['material','cannon','horse','safety'].includes(skill)))throw new Error('Unknown chapter practice skill');for(const lesson of lessons){if(!findChapter(lesson.chapterId))throw new Error('Unknown lesson chapter');for(const diagram of lesson.sections){if(diagram.focus!==undefined&&(!Array.isArray(diagram.focus)||diagram.focus.some(square=>typeof square!=='string'||!/^[a-i][0-9]$/.test(square))))throw new Error('Invalid lesson focus square');let pos=XQ.Position.fromFen(diagram.fen);for(const move of diagram.moves)pos=pos.play(move);}for(const id of lesson.exerciseIds)if(!findExercise(id))throw new Error('Unknown practice');}return true;}
 function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);for(const child of Object.values(value))freeze(child);}return value;}
 // validate() plays every move of every lesson. tools/test_v6_learning.cjs runs it, the reader's device does not have to.
 return freeze({courses,chapters,lessons,exercises,findLesson,findExercise,findChapter,chapterProgress,isReleased,validate,hasTexts,textsReady,exerciseTexts,loadTexts,textPairs});
});
