/* The opening tree (opening-tree.js): two trees, one for each side the learner can play, with one branch for each way the
 * other side may answer. Claude (AI) chose the branches and wrote the texts on 30/12/2026; no strong player has reviewed them.
 * The rules replay every move, and tools/test_opening_tree.cjs checks what the texts say about the board.
 * Every text is [Vietnamese, English].
 *   before  the half-moves before the branch, four characters each
 *   steps   the moves of the learner: reply (what the other side has just played), move, the question (ask) and the reason (why)
 *   near    other moves that Pikafish scores within 40 points of the best one; choosing them is no mistake
 *   weak    moves that lose 100 points or more, each followed by Pikafish's answer. The page calls all other moves playable.
 *   other   words for a near move that many readers will choose
 *   keep    the sentence to remember
 * Pikafish 2026-09-06 graded every legal move at every question with 500 thousand nodes, on the owner's PC on 30/12/2026.
 * The moves of the branches lose at most 22 points. A changed move needs new grades. */
(function (root, factory) {
  'use strict';
  const trees = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = trees;
  root.CCOpeningTree = trees;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const OUT = ['Mã giữ Tốt giữa, và rời cột 2 để Xe sang đó.', 'The Horse protects the middle Soldier and leaves file 2, so that the Chariot can go there.'];
  const AHEAD = ['Xe có đường tiến thẳng và nhìn tới Pháo Đen.', 'The Chariot has a clear way forward and looks at the black Cannon.'];
  const LEG = ['Tốt đứng ngay trước Mã thì cản chân nó. Tốt tiến một bước, Mã có thêm hai chỗ để đi.', 'A Soldier right in front of a Horse blocks its leg. After one step, the Horse has two more points.'];
  const MIDDLE = ['Bạn đã đưa Pháo vào giữa.', 'You have moved the Cannon to the middle.'];
  return [
    {side:'w', title:['Bạn cầm Đỏ: đánh Pháo đầu', 'You are Red: play the Central Cannon'],
      intro:['Nước đầu luôn là Pháo vào giữa. Sau đó tùy Đen đáp:', 'The first move is always the Cannon to the middle. After that it depends on how Black answers:'],
      branches:[
        {id:'cannon-main', lesson:'opening-central-cannon', title:['Đen đưa hai Mã ra giữ Tốt', 'Black protects the Soldier with both Horses'], steps:[
          {move:'h2e2',
            near:'c3c4g3g4b2e2g0e2c0e2h0g2b0c2b2f2h2d2h2f2b2a2b2d2b2g2h2i2d0e1h2c2f0e1h0i2', weak:'a0a1b7b0i0i1h7h0e3e4b7e7e0e1b7e7h2h9i9h9b2b9a9b9',
            ask:['Pháo đầu nghĩa là đưa Pháo vào cột giữa ngay nước đầu. Bạn dùng Pháo bên phải nhé.', 'Central Cannon means that a Cannon goes to the middle file on the very first move. Use your right Cannon.'],
            why:['Pháo lấy Tốt giữa của bạn làm ngòi và dọa ăn Tốt giữa của Đen.', 'With your own middle Soldier as the screen, the Cannon threatens Black’s middle Soldier.'],
            other:{b2e2:['Pháo bên trái cũng vào giữa được, thế cờ chỉ lật trái phải. Ở đây bạn dùng Pháo bên phải để khớp với các nước sau.', 'The left Cannon can go to the middle too; the board is only mirrored. Here you use the right one, so that the next moves fit.']}},
          {reply:'h9g7', move:'h0g2',
            near:'g3g4c3c4b0c2b0a2b2d2i0i1b2a2', weak:'b2b5i9h9e2i2g6g5e3e4b7e7e2c2g6g5e2h2b7e7a0a2b7b0e0e1b7e7a0a1b7b0b2b9a9b9e2e6g7e6',
            ask:['Tốt giữa của Đen đã có Mã giữ. Nước nào vừa giữ Tốt giữa của bạn, vừa nhường đường cho Xe?', 'Black’s middle Soldier is protected now. Which move protects yours and makes way for a Chariot?'], why:OUT},
          {reply:'i9h9', move:'i0h0',
            near:'g3g4c3c4b0c2b2d2b0a2i0i1b2a2', weak:'b2b5h7i7e2c2g6g5e3e4b7e7g2e1c6c5g2h0b7e7g2i1h7i7e0e1b7e7a0a1b7b0a0a2b7b0b2b9a9b9e2e6g7e6',
            ask:['Cột 2 phía bạn giờ đã trống. Quân nào nên ra đó?', 'File 2 is empty on your side now. Which piece should go there?'], why:AHEAD},
          {reply:'b9c7', move:'c3c4',
            near:'g3g4b2c2b0a2b0c2h0h6e3e4h0h4b2a2b2d2', weak:'b2b5c6c5e0e1g6g5h0i0g6g5a0a1b7b0a0a2b7b0h0h7h9h7e2e6c7e6',
            ask:['Mã còn lại sắp ra, nhưng một Tốt sẽ cản chân nó. Nước nào mở đường trước?', 'Your other Horse comes out soon, but a Soldier will block its leg. Which move makes room first?'],
            why:['Tốt tiến một bước thì Mã ra xong là nhảy lên được.', 'Once the Soldier has advanced, the Horse can come out and then jump forward.']},
          {reply:'g6g5', move:'h0h6',
            near:'b2b4b2c2b0c2h0h4a3a4b2d2b0a2e3e4', weak:'b2b1b7b2h0i0b7b3e0e1b7b5g3g4g5g4a0a1b7b0c4c5c6c5a0a2b7b0h0h7h9h7e2e6c7e6h0h5g7h5',
            ask:['Đến lúc Xe sang sông. Đứng ở đâu thì Xe nhìn được hai Tốt của Đen cùng lúc?', 'It is time for the Chariot to cross the river. Where does it look at two black Soldiers at once?'],
            why:['Xe đứng ngang hàng với Tốt giữa và Tốt biên của Đen, nên Đen phải để ý cả hai.', 'The Chariot is on one rank with Black’s middle and edge Soldiers, so Black has to watch both.']}],
          keep:['Pháo vào giữa, Mã ra, Xe ra, mở đường cho Mã kia, rồi Xe sang sông.', 'Cannon to the middle, Horse out, Chariot out, room for the other Horse, then the Chariot crosses the river.']},
        {id:'cannon-free', title:['Đen quên giữ Tốt giữa', 'Black forgets the middle Soldier'], before:'h2e2', about:MIDDLE, steps:[
          {reply:'i9i8', move:'e2e6',
            near:'', weak:'b0c2h7e7h0g2h7e7b0a2h7e7b2d2b9c7f0e1h7e7g3g4b9c7b2c2h9g7b2b6h7e7d0e1b9c7i0i1h9g7b2b4h7e7h0i2h7e7i0i2b9c7b2a2b9c7a3a4h7e7c3c4c9e7e2i2b9c7i3i4b9c7e2f2b7e7e2e1b9c7c0a2b7e7b2b3h7e7a0a2b9c7b2b1b9c7e3e4h7e7e2d2h7e7g0i2b9c7a0a1b7b0b2b5h7e7e2g2h7e7e2c2h7e7e2h2h9g7e0e1h7e7b2b9a9b9',
            ask:['Nhìn Tốt giữa của Đen: có quân nào giữ nó không? Bạn đi nước nào?', 'Look at Black’s middle Soldier. Does anything protect it? What do you play?'],
            why:['Không quân Đen nào ăn lại được, nên bạn lời một Tốt.', 'No black piece can take back, so you win a Soldier.']},
          {reply:'b9c7', move:'e6e4',
            near:'e6e5', weak:'b2b6c7e6b2e2c7e6e6f6h7e7e6d6i8d8e6i6h7e7a0a1c7e6h0g2c7e6i0i1c7e6a0a2c7e6g3g4c7e6d0e1c7e6b2f2c7e6b0a2c7e6c3c4c7e6i0i2c7e6e3e4c7e6e6e8h7e7a3a4c7e6h0i2c7e6f0e1c7e6b2a2c7e6b0c2c7e6c0e2c7e6b2d2c7e6b2h2c7e6b2b4c7e6g0e2c7e6i3i4c7e6b2c2c7e6b2i2c7e6b2g2c7e6e6a6a9a6b2b5c7e6b2b1c7e6e6e7b7e7c0a2c7e6g0i2c7e6b2b3c7e6e0e1c7e6',
            ask:['Mã Đen vừa ra và dọa ăn Pháo. Lùi Pháo về phần sân của bạn, nhưng vẫn nhìn thẳng Tướng Đen.', 'A Horse threatens your Cannon. Bring the Cannon back across the river, still facing the General.'],
            why:['Quân Đen nào bước vào giữa Pháo và Tướng cũng thành ngòi, nên Đen không đi vào đó được.', 'A black piece between the Cannon and the General would become the screen, so Black cannot move there.']},
          {reply:'h9g7', move:'b2e2',
            near:'h0i2h0g2i0i2i0i1b0a2', weak:'b2a2b7a7b2f2i8f8e4e5i8f8b2h2b7a7c0a2b7a7b2d2i8d8b2c2i8d8b2i2b7a7i3i4b7a7a3a4i8f8b2b5c6c5g0i2i8f8b2b6g6g5b0c2i8d8b2b1i8f8a0a1b7b0c0e2i8d8b2b3i8d8b2b4i8d8e0e1i8f8g0e2i8d8e4a4b7a7e4i4i8f8a0a2b7b0e4g4g7e6e4c4c7e6e4f4g7e6e4d4g7e6e4h4c7e6e4b4b7b2e4e8i8e8e4e7b7e7e4e6c7e6',
            ask:['Đưa Pháo còn lại ra giúp. Đứng ở đâu thì hễ Pháo trước rời đi là Pháo sau chiếu Tướng?', 'Bring your other Cannon to help. Where does it give check as soon as the front one leaves?'],
            why:['Hai Pháo cùng đứng trên cột giữa. Pháo trước bước sang ngang là Pháo sau chiếu Tướng ngay.', 'Both Cannons are on the middle file. When the front one steps aside, the back one gives check.']}],
          keep:['Trước mỗi nước, nhìn Tốt giữa của đối thủ: có quân nào giữ nó không?', 'Before each move, look at your opponent’s middle Soldier: does anything protect it?']},
        {id:'cannon-same', title:['Đen cũng đưa Pháo vào giữa, cùng phía', 'Black answers with a Cannon from the same side'], name:['Thuận pháo', 'Same Direction Cannons'], before:'h2e2', about:MIDDLE, steps:[
          {reply:'h7e7', move:'h0g2',
            near:'g3g4b0c2i0i1c3c4b2d2', weak:'b2b3h9g7e2e1h9g7g0i2h9g7b2b1b9c7b2b6h9g7e3e4e7e4b2b5h9g7a0a2b7b0a0a1b7b0b2b9a9b9e2i2e7e3e2c2e7e3e2f2e7e3e2g2e7e3e2d2e7e3e2h2e7e3e0e1e7e3',
            ask:['Pháo Đen cũng nhắm Tốt giữa của bạn. Nước nào giữ Tốt đó và nhường đường cho Xe?', 'The black Cannon aims at your middle Soldier. Which move protects it and makes way for a Chariot?'], why:OUT},
          {reply:'h9g7', move:'i0h0',
            near:'g3g4b0c2c3c4i0i1b2d2', weak:'e2e1i9i8e2d2i9h9g0i2i9h9b2b3i9h9e2c2i9i8b2b6i9h9b2b5i9h9g2e1i9h9e0e1i9h9g2h0i9h9g2i1i9h9a0a2b7b0a0a1b7b0b2b9a9b9e2f2e7e3e2e6g7e6',
            ask:['Cột 2 trống từ đầu đến cuối bàn. Quân nào nên ra đó?', 'File 2 is open from one end of the board to the other. Which piece should go there?'],
            why:['Pháo và Mã của cả hai bên đều đã rời cột này, nên Xe tiến được tới tận cuối bàn.', 'The Cannons and the Horses of both sides have left this file, so the Chariot can go as far as the last rank.']},
          {reply:'i9i8', move:'b0c2',
            near:'g3g4c3c4b0a2f0e1b2c2h0h4b2d2h0h5h0h6b2b4d0e1c0a2a3a4', weak:'g0i2i8d8b2b1b7b2e2c2i8d8g2e1b9c7g2i1b9c7e0e1i8d8h0i0b9c7a0a2b7b0b2b9a9b9a0a1b7b0e2f2e7e3e2e6g7e6h0h9g7h9h0h7e7h7h0h8i8h8',
            ask:['Pháo Đen vẫn nhắm vào Tốt giữa của bạn. Đưa quân nào ra để Tốt đó có hai quân giữ?', 'The black Cannon still aims at your middle Soldier. Which piece gives it a second defender?'],
            why:['Hai Mã cùng giữ Tốt giữa. Pháo Đen có ăn Tốt thì bạn ăn lại được.', 'Both Horses protect the middle Soldier. If the black Cannon takes it, you can take back.']},
          {reply:'i8d8', move:'g3g4',
            near:'c3c4h0h6f0e1b2b4h0h5h0h4b2a2d0e1c0a2', weak:'g2e1b9c7g0i2b9c7e2d2b9c7c2b0b9c7g2i1c6c5b2b9a9b9h0i0d8d3e0e1d8d3c2e1d8d1a0b0b7b0e2e6g7e6h0h7e7h7h0h9g7h9h0h8d8h8',
            ask:['Mở đường cho con Mã bên phải nhảy lên. Bạn đi Tốt nào?', 'Make room for your right Horse to jump forward. Which Soldier do you move?'], why:LEG}],
          keep:['Đen đáp khác, nhưng việc của bạn vẫn vậy: Mã ra, Xe ra, Mã kia ra, mở đường cho Mã.', 'Black answers differently, but your jobs stay the same: Horse out, Chariot out, the other Horse out, room for a Horse.']},
        {id:'cannon-opposite', title:['Đen cũng đưa Pháo vào giữa, khác phía', 'Black answers with a Cannon from the other side'], name:['Nghịch pháo', 'Opposite Direction Cannons'], before:'h2e2', about:MIDDLE, steps:[
          {reply:'b7e7', move:'h0g2',
            near:'b0c2c3c4b0a2b2b6b2d2b2a2', weak:'b2b1b9c7c0a2b9c7g0i2b9c7e3e4e7e4e2i2e7e3e2f2e7e3e2d2e7e3e0e1e7e3e2g2e7e3e2c2e7e3b2b7h7b7e2h2e7e3',
            ask:['Pháo từ phía kia cũng nhắm Tốt giữa của bạn. Nước nào giữ Tốt và nhường đường cho Xe?', 'A Cannon from the other side aims at your middle Soldier. Which move protects it and makes way for a Chariot?'], why:OUT},
          {reply:'h9g7', move:'i0h0',
            near:'b0c2c3c4b0a2b2c2g3g4b2d2b2b6a0a1b2a2b2b4', weak:'e2d2i9h9g0i2b9c7g2e1i9h9e3e4i9h9g2i1b9c7e0e1b9c7g2h0g6g5e2f2e7e3e2e6g7e6',
            ask:['Mã đã nhường chỗ. Quân nào ra cột 2 thì có đường tiến?', 'The Horse has made room. Which piece gets a way forward on file 2?'], why:AHEAD},
          {reply:'i9h9', move:'b0c2',
            near:'b0a2g3g4h0h6c3c4a0a1b2c2b2d2b2b6h0h4h0h5b2a2a3a4f0e1b2b4b2b7', weak:'e2d2h7h3g2e1h7h3e3e4h7h3g2i1b9c7e0e1h7h3h0i0g6g5e2f2e7e3e2e6g7e6h0h7h9h7',
            ask:['Nước nào để Tốt giữa của bạn có hai quân cùng giữ?', 'Which move gives your middle Soldier a second defender?'],
            why:['Hai Mã đều đã ra và cùng giữ Tốt giữa.', 'Both Horses are out and protect the middle Soldier together.']},
          {reply:'b9c7', move:'c3c4',
            near:'h0h6g3g4h0h5a0b0b2a2h0h4b2b4b2b6b2b8a0a1', weak:'g2e1h7h3e3e4h7h3c2e1a9b9g2i1a9b9e0e1h7h3c2b0h7h3h0i0g6g5b2b7e7b7b2b9a9b9h0h7h9h7e2e6c7e6',
            ask:['Con Mã bên trái đang bị Tốt cản chân. Nước nào mở đường cho nó?', 'A Soldier blocks the leg of your left Horse. Which move makes room for it?'], why:LEG}],
          keep:['Pháo Đen vào giữa từ phía nào, bạn cũng làm bốn việc: giữ Tốt giữa, ra Xe, ra Mã kia, mở đường cho Mã.', 'Whichever side the black Cannon comes from, you do the same four jobs: protect the middle Soldier, Chariot out, the other Horse out, room for a Horse.']}]},
    {side:'b', title:['Bạn cầm Đen: đỡ bằng Bình phong mã', 'You are Black: the Screen Horse Defense'],
      intro:['Đỏ đánh Pháo đầu, bạn đưa Mã ra giữ Tốt giữa. Sau đó tùy Đỏ đi:', 'Red plays the Central Cannon and you bring out a Horse to protect the middle Soldier. After that it depends on what Red does:'],
      branches:[
        {id:'screen-main', lesson:'opening-screen-horses', title:['Đỏ lần lượt đưa quân ra', 'Red brings out the pieces one by one'], steps:[
          {reply:'h2e2', move:'h9g7',
            near:'b9c7h7e7b7e7c9e7d9e8g9e7', weak:'c6c5e2e6g6g5e2e6h7h5e2e6b7b5e2e6a9a8e2e6b7a7e2e6i9i8e2e6h9i7e2e6i9i7e2e6b9a7e2e6a9a7e2e6h7i7e2e6b7b0e2e6b7d7e2e6h7f7e2e6i6i5e2e6a6a5e2e6h7h3e2e6b7b4e2e6b7b3e2e6b7f7e2e6h7c7e2e6h7d7e2e6c9a7e2e6h7h4e2e6b7g7e2e6h7g7e2e6g9i7e2e6b7c7e2e6h7h8e2e6h7h1e2e6b7b8e2e6e9e8e2e6h7h2b2h2e6e5e2e5',
            ask:['Pháo Đỏ dọa ăn Tốt giữa của bạn. Đưa quân nào ra giữ?', 'The red Cannon threatens your middle Soldier. Which piece do you bring out to protect it?'],
            why:['Pháo Đỏ ăn Tốt thì Mã ăn lại Pháo, và Đỏ mất nhiều hơn.', 'If the red Cannon takes the Soldier, the Horse takes the Cannon, and Red loses more.'],
            other:{b9c7:['Mã bên kia cũng giữ được. Ở nhánh này bạn đưa Mã bên trái ra trước.', 'The other Horse protects it too. In this branch you bring out your left Horse first.']}},
          {reply:'h0g2', move:'i9h9',
            near:'c6c5g6g5b9c7b7e7c9e7h7h5d9e8b7d7f9e8g9e7h7h3', weak:'b7b3i0h0c9a7b2d2g9i7c3c4g7e8e2e6b7b4i0h0e9e8i0h0a9a7b2b9a9a8b2b9b7b0a0b0b7f7e2e6h7h2e2h2h7h0i0h0g7h9e2e6e6e5e2e5',
            ask:['Mã bên trái đã nhường chỗ. Quân nào nên ra khỏi góc và sang cột 8?', 'Your left Horse has made room. Which piece should leave the corner and go to file 8?'],
            why:['Xe ra khỏi góc sớm. Nó đứng sau Pháo, nên Pháo có thêm một quân giữ.', 'The Chariot leaves its corner early. It stands behind the Cannon, so the Cannon has one more defender.']},
          {reply:'i0h0', move:'b9c7',
            near:'g6g5c6c5b7e7c9e7h7h3h7h5', weak:'b7c7g3g4h7h4g3g4c9a7b2d2b7b8h0h6g9i7h0h6b7b3h0h4b7b4c3c4e9e8c3c4h9i9c3c4a9a8b2b9a9a7b2b9b7b0a0b0g7e8e2e6b7f7e2e6h7i7h0h9h7h2h0h2e6e5e2e5',
            ask:['Tốt giữa của bạn mới có một quân giữ. Nước nào thêm một quân nữa?', 'Only one piece protects your middle Soldier. Which move adds a second one?'],
            why:['Hai Mã đứng hai bên như tấm bình phong, nên cách này tên là Bình phong mã.', 'The Horses stand on both sides like a folding screen. That is why this is called the Screen Horse Defense.']},
          {reply:'c3c4', move:'g6g5',
            near:'b7a7', weak:'h7h6g3g4i6i5g3g4a6a5g3g4b7b0a0b0h9h8g3g4c9a7g3g4h7h1g3g4a9a7g3g4c7e8b0c2f9e8g3g4b7b9b0c2b7b6g3g4h7h8g3g4g9i7h0h6b7b4b0c2g7e8b0c2c6c5c4c5e9e8g3g4c7b9g3g4e6e5e2e5h7h2h0h2h9i9h0h7a9b9b2b9',
            ask:['Mở đường cho một con Mã của bạn. Tốt nào tiến lên mà không bị ăn ngay?', 'Make room for one of your Horses. Which Soldier can advance without being taken at once?'],
            why:['Tốt bên phải tiến thì bị Tốt Đỏ ăn, nên bạn đi Tốt bên trái. Con Mã phía sau có thêm hai chỗ để đi.', 'A red Soldier would take your right Soldier, so you move the left one. The Horse behind it gains two points to go to.']},
          {reply:'h0h6', move:'h7i7',
            near:'c9e7g7f5b7b6a9a8d9e8', weak:'g9i7b0c2b7b5h6g6b7b0a0b0b7b8h6g6c7e8b2b6b7b4b0c2b7b9h6g6g5g4g3g4c7b9b0c2g7e8b0c2e9e8b0c2c6c5c4c5g7h5h6h5h9i9h6h7e6e5e2e5a9b9b2b9',
            ask:['Xe Đỏ đã sang sông. Nước nào để Xe của bạn nhìn thẳng Xe Đỏ và mời đổi?', 'The red Chariot has crossed the river. Which move lets your Chariot face it and offers an exchange?'],
            why:['Pháo tránh ra biên. Nếu Đỏ ăn Xe của bạn thì Mã ăn lại.', 'The Cannon steps to the edge. If Red takes your Chariot, the Horse takes back.']}],
          keep:['Giữ Tốt giữa, ra Xe, đưa Mã kia ra, mở đường cho Mã, rồi mời đổi Xe.', 'Protect the middle Soldier, Chariot out, the other Horse out, room for a Horse, then offer to exchange Chariots.']},
        {id:'screen-early', title:['Đỏ ăn Tốt giữa ngay', 'Red takes the middle Soldier at once'], before:'h2e2h9g7', about:['Bạn đã đưa Mã bên trái ra giữ Tốt giữa.', 'You have brought out your left Horse to protect the middle Soldier.'], steps:[
          {reply:'e2e6', move:'g7e6',
            near:'', weak:'g6g5e6e4i9h9e6e5h7h5e6e4h7i7e6e4a9a8e6e4b9a7e6e4b9c7e6e4i9i8e6e4h7h4e6e4c6c5e6e4a6a5e6e4b7b3e6e4b7b4e6e5b7b5e6e4a9a7e6e4b7d7e6e4b7c7e6e4c9a7e6e4i6i5e6e4h7h3e6e4i9i7e6e4h7h8e6e5b7a7e6e5b7b0e6e4h7h2e6e5b7b8e6e5h7h1e6e5b7f7b2e2h7h9e6e4g9i7e6e5e9e8e6e4h7h6e6e4b7b6e6e4g7h9b2e2',
            ask:['Pháo Đỏ vừa ăn Tốt giữa của bạn. Ăn lại bằng quân nào?', 'The red Cannon has just taken your middle Soldier. Which piece takes it back?'],
            why:['Đỏ mất một Pháo, bạn mất một Tốt. Bạn đang lời.', 'Red loses a Cannon, you lose a Soldier. You are ahead.']},
          {reply:'b2e2', move:'b9c7',
            near:'', weak:'h7h6h0g2b7b5e2e6h7h5e2e6b7e7e2e6f9e8e2e6h7e7e2e6d9e8e2e6g9e7e2e6c9e7e2e6c6c5e2e6h7h3e2e6i9h9e2e6b7b4e2e6h7h4e2e6g6g5e2e6c9a7e2e6b7b3e2e6a9a8e2e6i9i7e2e6a6a5e2e6h7h1e2e6i9i8e2e6h7i7e2e6b9a7e2e6h7h8e2e6i6i5e2e6a9a7e2e6h7f7e2e6h7g7e2e6b7a7e2e6b7g7e2e6b7f7e2e6g9i7e2e6b7b2e2e6h7c7e2e6b7b8e2e6h7h9e2e6b7b1e2e6h7h2e2e6h7d7e2e6e9e8e2e6b7c7e2e6b7d7e2e6',
            ask:['Pháo còn lại của Đỏ dọa ăn Mã ở giữa. Đưa quân nào ra giữ Mã?', 'Red’s other Cannon threatens your Horse in the middle. Which piece do you bring out to protect it?'],
            why:['Pháo Đỏ ăn Mã này thì Mã kia ăn lại.', 'If the red Cannon takes this Horse, the other Horse takes back.']},
          {reply:'h0g2', move:'h7e7',
            near:'i9i8a9b9b7a7a9a8c6c5b7b3d9e8i9i7a9a7g6g5i6i5', weak:'g9e7i0h0e9e8b0c2i9h9i0h0h7h5e3e4h7h9e3e4h7h6e3e4h7h3e3e4h7h1i0h0h7h4i0h0h7h2e2h2h7h0i0h0h7d7e2e6c7e8e2e6c7b9e2e6',
            ask:['Mã ở giữa có thể làm ngòi cho Pháo của bạn. Đưa Pháo nào ra để nhắm vào Tốt giữa của Đỏ?', 'Your Horse in the middle can be the screen for a Cannon. Which Cannon can aim at Red’s middle Soldier?'],
            why:['Pháo đứng sau Mã, lấy Mã làm ngòi và nhắm vào Tốt giữa của Đỏ.', 'The Cannon stands behind the Horse, uses it as the screen and aims at Red’s middle Soldier.']}],
          keep:['Đỏ đổi Pháo lấy Tốt là bạn lời. Ăn lại xong thì giữ chắc quân vừa ăn.', 'A Cannon for a Soldier is good for you. After you take back, protect the piece that took.']},
        {id:'screen-soldier', title:['Đỏ chặn Tốt bên trái của bạn', 'Red stops your left Soldier'], before:'h2e2h9g7h0g2i9h9i0h0b9c7',
          about:['Hai Mã của bạn đã ra.', 'Both your Horses are out.'], steps:[
          {reply:'g3g4', move:'c6c5',
            near:'b7a7', weak:'i6i5c3c4g9i7h0h6a9a7c3c4h7h6b2c2c7e8b0c2f9e8c3c4c9a7c3c4h9h8c3c4a6a5c3c4b7b6c3c4h7h8c3c4b7b9c3c4g7e8c3c4b7b0a0b0g6g5g4g5c7b9c3c4e9e8c3c4h7h4h0h4h7h2h0h2h9i9h0h7a9b9b2b9e6e5e2e5',
            ask:['Tốt bên trái của bạn tiến lên sẽ bị ăn. Vậy bạn mở đường cho con Mã nào?', 'Your left Soldier would be taken if it advanced. So which Horse do you make room for?'],
            why:['Đỏ chặn một bên thì bạn mở bên kia. Mã bên phải có thêm hai chỗ để đi.', 'Red stops one side, so you open the other. Your right Horse gains two points to go to.']},
          {reply:'b0c2', move:'c9e7',
            near:'h7h3a9a8g9e7c7d5f9e8', weak:'b7b9e3e4c7b5b2b7c9a7h0h6g9i7h0h6h9h8e3e4b7b4a0a1c7e8b2b6e9e8b2b6c7b9b2a2g7e8b2b6g6g5g4g5e6e5e3e4c5c4c3c4h7h2h0h2h7h4h0h4h9i9h0h7a9b9b2b9',
            ask:['Tốt bạn vừa tiến đang đứng sát sông và chưa có quân nào giữ. Nước nào giữ nó?', 'The Soldier you just advanced stands at the river with nothing to protect it. Which move protects it?'],
            why:['Tượng giữ Tốt ở sát sông và đứng che trước Tướng.', 'The Elephant protects the Soldier at the river and stands in front of the General.'],
            other:{g9e7:['Tượng bên kia cũng giữ được Tốt. Ở nhánh này bạn dùng Tượng bên phải.', 'The other Elephant protects it too. In this branch you use the right one.']}},
          {reply:'a0a1', move:'d9e8',
            near:'h7h3', weak:'e6e5b2a2a9a7e3e4b7b9h0h6e7c9e3e4g9i7h0h6c7e8e3e4e9e8e3e4b7b4c3c4c7b9e3e4e7g5g4g5c5c4c3c4h9h8a1h1g7e8a1h1h7h1a1h1h7h2h0h2h7h4h0h4h9i9h0h7c7b5b2b7a9b9b2b9',
            ask:['Đưa một Sĩ lên che Tướng. Chọn Sĩ nào để Xe ở góc phải cũng có thêm đường?', 'Move an Advisor up. Which one also gives the Chariot in the right corner more room?'],
            why:['Tượng và Sĩ cùng che trước Tướng, còn Xe ở góc sang được tới cột 4.', 'The Elephant and the Advisor shield the General, and the corner Chariot can now reach file 4.']}],
          keep:['Một bên bị chặn thì mở bên kia. Sau đó đưa Tượng và Sĩ lên che Tướng.', 'When one side is stopped, open the other. Then bring an Elephant and an Advisor in front of the General.']},
        {id:'screen-trade', title:['Đỏ đồng ý đổi Xe', 'Red agrees to exchange Chariots'], before:'h2e2h9g7h0g2i9h9i0h0b9c7c3c4g6g5h0h6h7i7',
          about:['Bạn vừa mời đổi Xe.', 'You have just offered to exchange Chariots.'], steps:[
          {reply:'h6h9', move:'g7h9',
            near:'', weak:'g5g4h9h3c6c5h9h4b7b3h9h7c9e7h9h4a9a8h9h4g7f5b0c2c9a7h9h4a9a7h9h4i7i8h9h8c7e8h9h4b7a7h9h4b7b0h9h7d9e8h9g9i6i5h9h4a6a5h9h4b7b8h9h7i7i3h9h8b7b4h9h7b7b6h9h7b7b9h9h7g9e7h9h7b7b5h9h7c7b9h9g9e9e8h9h4f9e8h9g9g7e8b0c2e6e5h9g9g7i8h9h8i7i9h9i9g7h5h9h5i7h7h9h7a9b9b2b9',
            ask:['Đỏ vừa ăn Xe của bạn. Ăn lại bằng quân nào?', 'Red has just taken your Chariot. Which piece takes back?'],
            why:['Mỗi bên mất một Xe. Bên phần sân của bạn không còn quân Đỏ nào.', 'Each side has lost a Chariot. No red piece is left on your side of the river.']},
          {reply:'b0c2', move:'h9g7',
            near:'d9e8c9e7a9a8b7b8b7a7b7b3i6i5', weak:'i7e7c2d4g5g4g3g4i7i9e3e4e9e8e3e4i7d7e2e6c6c5c4c5c7e8e2e6e6e5e2e5c7b9e2e6b7b4c2b4i7i3g2i3a9b9b2b9',
            ask:['Mã vừa ăn xong đang đứng ở hàng cuối. Đưa nó trở lại giữ Tốt giữa.', 'The Horse that took back is on the last rank now. Bring it back to protect the middle Soldier.'],
            why:['Hai Mã lại đứng hai bên, cùng giữ Tốt giữa.', 'The Horses stand on both sides again and protect the middle Soldier together.']},
          {reply:'c2d4', move:'c9e7',
            near:'a9a8d9e8i6i5b7a7b7b8b7b4a6a5g9e7f9e8', weak:'g7h5d4e6i7i9b2c2c7b9d4e6b7b3c4c5c7e8d4e6g7e8d4e6g7i8d4e6g7h9d4e6c6c5c4c5i7i3g2i3g7f5d4f5e6e5e2e5a9b9b2b9',
            ask:['Đưa một Tượng lên che Tướng. Tượng nào đi thì Xe còn lại có thêm đường?', 'Move an Elephant up in front of the General. Which one gives your remaining Chariot more room?'],
            why:['Tượng che trước Tướng và giữ luôn Tốt bên trái ở sát sông.', 'The Elephant stands in front of the General and also protects your left Soldier at the river.']}],
          keep:['Đổi Xe xong thì chưa vội đánh: đưa Mã về giữ Tốt giữa, rồi Tượng lên che Tướng.', 'After the exchange, do not rush: bring the Horse back to protect the middle Soldier, then an Elephant in front of the General.']}]}
  ];
});
