/* The seven pieces for readers who know neither the characters nor the rules: the character, a name, how each one moves.
 * The small boards are drawn here. Every point shown as reachable comes from XQ.Position, never from this file
 * (docs/PROJECT.md, section 3); the example positions are checked by tools/test_beginner.cjs. */
(function (root, factory) {
  'use strict';
  const rules = typeof module !== 'undefined' && module.exports ? require('./xiangqi.js') : root.XQ;
  const api = factory(rules);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CCPieces = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (XQ) {
  'use strict';
  const HAN = {K:'帥',A:'仕',E:'相',R:'俥',H:'傌',C:'炮',P:'兵',k:'將',a:'士',e:'象',r:'車',h:'馬',c:'砲',p:'卒'};
  const LETTERS = {k:'K',a:'A',e:'E',r:'R',h:'H',c:'C',p:'P'};
  /* move: how it goes. block: what stops it. short: one line under the board while the piece is chosen.
   * han: how to recognise the two characters. */
  const PIECES = {
    k:{name:'Tướng',short:'đi từng ô, ngang hoặc dọc, trong cung',move:'Đi từng ô, ngang hoặc dọc, và không ra khỏi cung: khung có hai đường chéo. Mất Tướng là thua ván.',block:'Hai Tướng không được nhìn thẳng nhau trên cùng một cột khi ở giữa không có quân nào.',han:'Hai chữ này đứng ở chính giữa hàng cuối. Mỗi bên chỉ có một quân.'},
    r:{name:'Xe',short:'đi thẳng, ngang hoặc dọc, xa tùy ý',move:'Đi thẳng, ngang hoặc dọc, xa bao nhiêu cũng được. Đây là quân mạnh nhất.',block:'Gặp quân mình thì phải dừng trước nó. Gặp quân đối phương thì ăn được, nhưng không nhảy qua.',han:'Chữ Xa giống một chiếc xe nhìn từ trên xuống, có trục chạy dọc ở giữa. Quân Đỏ có thêm hai nét ở bên trái. Xe đứng ở hai góc bàn.'},
    c:{name:'Pháo',short:'đi như Xe; ăn quân phải nhảy qua đúng một quân',move:'Khi không ăn quân thì đi như Xe. Muốn ăn quân, Pháo phải nhảy qua đúng một quân đứng giữa, gọi là ngòi.',block:'Không có ngòi thì không ăn được, dù quân kia ở ngay trên đường thẳng. Có hai quân đứng giữa cũng không ăn được.',han:'Pháo Đỏ có chữ Hỏa (lửa) ở bên trái, Pháo Đen có chữ Thạch (đá). Pháo đứng trước Mã, cách hai ô.'},
    h:{name:'Mã',short:'một ô thẳng rồi một ô chéo; quân đứng sát sẽ cản chân',move:'Đi một ô thẳng rồi một ô chéo ra ngoài, giống hình chữ L. Ở giữa bàn, Mã có tới tám điểm để đến.',block:'Ô thẳng đầu tiên gọi là chân Mã. Có quân đứng ở đó thì Mã không đi được về hướng ấy.',han:'Bốn chấm ở dưới chữ Mã giống bốn chân ngựa. Quân Đỏ có thêm hai nét ở bên trái. Mã đứng cạnh Xe.'},
    p:{name:'Tốt',short:'tiến từng ô; qua sông được đi ngang; không lùi',move:'Mỗi nước tiến một ô. Qua sông rồi, Tốt được chọn: tiến một ô hoặc đi ngang một ô.',block:'Tốt không bao giờ đi lùi. Khi chưa qua sông, Tốt cũng không đi ngang.',han:'Mỗi bên có năm quân giống nhau, xếp cách đều trên hàng trước. Đỏ viết chữ Binh, Đen viết chữ Tốt.'},
    a:{name:'Sĩ',short:'đi chéo từng ô, trong cung',move:'Đi chéo một ô, chỉ trong cung. Sĩ là người đứng cạnh để che cho Tướng.',block:'Sĩ không rời cung, nên cả bàn chỉ có năm điểm Sĩ mỗi bên đứng được.',han:'Ba nét: hai ngang, một dọc. Quân Đỏ có thêm hai nét ở bên trái. Sĩ đứng sát hai bên Tướng.'},
    e:{name:'Tượng',short:'đi chéo hai ô, không qua sông',move:'Đi chéo đúng hai ô và không được qua sông. Tượng ở nhà để phòng thủ.',block:'Điểm ở giữa đường chéo gọi là mắt Tượng. Có quân đứng ở đó thì Tượng không đi được về hướng ấy.',han:'Tượng Đen là chữ con voi, nét trên cùng giống cái vòi. Tượng Đỏ là chữ Tướng trong tể tướng.'}
  };
  // The order for a first meeting: what must be protected, then straight lines, then the pieces with conditions.
  const ORDER = Object.freeze(['k','r','c','h','p','a','e']);
  /* Example pictures. from: the piece; blocked: points it cannot reach here, with the reason in `note`;
   * cause: the piece that blocks it; view: [first file, first row, files, rows] of the board to show. */
  const EXAMPLES = {
    k:[{fen:'4k4/9/9/4p4/9/9/9/9/4K4/9 w',from:'e1',note:'Tướng ở giữa cung có bốn hướng để đi.',view:[2,5,5,5]},
       {fen:'9/9/4k4/9/9/9/9/3K5/9/9 w',from:'d2',blocked:['e2'],cause:['e7'],note:'Tướng Đỏ không sang được cột giữa: ở đó hai Tướng sẽ nhìn thẳng nhau.',view:[2,1,5,8]}],
    r:[{fen:'5k3/9/9/4p4/9/9/P3R4/9/9/3K5 w',from:'e3',note:'Xe đi được mọi điểm có chấm và ăn được quân có vòng đỏ. Bên trái, Xe dừng lại trước Tốt của mình.',view:[0,2,9,8]}],
    c:[{fen:'3k5/9/4h4/9/4P4/9/9/r3C4/9/5K3 w',from:'e2',blocked:['a2'],cause:['e5'],note:'Pháo nhảy qua Tốt để ăn Mã ở phía trên. Pháo không ăn được Xe bên trái, vì ở giữa không có quân nào làm ngòi.',view:[0,1,9,9]}],
    h:[{fen:'3k5/9/9/9/9/4H4/9/9/9/5K3 w',from:'e4',note:'Không bị cản, Mã đến được cả tám điểm.',view:[2,3,5,5]},
       {fen:'3k5/9/9/9/4P4/4H4/9/9/9/5K3 w',from:'e4',blocked:['d6','f6'],cause:['e5'],note:'Có quân đứng sát phía trên nên Mã mất hai điểm đến ở hướng đó.',view:[2,3,5,5]}],
    p:[{fen:'3k5/9/9/9/9/4P4/9/9/9/5K3 w',from:'e4',note:'Chưa qua sông: Tốt chỉ tiến thẳng.',view:[2,2,5,5]},
       {fen:'3k5/9/9/4P4/9/9/9/9/9/5K3 w',from:'e6',note:'Đã qua sông: Tốt tiến hoặc đi ngang.',view:[2,1,5,5]}],
    a:[{fen:'4k4/9/9/4p4/9/9/9/9/4A4/4K4 w',from:'e1',note:'Từ giữa cung, Sĩ đến được bốn góc cung.',view:[2,5,5,5]}],
    e:[{fen:'3k5/9/9/9/9/9/9/4E4/9/5K3 w',from:'e2',note:'Không bị cản, Tượng có bốn điểm đến ở bên mình.',view:[1,4,7,6]},
       {fen:'3k5/9/9/9/9/9/3p5/4E4/9/5K3 w',from:'e2',blocked:['c4'],cause:['d3'],note:'Tốt Đen đứng ở mắt Tượng nên Tượng không lên được bên trái.',view:[1,4,7,6]}]
  };
  const kindOf = piece => piece.toLowerCase(), isRed = piece => piece !== kindOf(piece);
  const nameOf = piece => PIECES[kindOf(piece)].name;
  function reach(fen, from) { return XQ.Position.fromFen(fen).legalMoves().filter(move => move.startsWith(from)).map(move => move.slice(2)); }
  // A label carries both forms, so v6-ui.js can switch it with the language without drawing the page again.
  const both = piece => ` data-no-translate data-name="${nameOf(piece)}" data-letter="${LETTERS[kindOf(piece)]}"`;
  function word(piece, english) { return english ? LETTERS[kindOf(piece)] : nameOf(piece); }

  // What goes on a piece of the playing board (app.js), inside its round span: the character of a real set, and with
  // style 'vi' also the name on a small label.
  function face(piece, style, english = false) {
    return HAN[piece] + (style === 'vi' ? `<span class="piece-name"${both(piece)}>${word(piece, english)}</span>` : '');
  }
  // A whole piece as a picture, 50 x 50: the disc and what is on it.
  function disc(piece, style, english = false) {
    const side = isRed(piece) ? 'red' : 'black', named = style === 'vi', text = word(piece, english), width = 9 + text.length * 7.2;
    return `<g class="guide-disc ${side}"><circle class="edge" cx="25" cy="26.500" r="21.500"/><circle class="top" cx="25" cy="25" r="21.500"/><circle class="ring" cx="25" cy="25" r="18.600"/><text class="guide-han" x="25" y="${named ? 28.5 : 34.5}" text-anchor="middle" font-size="${named ? 21 : 27}" data-no-translate>${HAN[piece]}</text>`
      + (named ? `<rect class="guide-label" x="${25 - width / 2}" y="35.500" width="${width}" height="14" rx="7"/><text class="guide-name" x="25" y="46" text-anchor="middle" font-size="11.500"${both(piece)}>${text}</text>` : '') + '</g>';
  }
  function picture(piece, style, english = false) {
    return `<svg class="guide-piece" viewBox="0 0 50 50" role="img" aria-label="${nameOf(piece)} ${isRed(piece) ? 'Đỏ' : 'Đen'}">${disc(piece, style, english)}</svg>`;
  }
  // Part of a board as a picture: where one piece can go (dots), what it can take (rings), what is out of reach (crosses).
  // arrow: a move that was played; better: the move found later, drawn in green. named: the river and the palaces have labels.
  function diagram({fen, from, blocked = [], cause = [], view = [0, 0, 9, 10], note = '', arrow = null, better = null, flip = false, named = false}, style, english = false) {
    const pos = XQ.Position.fromFen(fen), [fx, fy, w, h] = view, dots = from ? reach(fen, from) : [];
    const seen = i => flip ? 89 - i : i, at = square => { const i = seen(XQ.index(square)); return [i % 9 * 50 + 25, Math.floor(i / 9) * 50 + 25]; };
    let lines = '';
    for (let y = 0; y < 10; y++) lines += `M25 ${25 + 50 * y}H425`;
    for (let x = 0; x < 9; x++) lines += x === 0 || x === 8 ? `M${25 + 50 * x} 25V475` : `M${25 + 50 * x} 25V225M${25 + 50 * x} 275V475`;
    lines += 'M175 25L275 125M275 25L175 125M175 375L275 475M275 375L175 475';
    const pieces = pos.board.map((piece, i) => piece === '.' ? '' : `<g transform="translate(${seen(i) % 9 * 50} ${Math.floor(seen(i) / 9) * 50})">${disc(piece, style, english)}</g>`).join('');
    const marks = dots.map(square => { const [x, y] = at(square); return pos.board[XQ.index(square)] === '.' ? `<circle class="go" cx="${x}" cy="${y}" r="8.500"/>` : `<circle class="take" cx="${x}" cy="${y}" r="24"/>`; }).join('')
      + blocked.map(square => { const [x, y] = at(square); const cross = `d="M${x - 9} ${y - 9}l18 18M${x + 9} ${y - 9}l-18 18"`; return `<path class="stop under" ${cross}/><path class="stop" ${cross}/>`; }).join('')
      + cause.map(square => { const [x, y] = at(square); return `<circle class="cause" cx="${x}" cy="${y}" r="24"/>`; }).join('');
    const start = from ? at(from) : null;
    const drawn = ([a, b], tone) => {
      const [ax, ay] = at(a), [bx, by] = at(b), length = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / length, uy = (by - ay) / length, tip = [bx - ux * 14, by - uy * 14];
      return `<path class="arrow${tone}" d="M${ax + ux * 20} ${ay + uy * 20}L${tip[0] - ux * 14} ${tip[1] - uy * 14}"/><path class="arrow-head${tone}" d="M${tip[0]} ${tip[1]}L${tip[0] - ux * 20 - uy * 11} ${tip[1] - uy * 20 + ux * 11}L${tip[0] - ux * 20 + uy * 11} ${tip[1] - uy * 20 - ux * 11}z"/>`;
    };
    return `<svg class="guide-board" viewBox="${fx * 50} ${fy * 50} ${w * 50} ${h * 50}" role="img" aria-label="${note}"><rect class="wood" x="0" y="0" width="450" height="500"/><path class="grid" d="${lines}"/><path class="river" d="M25 225H425V275H25z"/>${named ? '<path class="palace" d="M175 25H275V125H175zM175 375H275V475H175z"/><text class="zone" x="225" y="257" text-anchor="middle">Sông</text><text class="zone inside" x="225" y="113" text-anchor="middle">Cung</text><text class="zone inside" x="225" y="398" text-anchor="middle">Cung</text>' : ''}${start ? `<circle class="start" cx="${start[0]}" cy="${start[1]}" r="25"/>` : ''}${pieces}${marks}${arrow ? drawn(arrow, '') : ''}${better ? drawn(better, ' better') : ''}</svg>`;
  }
  return Object.freeze({HAN, LETTERS, PIECES, ORDER, EXAMPLES, reach, face, disc, picture, diagram, nameOf});
});
