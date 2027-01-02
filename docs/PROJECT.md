# Cờ Chill — tài liệu dự án

Tài liệu duy nhất về trạng thái hiện hành: kiến trúc, quyết định sản phẩm, luật
và ký phổ, giới hạn, dữ liệu, nguồn và quy trình đóng góp. Cách chạy và giới
thiệu chung ở [README](../README.md); vận hành máy chủ ở
[deploy/DEPLOY_GCP_VI.md](../deploy/DEPLOY_GCP_VI.md); thuật ngữ dịch ở
[I18N_GLOSSARY.md](I18N_GLOSSARY.md); định dạng nhập thế cờ ở
[POSITION_IMPORT.md](POSITION_IMPORT.md); thiết kế bot nhiều cấp ở
[BOT_LEVELS.md](BOT_LEVELS.md); bốn vấn đề kỹ thuật, viết bằng tiếng Anh, ở
[ENGINEERING.md](ENGINEERING.md). Tài liệu lịch sử nằm trong
[`old/`](../old/README.md) và không mô tả trạng thái hiện tại.

Website Production được chủ dự án xác nhận đang chạy tại cochill.vn. Source và
tài liệu trong repo không phải bằng chứng trực tiếp về VM, khả năng chịu tải
hay mức sẵn sàng vận hành.

## 1. Kiến trúc và ranh giới code

- Entry point: `python co_chill_server.py serve --port 8769`. Backend dùng
  Python standard library, WSGI và SQLite; Gunicorn chỉ là tùy chọn khi deploy
  Linux. Frontend trong `web/` không có bước build; script nạp theo đúng thứ tự
  trong `web/index.html`. Không mở `index.html` bằng `file://` khi thử tài
  khoản, đồng bộ hoặc PvP.
- Luật: `app/rules.py` và `web/xiangqi.js`, có kiểm tra đối chiếu bằng
  `tools/check_browser_rules.py`. Ở Python, `Position.allows()` trả lời cho một nước mà không liệt kê mọi nước của thế cờ
  (31/12/2026); `play()` dùng nó, và test so nó với `legal_moves()` ở mọi cặp điểm. Lặp thế: `app/repetition.py` cho phòng
  trực tuyến, `repetitionStatus` trong `web/game-tools.js` cho ván trên thiết bị (§3, mục 6–10).
- Bằng chứng phân tích: `app/pikafish.py` và `web/engine-client.js`. Kiểm tra
  mọi PV hợp lệ, góc nhìn điểm, mate/cp và bound; không để LLM tự chế nước hay
  điểm. Ván của khách được xem lại ngay trên thiết bị bằng `web/local-review.js`
  (28/12/2026, viết lại phần tìm 29/12/2026): nhìn trước ba nửa nước (bạn, đối thủ, bạn),
  kể cả nước yên lặng, rồi theo tiếp các nước ăn quân. Thấy có nước tốt hơn rõ thì nhìn
  sâu thêm một nửa nước để kiểm lại rồi mới báo. Trang chỉ báo lỗi mà lời giải chỉ ra
  được trên bàn cờ (`shows()` trong `web/lesson-steps.js`): mất quân, bỏ lỡ một quân, bỏ
  lỡ hoặc để bị chiếu hết. Không phải Pikafish và không kết luận nước tốt nhất (số đo ở §4).
- Học: phiên bài cơ bản ở `learning.js` + `experience.js`; bài nhiều lượt ở
  `line-practice.js`; `curriculum.js` chứa nội dung và cây đáp án.
  `web/fixtures.js` sinh bằng `python tools/export_preview_fixtures.py`, không
  sửa tay. Thế cờ mới đi qua `tools/import_positions.py` (chỉ kiểm luật, sinh
  bản nháp `line-v1` ngoài `web/`; xem POSITION_IMPORT.md). 70 bài của chủ dự
  án nằm trong `web/curriculum-pack.js` và 8 file `web/curriculum-text-<chương>.js`,
  sinh bằng `python tools/import_curriculum_xlsx.py --write` từ file Excel trong
  `var/import/` và bản dịch `tools/curriculum_pack_en.json`, không sửa tay.
  `curriculum-pack.js` tải cùng trang, giữ mọi cây nước đi và chữ ngắn (tiêu đề,
  mục tiêu, nhãn, nguồn) kèm tiếng Anh, nên nháp và lượt đã lưu luôn phát lại được;
  nhận định, ý tưởng, lý do từng nước và lưu ý (kèm tiếng Anh) nằm trong file của
  chương, `curriculum.js` chỉ tải khi mở một bài của chương đó (`loadTexts`; tên
  file có `?v=` theo nội dung, pack ghi sẵn). `curriculum.js` nối các bài này sau
  bài cũ, `content-en.js` dựng mục tiếng Anh từ đó (bản tiếng Anh của một chương
  thêm vào giao diện khi chương tải xong). Lô bài do Claude soạn (`tools/curriculum_claude/*.json`, tìm thế cờ
  bằng `tools/mine_exercises.py`) được cùng công cụ nhập đọc chung với file Excel;
  bài có `releaseOn` chỉ hiện trong chương và gợi ý từ ngày đó (giờ Việt Nam),
  `findExercise` vẫn tìm thấy để không mất nháp đồng bộ. Frontend vẫn đọc được đáp
  án và bài chưa mở; reflection gate và ngày mở là thiết kế học, không phải cơ chế
  chống xem source.
- Persistence: luôn đi qua `save()` và cloud client; không tạo key localStorage
  chung cho mọi tài khoản. Xem bài không phải là hoàn thành hay đạt trình độ.
  Nhập tiến độ (`progress-import.js`) chỉ trả state mới qua cùng bộ sanitize
  với đồng bộ; Cài đặt hiện xem trước rồi mới `save()`.
- Một tài khoản trên nhiều máy (`cloud-client.js`, `v5-ui.js`): bản giống bản đã lưu
  không bị coi là thay đổi. Nháp chưa gửi giữ số phiên bản gốc của nó (khóa
  `co-chill-account-<mã>-sync`); nếu máy chủ đã có bản khác thì phải hỏi người dùng, và
  đóng trang không phải là chọn. Người dùng chọn gộp (`CCImport.mergeCopies`: hợp theo mã
  từng ván và từng lượt làm, lịch ôn tính lại theo thời gian; ghi bằng đúng phiên bản vừa
  đọc nên không đè lên máy thứ ba), dùng bản máy chủ, hoặc giữ bản của máy này. Ẩn trang,
  hoặc có thay đổi lúc trang đang ẩn, thì gửi ngay; mở lại trang thì kiểm tra phiên ngay. Hai tab cùng tài khoản dùng chung phiên bản; tab kia đăng xuất thì tab này ngừng
  lưu. Hết phiên thì máy trở về đúng tiến độ khách của nó. `tools/test_two_devices.cjs`
  chạy các tình huống này với máy chủ thật; sửa phần đồng bộ thì phải chạy nó.
- Trang mở từ trước khi deploy: bài mà trang chưa biết (hoặc chỉ biết phiên bản cũ hơn)
  thì không kiểm được, nên `sanitize` cất lượt làm, nháp và bài hướng dẫn đã xem đó vào
  `state.carried`, không hiện, không tính và không bỏ; trang biết bài kiểm lại như mọi
  lượt khác. Chỗ nào cần toàn bộ dữ liệu (gộp, chuyển dữ liệu khách) thì dùng
  `CC.withCarried`. `v5-ui.js` (`checkPage`) so danh sách file `?v=` của trang với
  `index.html` máy chủ đang phát, khi người dùng quay lại và mỗi 10 phút. Khác thì tải sẵn
  file mới, rồi tự tải lại trang lúc người dùng quay lại, tối đa một lần cho mỗi lần
  deploy trên mỗi tab; đang chơi, đang phân tích, đang nhập file hay đang gõ thì chỉ hiện nút.
- Lớp UI bổ sung theo thứ tự: `board-motion.js` (quân trượt, máy đợi trước khi đi, đưa
  kết quả ván vào màn hình), `v5-ui.js` (tài khoản/quản trị), `online-play.js` (PvP),
  `v6-learning-ui.js`,
  `beginner-ui.js` (làm quen quân cờ, luật và hướng dẫn bằng hình, việc tiếp theo),
  `next-practice.js` (bài hôm nay, lỗi hay lặp lại, mục tiêu và báo cáo tuần, trang Tìm bài, bài cùng loại với một lỗi và nhãn từng bài; chỉ đọc dữ liệu đã lưu, không lưu gì thêm),
  `v6-ui.js` (trình bày), `public-profile.js` (hồ sơ công khai, nạp sau để thêm vào
  trang đã dựng), `player-safety.js` (báo cáo và chặn người chơi), `keyboard.js` (bàn phím và trình đọc màn hình, nạp cuối
  để bọc ngoài mọi lớp). Khi đổi render, giữ các
  lớp bảo vệ; phần học phải tôn trọng `activeGame` và guard `CCOnline`.
- Hình và lời kể (28/12/2026): `piece-guide.js` vẽ quân cờ chữ Hán và các bàn cờ minh họa,
  `lesson-steps.js` biến lời giải thành từng bước trên bàn cờ. Cả hai lấy mọi ô đi được
  và mọi thế cờ từ `XQ.Position`; câu kể chỉ nói điều thấy trên bàn (quân nào đi, ăn quân
  nào, có chiếu không). Test: `tools/test_beginner.cjs`, `tools/test_board_steps.cjs`,
  `tools/test_local_review.cjs`.
- Bài hôm nay và lỗi hay lặp lại (29/12/2026, `next-practice.js`): bài được bốc từ ngày (giờ
  Việt Nam) và mã bài nên giữ nguyên cả ngày; bài đã xong từ hôm trước thì để lịch ôn lo.
  Lỗi hay lặp lại đếm số ván có lỗi trong tối đa 10 ván gần nhất đã xem lại, không tính ván
  hai người một máy. Tên lỗi lấy từ `theme()` trong `lesson-steps.js`, cùng chỗ với lời giải.
  Đây là số đếm từ lỗi máy tìm được, không phải điểm trình độ; máy trên thiết bị và Pikafish
  thấy số lỗi khác nhau nên trang nhắc không so hai loại ván. Test: `tools/test_next_practice.cjs`.
- Lỗi có bớt đi không (31/12/2026, `change()` trong `next-practice.js`, trang Tiến độ): so nhóm ván đầu tiên với nhóm ván gần nhất đã
  xem lại, mỗi bên 3–5 ván, không ván nào nằm ở cả hai bên, chỉ lấy ván do cùng loại máy với ván mới nhất xem lại (cần ít nhất 6 ván
  như vậy). Lệch từ 2 ván trở lên mới ghi "ít gặp hơn" hay "gặp nhiều hơn". Mức 3, 5 và 2 ván là quy tắc tự đặt; kết quả không chứng
  minh việc luyện có tác dụng, và trang nói rõ điều đó. Không lưu thêm gì.
- Mũi tên trong câu trả lời (30/12/2026, `answer-arrows.js`): hai lần bấm vẽ một mũi tên và ghi một
  câu ngắn vào câu trả lời đang mở, ví dụ "Xe Đen ăn Mã (X1.5)". Chỉ câu chữ được lưu, mũi tên được
  đọc lại từ câu đó, nên dạng dữ liệu không đổi. Bộ luật quyết định quân tới được đâu; trang không
  nói mũi tên đúng hay sai. `CC.notateReach` chỉ đặt tên cho điểm quân nhắm tới, kể cả Tướng.
- Các phương án của máy (30/12/2026, `engine-lines.js`): tối đa ba nước, kèm điểm và độ sâu, chỉ ở bước
  lời giải của bài một nước và ở ván đã kết thúc, đã xem lại. Trong ván, `gameLines()` ở `app.js` khóa
  các thế từ 4 nửa nước trước tới 1 nửa nước sau một nước chưa luyện. Ván mẫu có mục
  này ở chỗ dừng đã trả lời. Đăng nhập thì hỏi Pikafish: `purpose` là `practice`, `review`, hoặc `lesson`
  ở ván mẫu (không cần bài đang mở vì câu trả lời chỉ nằm trong tab; đang có ván thì vẫn bị từ chối). Chế
  độ khách dùng `lines()` trong `local-review.js`; bên này không thay cho bên kia. Kết quả không được lưu,
  tải lại trang là mất. Mốc 50/200/500 điểm để đổi chữ là do trang tự đặt, chưa kiểm chứng. Test cho cả hai: `tools/test_arrows_lines.cjs`.
- Ván mẫu mỗi tuần (30/12/2026, `model-games.js`, `model-games-data.js`, trang `#model`): sáu ván Pikafish
  tự đấu trên máy của chủ dự án, mỗi bên một cấp bot; Claude (AI) chọn chỗ dừng và viết lời giảng, chưa
  có người chơi giỏi duyệt. Ván của tuần tính từ số tuần (thứ Hai, giờ Việt Nam) nên không có ngày mở, hết
  sáu ván thì quay lại ván đầu. Nước trong ván và lời giảng chỉ hiện sau khi người học chọn một nước hoặc
  bấm xin xem. `near` là các nước Pikafish (800 nghìn nút) chấm kém nước tốt nhất tối đa 50 điểm; mốc này
  do trang tự đặt. Nước khác thì trang không chấm, chỉ mời so bằng `engine-lines.js`. Từ 31/12/2026 nội dung ván chỉ
  tải khi mở trang `#model`; tên ván và số chỗ dừng ghi thêm trong `LIST` ở `model-games.js`, test so hai nơi. Không lưu gì: tải
  lại trang là mất chỗ đang xem. Trang bị khóa khi đang có ván. Test phát lại từng câu giảng nói về
  bàn cờ bằng bộ luật: `tools/test_model_games.cjs`.
- Cây khai cuộc (30/12/2026, `opening-tree.js`, `opening-tree-data.js`, trang `#tree`): hai cây nhỏ, bốn nhánh
  cầm Đỏ (Pháo đầu) và bốn nhánh cầm Đen (Bình phong mã), 30 câu hỏi. Claude (AI) chọn nhánh và viết lời
  giảng, chưa có người chơi giỏi duyệt. Pikafish (500 nghìn nút mỗi nước, trên máy của chủ dự án) đã chấm
  mọi nước hợp lệ ở mỗi câu hỏi, 1126 nước; kết quả nằm sẵn trong file dữ liệu, trang không gọi máy.
  `near`: kém nước cao điểm nhất tối đa 40 điểm, không tính là lỗi. `weak`: kém từ 100 điểm, có kèm nước
  đáp. Nước còn lại thì trang nói "đi được, nhưng Pikafish chấm thấp hơn". Hai mốc này do trang tự đặt.
  Trang này không có mục "Các phương án của máy": điểm đã nằm sẵn, còn máy trên thiết bị thì hay nói
  ngược lại (ở 30 câu hỏi này, 21 trong 90 dòng của nó là nước Pikafish chấm kém rõ).
  Đi xong một nhánh thì `finishBranch()` ở `learning.js` ghi một bản ghi như bài tập, mã `opening:<nhánh>`.
  Khác bài tập ở một chỗ: đi đúng lại trước ngày hẹn thì ngày hẹn và chuỗi giữ nguyên; luật này nằm
  trong `sanitizeRecord()` nên mọi máy tính ra cùng một ngày. Nhánh đang đi dở chỉ ở trong tab: tải lại
  trang là mất, nên trang không tự tải bản mới lúc đó (`occupied()` ở `v5-ui.js`). Trang bị khóa khi
  đang có ván. Test kiểm từng câu giảng nói về bàn cờ bằng bộ luật: `tools/test_opening_tree.cjs`.
- Nhắc nghỉ và lịch ôn (31/12/2026, `reminders.js`): thời gian dùng liền đếm trong từng tab bằng khóa
  `co-chill-stretch` của sessionStorage, không vào tiến độ và không gửi đi; 10 phút không bấm gì thì coi như đã nghỉ.
  Mặc định nhắc sau 45 phút (`breakAfter` trong sở thích: 30, 45, 60 hoặc tắt); mốc này do trang tự đặt. Lời nhắc không
  hiện khi đang có ván, đang mở bài, ván mẫu, cây khai cuộc, trang xếp quân, hay thế cờ và ván được chia sẻ. Lịch ôn là file
  iCalendar tạo ngay trên thiết bị, đọc số bài từ `weekCalendar()` nên không có quy tắc lịch riêng: mỗi ngày có bài đến
  hạn là một lịch nhắc lúc 19:00 giờ Việt Nam. Test: `tools/test_reminders.cjs`.
- Link thế cờ (31/12/2026, `positionCode()` và `positionFrom()` ở `game-tools.js`, trang `#position/<mã>`): mã là FEN
  thay dấu `/` và dấu cách bằng `-`. Bộ luật kiểm tra lại thế cờ khi mở; mã sai thì trang nói link bị thiếu hoặc sai.
  Link không có tên người gửi. Từ bản 2026.12.11 link gửi đi là `/?the=<mã>` để ứng dụng nhắn tin có thẻ xem trước, nên
  máy chủ nhận được mã thế cờ khi có người mở link; ứng dụng không lưu nó. `app.js` đổi địa chỉ đó thành trang
  `#position/<mã>`, link cũ dạng này vẫn mở được. Trang không chấm điểm thế cờ và bị khóa khi đang có ván với máy hoặc
  hai người một máy.
- Hình trong thẻ xem trước (31/12/2026, `app/board_card.py`): `/van/<mã>.png` là bàn cờ lúc hết ván, bên của chủ link ở
  dưới, nước cuối được đánh dấu; `/the/<mã>.png` là thế cờ trong link, Đỏ ở dưới. PNG 1200 × 630, không có tên và không có
  chữ nào về ván. Máy chủ chỉ dùng thư viện chuẩn của Python: nó ghép 14 quân đã vẽ sẵn trong `app/board_card.png` lên bàn
  trống. Đo trên máy phát triển ngày 31/12/2026: khoảng 0,07 giây và 170 KB một hình; chưa đo trên VM. Hình không được lưu
  thành file (chỉ giữ 32 hình gần nhất trong bộ nhớ), mỗi địa chỉ mạng xin được 60 hình một phút. Link sai hoặc đã tắt trả
  404, nhưng ứng dụng nhắn tin có thể vẫn giữ thẻ đã tải trước đó. Chưa thử bằng tin nhắn thật trên Zalo, Messenger.
  Đổi hình quân, màu bàn hay logo thì phải vẽ lại (§8). Test: `tests/test_shared_games.py`.
- Chia sẻ ván đã xong (31/12/2026, `app/shared_games.py`, `web/share-game.js`): bảng `shared_games` giữ mã link (64 bit ngẫu nhiên),
  chủ link và mã ván. Ván online được đọc lại từ biên bản của máy chủ mỗi lần có người mở, và chỉ hai người đã chơi mới tạo được
  link. Ván với máy, ván hai người một máy và biên bản nhập vào chỉ có ở phía người dùng, nên trang gửi lên một bản chép: nước đi,
  kết quả, bên cầm, cấp máy, không có chữ tự do nào. Bộ luật đi lại mọi nước trước khi nhận; chiếu hết trên bàn thắng lời khai.
  Tên do `shown()` trong `co_chill_server.py` quyết định, cùng một chỗ với đối thủ ở hồ sơ công khai. Link tắt khi chủ link tắt,
  xóa tài khoản, hoặc khi một lần lưu tiến độ không còn ván đó mà bản trước vẫn còn (`follow()`); ván chưa kịp đồng bộ thì không
  bị coi là đã xóa. Địa chỉ gửi đi là `/?van=<mã>` chứ không phải `#van/<mã>`, vì ứng dụng nhắn tin chỉ gửi phần trước dấu `#`
  lên máy chủ khi xin thẻ xem trước: máy chủ trả `index.html` với thẻ riêng cho ván (hình bàn cờ, kết quả, số nước, không tên) và
  `noindex`, rồi `app.js` đổi thành trang `#van/<mã>`. `share-game.js` chỉ tải khi mở một trong các trang này. Trang không chấm
  điểm nước nào và bị khóa khi đang có ván. Hai tên, bàn cờ và hàng nút nằm trọn trong một màn hình, kể cả trên điện thoại thấp.
  Test: `tests/test_shared_games.py`, `tools/test_share_game.cjs`, `tools/test_two_devices.cjs` và một hành trình trong
  `tools/test_browser.cjs` (đo trang người xem ở sáu khổ cửa sổ).
- Đếm lượt dùng (31/12/2026, `app/daily_usage.py`, `web/usage.js`): bảng `daily_counts(day, name, count)` chỉ có tổng của từng
  ngày (giờ Việt Nam). Trình duyệt gửi tên việc đã làm tới `POST /api/usage`, không kèm cookie; máy chủ nhận trước khi đọc phiên
  nên không biết là ai. Chống gửi ồ ạt dùng chung `throttle()`: 600 lần một ngày mỗi địa chỉ mạng, giữ mã băm khoảng một ngày.
  `localStorage['co-chill-usage']` nhớ ngày đầu tiên và những việc đã đếm hôm nay, nên mỗi việc đếm nhiều nhất một lần một ngày;
  gửi hỏng thì mất, không gửi lại. Trình duyệt bật Do Not Track hoặc Global Privacy Control, hoặc không cho lưu, thì không đếm.
  Công tắc ở Cài đặt là của riêng trình duyệt, không đồng bộ theo tài khoản. `app.js` tải file này sau khi trang đã mở; việc xảy ra
  trước đó nằm chờ trong `used.early`. Quản trị và vai trò report đọc 30 ngày gần nhất ở `#admin`. "Lần đầu" là số mở trang trừ
  số quay lại, nên gồm cả người đã xóa dữ liệu và người dùng từ trước ngày có phần đếm. Số do trình duyệt gửi, ai cũng gửi được số
  giả, và máy của chủ dự án cũng được đếm: đây là gợi ý, không phải bằng chứng về tác động. Thêm một việc mới thì phải sửa đoạn
  "Đếm lượt dùng" ở trang quyền riêng tư trước. Test: `tests/test_daily_usage.py`, `tools/test_usage.cjs`,
  `tools/test_v6_online_ui.cjs` và một hành trình trong `tools/test_browser.cjs`.
- Điều khoản sử dụng (31/12/2026, trang `#terms` trong `v5-ui.js`): chưa có luật sư xem. Đổi nội dung thì đổi ngày ở
  đầu trang. Test so câu về độ tuổi với trang quyền riêng tư.
- Gợi ý từng bước (01/01/2027, `hints.js`, tải sau khi trang mở xong, như `usage.js`): mỗi bài cơ bản và mỗi lượt quyết định của
  bài nhiều nước có hai bước. Bước 1 nói nhìn vào đâu và khoanh tròn chỗ đó; bước 2 khoanh quân cần đi. Câu chữ do bộ luật tính từ
  thế cờ và từ nước đã có sẵn trong bài: file này không gọi máy và không tự nghĩ ra nước nào. Bước 1 không bao giờ khoanh riêng
  quân cần đi hay chỗ nó tới (`apart()`). Với một nước trong ván của người học, câu chữ theo đúng loại lỗi mà lời giải nói tới
  (`theme()` ở `lesson-steps.js`). Sang câu kế tiếp thì hộp gợi ý thu lại thành nút "Xem lại gợi ý", vòng tròn vẫn ở trên bàn. Đã mở tới đâu thì lưu trong `hints` của bài đang làm: một số ở bài cơ bản (`openHint()` ở
  `learning.js`), một số cho từng lượt ở bài nhiều nước (`hint()` ở `line-practice.js`). Trường này chỉ có khi đã mở gợi ý, và khi đó
  lượt làm luôn tính là có hỗ trợ. Trang mở từ trước bản 2027.1.1 bỏ mất con số khi lưu, nhưng vẫn giữ dấu có hỗ trợ. Test:
  `tools/test_hints.cjs` (mọi lượt quyết định của mọi bài), `tools/test_two_devices.cjs` và một hành trình trong `tools/test_browser.cjs`.
- Bài đã được kiểm tới đâu (30/12/2026, `content-status.js`, trang `#checked`; từ 31/12/2026 tệp này tải sau khi trang mở xong, như `usage.js`): đọc `proof`, `source` và
  `verification` có sẵn trong bài, không thêm khẳng định mới. Câu "đã thử mọi cách đỡ" chỉ dùng cho chuỗi toàn
  nước chiếu, và test chứng minh lại từng bài đó. `REVIEWS` đang trống; khi có người chơi giỏi duyệt thì
  thêm mã bài, phiên bản, tên (được người đó đồng ý) và ngày; bài đổi phiên bản thì phải duyệt lại.
  `OWNER_PENDING` ghi phần đầu mã của lô mà chủ dự án chưa xem (đang là lô 25/01/2027): các bài đó ghi
  "Chưa ghi nhận chủ dự án duyệt riêng bài này". Chủ dự án xem xong thì xóa mã lô khỏi danh sách.
  Ở bài cơ bản, thẻ này chỉ hiện cạnh lời giải để không lộ hướng giải. Test: `tools/test_content_status.cjs`.
- Tìm bài và nhãn từng bài (29/12/2026, `next-practice.js`, trang `#find`): nhãn tính lại từ
  dữ liệu đã lưu, không lưu riêng. "Đã thuộc" nghĩa là ba ngày luyện gần nhất đều tự làm được
  và bài chưa đến hạn; đây là quy tắc thử, không phải thước đo trình độ. Bài nhiều nước chỉ
  đếm lượt đã làm xong. Thời gian là của lần gần nhất; lần nào để mở quá 60 phút thì không
  ghi. Khi đang có ván chơi, trang này bị khóa như các trang học khác.
- Bài cùng loại và lỗi theo giai đoạn (29/12/2026, `next-practice.js`): `alike()` chọn 4 bài
  cùng mục tiêu (chiếu hết hoặc ăn quân), cùng quân cờ và gần cùng số nước; đây là quy tắc chọn
  cố định, không phải mô hình học. Trang `#similar/<mã nước>` chỉ mở sau khi người học đã luyện
  nước đó, vì loại lỗi và quân cờ làm lộ hướng giải. Chưa có bài phòng thủ, nên lỗi mất quân và
  để bị chiếu hết dùng bài từ phía người tấn công, trang nói rõ điều này. Bộ 4 bài có thể đổi
  khi có bài mới mở. Bài cơ bản đứng đầu bộ là bài chiếu hết khi lỗi là bỏ lỡ chiếu hết, và là bài
  thoát chiếu khi lỗi là để bị chiếu hết (30/12/2026). Giai đoạn: tàn cuộc khi hai bên còn tối đa 4 quân Xe, Pháo, Mã; khai cuộc
  là 10 nước đầu mỗi bên của ván bắt đầu từ thế chuẩn; còn lại là trung cuộc. Ván dài của khách
  chỉ được xem phần cuối, nên lỗi khai cuộc có thể bị thiếu.
- Bàn phím, trình đọc màn hình và màn đầu tiếng Anh (30/12/2026): mỗi lần `render()` trang được dựng
  lại, nên `keyboard.js` nhớ nút đang có con trỏ rồi trả con trỏ về đúng nút đó; nút không còn thì con
  trỏ về thẻ câu hỏi hoặc đầu trang. Bàn cờ là một điểm dừng Tab, phím mũi tên đi từng ô (`app.js`).
  Vùng `#said` nằm ngoài `#main` và chỉ đọc lại những gì trang đang hiện: nước vừa đi, lượt, kết quả,
  thông báo; không thêm lời khuyên nào. Ô đang gõ chữ thì `keyboard.js` không can thiệp.
  File này cũng giữ cho cú bấm không bị mất (01/01/2027): trình duyệt bỏ cú bấm nếu nút được dựng lại giữa lúc nhấn và lúc
  nhả, nên lần `render()` rơi đúng lúc đó phải chờ tới khi nhả, lâu nhất 3 giây.
  `language-start.js` là script duy nhất chạy trước khi vẽ trang: `index.html` viết bằng tiếng Việt, nên
  với người đọc tiếng Anh nó ẩn chữ cho tới khi `v6-ui.js` dịch xong, tối đa 8 giây. Lúc đó chưa biết ai
  đăng nhập, nên nó dùng lựa chọn của khách, không có thì chỉ mở bằng tiếng Anh khi mọi tài khoản từng chọn
  ngôn ngữ trên máy đều chọn tiếng Anh. Không lưu thêm khóa nào. Máy có cả hai ngôn ngữ thì vẫn có thể
  thấy tiếng Việt trong lúc kiểm tra phiên đăng nhập.
  Người mở trang lần đầu (máy chưa lưu gì, địa chỉ không có #) chắc chắn gặp màn bắt đầu, nên script này cũng ẩn menu
  ngay từ đầu (03/01/2027): trước đó menu hiện ra rồi biến mất, cả trang nhảy lên một đoạn. Sau 8 giây mà script của
  trang chưa tới thì menu hiện lại.
  Bản tiếng Anh (`content-en.js`, `i18n-en-ui.js`, khoảng 106 KB khi nén) chỉ tải khi có người chọn tiếng Anh:
  `index.html` ghi tên và phiên bản của chúng trong thẻ `data-english` mà trình duyệt không chạy, `v6-ui.js`
  tải và áp dụng (nó không còn từ điển riêng), `language-start.js` xin sớm nếu trang mở bằng tiếng Anh. Trong lúc chờ, trang giữ tiếng
  Việt; tải hỏng thì trang báo bằng tiếng Anh và bấm EN lại được.
  Lúc mở trang không script nào được tính nước cờ: bài học được kiểm trong test, không kiểm lại trên máy
  người học. `tools/test_startup.cjs` giữ điều này và giữ phần tải lúc mở dưới 335 KB khi nén (không tính phông, ảnh;
  nâng từ 330 KB ngày 03/01/2027 để trang Về Cờ Chill nói được ai làm).
  Trang mở lâu: ngày mở bài được tính lại mỗi khi sang ngày mới (`curriculum.js`), không cần tải lại trang.
  Phòng cờ tự cập nhật mỗi 2 giây; khi chuột đang được giữ, việc vẽ lại chờ đến lúc nhả (`redraw()` trong `online-play.js`).
  `tools/test_browser.cjs` (30/12/2026) đi trọn 17 hành trình trong trình duyệt thật bằng chuột và bàn phím giả lập:
  ván đầu của khách và lời giải, bài nhiều nước, gợi ý từng bước, tài khoản trên hai máy, quên mật khẩu, phòng hai người, lặp thế trong phòng, báo cáo và chặn,
  chia sẻ ván, đếm lượt dùng, cây khai cuộc, ván mẫu, link thế cờ và nhắc nghỉ, tiếng Anh, mất mạng, để nền, mở lâu. `tools/browser.cjs` điều khiển trình duyệt qua cổng gỡ lỗi của nó, không cần npm package. Chỉ thử với
  Chrome và Edge trên máy tính; chưa thử Safari, Firefox hay điện thoại thật, và không chạy Pikafish. Khi chính trình duyệt
  bị tắt giữa chừng hoặc im lặng quá 90 giây, file này mở trình duyệt mới và chạy lại một lần những hành trình đang dở, ghi
  `AGAIN`. Hành trình hỏng vì lý do khác thì tính là hỏng, không chạy lại.
  Màu: `--primary` là màu nền của nút, `--primary-text` là màu chữ. Test: `tools/test_keyboard.cjs`.
- Kế hoạch tuần, huy hiệu và số quân (30/12/2026, `next-practice.js`): cả ba tính lại từ dữ liệu
  đã lưu, không lưu thêm gì. `plan()` lấy lỗi hay gặp nhất trong các ván đã xem lại trước thứ Hai
  (chưa có thì lấy ván trong tuần), rồi chọn 4 bài cùng loại chưa làm trước thứ Hai, một nước của
  người học và một ván mới. Mọi lựa chọn dựa vào những gì đã có lúc thứ Hai, nên làm xong một việc
  không đổi kế hoạch; đổi mức tự chọn, xóa hoặc phân tích lại ván thì kế hoạch có thể đổi. Nước của
  người học được chọn theo mức nặng, không theo loại lỗi, để tên việc không lộ hướng giải. Đang có
  ván thì không hiện kế hoạch. `badges()` đếm số bài khác nhau đã tự làm được trong từng chương; mốc
  3, 8, 15 bài là quy tắc thử, không phải thước đo trình độ. Huy hiệu có thể giảm khi xóa ván.
- Menu, mẫu bàn cờ và ảnh đại diện (30/12/2026): menu có năm mục; `MENU` trong `app.js` cho biết trang
  nào thuộc mục nào, `TABS` là hàng nút ở đầu trang Bài học và Của tôi (trang bài tập không có hàng nút,
  để bàn cờ không bị đẩy xuống). Trang "Cách học" mở từ Trang chủ và Trợ giúp, "Về Cờ Chill" từ chân trang.
  Mẫu bàn cờ (`prefs.board`) chỉ đổi màu, ở cuối `style.css`. Ảnh đại diện (`prefs.avatar`) chỉ lưu lựa
  chọn; ảnh và viền tính lại từ huy hiệu, nên mất huy hiệu thì hiện lại chữ đầu tên. Hai tùy chọn này
  đồng bộ như các tùy chọn khác. Ảnh không có ở hồ sơ công khai hay phòng chơi.
- Báo lời giải và chép thế cờ (29/12/2026): `reportForm()` trong `v5-ui.js` gửi lý do đã chọn,
  lời viết thêm và mã bài qua `/api/feedback` (loại `content`), xem ở trang Quản trị. Riêng nước
  từ ván của người học thì kèm FEN của nước đó, vì quản trị không tra được bằng mã; form ghi rõ
  điều này. Khách cần đăng nhập để gửi. `CC.shareFen()` trong `game-tools.js` đổi chữ Mã và Tượng
  sang N và B như các phần mềm khác; nút chép chỉ có ở lời giải và khi xem lại ván đã xong, không
  có lúc đang chơi hay trước khi trả lời.
- Dấu ★ và ghi chú (29/12/2026): `state.starred` là danh sách mã bài kèm thời điểm;
  `game.notes` là ghi chú theo số nước đã đi (0 là cả ván). Các hàm ở `learning.js`
  (`toggleStar`, `writeNote`, `notesOf`, `mergeNotes`). Dấu ★ không đụng tới lượt làm và lịch
  ôn. Chỉ viết được ghi chú khi ván đã xong; ở trang luyện, ghi chú chỉ hiện cùng lời giải, vì
  người học có thể đã ghi nước tốt hơn vào đó. Gộp hai bản thì giữ dấu ★ của cả hai; hai ghi
  chú khác nhau ở cùng một nước thì nối lại, phần cũ trước. Trang mở từ trước khi deploy ghi
  tiến độ mà thiếu hẳn phần nó không biết, nên `keepParts()` giữ lại phần thiếu đó; phần có mà
  trống thì là đã xóa thật.
- Thử nhánh và chơi từ một thế (29/12/2026): nhánh thử khi xem lại ván (`branch` trong `app.js`) và
  thế cờ đang chọn ở trang Chơi (`startFrom`) chỉ nằm trong trang, tải lại là mất. Ván bắt đầu từ
  thế khác dùng `initialFen` như mọi ván; `applyBotLevelRule()` bỏ qua những ván này. Khi đang có
  ván trực tuyến thì không tạo được. Trang `#setup` để tự xếp quân cũng chỉ nằm trong trang; nơi
  duy nhất quyết định một thế có chơi được hay không là `XQ.Position.fromFen()`. `parseGameNotation()` gắn phần đã đọc được vào `error.moves`.
- Trang công khai không cần JavaScript, mỗi trang có bản tiếng Việt và tiếng Anh: luật
  (`web/luat-co-tuong.html`, `web/xiangqi-rules.html`, lấy từ `piece-guide.js`) và mười bảy trang theo chủ đề
  (quân Mã, chiếu hết một nước, chiếu hết hai nước, biên bản, FEN, sát pháp, Mã hậu pháo, Thiên địa pháo,
  chơi với máy, chơi hai người, phân tích ván, học từ đầu, xếp bàn cờ, Pháo đầu, Bình phong mã, tàn cuộc,
  cờ thế bảy ngày; nội dung ở `tools/public_articles.cjs`). Đổi tên nút, cấp máy hay
  luật phòng thì sửa cả các trang này; test so tên nút với ứng dụng, còn con số thì phải tự soát.
  Bảng tàn cuộc do `tools/solve_small_endings.cjs` tính đủ mọi thế ít quân bằng bộ luật (chưa xét luật lặp nước);
  test giải lại hai trường hợp nhanh, các hàng lớn chỉ tính một lần trên máy của chủ dự án. Chuỗi nước khai cuộc
  được Pikafish 2026-09-06 xét 700 nghìn nút mỗi nước, ngày 29/12/2026. Cờ thế bảy ngày không tự đổi.
  `node tools/build_public_pages.cjs` sinh cả các trang này lẫn `web/sitemap.xml` và `web/robots.txt`,
  không sửa tay. Các thế chiếu hết ở đây là thế tổng hợp do AI (Claude) soạn, không trùng bài trong ứng
  dụng; test duyệt hết mọi nước để chứng minh chỉ có một đáp án. Chưa có chuyên gia nào duyệt câu chữ.
  Mỗi trang và `index.html` có một khối JSON-LD mô tả trang cho máy tìm kiếm: không ghi điểm đánh giá,
  ngày hay số người dùng. Có mặt trên Google hay không là do Google; chưa đo. Thẻ xem trước khi
  gửi link nằm trong `<head>` của `index.html`, ảnh là `web/share-co-chill.jpg` (cắt từ ảnh bìa);
  địa chỉ `https://cochill.vn/` ghi thẳng vì các ứng dụng nhắn tin cần địa chỉ đầy đủ.
  Test: `tools/test_public_pages.cjs`.
- PvP: server giữ phòng, ván, revision/nonce và đồng hồ; không lấy JSON của
  client làm ván chính thức. Review phải khớp `online-<gameId>` đã kết thúc trên
  server. `revision` tăng ở mọi thay đổi của phòng, `boardRevision` chỉ khi bàn cờ hoặc trạng thái ván đổi (31/12/2026): nước đi
  gửi từ trang chưa thấy một lời nhắn hay một lời đề nghị hòa vẫn được nhận, nước đi cho bàn cờ đã khác thì bị từ chối. Trong
  `online-play.js`, câu trả lời cho một câu hỏi gửi trước khi người chơi bấm nút thì bị bỏ (`epoch`), dù nó về sau.
  Trong lúc chờ máy chủ, không gì phía trên nút bấm hay bàn cờ được thêm vào hay mất đi, vì cú bấm kế tiếp sẽ trượt: "Đang gửi
  tới máy chủ…" và "Mất kết nối, đang thử lại…" nổi trên thanh đầu trang (`floating()`), lý do bị từ chối nằm dưới các nút
  (`trouble()`), lời đề nghị của đối thủ nằm sau các nút và ở màn hình một cột thì nổi trên thanh đầu trang (`.offer.asks`).
  Khi ván bắt đầu, `showBoard()` trong `app.js` đưa bàn cờ và hai đồng hồ vào tầm nhìn; màn hình thấp thì bàn cờ và đồng hồ của mình.
- Báo cáo, chặn và ẩn hồ sơ (31/12/2026, `app/player_safety.py`, `web/player-safety.js`): hai bảng `player_blocks` và
  `player_reports`; mọi hàm chạy trong giao dịch của nơi gọi. Người bị báo hay bị chặn có thể là khách của phòng, nên hai
  bảng không có khóa ngoại: `forget()` dọn khi một người bị xóa, `prune()` dọn phần đã hết hạn (chạy cùng `prune-rooms`).
  `online_rooms.py` hỏi `apart()` và `blocked_by()` ở danh sách phòng, ghép người, vào phòng và tái đấu; `separate()` áp dụng
  một lượt chặn mới cho các phòng đang có cả hai người. Ván đang chơi vẫn tiếp tục và `revision` giữ nguyên, để nước đang
  gửi không bị từ chối. Mã lý do được lưu, câu chữ của lý do nằm ở `player-safety.js`. Hộp thoại là một `<dialog>` nằm
  ngoài `#main`, vì phòng được vẽ lại vài giây một lần. Test: `tests/test_player_safety.py`, `tools/test_player_safety.cjs`
  và một hành trình trong `tools/test_browser.cjs`.
- Mã khôi phục (31/12/2026, `app/cloud_store.py`, `co_chill_server.py`, `web/v5-ui.js`): 16 ký tự ngẫu nhiên lấy từ 20 ký tự,
  khoảng 69 bit; NIST SP 800-63B-4 yêu cầu ít nhất 64. Bảng ký tự bỏ nguyên âm, D và W (bộ gõ tiếng Việt đổi chúng thành chữ
  khác) và bỏ các ký tự dễ đọc nhầm; Z, S, G, B gõ vào được đọc là 2, 5, 6, 8. Máy chủ chỉ giữ bản băm (`recovery_hash`) và gửi mã
  đúng một lần, trong câu trả lời của lần tạo tài khoản, đặt mật khẩu mới, hoặc tạo mã. `recovery_at` là lúc người dùng bấm
  "Tôi đã lưu mã"; chưa bấm thì lần đăng nhập sau có mã mới, nên trang bị đóng sớm hay câu trả lời bị mất không để ai thiếu
  mã. Đặt lại mật khẩu xong thì trang đăng nhập luôn, cùng đường với đổi mật khẩu, và phiên ở máy khác kết thúc.
  Sai tên, sai mã, tài khoản chưa có mã và tài khoản quản trị nhận cùng một câu trả lời sau cùng một lượng tính toán. Giới
  hạn đếm riêng với mật khẩu: 10 lần mỗi 15 phút cho một tài khoản từ một địa chỉ mạng, 100 lần từ mọi địa chỉ. Test:
  `tests/test_recovery.py`, `tools/test_v5_ui.cjs`, `tools/test_two_devices.cjs` và một hành trình trong `tools/test_browser.cjs`.
- Một instance, một worker: tiến trình Pikafish sống lâu và hàng đợi engine
  (ưu tiên bot > phân tích > quét ván, hạn 10 giây, từ chối sớm khi không kịp),
  trạng thái online của phòng và vòng đời phòng đều gắn với process.
  Không tăng worker/replica khi chưa thiết kế lại điều phối.

## 2. Quyết định sản phẩm (V6, 25–26/10/2026)

Tóm từ câu trả lời V6 của chủ sản phẩm; không tự đổi câu trả lời của chủ dự án.

### Phạm vi và vận hành

- Chủ sản phẩm muốn UI, tài khoản, Pikafish, bài nhiều lượt và PvP cùng có;
  kho dữ liệu lớn bổ sung sau. Pilot dự kiến 5–10 người, chưa phải số người
  dùng thực.
- Google Cloud cho web/API/database/engine, cochill.vn làm tên miền. Ngân sách
  dịch vụ khác tối đa 200.000 VND/tháng, Google Cloud tính riêng.
- Chủ sản phẩm duyệt trước push/deploy, DNS, thay máy, chi phí, chuyển dữ liệu
  thật hoặc gửi email. Không khôi phục cơ chế tự duyệt cũ.

### Người dùng, vòng học và sơ đồ sử dụng (28/12/2026)

Chủ dự án chuyển lại nhận xét của người chơi thử (một người trong đó chưa biết chơi cờ
tướng) và yêu cầu làm rõ sản phẩm dành cho ai, dùng lúc nào, khác ở đâu.

- **Dành cho ai:** trước hết là người Việt mới học, chưa đọc được chữ trên quân, hoặc
  biết luật nhưng hay thua mà không rõ vì sao. Người đã chơi được vẫn có bot nhiều cấp,
  phòng online và bài nhiều nước, nhưng các trang đầu viết cho hai nhóm kia trước.
- **Dùng lúc nào:** khi có khoảng 15 phút (ước lượng, chưa đo): chơi một ván, nhìn lại
  một nước, tự tìm nước tốt hơn; một, hai ngày sau gặp lại nước đó.
- **Khác ở đâu:** bài học lấy từ chính ván của người chơi; ứng dụng hỏi suy nghĩ trước rồi
  mới mở lời giải; nước đi được bộ luật và máy kiểm tra, trang ghi rõ là máy nào.
- **Thấy mình đổi khác bằng gì:** "Vòng học của bạn" ở trang chủ và các cặp nước cũ – nước
  mới ở trang Tiến độ. Hai chỗ này chỉ đếm việc của chính người đó, không so với ai và
  không nói học có hiệu quả.

Một người mới đi từ lúc mở trang tới lần ôn đầu tiên:

```mermaid
flowchart TD
    A["Màn đầu: ứng dụng làm gì, dành cho ai, một ví dụ tự chạy"] -->|"Bắt đầu ngay"| B{"Bạn chơi cờ tướng tới đâu rồi?"}
    B -->|"Chưa biết chơi"| C["Làm quen bảy quân cờ: mặt chữ Hán, tên, đi thử từng quân"]
    C --> D["Mục tiêu của ván cờ"] --> E["Ván với máy: không tính giờ, hiện chỗ đi được"]
    B -->|"Biết luật, hay thua"| E
    B -->|"Chơi được rồi"| F["Chọn đối thủ, thời gian, hoặc nhập ván cũ"]
    E --> G["Kết quả ván"]
    F --> G
    G -->|"Tìm nước đáng học nhất"| H["Một nước của bạn, vẽ trên bàn cờ"]
    H -->|"Tự tìm nước tốt hơn"| I["Ba câu ngắn, từng câu một, rồi đi thử"]
    I --> J["Lời giải đi từng nước trên bàn cờ"] --> K["Hẹn ôn sau một, hai ngày"] --> L["Trang chủ: việc tiếp theo"]
    L --> E
```

Trang chủ luôn đưa đúng một việc, lấy việc đầu tiên còn đúng (`home()` trong `app.js`,
`nextStep()` trong `beginner-ui.js`):

```mermaid
flowchart LR
    A["Ván đang chơi"] --> B["Bài đến hẹn ôn"] --> C["Bài đang làm dở"] --> D["Chưa học hết bảy quân (người mới)"] --> E["Chưa có ván nào"] --> F["Ván gần nhất chưa xem lại"] --> G["Nước chưa luyện"] --> I["Nhánh khai cuộc đầu tiên (trừ người đã biết chơi)"] --> H["Chơi thêm một ván"]
```

Khi người dùng vướng:

| Người dùng gặp | Ứng dụng làm |
|---|---|
| Không nhận ra chữ trên quân | Bấm quân thì tên hiện dưới bàn cờ; nút "Kèm tên quân" thêm nhãn tên dưới chữ Hán. Mặc định luôn là chữ Hán, sau bảy bài làm quen mới hỏi lại (chủ dự án chốt 29/12/2026, bỏ kiểu hình vẽ và kiểu chỉ có chữ Việt) |
| Không biết quân đi được đâu | Bấm vào quân: chấm xanh là chỗ đi được, vòng đỏ là quân ăn được; tắt được trong Cài đặt |
| Bấm quân đối thủ hoặc chỗ trống trước | Nói đó là quân gì, bên nào đang đến lượt; câu nhắc không che quân của mình, không chặn cú bấm |
| Đi sai luật | Nói luật nào chặn nước đó, không gợi ý nước khác |
| Không thấy máy vừa đi gì | Quân trượt tới chỗ mới, máy đợi khoảng một giây, dòng dưới bàn kể nước vừa đi |
| Ván xong khi đang ở cuối trang | Trang tự đưa kết quả và nút "Tìm nước đáng học nhất" vào màn hình, sau khi nước cuối đã đi xong |
| Sang bài tiếp, thử lại hoặc xong một bài khi đang ở cuối trang | Bài mới và lần thử lại mở ở bàn cờ (`atBoard()` trong `app.js`); lời nhắn khi xong bài được đưa vào màn hình (`showNews()`) |
| Học trên điện thoại thấp | Bàn cờ, câu hỏi và nút đi tiếp ở chung một màn hình; thanh đầu trang trôi đi khi làm bài |
| Cầm điện thoại nằm ngang | Cả bàn cờ vừa chiều cao màn hình; đồng hồ, biên bản hoặc câu hỏi nằm bên phải; menu cạnh trang tạm ẩn |
| Không biết trả lời ba câu hỏi | Chọn câu có sẵn, viết tự do, hoặc bấm "Gợi ý": bàn cờ khoanh chỗ nên nhìn, bấm tiếp thì khoanh quân cần đi |
| Mở Ôn tập hoặc Tiến độ khi chưa có gì | Nói trang này để làm gì, khi nào có nội dung, kèm một nút là bước tiếp theo (`nothingYet()` trong `app.js`); không hiện ô trống hay số 0 |
| Muốn gặp lại một bài, hoặc nhớ điều mình nghĩ ở một nước | Bấm ★ thì bài nằm ở trang Ôn tập; khi xem lại ván thì viết ghi chú ngay ở nước đó, trang tự lưu |
| Muốn biết "nếu đi nước khác thì sao" | Khi xem lại ván, đi thử ngay trên bàn, hoặc chơi tiếp với máy từ đúng thế đó; trang không chấm nhánh thử |
| Có một thế cờ trong sách muốn chơi thử | Tự xếp quân trên bàn; trang nói ngay thế đó chơi được chưa, và vì sao chưa |
| Muốn hỏi bạn bè về một thế cờ | Chép link thế cờ rồi gửi; người nhận thấy bàn cờ ngay và chơi tiếp được từ đó, không cần tài khoản |
| Muốn cho bạn bè xem cả ván vừa chơi | "Chia sẻ ván này" khi xem lại ván: tạo link, gửi đi, tắt lúc nào cũng được; người nhận xem từng nước, không cần tài khoản |
| Quên ngày ôn | Tải lịch ôn ở trang Ôn tập; ứng dụng lịch của máy nhắc lúc 19:00 |
| Biên bản nhập vào có một nước sai | Chỉ ra nửa nước bị sai, và mời mở phần đúng ở trước |
| Bỏ dở giữa chừng | Ván, câu trả lời và bước đang làm được giữ; trang chủ đưa về đúng chỗ |
| Máy không thấy nước nào đáng học | Nói rõ điều đó chưa chứng minh ván hoàn hảo; mời xem lại cả ván hoặc chơi tiếp |
| Máy tính hoặc điện thoại đang tắt hiệu ứng | Quân không trượt, ví dụ không tự chạy |

### UI và thông tin

| Quyết định | Trạng thái |
|---|---|
| Giữ logo/cover, font rõ dấu Việt, cover rộng đầu trang | Có; không thay chữ thương hiệu trong ảnh |
| Vào bằng màn tài khoản/khách, không tự vào Home | Có; chọn khách không giả tạo tài khoản server; phần khách đứng trước phần tài khoản (chủ dự án duyệt 22/12/2026). Từ 28/12/2026 màn này nói ứng dụng làm gì, dành cho ai, kèm một ví dụ tự chạy; sau đó hỏi một câu để mở đúng chỗ |
| Ba theme ấm/lạnh/tối, dễ tìm trong cài đặt | Có thẻ chọn/xem trước và lưu theo hồ sơ |
| Tiếng Việt trước, có chế độ tiếng Anh | Giao diện, bài học và thông báo server có tiếng Anh, được `tools/test_i18n_en.cjs` kiểm tra; link `/?lang=en` hoặc `/?lang=vi` chọn ngôn ngữ cho lượt xem đó, không đổi lựa chọn đã lưu; bấm VI/EN thì bỏ `lang` khỏi địa chỉ |
| Thêm bàn cờ/hình thay văn bản dài | Bàn cờ ví dụ, thẻ chương, icon. Từ 28/12/2026: luật bằng bàn cờ nhỏ, lời giải đi từng nước trên bàn; chưa có minh họa riêng cho mọi bài |
| Giao diện V7 (chủ dự án duyệt 21/11/2026) | Đỏ sơn mài, ngọc, vàng và gỗ; quân cờ nổi, ô màu ở trang chủ và trang Chơi, đường học dạng quân cờ, linh vật Pet Chill (SVG tự vẽ). Theme lạnh giữ màu xanh. Phần thêm 28/12/2026 nằm sau lớp V7 ở cuối `web/style.css` (thẻ từng bước, màn đầu, khoảng cách giữa các nút), không đổi bảng màu |
| Chơi giữ đối thủ, đồng hồ, ký phổ, hòa/thua | Có; PvP từ trạng thái server |
| Tự lật bàn mỗi lượt khi hai người cùng máy | Có; mặc định bật (chủ dự án chốt 19/11/2026), tắt bằng công tắc ngay dưới bàn hoặc trong Cài đặt; khi bật thì ẩn nút lật thủ công |
| Dashboard học gọn, calendar tuần; admin đầy đủ | Có dashboard và lịch tuần (thứ Hai–Chủ nhật, giờ Việt Nam: lượt đã luyện mỗi ngày, hình cần ôn từ hôm nay) trên trang Tiến độ; chưa đúng mọi bố cục đã chốt |

### Học, bài tập và engine

- 3 khóa khai/trung/tàn, 8 chương; trung cuộc có Xe, Pháo, Mã, Tốt (thêm
  20/11/2026, đứng sau Mã), an toàn Tướng và phối hợp. Người học chọn chương tự
  do. Có bản đồ chương và 11 bài hướng dẫn; bài của chương Tốt (thêm 20/11/2026)
  gồm 4 hình: hướng đi trước/sau sông, ăn quân, hàng cuối, lưới hai Tốt và mặt
  Tướng, mỗi câu đều được test đối chiếu với bộ luật.
- 27 bài cơ bản: 12 bài đầu và 15 bài thêm 29/12/2026 (5 khai cuộc, 5 Tốt, 5 chiếu hết một nước; thế cờ
  ở `app/puzzles.py`, câu chữ ở `tools/export_preview_fixtures.py`, chạy file này để tạo lại `web/fixtures.js`).
  Bài có `chapterId` hiện trong chương đó, bài còn lại hiện trong chương cùng kỹ năng. Hai bài học Pháo đầu và
  Bình phong mã dùng chung một chuỗi nước với trang công khai; hết bài có nút chơi tiếp với máy. Hai bài nhiều lượt thí điểm có cây quyết định hợp
  lệ, mục tiêu chiếu hết bằng chuỗi chiếu liên tục, 3–4 lượt quyết định trên
  các nhánh được duyệt; cả hai cùng một họ chiến thuật.
- 70 bài nhiều lượt từ file Excel của chủ dự án (nhập 20/11/2026; chủ dự án tự làm
  khoảng 20–30 bài; công cụ AI dựa theo đó làm các bài còn lại cùng phần phân tích và
  hướng dẫn, chủ dự án soát từng bài trước khi nhập): 35 chiếu hết,
  35 ăn quân/giành ưu thế; 50 trung cấp, 20 khó; 62 bài Đỏ đi trước, 8 bài Đen
  đi trước (bàn cờ đặt bên người học ở dưới). Quyết định của chủ dự án
  20/11/2026: trước khi giải chỉ hiện mục tiêu chuẩn sinh từ dữ liệu ("Đen đi
  trước. Chiếu hết trong 5 lượt đi của bạn."); nhận định, ý tưởng chính, vì sao
  phải hành động ngay, lý do từng nước và phản ứng cần lưu ý chỉ hiện ở phần lời
  giải, theo từng nước mẫu; tiêu đề tự sinh ("Pháo · Chiếu hết 3"); nước hợp lệ
  ngoài cây chờ kiểm chứng, không chấm sai (đổi ngày 05/12/2026, xem mục dưới); ở nước cuối bài chiếu hết, mọi nước
  chiếu bí ngay đều được nhận (bộ luật kiểm tra); kỹ năng: Pháo → cannon, Mã →
  horse, chiếu hết khác → safety, ăn quân khác → material; quyền `own-work`.
- Bài do Claude soạn (chủ dự án chốt 05/12/2026): mỗi tuần một lô khoảng 35 bài,
  ứng dụng mở 5 bài mỗi ngày theo ngày `mo_ngay` (giờ Việt Nam); chủ dự án xem
  nhanh từng lô trong PR. Theo đúng mẫu file Excel: bài chiếu hết là chuỗi chiếu
  liên tục từ ván tự đấu Pikafish, nước đầu duy nhất, Pikafish kiểm từng nước 800
  nghìn nút và bộ luật chứng minh vét cạn (mọi nước đáp của bên phòng thủ) ngay lúc
  nhập; bài ăn quân lấy từ ván tự đấu, nước đầu hơn nước thứ hai ít nhất 2 Tốt, thắng
  quân ở lượt thứ 3–6 và Pikafish vẫn thấy hơn ít nhất 2 Tốt sau đó. Claude viết
  nhận định và lý do từng nước bằng tiếng Việt và tiếng Anh chỉ từ dữ kiện công cụ
  xuất ra (chiếu, ăn quân, số nước đáp còn lại, đe dọa của đối thủ). Nhãn: "Bài do
  Claude (AI) soạn từ ván tự đấu Pikafish; …; chưa qua chuyên gia".
- Độ khó mục tiêu: cơ bản 1–2 quyết định, trung cấp 3–4, khó/nâng cao 5–7 (chủ
  dự án chốt 5–7 ngày 20/11/2026). Không kéo dài giả bằng nước vô nghĩa.
- Chỉ ba câu suy nghĩ ban đầu, hiện từng câu một và có câu trả lời sẵn để chọn
  (28/12/2026), sau đó chọn nước và xem phản ứng đối thủ. Sai
  giữ checkpoint; sau ba lần sai đặt lại gốc và hẹn ngày sau. Nhánh hợp lệ
  ngoài cây duyệt được giữ để kiểm chứng, không bị kết luận sai bằng máy nông.
- Chấm nước ngoài cây (chủ dự án chốt 05/12/2026): ở lượt cuối bài chiếu hết,
  nước không chiếu bí ngay là chưa đạt, do bộ luật chứng minh (cả khách). Với
  tài khoản, các nước ngoài cây khác được gửi Pikafish trên máy chủ (`line-check`,
  chế độ kỹ, xếp sau bot): bài chiếu hết "cũng tốt" khi Pikafish thấy chiếu hết
  trong số lượt còn lại, "chưa đạt" khi chính Pikafish thấy chiếu hết của bài từ
  vị trí đó nhưng sau nước này không còn (tìm đủ sâu: ít nhất 2 × số lượt còn lại
  + 2 nửa nước); bài ăn quân "cũng tốt" khi kém nước tốt nhất không quá 80 điểm
  hoặc trùng nước Pikafish chọn đầu tiên, "chưa đạt" khi kém hơn 200 điểm; bị chiếu
  hết là chưa đạt. Điểm cận (lowerbound/upperbound, khi lượt tìm bị dừng giữa
  chừng) chỉ được dùng theo chiều giữ kết luận đúng. "Cũng tốt" không tính
  lần sai, mời tìm nhánh tác giả vì lời giải đi theo nhánh đó; "chưa đạt" tính một
  lần sai và chỉ hiện nước đáp của đối thủ, không hiện nước tốt nhất. Trường hợp
  khác, máy bận hoặc khách vẫn chờ kiểm chứng; không dùng máy cơ bản để chấm. Máy
  chủ trả cả nước tốt nhất về trình duyệt (như mọi bài, đáp án vốn nằm trong
  source); giao diện chỉ dùng để so điểm.
- Gợi ý có hai bước, rồi mới tới lời giải (01/01/2027): nhìn vào đâu, rồi quân nào. Ở bài nhiều nước, bước 2 chờ người học trả
  lời đủ ba câu, và lời giải chờ thêm một nước chọn trên bàn. Ở bài cơ bản, lời giải mở sau cả hai bước, hoặc sau một nước chưa
  đúng. Mở gợi ý nào cũng tính là lượt có hỗ trợ: bài hẹn ôn lại sau 2 ngày. Trang Tìm bài ghi lần gần nhất mở mấy gợi ý.
- Lời giải mở sau suy nghĩ và nước ứng viên, đi từng nước trên bàn cờ; bản đầy đủ bằng chữ
  nằm ngay dưới. Hoàn thành cả chuỗi mới ghi lần
  thử/lịch ôn; xem lời giải và có trợ giúp được ghi rõ. Có lưu nháp/khôi phục.
- Bài liên quan ưu tiên phù hợp/chưa gặp nhưng không hiển thị nhãn đã gặp/chưa
  gặp. Sau bài nhiều lượt, gợi ý trước bài cơ bản cùng kỹ năng; mỗi chương có
  khối bài cơ bản cùng kỹ năng.
- Cấp chương sau 10 bài khác nhau là quyết định chưa đủ dữ liệu để nghiệm thu.
  Không nhân bản bài để đạt 10. EXP/cấp là heuristic, không phải Elo hay ML.
- Chờ engine tối đa mong muốn 10 giây/nước. Bot máy chủ và review tài khoản
  bật `requireStrong`; API báo lỗi khả dụng nếu adapter fallback, không thay
  bằng tìm kiếm nông. Bài cơ bản có nhãn vẫn chạy local. Khách không dùng engine
  máy chủ: ván của khách do thiết bị xem lại và trang ghi rõ điều đó (28/12/2026).
- 7 cấp bot máy chủ (21/11/2026, xem BOT_LEVELS.md): giới hạn số nút + chọn ngẫu
  nhiên trong các nước tốt nhất; người mới bắt đầu ở cấp 2; mặc định tự đổi cấp
  theo 10 ván gần nhất ở cùng cấp (thắng ≥7 lên, thua ≥6 xuống), tắt được và luôn
  tự chọn được cấp. Chưa hiệu chỉnh theo người thật, không gán Elo; lần tự đấu đầu
  tiên (21/11/2026, `tools/calibrate_bot_levels.py`, BOT_LEVELS.md §7) cho thấy cấp
  sau luôn mạnh hơn cấp trước (63–86 % điểm) và bảng được giữ nguyên. Cấp 4–6 đã hạ một lần (21/11/2026)
  vì chủ dự án thấy cấp 2–3 vừa sức, cấp 4 quá mạnh; sau đó cùng ngày cấp 3 vẫn quá
  mạnh nên cấp 1–6 hạ sâu lần nữa (bản thứ ba: 300 → 15.000 nút, được đi kém 900 → 200
  cp; chưa tự đấu lại). Đó là nhận định của một người. Không dùng độ sâu 1/2 của máy
  cơ bản để giả bảy cấp. Máy cơ bản (chạy trên thiết bị) luôn tìm 1 nửa nước; ô chọn
  "Mức tìm kiếm cơ bản" đã bỏ (21/11/2026), ván cũ lưu độ sâu 2 vẫn tìm 2 nửa nước.
- Máy cơ bản đi tự nhiên hơn (03/01/2027, `web/guest-bot.js`): khai cuộc theo các nước của cây
  khai cuộc (cả thế soi gương); sau đó xét từng nước của mình rồi chỉ theo các nước ăn quân tới khi
  yên (`lines()` trong `local-review.js`), chọn ngẫu nhiên trong các nước kém nước tốt nhất không quá
  30 điểm, ưu tiên đưa quân ở nhà ra, tránh lặp lại thế đã có trong ván. Trước đó máy chỉ đếm quân và
  lấy nước đứng đầu theo bảng chữ cái, nên đẩy một Tốt biên đi mãi và đổi Pháo lấy Mã ngay nước đầu.
  Tự đấu 20 ván với máy cũ: thắng cả 20; thua 7 trên 8 ván trước chính bộ xem lại khi bộ đó tìm 3 nửa
  nước. Đấu thử trên máy tính của chủ dự án với các cấp của máy chủ (mô phỏng cách chọn nước, 24 ván mỗi cấp,
  03/01/2027): thắng cấp 1 20–4, thắng cấp 2 15–9, với cấp 3 thắng 10 thua 12; máy cũ thua cấp 1 7 trên 8 ván.
  Vậy máy cơ bản nay khó hơn cấp 1. Chưa thử với người mới chơi thật. File tải sau khi trang mở; chưa có file thì máy cũ trả lời.
- LLM cá nhân hóa/nhận xét lập luận chưa có provider, key hay rubric. Lời giải
  hiện là mẫu dựa trên luật/cây bài, hoặc lời giải thích trong file Excel của chủ
  dự án cho 70 bài (quyết định 19/11/2026; phần nào do AI viết: xem §6).

### Tài khoản và dữ liệu

| Quyết định | Trạng thái |
|---|---|
| Username/password, một phiên tài khoản; social sau | Có scrypt/cookie/thu hồi phiên cũ |
| Quản trị xem người đăng ký và thống kê | Có owner TOTP và vai trò report riêng |
| Tự lấy lại mật khẩu | Có mã khôi phục dùng một lần, hiện khi tạo tài khoản (31/12/2026); chưa có email |
| Đồng bộ chơi/học, không lẫn danh tính | Có revision/conflict và phạm vi local từng người |
| Xuất/xóa dữ liệu của mình | Có; backup phải xử lý xóa riêng |
| Nhập file tiến độ cũ tự động | Có nhập file xuất của Cờ Chill trong Cài đặt: xem trước, chọn gộp hoặc thay thế, xác nhận dữ liệu của mình; vẫn có chuyển guest trong cùng origin và nhập ký phổ |
| Công khai display name/avatar; lịch sử public/private | Có hồ sơ công khai `#u/<mã ngẫu nhiên>`: tên hiển thị, tháng tham gia, thắng/thua/hòa và 20 ván online đã kết thúc (xem biên bản). Tài khoản mới riêng tư mặc định (chủ dự án đổi ngày 18/12/2026; từ 19/11/2026 tới đó là công khai mặc định), tài khoản đã chọn giữ lựa chọn, tài khoản chưa từng chọn riêng tư tới khi tự chọn; tên đối thủ theo cài đặt của đối thủ (chủ dự án chốt 19/11/2026). Người vận hành ẩn được một hồ sơ mà không khóa tài khoản: phải ghi lý do, chủ hồ sơ đọc được lý do (31/12/2026). Chưa có avatar |
| Phản hồi/report lưu và xuất riêng | Có quản trị phản hồi |
| Chia sẻ một ván đã xong | Có link chỉ để xem, người tạo tắt được (31/12/2026). Tên mỗi người theo cài đặt riêng tư của chính họ: chủ link không công khai thì hiện "Người chia sẻ", đối thủ không công khai thì hiện "Người chơi ẩn". Tối đa 100 link mỗi tài khoản (mốc do trang tự đặt) |
| Gom ván người chơi làm dữ liệu học | Không tự bật; cần đồng ý rõ ràng; không gửi dữ liệu huấn luyện |

### PvP

- Phòng riêng/công khai; ghép theo preset thời gian, chưa theo trình độ.
- Khách có cookie phòng 24 giờ, riêng với đăng nhập học tập. Hai người cùng
  sẵn sàng trước khi đồng hồ chạy; màu đầu ngẫu nhiên, tái đấu đổi màu.
- Server kiểm tra quyền, lượt, nước, revision/nonce, đồng hồ và kết quả; client
  không tự khai thắng, FEN hay số giây. Mời hòa 15 giây, xin thua có xác nhận,
  xin đi lại cần đối thủ duyệt; có khán giả và mời khán giả rời.
- Một bên mất kết nối 30 giây khi bên kia còn hoạt động có thể thua. Cả hai mất
  hoặc server restart thì tạm dừng; cần cả hai sẵn sàng để tiếp tục.
- Chat chỉ có tin nhắn trung tính định sẵn. Chặn engine/coaching của app trong
  ván, nhưng không ngăn được thiết bị/engine ngoài. Giao hữu, không xếp hạng.
- Tên hiển thị là chữ tự do duy nhất người trong phòng đọc được của nhau. Từ 23/12/2026,
  tên được chốt lúc vào phòng nên đổi tên không thành cách nhắn tin; hai người chơi vẫn
  thấy tên nhau, còn người chỉ xem phòng công khai hiện là "Người xem" kèm số. Tên không nhận
  email, các dạng link và ứng dụng nhắn tin phổ biến, hay quá 5 chữ số (`safe_name` trong
  `app/cloud_store.py`); tài khoản cũ có tên như vậy hiện là "Người chơi" trong phòng.
- Danh sách phòng công khai không gửi tên hay mã tài khoản. Danh sách và nút Tìm người
  chơi bỏ qua phòng chờ mà người ngồi trong đó không còn hoạt động quá 90 giây.
- Báo cáo (31/12/2026): người đang ở trong phòng báo được người khác trong phòng đó, kể cả khách; từ hồ sơ công khai thì
  cần đăng nhập. Chọn một trong sáu lý do có sẵn (trên hồ sơ chỉ có ba lý do về tên), không có ô viết tự do. Người bị báo
  không được biết. Báo cáo không tự phạt ai: người vận hành đọc ở trang Quản trị rồi quyết định. Báo lại cùng lý do ở cùng
  ván khi báo cáo cũ còn mở thì chỉ tính một. Tối đa 10 báo cáo mỗi giờ mỗi người, 60 mỗi giờ mỗi địa chỉ mạng; hai mốc
  này do trang tự đặt.
- Chặn (31/12/2026): hai bên không thấy phòng cộng đồng của nhau, không bị ghép với nhau, không vào chơi hay vào xem phòng
  có người kia đang ngồi, và không tái đấu. Ván đang chơi vẫn tiếp tục; phòng còn đang chờ thì người không phải chủ phòng
  rời ghế. Người chặn không thấy lời nhắn mẫu và lời mời tái đấu của người bị chặn. Người bị chặn không được báo; khi vào
  phòng của người kia thì chỉ thấy "Không vào được phòng này". Bỏ chặn ở trang Chơi trực tuyến hoặc trong Tài khoản. Tối
  đa 200 người.
- Ẩn hồ sơ (31/12/2026): hồ sơ công khai trả về 404, và trong phòng mới tên hiện là "Người chơi". Cùng với
  tên cũ không hợp lệ (đã nói ở trên), đây là ngoại lệ của quy tắc hai người chơi luôn thấy tên nhau. Phòng đang mở giữ tên
  cũ. Chủ hồ sơ thấy lý do trong Tài khoản, vẫn chơi và học bình thường, nhưng không tự chuyển lại công khai được.

### Thanh's City

- Cờ Chill là công trình **Quảng trường** (mã `quang-truong`) của Thanh's City
  (https://thanhcity.onrender.com/#quang-truong), một thành phố 3D dẫn đường tới các
  sản phẩm của chủ dự án. Thành phố chỉ dẫn đường: không dùng chung đăng nhập, cơ sở
  dữ liệu hay theo dõi người dùng.
- Biển dẫn về thành phố nằm ở chân trang (`<footer>` trong `web/index.html`; nội dung
  do `citySign()` trong `web/app.js` ghi). Danh sách các sản phẩm khác là một hằng số
  duy nhất, `CITY_PRODUCTS` trong `web/app.js`; sau này thay bằng danh sách chung của
  thành phố (chưa có). Biển chỉ là liên kết mở ở tab mới: không cookie, không lưu gì,
  không gọi mạng thêm. Ở giao diện tiếng Anh, biển ghi "Main square" như bản tiếng Anh của
  thành phố, và các link mở bản tiếng Anh của từng sản phẩm (03/01/2027).
- Muốn đổi tên, địa chỉ hay phạm vi của Cờ Chill, hoặc câu giới thiệu trên thành phố
  ("Chơi cờ tướng, học từ nước đi của mình"): báo chủ dự án trước, không tự đổi một
  phía; bên thành phố sửa rồi báo các repo sửa danh sách của mình.
- Bản tin tuần của thành phố lấy tư liệu từ `CHANGELOG.md`. Mỗi PR làm thay đổi thứ
  người dùng thấy được thì thêm một dòng: mỗi dòng một thay đổi, viết cho người dùng,
  đủ gọn để chép sang bản tin. Ngày là ngày lên `main`; lô bài hẹn ngày mở thì ghi
  ngày mở kèm năm ở mục "Đã lên lịch" đầu file (tư liệu cho phần "tuần sau"), tới ngày
  mở thì chuyển dòng xuống tháng của nó. Chỉ ghi
  điều đã merge; không phóng đại, không ghi số người dùng hay hiệu quả chưa đo. Repo
  không viết bản tin và không sửa repo của thành phố.
- Hướng phát triển của Cờ Chill (chủ dự án chốt tháng 12/2026):
  - Đây là sản phẩm chính lúc này. Thứ tự: chuẩn bị một buổi chơi thử với nhóm thử
    nhỏ, buổi thử, rồi sửa theo danh sách chỗ vướng trước khi thêm tính năng mới.
    Chưa ghi là có người dùng thật cho tới khi buổi thử thật sự diễn ra. Vài người đã thử
    ứng dụng và gửi nhận xét, chủ dự án chuyển lại ngày 28/12/2026; các chỗ vướng đó đã sửa
    trong bản cùng ngày (mục "Người dùng, vòng học và sơ đồ sử dụng"). Chưa đo gì, và chưa
    ai thử lại bản đã sửa.
  - Mỗi tuần một lô bài. Lô nào rơi vào quãng tạm dừng theo lịch của chủ dự án thì
    soạn và merge xong trước quãng đó, hoặc tạm dừng (§7, việc 5).
  - Các việc khác ở §7 giữ thứ tự của repo; việc cần trả tiền hay dịch vụ ngoài (ví
    dụ dịch vụ gửi thư) cần chủ dự án duyệt.
  - Giải đấu: lõi giải đấu của Dual Face, một sản phẩm khác trong thành phố, được viết
    để Cờ Chill chép về sau. Chưa làm cho tới khi Cờ Chill thật sự cần giải đấu; không
    tách mã chỉ vì "sau này dùng chung".
  - Miễn phí cho người dùng, không quảng cáo.

## 3. Luật và ký phổ

Nguồn đã tra cứu:
[World Xiangqi Rules 2018 (WXF)](https://www.wxf-xiangqi.org/images/wxf-rules/2018_World_XiangQi_Rules_English2018.pdf)
(Điều 3.1 H–I, 3.2 B–D, 8, 19; lặp hòa xét bốn lần xuất hiện, hai bên cùng
chiếu không suy ra bên chiếu trước thua),
[Luật Cờ tướng Việt Nam, Quyết định 1409/2004/QĐ-UBTDTT ngày 23/09/2004](https://caselaw.vn/van-ban-phap-luat/229293-quyet-dinh-1409-2004-qd-ubtdtt-tt1-ve-viec-ban-hanh-luat-co-tuong-do-bo-truong-chu-nhiem-uy-ban-the-duc-the-thao-ban-hanh)
(đọc ngày 31/12/2026: Điều 7, 12, 23 và 24.1–24.4; trang này không ghi văn bản còn hiệu lực hay không),
[trang giới thiệu của WXF](https://www.wxf-xiangqi.org/index.php?Itemid=291&id=269&lang=en&option=com_content&view=article)
và [luật Ziga](https://zigavn.com/cotuong/luat-co-tuong) cho cách trình bày ký
phổ Việt (Tg, S, X, M, P, B; từ 04/11/2026 Tượng ghi là V; tiến `.`, thoái `/`,
bình `-`). Không sao chép hình, bộ bài hay toàn văn nguồn; ví dụ kiểm thử là
thế tự tạo. Đây không phải chứng nhận chuẩn trọng tài giải đấu.

1. Luật đi quân nằm trong `web/xiangqi.js`, có kiểm thử đối chiếu Python. Không
   module nào tạo tập nước đi riêng.
2. Ký phổ Việt sinh từ thế trước nước đi. Lộ 1–9 tính theo bên đang đi; lật
   giao diện không đổi ký phổ. Mã/Sĩ/Tượng ghi lộ đến; Xe/Pháo/Tướng/Tốt tiến
   hoặc thoái ghi khoảng cách. Quân cùng loại cùng lộ ghi `t`/`s`, hoặc
   `t`/`g`/`s` khi có ba Tốt (chi tiết: I18N_GLOSSARY mục 4).
3. Nhập ký phổ chỉ khớp tập nước hợp lệ của đúng thế hiện tại; ký hiệu mơ hồ bị
   từ chối. Không nhận tọa độ máy, chữ "tiến/thoái/bình" hay `T` cho Tượng;
   chưa hỗ trợ PGN/XQF, chữ Hán, biến phân nhánh hay chú thích xen giữa nước.
4. Biên bản hai cột: Đỏ trái, Đen phải; FEN bắt đầu lượt Đen thì ô Đỏ hàng đầu
   để trống.
5. Nước không hợp lệ chỉ báo nguyên nhân luật (cản chân/mắt, ngòi Pháo, qua
   sông, ra khỏi cung, cùng bên, tự chiếu, đối mặt Tướng); không gợi ý nước.
6. Lặp thế là cùng bàn cờ và cùng bên đến lượt (31/12/2026). Lần thứ ba báo trước,
   lần thứ tư thì xử; số lần lấy theo WXF. Chu kỳ được xét là các nước giữa lần
   thứ nhất và lần thứ tư. Phòng trực tuyến và ván trên thiết bị theo cùng một
   luật, cùng câu chữ; `tools/check_browser_rules.py` so hai bản trên 300 ván lặp.
   Trong phòng, nước đã đi lại không được đếm.
7. Chiếu mãi: bên nào chiếu ở mọi nước của chu kỳ thì thua, kể cả khi bên kia có
   lúc chiếu lại hoặc đuổi quân. Hai bên cùng chiếu ở mọi nước thì hòa.
8. Không bên nào chiếu ở mọi nước, cũng không bên nào đe dọa cùng một quân ở mọi
   nước, thì hòa: đi qua đi lại, vừa chiếu vừa dọa xen nhau, dọa hai quân khác nhau.
9. Một bên hoặc cả hai đe dọa bắt cùng một quân ở mọi nước: Cờ Chill nói "có thể là
   đuổi dai" và không tự xử. Ván trên thiết bị dừng với `needsVerification: true`,
   không cộng vào thống kê; ván trong phòng chơi tiếp, hai người tự đổi nước hoặc
   thỏa thuận hòa. "Đe dọa" được hiểu rộng: sau nước đó quân vừa đi ăn được quân kia,
   hoặc quân khác có thêm nước ăn nó; nước ăn làm hở Tướng mình thì không tính. Chưa xét
   quân kia có được bảo vệ không (căn thật/giả), ngoại lệ Tướng/Tốt hay Mã/Pháo đuổi Xe,
   nên nhiều ca để ngỏ ở đây thật ra là hòa.
   Đối chiếu một lần ngày 31/12/2026 (script không nằm trong repo): 5.892 thế lặp lần
   thứ tư sinh ngẫu nhiên, so với cách Pikafish 2026-09-06 với cài đặt mặc định tự chấm cùng thế
   đó. 4.261 ca hòa và 88 ca chiếu mãi giống nhau; trong 1.543 ca để ngỏ, Pikafish coi 35 ca là đuổi dai và 1.508 ca
   là hòa; không có ca nào trái nhau. Pikafish không phải trọng tài và chưa có trọng tài nào xem lại.
10. Không bắt quân: đếm từ các nước đã có, ăn quân thì về 0. Từ 100 nửa nước, ván
    trên thiết bị dừng để kiểm chứng, còn phòng chỉ hiện lời nhắc: luật 2004 để một
    bên xin hòa và đếm riêng nước chiếu, phần này chưa làm.
11. Chiếu hết và hết nước hợp lệ ưu tiên trước lặp thế: bên không còn nước thua.

API `web/game-tools.js` (nối vào `CC` trên trình duyệt, xuất CommonJS để test):
`notateMove`, `parseNotation`, `parseGameNotation`, `pairMoveHistory`,
`illegalMoveReason`, `repetitionStatus`. Module dựng lại từng nước bằng bộ luật,
không tin FEN do đầu vào cung cấp. Test: `node tools/test_preview_game_tools.cjs`,
`tests/test_repetition.py` và một hành trình trong `tools/test_browser.cjs`.
Còn cần người duyệt ví dụ luật có FEN và toàn lịch sử, xác nhận phiên bản điều
lệ áp dụng và cách xử lý ván cần kiểm chứng.

## 4. Giới hạn hiện tại

### Chưa hoàn tất

- Chưa xác minh độc lập VM Google Cloud, binary/NNUE Pikafish thật, HTTPS/DNS,
  tải thực hoặc backup/restore. Thông số VM, service và lịch backup là thông tin
  do chủ dự án cung cấp.
- Chưa có email khôi phục mật khẩu, OAuth, ảnh đại diện công khai, chat tự do có quản trị.
  Không dùng tài khoản pilot làm kho lưu duy nhất cho dữ liệu quan trọng.
- Mã khôi phục: ai có mã và biết tên đăng nhập thì đặt được mật khẩu mới, như người biết mật khẩu. Không có email nên
  không báo được cho chủ tài khoản khi mã bị người khác dùng; họ chỉ thấy phiên của mình đã kết thúc. Mất cả mật khẩu lẫn
  mã thì phải nhờ người vận hành, và người vận hành phải tự xác nhận ai đang hỏi. Tài khoản quản trị và vai trò đọc báo
  cáo không có mã. Trang không kiểm tra được người dùng có lưu mã thật hay chỉ bấm cho qua.
- Nhiều người vào cùng lúc: một địa chỉ mạng (ví dụ Wi-Fi của lớp) tạo được tối đa 20 tài khoản mỗi giờ, và
  gửi được 40 lần đăng nhập, tạo tài khoản hay đặt lại mật khẩu mỗi 15 phút. Mật khẩu được băm trong lúc giữ
  quyền ghi của SQLite, nên các lần đó phải chờ nhau: trên máy của người soạn (30/12/2026), 30 người tạo tài
  khoản trong cùng một giây thì người cuối chờ khoảng 12 giây. SQLite chờ tối đa 15 giây, nên đông hơn nữa thì
  có thể có người gặp lỗi. Chưa đo trên VM.
- Hồ sơ công khai chỉ có ván online do máy chủ ghi; không có tìm kiếm người
  chơi, theo dõi hay bình luận. Hồ sơ riêng tư, chưa chọn, bị khóa, bị ẩn, quản trị hoặc
  không tồn tại đều trả cùng một lỗi 404. Ai có link đều xem được hồ sơ công
  khai, kể cả người đã bị chủ hồ sơ chặn.
- Link chia sẻ ván: ván online là biên bản của máy chủ; các ván khác là lời của người chia sẻ, máy chủ chỉ biết mọi nước đều
  đúng luật, không biết ván có thật sự được chơi như vậy hay với máy cấp nào, và trang nói rõ điều đó. Máy cấp mấy, ai xin thua
  hay hết giờ ở các ván này không kiểm chứng được. Ai có link đều xem được, kể cả người đã bị chặn. Đối thủ online không được
  báo khi ván chung được chia sẻ và không tự tắt được link của người kia; họ chỉ quyết định tên mình có hiện hay không. Tắt link
  không thu lại được ván người khác đã lưu, và ứng dụng nhắn tin có thể giữ thẻ xem trước cũ. Khách không tạo được link. Link
  không có ngày hết hạn. Chưa thử thẻ xem trước trên ứng dụng nhắn tin nào.
- Gợi ý của bài là câu soạn sẵn, bộ luật chỉ điền tên quân và con số. Nó không biết người học đang nghĩ sai ở đâu, và không đọc câu
  trả lời của họ. Chưa có người học nào thử, nên chưa biết gợi ý có dễ hiểu hay giúp học tốt hơn không.
- Chưa có LLM chấm tư duy/cá nhân hóa, bảy cấp bot đã hiệu chỉnh bằng số đo,
  hay số đo thời gian chờ thật của hàng đợi bot (hạn 10 giây mới kiểm bằng engine giả).
- Kho bài: 27 cơ bản, 11 hướng dẫn, 273 bài nhiều lượt (2 thí điểm + 70 bài của
  chủ dự án + 201 bài Claude soạn: lô 07/12/2026 mở 5 bài mỗi ngày tới 10/12, lô
  11/12/2026 tới 15/12, lô 16/12/2026 tới 21/12, lô 22/12/2026 tới 28/12, lô
  29/12/2026 tới 04/01/2027, lô 18/01/2027 tới 24/01/2027, lô
  25/01/2027 mở 3 bài mỗi ngày tới 31/01/2027). Từ 19/12/2026 mọi chương
  có ít nhất 10 bài; khi mở hết, chương ít bài nhất là Tốt (23 bài). Các chương Xe, Pháo, Mã, An toàn Tướng và
  Đường thoát của Tướng gợi ý lại bài cơ bản theo kỹ năng; chương Tốt và
  Khai cuộc mỗi chương có 5 bài cơ bản riêng. Ở bài khai cuộc không phải chiếu hết, đáp án dựa vào
  Pikafish chạy trên máy của chủ dự án, không chạy lại trong CI; 12 bài cơ bản đầu tiên cũng được
  Pikafish kiểm ngày 30/12/2026 (700 nghìn nút, nước trong lời giải đứng đầu ở cả 12 bài). Hình minh họa luật chỉ được bộ luật
  kiểm tra tính hợp lệ, không phải nội dung chiến thuật được chuyên gia thẩm
  định.
- 70 bài của chủ dự án: nước đúng và nước đáp theo cây tác giả đã duyệt, có đối
  chiếu Pikafish ngoài ứng dụng (sheet `Engine_doi_chieu` không được nhập; ở 5
  bài cây chọn nước đáp khác engine và cây là chuẩn). Ứng dụng chỉ chứng minh
  luật từng nước, chiếu bí ở cuối bài chiếu hết và quân lực cuối biến hơn lúc
  đầu (thang điểm quân thô: Xe 9, Pháo 4,5, Mã 4, Sĩ/Tượng 2, Tốt 1) ở bài ăn
  quân; không chứng minh đó là nước tốt nhất hay nước đáp mạnh nhất, và không
  đo mức ưu thế (ví dụ `mid-opening-04` chỉ hơn khoảng 1,8 tốt theo engine).
  Mỗi nước đúng chỉ có một nước đáp. Nước hợp lệ ngoài cây chỉ bị chấm chưa đạt
  theo §2 (bộ luật ở lượt cuối bài chiếu hết, hoặc Pikafish trên máy chủ với tài
  khoản); khách, máy bận hay bằng chứng chưa rõ (kể cả chiếu bí chậm hơn) vẫn chờ
  kiểm chứng. Ngưỡng 80/200 điểm và độ sâu là quy tắc học thử, chưa kiểm chứng;
  Pikafish tìm kiếm có giới hạn nên có thể chấm nhầm. Thử ngày 05/12/2026 trên máy
  tính của chủ dự án (Pikafish 2026-09-06, 1 giây mỗi lượt tìm, 6 tiến trình cùng
  lúc; không phải VM): 277/279 nước đúng của tác giả ra "cũng tốt", 2 "chưa chắc"
  (chiếu hết 5–6 lượt chưa tìm ra), không nước đúng nào "chưa đạt"; 515 nước ngẫu
  nhiên ngoài cây: 444 "chưa đạt", 71 "chưa chắc" (8 trong đó chiếu hết chậm hơn
  số lượt của bài). Ký pháp hiển thị do ứng dụng sinh từ UCI; trong lời giải của tác giả,
  ký pháp viết thường được đổi sang chữ hoa (x5.5 → X5.5).
- Bản tiếng Anh của 70 bài (nhận định, ý tưởng, lý do từng nước, phản ứng cần
  lưu ý) do Claude dịch ngày 20/11/2026 theo bảng thuật ngữ, chủ dự án đã duyệt
  cùng ngày; tiêu đề và mục tiêu tiếng Anh sinh từ mẫu. Cùng ngày, theo yêu cầu
  của chủ dự án, file Excel được sửa 8 ô (thiếu "Đen đi trước.", ký pháp
  "ss.5"/"b4t.1", lỗi gõ, hai câu thiếu chữ; bản gốc sao lưu trong `var/import/`).
- Bài do Claude soạn (lô đầu 07/12/2026: 20 bài, 18 chiếu hết, 2 ăn quân; lô
  11/12/2026: 25 bài, 23 chiếu hết, 2 ăn quân, 2 bài khó; lô 16/12/2026: 30 bài,
  21 chiếu hết, 9 ăn quân, 5 bài khó; lô 22/12/2026: 35 bài, 23 chiếu hết, 12 ăn
  quân, 8 bài khó; lô 29/12/2026: 35 bài, 23 chiếu hết, 12 ăn quân, 13 bài khó; lô
  18/01/2027: 35 bài, 25 chiếu hết, 10 ăn quân, 5 bài khó; lô 25/01/2027: 21 bài, 15 chiếu hết,
  6 ăn quân, 6 bài khó):
  không chuyên gia
  hay người chơi giỏi duyệt từng nước; chủ dự án đã tự xem và duyệt các bài, trừ lô 25/01/2027 đang chờ xem. Bài ăn quân
  là lựa chọn của Pikafish ở 800 nghìn nút, không chứng minh là tốt nhất; ngưỡng 2
  Tốt và gợi ý chương là quy tắc thử. Chạy thử 12 phút: chỉ khoảng 1/5 thế chiếu hết
  là chuỗi chiếu liên tục và rất ít thế Tốt dẫn đòn, nên chương Tốt cần chạy lâu
  hơn. Chạy 30 phút với `--fewer-pieces` (07/12/2026): 12 ứng viên, 2 thế Tốt dẫn
  đòn, chỉ 1 giải thích được bằng dữ kiện luật. Ngày 10/12/2026 (mỗi lượt 30 phút, 6
  tiến trình): ba lượt `--fewer-pieces` cho 46 ứng viên, chỉ 1 thế Tốt dùng được; hai
  lượt thường cho 115 ứng viên (phần lớn là Xe chiếu hết), 3 thế Tốt dùng được. Ngày
  12/12/2026: bốn lượt thường cho 115 ứng viên, 3 thế Tốt dùng được; lô 22/12/2026 lấy
  thêm 14 thế chưa dùng của các lượt trước. Miner
  chỉ ghi kết quả khi chạy xong, nên một lượt bị dừng giữa chừng là mất trắng (đã xảy
  ra ngày 10/12/2026). Bài từ thế đầu đã bớt quân không
  đến từ ván bắt đầu đủ quân; nguồn của bài ghi rõ điều đó. Ở vài bài ăn quân, bên kia
  ăn lại được quân vừa ăn ngay sau biến; lời giải ghi rõ điều đó, vì quân lực cuối
  biến chỉ tính theo thang điểm thô. Từ lô 22/12/2026, lời giải còn ghi khi bên kia ăn
  được một quân khác từ 2 điểm trở lên ngay sau biến, và phần lưu ý của bài chiếu hết ghi
  cả nước khác cũng chiếu bí kịp (do bộ luật tìm); ở bài ăn quân, nước khác gần tốt bằng
  theo Pikafish chỉ được ghi ở vài bài. Ngày 18/12/2026 (lô 29/12/2026): bốn lượt
  thường cho 72 + 49 + 34 + 40 = 195 ứng viên, 5 thế Tốt dẫn đòn, 2 thế dùng được.
  Lô này bỏ bài ăn quân mà sau nước đáp tốt nhất của bên kia (Pikafish) lời thực dưới
  3 điểm, và bài có nước ăn quân khác gần tốt bằng ở một lượt. Câu chữ của lô được
  một script ghép từ dữ kiện đã kiểm (bộ luật: chiếu, số cách đỡ, quân bị nhắm, đòn
  chiếu bí bị dọa hoặc bị gỡ; Pikafish: nước khác gần tốt bằng, nước đáp sau biến),
  rồi Claude đọc lại; vài nước yên lặng chưa có lý do vì dữ kiện không chỉ ra được.
  Ngày 19/12/2026 (lô 18/01/2027, soạn xong trước quãng tạm dừng theo lịch của chủ
  dự án): ba lượt thường cho 46 + 44 + 46 = 136 ứng viên, 6 thế Tốt dẫn đòn, 4 thế
  dùng được; lô lấy 12 bài từ ba lượt này (cả 4 bài Tốt) và 23 bài từ thế chưa dùng
  của các lượt trước. Bộ luật còn ghi khi một nước yên lặng giúp quân tránh bị ăn hoặc
  làm quân đang bị nhắm có quân bảo vệ; ba nước yên lặng có lý do lấy từ Pikafish (đối
  thủ dọa gì nếu người học bỏ lượt, người học dọa gì sau nước đó), và câu chữ ghi rõ
  là "Pikafish thấy".
  Ngày 30/12/2026 (lô 25/01/2027): hai lượt thường cho 47 + 50 = 97 ứng viên, 5 thế Tốt dẫn đòn,
  2 thế dùng được; lô lấy 13 bài từ hai lượt này và 8 bài từ thế chưa dùng của các lượt trước. 34 thế
  ăn quân chưa dùng thuộc nhóm Tốt và khai cuộc của các lượt trước được soát lại, chỉ 4 thế qua, lô dùng 1. Hai bài khai cuộc kết thúc
  bằng chiếu hết (nước thứ 30 của ván, còn 29 và 26 quân), như hai bài đã có ở lô 22/12/2026. Nước yên
  lặng ở 6 bài ăn quân được Pikafish xét lần hai; một bài bị thay vì lần hai chấm nước khác cao hơn.
  Ngày mở bài theo đồng
  hồ của thiết bị. Pack được tách từ ngày 10/12/2026: với 180 bài, phần tải cùng
  trang (`web/curriculum-pack.js`) 400 KB (nén gzip khoảng 30 KB), 8 file lời giải
  theo chương tổng 535 KB, mỗi file 50–83 KB, chỉ tải khi mở bài. Phần tải cùng trang
  vẫn lớn dần theo số bài (khoảng 2 KB mỗi bài; ngày 30/12/2026 với 273 bài là 624 KB, nén còn 46 KB,
  khoảng một nửa là cây nước đi mà nháp đã lưu cần để phát lại), trong đó nhãn kiểm chứng và nguồn
  (cả tiếng Anh) lặp lại ở từng bài. Mạng chậm thì phần giải thích chờ file chương,
  có nút tải lại; việc chấm nước không phụ thuộc file này.
- Xem lại ván của khách (`web/local-review.js`) chỉ nhìn trước vài nước, nên không thấy kế
  hoạch dài, bỏ sót gần nửa số lỗi nặng, và "chưa thấy nước nào làm mất quân" không có
  nghĩa là ván không có lỗi. Một quân mất khi đang thắng hoặc thua xa thường không được báo.
  Đo ngày 29/12/2026 trên máy tính của chủ dự án: 840 thế từ 84 ván giả lập kiểu người mới,
  tạo sau khi đã chốt thuật toán, Pikafish 2026-09-06 xét 150 nghìn nút mỗi lần. Điểm được
  đổi thành khả năng thắng từ -1 tới 1 bằng công thức lichess công bố. Máy báo 87 nước,
  Pikafish đồng ý 79 (kém nước tốt nhất ít nhất 0,1, hoặc đúng là chiếu hết trong ba nước);
  bản 28/12 báo 89, đúng 66. Trong 76 nước làm mất từ 0,3 khả năng thắng, cả hai bản đều tìm
  ra 43. Nước gợi ý cách nước tốt nhất không quá 0,1 ở 81/87, hai lần kém hơn nước đã đi.
  Các nước khác được coi là "cũng tốt": thử ngẫu nhiên 65 nước, 41 nước cách nước tốt nhất
  không quá 0,15, 10 nước kém hơn 0,3, nên trang chỉ nói "Máy thấy". Đây là ván giả lập, chưa
  phải ván của người thật. Mỗi thế mất khoảng 21 ms (trung vị trên máy đó); chưa đo trên
  điện thoại thật. Thế nào quá 5 giây thì bỏ qua, và trang ghi đã xem được bao nhiêu nước.
- Tài khoản: Pikafish trên máy chủ chỉ xem 20 nước của người chơi trong một ván. Ván dài hơn
  thì từ 29/12/2026 thiết bị quét cả ván trước (`pickTurns()` trong `web/app.js`), chọn những
  nước nó nghi là lỗi rồi mới tới các nước gần cuối; Pikafish vẫn là bên kết luận. Đo trên 18
  ván giả lập dài 28–50 nước mỗi bên (Pikafish xét 100 nghìn nút): 20 nước được chọn chứa 55
  trong 69 nước làm mất từ 0,3 khả năng thắng, 20 nước cuối chỉ chứa 25. Lỗi mà thiết bị không
  thấy vẫn có thể sót; trang ghi rõ đã xem bao nhiêu nước. Khách: 60 nước gần nhất.
- Hết giờ giữa chừng, Pikafish có khi chỉ để lại điểm cận ("tệ hơn hoặc bằng −474"), không so
  được. Từ 29/12/2026 lượt xem ván đọc điểm chính xác gần nhất của cùng nước đó, lùi tối đa 4
  nửa nước (`_settled_depth()` trong `app/pikafish.py`), trừ khi điểm cận cho thấy nước đi mất
  ít hơn hẳn (quá 35 điểm); khi đó trang không kết luận. Đo trên 757 nước của 18 ván trên ở
  thời gian mặc định (0,6 giây mỗi lượt tìm, máy tính của chủ dự án, không phải VM): lỗi nặng
  được báo tăng từ 32 lên 69 trong 69; tính cả giới hạn 20 nước mỗi ván thì từ 12 lên 55.
  Trong 99 nước báo thêm, lượt tìm dài gấp bốn đồng ý 98; nước còn lại mất ít hơn ngưỡng báo
  80 điểm. Bot và phần chấm bài (§2) vẫn đọc tầng sâu nhất.
- Từ 29/12/2026 lượt xem bằng Pikafish bỏ qua nước đi khi người chơi đã kém từ 500 điểm trước
  đó, hoặc vẫn hơn từ 500 điểm sau đó (`DECIDED` trong `web/app.js`); bỏ lỡ chiếu hết trong ba
  nước thì luôn nhắc. Người đang thua đậm vì vậy không được nhắc các lỗi sau đó, kể cả mất
  thêm quân; trang ghi rõ điều này. Trên 18 ván giả lập ở trên, nước hiện đầu tiên đúng là
  nước làm mất nhiều khả năng thắng nhất ở 15 ván (trước đó 10), số nước được báo giảm từ 139
  xuống 101, không mất lỗi nặng nào. Mức 500 chọn trên chính các ván đó, chưa thử với ván của
  người thật.
- Bản dành cho người mới (28/12/2026) chưa có người mới nào thử. Đã đi hết đường của người
  mới bằng Chromium, Firefox và WebKit (nhân của Safari) ở cỡ máy tính và điện thoại giả
  lập; điện thoại nằm ngang thì đo bàn cờ ở bốn cỡ màn hình bằng cả ba trình duyệt; cỡ máy
  tính bảng chỉ xem bằng Chromium. Chưa thử trên Safari thật hay điện thoại thật.
- Độ tương phản và nhãn được kiểm bằng axe-core 4 trong Chromium trên khoảng 30 trang (30/12/2026); công cụ
  này không thấy hết mọi lỗi. Chưa có ai dùng NVDA, TalkBack hay VoiceOver thật để thử.
- `tools/import_positions.py` (file JSON) chỉ kiểm luật, trùng thế và trường bắt
  buộc; không đánh giá nước tốt nhất, mục tiêu "advantage" vẫn chỉ thành bản
  nháp `line-v1-draft`. `tools/import_curriculum_xlsx.py` (file Excel của chủ dự
  án) nhận một file một lần: chạy lại thay toàn bộ `web/curriculum-pack.js` và các
  file lời giải theo chương;
  đợt bài sau cần gộp vào cùng file Excel hoặc mở rộng công cụ.
- Mũi tên trong câu trả lời là ý của người học, chưa được chấm. Các phương án của máy chưa có ở bài
  nhiều nước (bài đó có lời giải từng lượt) và ở nhánh tự đi thử khi xem lại ván.
- Dashboard đúng thiết kế cuối chưa đầy đủ. Lịch tuần chỉ đếm
  dữ liệu trên thiết bị hoặc tài khoản đang dùng. Mục tiêu tuần (3 bài hoặc 1 ván xem lại), số
  ngày học liền và vài câu kể lại tuần (29/12/2026, `web/next-practice.js`) được tính lại từ lịch
  sử đã lưu, không lưu thêm gì; mức 3 bài/1 ván là quy tắc thử, chưa kiểm chứng. Ván phân tích lại
  được tính vào tuần của lần phân tích mới nhất.
- Chưa có trọng tài nào xem lại cách xử lặp thế và chiếu dai (§3, mục 6–10), và đuổi dai chưa được
  xử; không đưa ranked lên khi chưa làm phần này. Phòng đã qua lần lặp thứ tư từ trước bản
  31/12/2026 thì hết ván ở lần lặp kế tiếp mà không được báo trước.

### Kỹ thuật và dữ liệu

- PvP polling khoảng 2 giây cho người đang chơi (ván đang chơi hoặc tạm dừng);
  người xem, phòng chờ và ván đã kết thúc khoảng 4 giây. Tab nền/mạng yếu có thể
  quá hạn 30 giây và bị coi mất kết nối. Từ 21/11/2026, một lần polling chỉ đọc
  SQLite: trạng thái "đang online" giữ trong bộ nhớ của tiến trình duy nhất và
  phòng chỉ được ghi khi ván đổi (hết giờ, mất kết nối, tạm dừng, hết hạn lời
  mời); giới hạn tần suất polling (180/phút/người) cũng trong bộ nhớ, thao tác
  ghi vẫn giới hạn trong SQLite; hàng chờ kết nối của server tăng từ 5 lên 128.
  Khởi động lại server làm mất trạng thái online, nhưng việc đó vốn đã tạm dừng
  mọi ván. Không chạy nhiều tiến trình/worker cùng lúc.
  Đo bằng `python tools/load_rooms.py` (server local riêng, database tạm, laptop
  Windows; không phải VM 2 vCPU, chưa đo trên VM; không đo production):
  trước khi sửa (20/11) 100 người p95 ~8,6 s kèm lỗi "database is locked", 200
  người có 22/100 ván bị xử thua oan; sau khi sửa (21/11) lấy trạng thái phòng
  100 người p50 ~75 ms / p95 ~0,2 s, 200 người p50 ~150 ms / p95 ~0,36 s, không
  lỗi, không ván nào bị tạm dừng hay xử thua oan. Đi nước vẫn là giao dịch ghi
  xếp hàng: 200 người p95 ~3,2 s. 400 người chưa đo được tin cậy vì chính máy
  đo bị quá tải. Đo lại ngày 31/12/2026 trên máy phát triển, sau luật lặp thế: 100 người, 60 giây, lấy trạng thái phòng p95 ~0,11 s, đi
  nước p95 ~0,17 s, không lỗi, không ván nào dừng oan. Đây vẫn không phải số đo của VM.
- Ghép cộng đồng theo thời gian, chưa theo trình độ.
- Quy tắc tên hiển thị chỉ là rào cản, không hiểu nghĩa: tên vẫn có thể là một câu ngắn,
  số viết bằng chữ hoặc chữ viết lách. Mỗi người chỉ hiện một tên trong một phòng, nhưng
  người lạ vẫn có thể tạo phiên khách mới (tối đa 20 phiên mỗi giờ từ một mạng) để vào
  bằng tên khác; khách bị chặn cũng quay lại được theo cách đó. Có báo cáo mới thì trang không báo cho người vận hành: phải
  tự mở trang Quản trị. Ngoài người vận hành, chưa có người kiểm duyệt nào khác. Báo cáo là ý kiến của người báo; riêng
  "Nghi dùng máy tính cờ" thì hiện chưa có cách kiểm chứng. Dữ liệu phòng gửi cho người
  trong phòng còn chứa mã tài khoản nội bộ, giao diện không hiện mã này.
- Khung trang viết sẵn bằng tiếng Việt và chỉ được dịch khi script tải xong, nên mở bản
  tiếng Anh trên mạng chậm vẫn thấy tiếng Việt trước. Giả lập 4G chậm trên máy tính của
  chủ dự án ngày 30/12/2026 (CPU chậm đi 4 lần, mỗi loại đo 4–6 lần, số đo dao động): bấm được sau
  khoảng 4,1 giây ở bản tiếng Việt (trước đó 4,5) và 4,7 giây ở bản tiếng Anh (trước đó 4,9). Mở lại khi tệp đã có trong
  máy, CPU chậm đi 6 lần: 1,0 giây (trước đó 1,6). Chưa đo trên điện thoại thật.
- Cookie phòng khách 24 giờ. Giữ phòng và biên bản có khách 30 ngày (chủ dự án
  chốt 19/11/2026) bằng lệnh `prune-rooms`: xem trước, chỉ xóa khi có
  `--confirm`; trên production, cron chạy hằng ngày lúc 20:45 UTC sau backup 20:15
  (người vận hành cài 21/11/2026). Từ 31/12/2026 lệnh này xóa luôn báo cáo quá 90 ngày và lượt chặn với khách đã hết phiên. Backup database
  chạy hằng ngày, giữ 14 ngày (theo chủ dự án), nên bản cũ còn trong backup tới
  khi xoay vòng.
- Xóa tài khoản hoặc khách: ván đã kết thúc chung với người khác được ẩn danh
  ("Người chơi đã xóa", mã ngẫu nhiên riêng từng ván) cho đối thủ giữ lại; ván
  không còn tài khoản nào đọc được thì xóa. Phòng đang chờ/đang chơi có người đó
  vẫn bị đóng, ván dở không được ghi kết quả. Bản ván đối thủ đã lưu vào tiến độ của họ
  chỉ đổi tên khi họ tải lại ván online (nút Tải ván đã hoàn tất của tôi, hoặc sau ván kế tiếp);
  đối thủ là khách thì ván bị xóa khỏi máy chủ, còn bản trong trình duyệt của họ giữ tên cũ.
- Thống kê học do client đồng bộ, không chống gian lận.
- Gộp hai bản tiến độ không biết thứ gì đã bị xóa, nên thứ xóa ở một máy có thể hiện lại;
  mỗi loại bài chỉ giữ một bài đang làm dở (bài chưa xong trước, rồi tới bài làm gần đây
  hơn); cài đặt lấy theo máy đang bấm gộp; bản gộp quá 2 MB thì chưa lưu. Ẩn trang lúc
  mất mạng thì thay đổi cuối nằm lại làm nháp trên máy đó. Nháp do phiên bản trước
  13/12/2026 để lại được hỏi lại một lần. Xóa tài khoản không xóa bản nháp còn lưu trên
  máy khác. Trang mở từ trước khi deploy chưa hiện lượt làm các bài mới cho tới khi được
  tải lại, và có thể bỏ một cài đặt mới thêm; khách còn mở một tab từ trước 29/12/2026 và đóng
  tab đó sau cùng thì mất các dấu ★ vừa bấm (ghi chú vẫn còn); trang chạy code trước bản sửa 14/12/2026 vẫn
  bỏ lượt làm bài mới khi lưu. Deploy chỉ đổi `index.html` thì trang đang mở không nhận ra.
- Nhập tiến độ chỉ nhận file xuất của Cờ Chill (`co-chill-personal-export` v1,
  `co-chill-account-export-v1`), tối đa 5 MB. Không nhập bài đang làm dở, ván
  chưa kết thúc, ván online, phản hồi, danh sách chặn, báo cáo đã gửi, tên hồ sơ, đáp án hay quyền. File xuất cá
  nhân không có mã lượt làm bài nên mã được dựng lại; lượt trùng thời điểm bắt
  đầu và kết thúc được coi là một. Ván được bộ luật chơi lại; kết quả luật không
  tự xác định (xin thua, hết giờ, hòa thỏa thuận) lấy theo file. Ghi chú ở ván online thì vào
  đúng ván đó nếu máy đã có; nếu chưa, bảng xem trước ghi số ghi chú bị bỏ.
- Đánh dấu tối đa 300 bài; mỗi ghi chú tối đa 1000 chữ cái. File "Xuất biên bản" không kèm ghi chú, vì
  biên bản thường được gửi cho người khác.
- Bài cơ bản và bài nhiều lượt dùng chung một quy tắc lịch ôn: tự làm liên
  tiếp thì giãn 1/2/7/14/30 ngày, có trợ giúp thì 2 ngày và đặt lại chuỗi, bài
  cơ bản làm sai thì 1 ngày. Ngày ôn bài nhiều lượt được tính lại từ lịch sử khi
  đồng bộ. Đây là quy tắc thử nghiệm, chưa kiểm chứng hiệu quả ghi nhớ.
- Nhánh hợp lệ ngoài cây duyệt: Pikafish chỉ chấm nước đầu tiên ra ngoài cây
  (cũng tốt / chưa đạt / chờ); bài không đi tiếp theo nhánh mới và không có LLM chấm.
- File lịch ôn là bản chụp lúc tải: học thêm thì lịch trong máy không tự đổi, phải xóa lịch nhắc cũ rồi tải lại.
  Chưa thử nhập vào ứng dụng lịch nào trên điện thoại thật. Nhắc nghỉ đếm riêng từng tab, nên đổi tab hoặc đổi máy thì
  đếm lại từ đầu.
- Database, localStorage và backup chưa mã hóa ở mức ứng dụng.
- Bộ kiểm thử chạy trên source; không xác nhận Pikafish thật, VM, HTTPS/DNS,
  hai mạng Internet hay tải lớn, và không phải kiểm toán bảo mật, khả năng truy
  cập hay hiệu quả giáo dục.
- Ngày 28/10/2026 một lượt chạy từng báo 13 assertion fail trong nhóm Pikafish
  rồi tự đạt khi chạy lại. Test hợp đồng NNUE/clamp nay dùng timeout mặc định
  của adapter; điều này chỉ ổn định test. Nếu gặp lại lỗi, lưu log trước khi
  chạy lại.

## 5. Dữ liệu và quyền riêng tư

Mô tả hành vi code, không phải chứng nhận tuân thủ. Trang "Dữ liệu và quyền riêng
tư" (`#privacy`) ghi liên hệ, phạm vi độ tuổi, quy trình yêu cầu xóa và thời hạn
backup (chủ dự án chốt 18/12/2026): liên hệ qua phản hồi trong Trợ giúp (cần đăng
nhập; ai không đăng nhập được thì nhờ người đã giới thiệu Cờ Chill chuyển lời), từ 8
tuổi và người dưới 16 tuổi cần cha mẹ hoặc người giám hộ đồng ý, người vận hành xóa
theo yêu cầu trong vòng 7 ngày bằng lệnh `delete-account`, mỗi bản sao lưu giữ 14
ngày. Câu "chậm nhất 14 ngày" chỉ đúng khi thư mục backup không còn file `manual-*`
hay file tên khác (không bắt đầu bằng `cochill-`) cũ hơn 14 ngày, vì cron không tự
xóa các file đó. Chưa có kênh liên hệ dùng được mà không cần đăng nhập.

| Cách dùng | Dữ liệu |
|---|---|
| Học/chơi local với khách | localStorage: ván, nháp, lượt học, lịch ôn, bài đánh dấu, ghi chú, sở thích |
| Khách tham gia phòng online | Server: danh tính khách, tên hiển thị, phòng, biên bản, lời nhắn mẫu, người đã chặn, báo cáo đã gửi; cookie phòng 24 giờ, lượt chặn có khách cũng hết sau 24 giờ; sau 30 ngày `prune-rooms` ẩn danh hoặc xóa |
| Đăng nhập | SQLite: username, tên hiển thị, hash mật khẩu, hash mã khôi phục và ngày lưu mã, phiên, tiến độ đồng bộ, phản hồi, nhật ký vận hành, mã hồ sơ công khai và lựa chọn công khai/riêng tư, người đã chặn, báo cáo đã gửi (giữ 90 ngày), lý do nếu hồ sơ bị ẩn, link chia sẻ ván đang bật (kèm nước đi và kết quả nếu không phải ván online) |
| Mọi trình duyệt chưa tắt đếm lượt dùng | Server: tổng của từng ngày, không gắn với ai; mã băm địa chỉ mạng khoảng một ngày để chặn gửi ồ ạt. localStorage: ngày đầu tiên, việc đã đếm hôm nay |
| Bản nháp tài khoản trên thiết bị | Cache riêng theo tài khoản; không mã hóa; đăng xuất thì xóa, hết phiên thì còn giữ |

- Đăng ký không hỏi email, ngày sinh hay số điện thoại. Không tracker của bên thứ ba, không
  gửi dữ liệu người học cho AI hay để huấn luyện. Gửi phản hồi và chia sẻ ván là thao tác chủ
  động.
- Mật khẩu và mã khôi phục băm scrypt có salt; token ngẫu nhiên lưu bản băm. Cookie HttpOnly,
  SameSite, Secure khi có HTTPS; một phiên mỗi tài khoản; server kiểm tra
  Origin, CSRF và vai trò. Tên, nước đi, lời nhắn trong phòng được người tham
  gia và người xem thấy; suy nghĩ sau ván không công khai. Hồ sơ công khai (tắt
  sẵn ở tài khoản mới từ 18/12/2026; nếu bật) cho mọi người có link thấy tên hiển thị, tháng tham gia và ván online đã
  kết thúc; không có tên đăng nhập, mã tài khoản, tiến độ học hay câu trả lời.
- Owner/report thấy thống kê và danh sách/biên bản đã lọc, không thấy mật khẩu,
  token, câu trả lời phản ánh riêng hay ghi chú riêng; report không có quyền quản trị. Báo cáo về người chơi, kể cả ai
  đã báo, chỉ tài khoản quản trị đọc được. Người có
  quyền hệ điều hành vẫn đọc được database và backup.
- Có xuất JSON cá nhân, xóa dữ liệu học (khách: trên thiết bị; đang đăng nhập: trong tài
  khoản, trên mọi máy, câu hỏi xóa nói rõ điều đó; dấu ★ mất theo, ván và ghi chú trong ván được
  giữ), xóa từng ván cùng ghi chú và dấu ★ của ván đó, xóa tài khoản (xác nhận mật khẩu), xóa
  khách phòng. File xuất của tài khoản có danh sách chặn, báo cáo đã gửi và link chia sẻ ván đang bật, không có báo cáo người khác gửi về mình. Xóa một ván, xóa toàn bộ tiến độ trong tài khoản hoặc xóa tài khoản thì link của các ván đó tắt. Xóa tài
  khoản hoặc khách thì mọi lượt chặn có người đó và báo cáo về người đó bị xóa; báo cáo người đó đã gửi được giữ, không còn
  ghi ai gửi. File xuất không chứa khóa đáp án; có thể nhập lại vào tài khoản hoặc trình duyệt đang dùng sau khi xem trước và xác nhận. Có
  lệnh xem trước/xóa tài khoản không hoạt động 365 ngày, lệnh xem trước/xóa một tài
  khoản theo yêu cầu khi người dùng không tự xóa được, ví dụ mất cả mật khẩu lẫn mã khôi phục
  (`delete-account`, cách dùng trong `deploy/DEPLOY_GCP_VI.md`), và lệnh dọn phòng/khách
  sau 30 ngày (`prune-rooms`), đều chỉ xóa khi người vận hành xác nhận (với
  `prune-rooms`, người vận hành đã xác nhận bằng cron hằng ngày).
- Database và backup là hai nơi khác nhau: yêu cầu xóa phải được áp dụng lại khi
  phục hồi backup; file đã tải xuống không tự bị thu hồi.
- Dùng ván người chơi làm bộ bài chung cần đồng ý riêng.

## 6. AI, nguồn nội dung và bên thứ ba

- Codex, Claude và GitHub Copilot viết gần như toàn bộ code và kiểm thử, cùng tài liệu;
  Gemini dùng rất ít, để lấy thông tin chung. Chủ dự án đưa ý tưởng, quyết định, duyệt
  thay đổi và chỉ tự sửa code khi có chỗ lỗi. Lịch sử Git chỉ ghi đồng tác giả AI từ
  28/10 tới 06/12/2026 (38 commit), nên không kể hết phần AI đã làm. Các commit đầu
  không có dòng đó, nhưng `AI_USAGE.md` ở commit thứ hai (e66c6c0, 08/10/2026) ghi rõ
  Codex viết ứng dụng, còn chủ dự án đưa ý tưởng, cách học và quy trình mong muốn.
- Luật Python/JavaScript quyết định nước hợp lệ. Máy cơ bản là tìm kiếm
  heuristic nông, không phải Pikafish hay ML. `app/pikafish.py` là adapter của
  dự án, không chứa binary, NNUE hay mã Pikafish; test dùng tiến trình UCI giả,
  không chứng minh sức cờ. Kiểm tra giấy phép binary, source và weights trước
  khi tải hoặc phân phối.
- Giải thích dùng template với bằng chứng luật/biến đã kiểm tra, hoặc lời trong
  file Excel của chủ dự án (70 bài, §2: một phần do chủ dự án viết, một phần do
  công cụ AI; nguồn thế cờ ghi trong bài: ván tự đấu Pikafish hoặc tự dựng). Bản tiếng Anh của phần này do Claude dịch, chủ dự án
  đã duyệt (20/11/2026). Trước khi tích
  hợp LLM cần provider, sự đồng ý dữ liệu, schema bằng chứng, rubric, bộ kiểm
  thử chống bịa và phương án template khi lỗi; mọi nhận định nước/điểm/biến
  phải đối chiếu engine.
- Bài do Claude soạn: thế cờ lấy từ ván Pikafish tự đấu trên máy của chủ dự án
  (không lấy từ sách hay kho ván ngoài), lời giải là biến Pikafish chọn ở 800 nghìn
  nút, chiếu hết được bộ luật chứng minh; câu chữ do Claude viết, chưa qua chuyên
  gia. Pikafish là phần mềm GPL-3.0 chạy riêng trên máy, không nằm trong repo.
- Bài học và 27 bài cơ bản là nội dung tự dựng của dự án: 12 bài do Codex soạn
  (nhãn `synthetic-codex-v1`), 15 bài do Claude soạn (nhãn `synthetic-claude-v1`). Không scrape kho ván hay sao
  chép chú giải/sách. Thống kê/cấp/lịch ôn là quy tắc thử nghiệm; không công bố
  Elo, số người dùng hay hiệu quả chưa đo.
- Logo và cover (`web/logo-co-chill.webp`, `web/cover-co-chill.webp`) do chủ
  sản phẩm cung cấp, ảnh gốc tạo bằng ChatGPT (thông tin ghi trong file PNG đầu tiên,
  còn trong lịch sử Git). Bản WebP 02/11/2026 bỏ chữ "CLB CỜ TƯỚNG"; chữ 兵 và 士
  trên ảnh bìa vẽ bằng font Ma Shan Zheng (SIL Open Font License 1.1), chỉ có
  trong ảnh. Linh vật Pet Chill (`web/pet-chill*.svg`) là SVG tự vẽ cho dự án.
- Hình minh họa luật, bảy bài đi thử, câu chữ trang luật và ví dụ ở màn đầu (28/12/2026) do
  Claude soạn; thế cờ tự dựng. Test đối chiếu mọi ô đi được và số nước ít nhất với bộ luật;
  chưa có chuyên gia nào duyệt.
- Font: bản cắt nhỏ (chữ Latin, tiếng Việt và khoảng 30 chữ Hán của quân cờ) của
  Be Vietnam Pro, Baloo 2 và Noto Serif TC, giấy phép SIL OFL 1.1 trong
  `docs/licenses/`, đặt trong `web/font-*.woff2`. Thêm chữ Hán mới vào giao diện
  thì phải cắt lại font bằng `tools/subset_fonts.py` (§8), nếu không chữ đó dùng
  font của máy. Không tải font, script hay tracker từ trang khác.
- Gunicorn trong `requirements.txt` dành cho Linux production; giữ giấy phép
  dependency khi phân phối môi trường cài sẵn.
- Tham khảo: [Pikafish](https://github.com/official-pikafish/Pikafish),
  [UCI commands](https://github.com/official-pikafish/Pikafish/wiki/UCI-%26-Commands),
  [networks](https://github.com/official-pikafish/Networks),
  [WCAG](https://www.w3.org/WAI/WCAG22/quickref/). Dẫn nguồn không cấp quyền
  sao chép hay chứng nhận tuân thủ.
- Giấy phép (chủ dự án chọn 22/12/2026, ghi trong [LICENSE](../LICENSE)): mã nguồn
  theo MIT; bài tập, bài học, hình ảnh và logo giữ mọi quyền. Không thêm license hoặc
  dataset bên ngoài khi chưa được duyệt.

## 7. Việc tiếp theo

Trước hết: cho vài người mới thử bản 28/12/2026 theo
[playtest-checklist.md](playtest-checklist.md) và ghi lại chỗ vướng, rồi mới thêm tính năng.

1. Nghiệm thu tài khoản trên hai thiết bị và hai mạng thật. Đã làm (13/12/2026): test tự
   động một tài khoản trên nhiều máy với máy chủ thật chạy tại máy phát triển
   (`tools/test_two_devices.cjs`), và sửa các lỗi mất tiến độ, hỏi nhầm "chọn bản giữ" mà
   test tìm ra; các tình huống chính đã chạy lại trên Edge thật ở máy đó. Còn lại: thử
   tay bằng máy tính và điện thoại thật, trên hai mạng thật. Nút gộp hai bản khi cả hai
   máy đều có thay đổi: đã làm (13/12/2026).
2. Xác minh GCP/Pikafish: version, path, NNUE, UCI handshake, timeout, tải.
3. Lấy lại mật khẩu: đã làm bằng mã khôi phục, không cần email (31/12/2026, §1). Nếu sau này thêm
   email khôi phục thì cần email đã xác minh và link một lần có hạn; chủ dự án duyệt dịch vụ gửi thư.
4. Nhập tiến độ: đã có xem trước, gộp/thay thế và kiểm tra theo bộ sanitize;
   còn thiếu nhập bài đang dở/ván chưa kết thúc và chưa thử với file lớn thật.
5. Bài trung/nâng cao thật: đã nhập 70 bài từ file Excel của chủ dự án (20/11/2026) với kết
   thúc chiếu hết hoặc hơn quân, bản tiếng Anh đã duyệt. Chấm nước ngoài cây bằng
   bộ luật và Pikafish trên máy chủ: đã làm (05/12/2026, §2). Công cụ cho lô bài do
   Claude soạn và ngày mở bài: đã làm (06/12/2026, §2, §8). Lô đầu 20 bài (07/12/2026), lô hai 25 bài (11/12/2026), lô ba 30 bài (16/12/2026; chương Tốt lên 10), lô bốn 35 bài (22/12/2026; thêm 7 bài khai cuộc, 7 bài An toàn Tướng, 4 bài Tốt), lô năm 35 bài (29/12/2026; thêm 5 bài khai cuộc, 9 bài An toàn Tướng, 2 bài Tốt), lô sáu 35 bài (18/01/2027; soạn và merge trước quãng tạm dừng theo lịch của chủ dự án; thêm 6 bài khai cuộc, 7 bài tàn cuộc, 4 bài Tốt), lô bảy 21 bài (25/01/2027; cũng soạn trước quãng đó; thêm 5 bài khai cuộc, 3 bài Tốt; kho lên 300 bài). Không phải soạn hay merge lô nào trong quãng tạm dừng. Còn lại: thêm bài
   Tốt (thế Tốt dẫn đòn vẫn hiếm, khoảng 2–3% ứng viên), bài ăn quân, bài khó và bài khai cuộc,
   mỗi tuần một lô. Tách pack: đã làm (10/12/2026, lời giải theo chương chỉ tải khi mở bài);
   còn có thể gộp nhãn kiểm chứng và nguồn lặp lại để phần tải cùng trang nhỏ thêm.
6. LLM giải thích dựa trên schema bằng chứng, có rubric và tập kiểm thử.
7. Bot 7 cấp, hàng đợi và hạn 10 giây: đã làm (21/11/2026, [BOT_LEVELS.md](BOT_LEVELS.md)).
   Tự đấu lần đầu (21/11/2026, BOT_LEVELS.md §7) đo bảng thứ hai; bảng đang dùng
   là bản thứ ba (cùng ngày, BOT_LEVELS.md §3). Chủ dự án thấy cấp 3 của bản này
   vừa sức và chọn không tự đấu lại (05/12/2026). Còn
   lại: ván thử của người thật cho cấp 1–3; đo thời gian mỗi nước trên chính VM;
   không gán Elo. Sau deploy
   21/11/2026, RAM trống trên VM giảm khoảng 210 MB khi Pikafish chạy thường trực.
8. Câu trả lời bằng mũi tên: đã làm (30/12/2026). Luật lặp thế và chiếu dai trong phòng: đã
   làm (31/12/2026). Còn lại: luật đuổi dai, chat có quản trị; thử tải nhỏ
   và chốt luật trước bất kỳ ranked nào.
9. PvP: đã giảm tải polling (21/11/2026, §4). Còn lại: đo trên một VM thử
   (không phải production); nếu cần hơn ~200 người cùng lúc thì giảm thời gian
   ghi của nước đi (dùng lại kết nối SQLite, `synchronous=NORMAL`) hoặc chuyển
   sang kênh đẩy (SSE/WebSocket).

## 8. Quy trình đóng góp

1. Tạo nhánh từ `main` (tên cũ `codex-full`, đổi ngày 06/12/2026); thay đổi tập trung, thêm hoặc sửa test khi đổi
   hành vi. Sau khi sửa `web/`, chạy `python tools/stamp_static_versions.py`. Sửa
   `piece-guide.js`, bản tiếng Anh của nó hoặc `tools/public_articles.cjs` thì chạy thêm
   `node tools/build_public_pages.cjs`.
2. Chạy từ thư mục gốc: `python tools/run_checks.py` và `git diff --check`
   (Python 3.12; Node theo `.nvmrc`; không cần npm package).
3. Mở Pull Request vào `main`; GitHub Actions
   (`.github/workflows/checks.yml`) phải đạt. Merge bằng merge commit rồi xóa
   nhánh; repo chỉ giữ nhánh `main`.
4. Không push thẳng vào `main`, không viết lại lịch sử. Chỉ chủ dự án
   deploy Production theo `deploy/DEPLOY_GCP_VI.md`.
5. Không làm yếu test, không commit secret, database, dữ liệu người học hay
   backup; giữ chức năng xuất/xóa dữ liệu. `python tools/check_secrets.py` (nằm trong bộ kiểm tra) dò khóa, mật khẩu
   và file riêng tư trong repo; thêm `--history` để dò cả lịch sử Git (lần dò 30/12/2026: không có khóa thật nào).
   Khóa đã lỡ push thì phải đổi khóa mới, xóa dòng là không đủ. Bộ dò chỉ biết các mẫu khóa thường gặp.
6. Thư viện: `.github/dependabot.yml` cho GitHub tìm bản mới của `requirements.txt` và các action mỗi tháng một lần
   và mở Pull Request. Đọc ghi chú phát hành trước khi merge, vì bản Gunicorn mới được cài khi chạy `deploy/update.sh`.
7. Số phiên bản: thay đổi người dùng thấy được thì tăng số trong thẻ `<meta name="version">` của `web/index.html` và
   thêm mục cùng số ở đầu tháng trong `CHANGELOG.md` (`năm.tháng.lần thứ mấy trong tháng`, sang tháng đếm lại từ 1;
   `test_startup.cjs` so hai nơi). Deploy xong, chủ dự án có thể tạo bản phát hành trên GitHub với tag `v` + số đó.
8. Báo lỗi: hệ điều hành, phiên bản Python, commit, các bước tái hiện, kết quả
   mong đợi và thực tế. Lỗi luật kèm thế tự tạo, bên đi và nước đi. Xóa thông
   tin cá nhân khỏi log và ảnh chụp.

### Chạy và kiểm tra trên máy

Cần Python 3.12; bộ kiểm tra cần thêm Node.js theo `.nvmrc`. Chạy từ thư mục
gốc của repo:

```powershell
python co_chill_server.py serve --port 8769
```

Mở <http://127.0.0.1:8769/>. Dữ liệu nằm trong SQLite dưới `var/`; không đưa
vào Git.

```powershell
python tools/run_checks.py
```

Phần cuối của bộ kiểm tra mở Chrome, Chromium hoặc Edge có sẵn trên máy, chạy ẩn với hồ sơ trống riêng, và đi trọn
các hành trình của người dùng (tự bật máy chủ riêng với database tạm, khoảng một phút). Máy không có trình duyệt nào
thì phần này ghi `SKIPPED`; trình duyệt ở chỗ khác thì đặt `CO_CHILL_BROWSER`. Chạy riêng, hoặc chỉ một hành trình:

```powershell
node tools/test_browser.cjs
node tools/test_browser.cjs "two friends"
```

Chỉ chạy phần một tài khoản trên nhiều máy (tự bật máy chủ riêng với database tạm, khoảng
nửa phút):

```powershell
node tools/test_two_devices.cjs
```

Kiểm tra một file thế cờ mới (chỉ luật, không ghi gì vào `web/`), xem
[POSITION_IMPORT.md](POSITION_IMPORT.md):

```powershell
python tools/import_positions.py path\to\positions.json
```

File Excel bài tập của chủ dự án nằm trong `var/import/` (Git bỏ qua). Kiểm tra
file, rồi tạo lại `web/curriculum-pack.js` và 8 file `web/curriculum-text-<chương>.js`
kèm bản tiếng Anh (`tools/curriculum_pack_en.json`); chạy lại trên cùng file không đổi gì
(`python tools/stamp_static_versions.py --check` báo lỗi nếu pack ghi sai phiên bản file chương):

```powershell
python tools/import_curriculum_xlsx.py
python tools/import_curriculum_xlsx.py --write
python tools/stamp_static_versions.py
```

Lô bài Claude soạn nằm trong `tools/curriculum_claude/` và được đọc cùng lệnh trên
(bỏ qua bằng `--batches ""`). Mỗi lô thêm một dòng vào [CHANGELOG.md](../CHANGELOG.md),
nơi ghi thay đổi người học nhìn thấy được. Tìm thế cờ cho lô mới bằng Pikafish thật (chỉ trên
máy của chủ dự án hoặc máy thử, không chạy trên VM production; chiếm trọn số CPU
chọn trong suốt thời gian chạy; kết quả nối vào `var/mine/candidates.jsonl`):

```powershell
python tools/mine_exercises.py --confirm-test-machine --engine var\pikafish-2026-09-06\Pikafish-Windows-x86-64-universal.exe --nnue var\pikafish-2026-09-06\pikafish.nnue --minutes 30 --workers 6
```

Thêm `--fewer-pieces` để mỗi ván bắt đầu từ thế đầu đã bớt cùng 2–4 Xe, Mã, Pháo ở
cả hai bên (giữ mọi Tốt, Sĩ, Tượng), nhằm tìm bài Tốt trong tàn cuộc; nguồn của ứng
viên ghi "Ván tự đấu Pikafish từ thế đầu đã bớt quân" và lưu thế bắt đầu (`start`).

Cắt lại font giao diện khi thêm chữ Hán mới (chỉ khi phát triển; cần
`python -m pip install fonttools brotli`, nên cài trong môi trường ảo; file font
gốc lấy từ repo google/fonts, xem đầu file tool). `--check` liệt kê chữ còn
thiếu:

```powershell
python tools/subset_fonts.py --check
python tools/subset_fonts.py --source path\to\font-folder
python tools/stamp_static_versions.py
```

Vẽ lại bàn cờ, quân cờ và logo của hình trong thẻ xem trước (chỉ khi phát triển; cần
Node.js và Chrome, Chromium hoặc Edge, máy chủ thì không cần):

```powershell
node tools/draw_board_card.cjs
```

Đo tải poll phòng trực tuyến trên máy này (tự chạy server riêng với database
dùng một lần và từ chối mọi địa chỉ không phải local):

```powershell
python tools/load_rooms.py
```
