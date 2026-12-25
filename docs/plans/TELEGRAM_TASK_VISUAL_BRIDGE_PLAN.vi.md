# Telegram giao task và nhận báo cáo kèm ảnh

Ngày nghiên cứu: **01/12/2026**. Trạng thái: **đề xuất, chưa triển khai**.

Phạm vi người dùng đã chọn: **hai chiều — giao task, xem tiến độ và ảnh trực tiếp trên Telegram**. Đề xuất một bridge Node chạy trên máy phát triển, kết nối Telegram với Codex và nguồn evidence của Dreamy Toolkit. MVP dùng một bot trong private chat, một project được cấu hình và một task chạy tại một thời điểm.

## 1. Kết luận và trải nghiệm dự kiến

Khả thi về giao thức. Telegram nhận lệnh qua `getUpdates`, gửi ảnh bằng `sendPhoto`, cập nhật tin bằng `editMessageText` và nhận tương tác nút bấm. [Telegram Bot API](https://core.telegram.org/bots/api)

Ví dụ sau là **minh họa trải nghiệm**, không phải task hoặc screenshot đã chạy:

```text
Bạn: /task Sửa layout popup Shop, kiểm tra màn hình dọc và gửi ảnh

Bot: T42 · Đã nhận · Project puzzle
Bot: T42 · Đang sửa · Đã xác định prefab và các binding liên quan
     [Trạng thái] [Dừng]

Bot: T42 · Đang kiểm chứng · Compile và kiểm tra layout

Bot: T42 · Hoàn tất phần sửa
     Compile: pass · PlayMode: not-run
     Visual: đã review trên viewport được ghi kèm
     Thay đổi: anchors và khoảng cách nút
     [Ảnh Game View thực tế, gửi trong chat]
     [Xem ảnh] [Chi tiết kiểm chứng]

Bạn: reply vào T42: Tăng cỡ chữ nút mua một chút
Bot: T43 · Đã nhận · Tiếp nối T42
```

“Trực tiếp” ở MVP nghĩa là ảnh hiển thị trong chat, kèm trạng thái cập nhật theo mốc; không cam kết livestream màn hình. Task logic không có tiêu chí hình thức có thể kết thúc với `visual: not-required`.

## 2. Những gì đã quan sát

Baseline repository: `286fc2d1f3fb3e0820ccfeeb135afed4b7617a19`, toolkit `0.1.0-alpha.4`. Snapshot nghiên cứu: [telegram-task-visual-bridge-20261201.json](../research/telegram-task-visual-bridge-20261201.json).

| Nguồn | Sự thật đã kiểm tra | Hệ quả |
|---|---|---|
| [package.json](../../package.json) | Node ESM, engine >=20 | Bridge có thể theo stack hiện tại |
| [CLI](../../src/cli.js), [evolution CLI](../../src/evolution-cli.mjs) | Có `task checkpoint/verify`; chưa có router Telegram | Cần module và command mới |
| [checkpoint schema](../../schemas/task-checkpoint.schema.json) | Chỉ có active, blocked, cancelled, complete | Không nhét queue, approval và delivery vào checkpoint v1 |
| [verification](../../src/verification-plan.mjs) | Có receipt, source fingerprint và checker fingerprint | Report cần đánh giá evidence còn khớp source |
| [hook checkpoint](../../src/hooks/handlers/checkpoint.mjs) | Có thể cập nhật lifecycle/Interrupt | Không đủ làm nguồn heartbeat hoặc delivery đáng tin |
| [visual helper](../../skills/production/visual-review/scripts/visual-review.mjs) | Quản lý ảnh, hash và source binding; không chụp ảnh | Tái sử dụng manifest, cần capture adapter đang có |
| [visual workflow](../../skills/production/visual-review/references/workflow.md) | Cần tool chụp/export ảnh thật và review nội dung ảnh | Không suy ảnh sẵn có từ việc có Unity MCP |
| CLI cục bộ | `codex-cli 0.172.0`; app-server được đánh dấu experimental | Pin phiên bản và kiểm thử protocol trước dùng |
| Schema xuất từ CLI cục bộ | Có thread/start, thread/resume, turn/start, turn/steer, turn/interrupt và turn/completed | Có bề mặt tích hợp hai chiều, chưa chứng minh execution |

Đã xuất JSON Schema bằng `codex app-server generate-json-schema --out /tmp/dreamy-telegram-app-server-schema`; thao tác này không gọi model. Các request approval và user input cũng có trong schema. Tài liệu chính thức mô tả app-server dùng request và notification để quản lý thread/turn và tương tác người dùng. [Codex App Server](https://developers.openai.com/codex/app-server/)

Workflow được AGENTS tham chiếu tại `docs/agents/dreamy-workflow.md` không tồn tại trong checkout này; đã đối chiếu template nguồn [dreamy-workflow.md](../../templates/dreamy-workflow.md). Lesson recall cho phạm vi Telegram không có kết quả phù hợp.

## 3. Kiến trúc đề xuất

```mermaid
flowchart LR
    U[Telegram trên điện thoại] <--> T[Bot transport]
    T <--> B[Bridge: danh tính, task, queue, delivery]
    B <--> C[Codex app-server trên máy phát triển]
    C --> P[Project và công cụ Unity hoặc browser]
    P --> V[Screenshot thật và visual manifest]
    C --> E[Checkpoint và verification receipt]
    E --> B
    V --> B
```

Bridge là bộ điều phối xác định, không cần model để phân loại lệnh, tóm tắt mỗi lần refresh hoặc gửi thông báo. Chỉ `/task` và follow-up có chủ đích từ người dùng được tạo lượt model. Không tự lặp prompt, retry model, đọc transcript hay gọi agent nền để tạo progress.

Chọn **app-server** làm adapter thực thi đầu tiên vì có turn/event, interrupt và request tương tác. So với wrapper một lệnh CLI chạy tới khi kết thúc, đây là bề mặt phù hợp hơn cho hỏi đáp trong lúc task chạy. Cần handshake `initialize`/`initialized` và kiểm tra capability với phiên bản pin trước nhận task.

Bridge tạo thread do nó sở hữu và ánh xạ vào project đã đăng ký. Không tự tiếp quản chat Orca hiện tại, không giả định session hoặc plugin của ứng dụng này được kế thừa. Project instructions, skills, MCP, auth và quyền truy cập phải được kiểm tra riêng trong runner. Nếu sau này cần điều khiển session Orca đang chạy, đó là adapter riêng cần khảo sát CLI Orca.

Đề xuất long polling cho máy phát triển để không cần public ingress. Poller chỉ nhận lệnh khi người dùng bật bridge; mỗi bot chỉ có một poller. Webhook là lựa chọn triển khai server về sau; Telegram không cho dùng `getUpdates` đồng thời với webhook đang được đặt. [Nhận update](https://core.telegram.org/bots/api#getupdates)

## 4. Task, trạng thái và quyền điều khiển

Các command dưới đây là **contract dự kiến**, chưa tồn tại trong CLI hoặc bot:

| Lệnh | Hành vi |
|---|---|
| `/task <yêu cầu>` | Tạo task với ID và project hiện tại, lưu trước khi xác nhận nhận lệnh |
| `/status [id]` | Trạng thái, mốc cập nhật cuối, execution/verification/visual/delivery |
| `/cancel <id>` | Hủy task đang đợi hoặc yêu cầu interrupt task đang chạy |
| `/visual <id>` | Gửi lại ảnh đã đăng ký và còn hợp lệ; không tự gọi model/chụp lại |
| Reply tin của task | Follow-up vào đúng task/thread; chưa rõ đích thì hỏi chọn task |

Task projection mới có `queued`, `running`, `waiting-input`, `cancel-requested`, `completed`, `failed`, `cancelled`, `unknown`. Đây là state của bridge, không sửa enum checkpoint v1. Có bốn trục độc lập:

- `execution`: trạng thái runner; `turn/completed` phải xét trạng thái turn, không tự hiểu là thành công.
- `verification`: pass/fail/degraded/not-run và tính hợp lệ theo source hiện tại.
- `visual`: pending/ready/stale/unavailable/not-required, kèm view và source hash.
- `delivery`: pending/sent/failed/uncertain cho từng tin hoặc ảnh.

MVP khóa một task ghi source cho mỗi project. Task tiếp theo nằm trong queue; không tự spawn nhiều agent hoặc mở worktree. Trong lúc chạy, follow-up được giữ chờ; chỉ dùng `turn/steer` khi người dùng rõ ràng muốn sửa yêu cầu đang chạy và runtime chấp nhận. Không báo cancelled chỉ vì đã gửi interrupt: chờ xác nhận runner; nếu mất kết nối thì ghi unknown.

Nếu runtime yêu cầu hỏi thêm hoặc approval, bridge hiển thị đúng câu hỏi/phạm vi và trả lời về request ID đang chờ. Nút chỉ chứa token ngắn, dữ liệu request nằm ở host; bind với user, chat, task, thread, turn và hạn dùng. Request hết hạn, đã resolved hoặc sai người không được áp dụng. Đây là chuyển tiếp yêu cầu thực của runner, không thêm bước duyệt cho mọi task.

## 5. Progress và visual

Mỗi task có một tin trạng thái được cập nhật theo mốc; gộp update thường xuyên thành nhịp dự kiến 3–5 giây, gửi ngay các sự kiện cần người dùng và kết quả cuối. Không stream từng token hoặc raw tool output ra Telegram. Chỉ báo phần trăm khi có số bước xác định; các task mở dùng tên giai đoạn và timestamp.

Capture theo workflow `visual-review`: lưu source, chụp đúng view, đăng ký ảnh, kiểm tra ảnh và finalize manifest. Bridge chỉ upload ảnh trong root được phép, đúng task/run, hash và source snapshot. Ảnh stale phải ghi nhãn; không gửi như kết quả mới. Không coi hình tạo bằng AI hoặc snapshot hierarchy là screenshot sản phẩm.

Ưu tiên một ảnh sau sửa, thêm before/after khi cần so sánh. Caption ghi task ID, view, viewport, thời điểm và nhận xét review. Ảnh dùng `sendPhoto`; bản gốc cần giữ độ nét có thể gửi dạng document. Không gửi đường dẫn file host như thể điện thoại mở được. [Gửi file Telegram](https://core.telegram.org/bots/api#sending-files)

Nếu tool chỉ trả ảnh inline và không có export hỗ trợ, báo `visual: unavailable` với nguyên nhân. Screenshot không chứng minh compile hoặc gameplay pass; kết quả các check luôn báo riêng. HTML dashboard/Mini App, video và livestream để sau MVP.

Mạng lỗi không chạy lại task. Outbox giữ payload an toàn, ID, hash và trạng thái upload; tôn trọng backoff/rate limit do API trả. [Giới hạn gửi tin](https://core.telegram.org/bots/faq#my-bot-is-hitting-limits-how-do-i-avoid-this)

Chỉ ghi sent sau response thành công; timeout sau upload có thể đã tạo tin trên Telegram, nên ghi uncertain thay vì hứa exactly-once. Khi retry có thể trùng tin; task ID giúp nhận diện. Không dọn ảnh còn pending/uncertain: cần cơ chế pin/lease phối hợp cleanup hiện tại trước tích hợp upload nền.

## 6. Dữ liệu và vận hành

Layout dự kiến trong project: `.dreamy/telegram/` chứa task index, mapping thread/turn/chat/message, inbox dedupe, polling offset và outbox. Ảnh tiếp tục nằm trong visual-review store; receipt tiếp tục do verification owner ghi. Không ghi raw transcript. Prompt task cần lưu để dispatch/recovery phải nằm trong store riêng, có retention và quyền đọc phù hợp, không trộn với lesson store.

Nhận update phải lưu inbox và task atomically trước khi tăng offset. Dedupe theo bot identity và update ID; callback cũng dùng action token một lần. Khởi động lại không tự chạy lại task ở trạng thái running: đối chiếu thread/turn, nếu chưa chứng minh trạng thái thì chuyển unknown và cho người dùng chọn tiếp tục. Hàng đợi chưa chạy có thể phục hồi từ bản lưu, nhưng cần chặn replay update cũ thành task mới.

MVP chỉ cho user ID và private chat ID đã allowlist. Project alias ánh xạ root cấu hình cục bộ; không nhận cwd hoặc shell command tùy ý từ nút/lệnh quản trị. Prompt là yêu cầu làm việc cho runner, không nối chuỗi vào shell. Token bot ở secret store/env của bridge, không đi vào prompt, Git, screenshot hoặc log URL. Runner có môi trường được lọc để không thừa hưởng token Telegram.

Public group và đa người dùng để sau. Runtime giữ sandbox/approval policy đã cấu hình, không bật full access chỉ để giảm lỗi. Tác vụ commit/publish/deploy chỉ chạy trong scope người dùng giao. Upload ảnh nghĩa là sao chép nội dung sang Telegram; xóa file local không thu hồi bản đã gửi. Trước vận hành cần chọn retention phù hợp cho task text, ảnh và outbox.

## 7. Các lát triển khai và acceptance

| Lát | Phạm vi đề xuất | Điều kiện đạt |
|---|---|---|
| A | State schema, inbox/outbox, transport giả lập | Duplicate update/restart không dispatch task hai lần; không mất task đã ack |
| B | Runner app-server, queue, cancel và input | Task thật sửa fixture, check có receipt; hỏi đáp đúng request; interrupt có xác nhận |
| C | Status reporter và visual adapter | Điện thoại nhận được ảnh thật của đúng task; stale/missing capture được báo đúng |
| D | CLI setup/doctor/start/stop và đóng gói | Tắt bridge không ảnh hưởng task/checkpoint cũ; cài consumer từ package chạy được |
| E | Acceptance trên máy phát triển và điện thoại | Một task Unity hoặc web từ giao lệnh đến nhận ảnh, có evidence tách từng trục |

Ownership dự kiến: `src/telegram/` cho transport/state/presenter; `src/telegram/runners/` cho adapter Codex; schema mới đăng ký trong `toolkit.json`; router tích hợp `src/cli.js`. Kiểm tra installer/package files và Node >=20 trước thêm dependency. Các path này là đề xuất, chưa có module được tạo.

Test quan trọng: user/chat giả mạo; callback cũ; duplicate update; crash trước/sau ack; restart khi runner đang chạy; source đổi sau capture; ảnh symlink/path traversal; rate limit; response mất sau upload; cancel đua với completion; cleanup trước khi upload. Live test phải nhìn trên Telegram điện thoại, không chỉ dựa vào response Bot API.

## 8. Những điểm còn cần chứng minh

- Login của runner và MCP/capture tool có hoạt động trong app-server độc lập hay không.
- Phiên bản protocol pin nào ổn định cho đóng gói và vận hành consumer.
- Đường export screenshot thực tế trong project đích và cơ chế giữ ảnh trong khi retry.
- Máy chạy bridge có đủ thời gian online; khi máy ngủ/offline không thể tiếp tục làm task.
- Chưa cấu hình bot token/chat ID, chưa gửi tin hoặc chạy task/model qua Telegram trong nghiên cứu này.

Kết quả hiện tại là thiết kế và khảo sát protocol. Triển khai bắt đầu từ lát A; chỉ gọi khả năng end-to-end là hoạt động sau acceptance lát E.
