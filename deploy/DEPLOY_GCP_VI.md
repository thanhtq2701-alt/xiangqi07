# Triển khai Cờ Chill trên VM GCP

Hướng dẫn này khớp cấu hình Production đã được chủ dự án cung cấp: Ubuntu
24.04, Python 3.12, code tại `/var/www/html`, venv tại
`/var/www/html/.venv`, systemd service `cochill.service`, Nginx HTTPS và
SQLite trên cùng VM. Tên miền chính thức là `cochill.vn`.

> Không đưa secret, mã TOTP, mật khẩu, database hoặc backup vào Git/chat.
> Thao tác khôi phục/cập nhật Production cần cửa sổ bảo trì và backup riêng.

## 1. Những gì đang chạy

- Ứng dụng: `/var/www/html/co_chill_server.py serve --host 127.0.0.1 --port 8000`
- Service: `cochill.service`, chạy dưới `thanhtq2701`
- Biến bí mật/cấu hình: `/etc/cochill.env` (quyền đọc hạn chế)
- Database: `/var/www/html/var/co_chill_accounts.sqlite3`
- Nginx công khai HTTPS; Python chỉ nghe loopback.
- Sao lưu hằng ngày vào `~/backups`, giữ 14 ngày.

`cochill.service` và `nginx-cochill.conf` trong thư mục này là mẫu để đối
chiếu/cài lại, không phải lệnh tự động sửa VM. Đọc kỹ trước khi thay cấu hình
đang hoạt động.

## 2. Thiết lập ban đầu

1. Cài Ubuntu 24.04, Git, Python 3.12/venv, Nginx và Certbot; mở firewall
   chỉ các cổng cần thiết (SSH, HTTP/HTTPS). Trỏ cả `cochill.vn` và
   `www.cochill.vn` theo quyết định DNS đã duyệt.
2. Clone repository vào `/var/www/html` hoặc triển khai source đã duyệt. Đảm
   bảo thư mục này thuộc đúng tài khoản vận hành; không đặt database trong
   web root được Nginx phục vụ trực tiếp.
3. Tạo venv và cài requirements của repo:

   ```sh
   cd /var/www/html
   python3.12 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   ```

4. Tạo `/etc/cochill.env` từ mẫu `deploy/cochill.env.example`. Điền:
   `CO_CHILL_PUBLIC_ORIGIN=https://cochill.vn`,
   `CO_CHILL_DB_PATH=/var/www/html/var/co_chill_accounts.sqlite3`,
   `CO_CHILL_ADMIN_TOTP_SECRET` và đường dẫn Pikafish/NNUE đã được kiểm tra.
   Đặt `CO_CHILL_TRUSTED_PROXIES=127.0.0.1` chỉ khi Nginx cùng VM kết nối
   từ loopback và ghi đè `X-Real-IP` bằng `$remote_addr`. Bỏ biến này/để
   trống nếu proxy không phải proxy tin cậy; khi trống, throttle dùng
   `REMOTE_ADDR`.
5. Hạn chế quyền file môi trường (ví dụ `root` sở hữu, nhóm service chỉ đọc,
   mode `640`; hoặc quyền `600` nếu owner là tài khoản service). Không ghi
   secret vào shell history, log hay repo.
6. Cấp chứng chỉ Let's Encrypt cho `cochill.vn` và `www.cochill.vn`. Mẫu
   Nginx cuối dùng certificate tại
   `/etc/letsencrypt/live/cochill.vn/`. Nếu chứng chỉ chưa tồn tại, dùng
   cấu hình HTTP tạm thời để Certbot cấp chứng chỉ trước khi cài mẫu HTTPS.
7. Cài `deploy/cochill.service` thành
   `/etc/systemd/system/cochill.service`. Cài ba server block trong
   `deploy/nginx-cochill.conf` vào sites-available, bật site, chép
   `deploy/nginx-cochill-gzip.conf` thành `/etc/nginx/conf.d/cochill-gzip.conf`,
   rồi kiểm tra `sudo nginx -t` trước khi reload.
8. Chạy `sudo systemctl daemon-reload`,
   `sudo systemctl enable --now cochill.service`; sau đó
   `sudo systemctl restart nginx`. Kiểm tra
   `curl -fsS https://cochill.vn/api/health`.

Mẫu Nginx đặt `client_max_body_size 3m`: API giới hạn body ở 2 MiB state cộng
64 KiB overhead; 3 MiB cho khoảng đệm giao thức mà không vượt mức API.
Proxy đặt `X-Real-IP` bằng địa chỉ TCP thực `$remote_addr`, không tin giá trị
client gửi. Ứng dụng không dùng `X-Forwarded-For`.

## 3. Cập nhật code

### Cập nhật bằng một lệnh

Từ tài khoản `thanhtq2701`, chạy tại `/var/www/html` trên nhánh
`main`:

```sh
cd /var/www/html
./deploy/update.sh
```

Nhánh chính đổi tên từ `codex-full` thành `main` ngày 06/12/2026. Thứ tự: deploy
bản có script ghi `main` khi nhánh trên GitHub còn tên cũ, rồi chủ dự án đổi tên
nhánh trên GitHub, rồi đổi tên một lần trên VM (và trên máy của mỗi người):

```sh
cd /var/www/html
git branch -m codex-full main
git fetch origin --prune
git branch -u origin/main main
git remote set-head origin -a
```

Script kiểm tra nhánh và các thay đổi ở file được Git theo dõi (file
untracked được phép), tạo backup bằng lệnh `backup` của ứng dụng trước khi
fetch, rồi hiển thị commit/diffstat và chờ xác nhận. Dùng
`./deploy/update.sh --yes` chỉ khi đã xem xét trước thay đổi sắp kéo về.
Script chỉ đọc dòng `CO_CHILL_DB_PATH` cần thiết từ `/etc/cochill.env`;
không in hay sửa file môi trường. Nó chỉ cài lại requirements khi file đó
thay đổi, kiểm tra cú pháp Python trước restart và chờ health check tối đa
30 giây.

Nếu triển khai lỗi sau khi kéo code, script in lệnh quay lại commit trước,
restart service và đường dẫn backup. Lệnh đó không khôi phục database tự
động; việc restore database là thao tác riêng cần được cân nhắc/duyệt.
Script không thay đổi `/etc/cochill.env`, Nginx, Certbot hay cron.

### Hướng dẫn thủ công dự phòng

Trước khi cập nhật, xác nhận đây là branch/revision đã duyệt để chạy Production,
worktree sạch và backup gần nhất dùng được. Không kéo branch thử nghiệm hoặc
chép đè database.

```sh
cd /var/www/html
git status --short
git branch --show-current
git pull --ff-only origin main
.venv/bin/pip install -r requirements.txt
.venv/bin/python tools/run_checks.py
sudo systemctl restart cochill.service
sudo systemctl status cochill.service --no-pager
curl -fsS https://cochill.vn/api/health
```

`git pull --ff-only` sẽ dừng nếu cần merge; không tự giải quyết conflict trên
Production. Với thay đổi requirements, chỉ cài đúng dependencies đã được
duyệt. Nếu health check hoặc log báo lỗi, dừng triển khai tiếp và khôi phục
phiên bản code trước theo quy trình vận hành đã kiểm tra.

## 4. Xem trạng thái và log

```sh
sudo systemctl status cochill.service --no-pager
sudo journalctl -u cochill.service -n 100 --no-pager
sudo journalctl -u cochill.service -f
sudo nginx -t
sudo systemctl status nginx --no-pager
```

Không gửi log chưa rà soát ra ngoài; không bật log request body, cookie, mật
khẩu hoặc nội dung học riêng.

## 5. Sao lưu và khôi phục SQLite

Tạo backup mới (đường dẫn không được tồn tại) bằng tài khoản service hoặc
tài khoản có quyền đọc DB và ghi thư mục backup:

```sh
sudo -u thanhtq2701 mkdir -p /home/thanhtq2701/backups
sudo -u thanhtq2701 /var/www/html/.venv/bin/python \
  /var/www/html/co_chill_server.py backup \
  --db /var/www/html/var/co_chill_accounts.sqlite3 \
  --output /home/thanhtq2701/backups/manual-YYYYMMDD-HHMMSS.sqlite3
```

Backup chứa dữ liệu tài khoản/người học. Cron Production chạy lúc 20:15 UTC;
`&&` chỉ chạy lệnh xoá bản cũ khi backup mới thành công. Thông báo và lỗi được
ghi vào `backups/cron.log`. Sửa lịch bằng `crontab -e`:

```cron
15 20 * * * umask 077 && cd /var/www/html && .venv/bin/python co_chill_server.py backup --db /var/www/html/var/co_chill_accounts.sqlite3 --output /home/thanhtq2701/backups/cochill-$(date +\%F).sqlite3 >> /home/thanhtq2701/backups/cron.log 2>&1 && find /home/thanhtq2701/backups -name "cochill-*.sqlite3" -mtime +12 -delete
```

`-mtime +12` xoá bản đã đủ 13 ngày; cron chạy mỗi ngày một lần nên không bản nào
sống quá 14 ngày, đúng như trang "Dữ liệu và quyền riêng tư" ghi (trước 19/12/2026
là `-mtime +14`, chỉ xoá bản đã đủ 15 ngày nên mỗi bản sống 15–16 ngày).

Quy ước tên file trong `~/backups`:

| Tên file | Nguồn | Dọn dẹp |
|---|---|---|
| `cochill-YYYY-MM-DD.sqlite3` | Cron hằng ngày | Tự xoá sau 14 ngày |
| `cochill-preupdate-YYYYMMDD-HHMMSS.sqlite3` | `update.sh` | Tự xoá sau 14 ngày |
| `manual-*` và tên khác | Backup thủ công hoặc nguồn khác | Không tự xoá; chủ dự án tự quản lý |

## Dọn phòng và dữ liệu khách (30 ngày)

Chỉ chạy sau khi bản code có lệnh `prune-rooms` đã được deploy. Lệnh không
dừng service và không tạm dừng ván đang chơi. Lần đầu luôn xem trước:

```bash
cd /var/www/html
.venv/bin/python co_chill_server.py prune-rooms --db /var/www/html/var/co_chill_accounts.sqlite3
```

Lệnh in số phòng không hoạt động quá 30 ngày, số ván có khách quá 30 ngày (ẩn
danh khách nếu đối thủ là tài khoản, xóa nếu không còn tài khoản nào), số
phiên khách đã hết hạn, số lượt chặn với khách đã hết phiên và số báo cáo về
người chơi quá 90 ngày. Đồng ý với con số thì chạy lại với `--confirm`.
Backup cũ vẫn giữ bản trước khi dọn cho tới khi tự xoá sau 14 ngày.

Nếu muốn chạy tự động mỗi ngày, chủ dự án tự thêm bằng `crontab -e` (sau dòng
backup, để backup chạy trước):

```cron
45 20 * * * cd /var/www/html && .venv/bin/python co_chill_server.py prune-rooms --db /var/www/html/var/co_chill_accounts.sqlite3 --confirm >> /home/thanhtq2701/backups/cron.log 2>&1
```

Mọi file khớp `cochill-*.sqlite3` đều bị dọn sau 14 ngày. Kiểm tra quyền thư
mục, dung lượng, kết quả chạy và thử khôi phục định kỳ trên bản sao/thư mục thử
riêng.

### Thử một bản backup mà không đụng tới dữ liệu đang chạy

Lệnh này chép backup vào một thư mục tạm riêng, kiểm tra file có hỏng không, mở bản chép bằng đúng
phiên bản server đang cài, đọc thử tiến độ của mọi tài khoản rồi xóa bản chép. Nó không mở database
đang chạy, không cần dừng service và không in tên ai. Nên chạy mỗi tháng một lần với bản mới nhất:

```bash
cd /var/www/html
.venv/bin/python co_chill_server.py check-backup --file "$(ls -t /home/thanhtq2701/backups/*.sqlite3 | head -1)"
```

Dòng cuối là `USABLE` thì bản đó mở được; so số tài khoản với trang Quản trị xem có hợp lý không.
`NOT USABLE` thì kèm lý do, và cần tạo backup mới ngay. Lệnh không thay cho việc thử các bước khôi phục
bên dưới trên một máy thử.

Khôi phục **ghi đè dữ liệu hiện tại**. Trước khi làm, xác nhận đúng file backup
và lịch bảo trì:

1. Dừng service: `sudo systemctl stop cochill.service`.
2. Giữ database hiện tại trong thư mục dự phòng riêng. Nếu có file
   `co_chill_accounts.sqlite3-wal` hoặc `co_chill_accounts.sqlite3-shm`, cũng
   giữ chúng cùng bản database hiện tại.
3. Đưa các file `-wal`/`-shm` cũ ra khỏi thư mục database đang hoạt động (giữ
   bản sao ở thư mục dự phòng); không để WAL cũ nằm cạnh database restore.
4. Chép backup đã chọn vào
   `/var/www/html/var/co_chill_accounts.sqlite3`, đặt owner phù hợp với
   `thanhtq2701`, và kiểm tra quyền truy cập.
5. Khởi động service, kiểm tra `systemctl status`,
   `journalctl -u cochill.service` và `/api/health`.
6. Nếu xác minh thất bại, dừng service rồi phục hồi bản database và sidecar
   vừa giữ.

Không khôi phục database trong khi service đang ghi; không đưa backup vào repo.

## Xóa tài khoản theo yêu cầu

Dùng khi người dùng không tự xóa được tài khoản của mình, ví dụ mất cả mật khẩu lẫn
mã khôi phục, hoặc khi cha mẹ hay người giám hộ yêu cầu xóa tài khoản của con. Xác nhận yêu
cầu đến từ đúng người trước khi chạy. Lệnh không dừng service.

Thay `TEN_DANG_NHAP` bằng tên đăng nhập thật. Không gõ thêm dấu `<` hay `>`:
bash coi đó là chuyển hướng và báo `syntax error near unexpected token`.

Lần đầu luôn xem trước; lệnh này không xóa gì:

```bash
cd /var/www/html
.venv/bin/python co_chill_server.py delete-account --db /var/www/html/var/co_chill_accounts.sqlite3 --username TEN_DANG_NHAP
```

Lệnh in tên đăng nhập, tên hiển thị, ngày tạo, lần hoạt động cuối, có tiến độ
đồng bộ hay không, số phản hồi và số ván online đã kết thúc. Đúng người thì chạy
lại đúng lệnh đó, thêm `--confirm` ở cuối.

Lệnh xóa đúng những gì người dùng tự xóa tài khoản sẽ xóa: tài khoản, phiên đăng
nhập, tiến độ đồng bộ và phản hồi; phòng đang mở có người đó bị đóng; ván đã kết
thúc với người khác được giữ cho họ dưới tên "Người chơi đã xóa"; mọi lượt chặn
có người đó và báo cáo về người đó cũng bị xóa, còn báo cáo người đó đã gửi thì
giữ lại mà không ghi ai gửi. Lệnh từ chối
owner admin. Tên đăng nhập không tồn tại thì báo lỗi và không đổi gì.

Backup cũ vẫn giữ bản trước khi xóa cho tới khi tự xoá sau 14 ngày; file
`manual-*` không tự xoá. Ghi ngày và tên đăng nhập của mỗi yêu cầu xóa ở chỗ
riêng của người vận hành (không đưa vào repo). Nếu phải khôi phục một backup,
chạy lại lệnh này cho mọi yêu cầu xóa nhận sau ngày của backup đó.

## Đưa mã khôi phục cho người mất cả mật khẩu lẫn mã

Người còn mã khôi phục thì tự đặt mật khẩu mới bằng "Quên mật khẩu?" ở trang đăng
nhập, không cần lệnh này. Lệnh này dành cho người mất cả hai. Ai có mã mới là vào được
tài khoản, nên phải chắc chắn người đang hỏi là chủ tài khoản: gặp trực tiếp hoặc gọi
cho người bạn đã biết, đừng chỉ dựa vào một tin nhắn. Lệnh không dừng service.

Lần đầu luôn xem trước; lệnh này không đổi gì:

```bash
cd /var/www/html
.venv/bin/python co_chill_server.py recovery-code --db /var/www/html/var/co_chill_accounts.sqlite3 --username TEN_DANG_NHAP
```

Lệnh in tên đăng nhập, tên hiển thị, ngày tạo, lần hoạt động cuối và ngày người đó lưu
mã gần nhất. Đúng người thì chạy lại đúng lệnh đó, thêm `--confirm` ở cuối. Mã mới hiện
một lần trên màn hình; mã cũ, nếu có, hết dùng được. Mật khẩu và phiên đang mở không
đổi.

Đưa mã cho đúng người đó, không gửi vào nhóm chat. Họ mở trang đăng nhập, bấm "Quên mật
khẩu?", nhập tên đăng nhập và mã, rồi tự đặt mật khẩu mới. Người vận hành không biết mật
khẩu mới, và mã vừa đưa hết dùng được ngay sau đó. Nhật ký vận hành ghi lại lần tạo mã. Lệnh
từ chối tài khoản owner admin và vai trò report.

## 6. Gia hạn chứng chỉ

Certbot đã được cấu hình tự gia hạn. Kiểm tra và mô phỏng gia hạn:

```sh
sudo certbot certificates
sudo certbot renew --dry-run
systemctl list-timers --all | grep -i certbot
```

Sau gia hạn thật, hook Certbot thường reload Nginx. Nếu cần, chạy
`sudo systemctl reload nginx` rồi kiểm tra HTTPS. Không chạy phát hành chứng
chỉ lặp lại khi certbot báo còn quota/rate-limit.

## 7. Tạo lại TOTP cho owner admin

`CO_CHILL_ADMIN_TOTP_SECRET` là secret chung cấu hình phía server. Đổi secret
không tự tạo một tài khoản admin mới và không thay schema/database.

1. Vào máy qua kênh quản trị riêng. Sinh secret mới bằng
   `/var/www/html/.venv/bin/python /var/www/html/co_chill_server.py generate-admin-totp`;
   chỉ nhập secret vào authenticator riêng và `/etc/cochill.env`.
2. Cập nhật `CO_CHILL_ADMIN_TOTP_SECRET` trong file môi trường, giữ quyền
   hạn chế; không lưu output vào file tạm hoặc terminal log.
3. Khởi động lại `cochill.service`, đăng nhập tài khoản admin hiện có với mã
   mới và xác nhận trang quản trị hoạt động.
4. Nếu cần tạo tài khoản owner mới do database/mất tài khoản, trước tiên
   backup database và xác nhận chưa có admin hiện hữu; sau đó dùng
   lệnh tương tác với EnvironmentFile riêng của systemd:

   ```sh
   sudo systemd-run --wait --pty \
     --property=EnvironmentFile=/etc/cochill.env \
     --property=WorkingDirectory=/var/www/html \
     --property=User=thanhtq2701 \
     /var/www/html/.venv/bin/python /var/www/html/co_chill_server.py \
     create-admin --username TEN_DANG_NHAP
   ```

   Lệnh từ chối tạo admin thứ hai. Không xóa database để vượt kiểm tra này.

## 8. Chuyển tùy chọn sang Gunicorn

Mặc định tiếp tục dùng `cochill.service` đang chạy `serve`. Nếu chủ vận hành
chọn Gunicorn, trước hết cài vào đúng venv:

```sh
cd /var/www/html
.venv/bin/pip install gunicorn
```

Đối chiếu `deploy/cochill-gunicorn.service.example`, dừng `cochill.service`,
cài unit thay thế với tên service đã thống nhất, `daemon-reload`, rồi chỉ bật
một trong hai service. Cấu hình mẫu dùng một worker/bốn threads, bind
`127.0.0.1:8000`, timeout 45 giây. Không chạy đồng thời cả hai trên cùng port.
Không tăng worker/replica: room state, trạng thái online và hàng đợi/tiến trình Pikafish có scope process,
còn SQLite là một instance. Kiểm tra room pause/restart, log, health và tải
thực trước khi coi chuyển đổi hoàn tất. Không thêm Gunicorn vào
`requirements.txt` khi chưa duyệt.
