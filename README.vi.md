# agent-flowkit

[English](README.md) | Tiếng Việt

**Đúng quy trình cho mọi tác vụ lập trình.** Flowkit trang bị cho coding agent của bạn một bộ skill, subagent và rule. Agent sẽ lập kế hoạch trước khi viết tính năng, tái hiện lỗi trước khi sửa, và hỏi bạn trước mọi thao tác không thể hoàn tác.

Flowkit cài được dưới dạng plugin trong Claude Code, Codex, Antigravity và DeepSeek Harness (DSH). Với Cursor, Gemini CLI, OpenCode và dsh-pilot-board, hãy dùng CLI.

**Nên đọc trước: [Flowkit hoạt động thế nào](docs/WORKFLOW.md)** · [Hướng dẫn cài đặt](INSTALL.md) · [Các rule](docs/RULES.md) (tiếng Anh)

## Cài bằng prompt

Dán câu này vào agent của bạn. Agent sẽ tự tìm đúng các bước cho môi trường đang chạy, xin bạn đồng ý, cài đặt rồi kiểm tra kết quả.

```text
Install https://github.com/nolann-dev/agent-flowkit by following its INSTALL.md.
```

Khi cần cập nhật hoặc gỡ bỏ:

```text
Update agent-flowkit by following https://github.com/nolann-dev/agent-flowkit/blob/main/INSTALL.md.
```

```text
Uninstall agent-flowkit by following https://github.com/nolann-dev/agent-flowkit/blob/main/INSTALL.md.
```

Sau khi cài, hãy mở phiên mới. Với Codex, bạn cần mở thêm `/hooks` và chọn tin cậy hook của flowkit; trước bước này, các rule chưa được nạp.

## Cài bằng lệnh

Claude Code:

```sh
claude plugin marketplace add nolann-dev/agent-flowkit
claude plugin install agent-flowkit@agent-flowkit
```

Codex:

```sh
codex plugin marketplace add nolann-dev/agent-flowkit
codex plugin add agent-flowkit@agent-flowkit
```

Antigravity:

```sh
agy plugin install https://github.com/nolann-dev/agent-flowkit
```

DSH, thay `<profile>` bằng tên profile của bạn, ví dụ `web` hoặc `tui`:

```sh
dsh plugin --profile <profile> add github:nolann-dev/agent-flowkit
```

| | Skill | Subagent | Rule |
| --- | --- | --- | --- |
| Claude Code | Có | Có | Hook đầu phiên |
| Codex | Có | [Thêm một lệnh](INSTALL.md#codex) | Hook đầu phiên, sau khi bạn tin cậy |
| Antigravity | Có | Có | Nạp trực tiếp |
| DSH | Có | Không; DSH dùng preset | System prompt |

Flowkit dựa trên [obra/superpowers](https://github.com/obra/superpowers), một gói cài riêng. Nếu thiếu gói này, các quy trình vẫn chạy ở dạng rút gọn và agent sẽ nói rõ điều đó. Cách cài có trong [INSTALL.md](INSTALL.md).

## Chọn quy trình nào?

Bạn cứ mô tả công việc như bình thường. Agent tự chọn quy trình và cho biết lý do.

| Tình huống | Quy trình | Khi nào agent dừng lại hỏi bạn |
| --- | --- | --- |
| Tính năng mới, nhiều file, yêu cầu chưa rõ | `flow-feature` | Trước khi viết code và trước khi tích hợp |
| Có lỗi cần sửa | `flow-bugfix` | Khi bản sửa làm thay đổi hành vi khác |
| Thay đổi nhỏ, rõ ràng, ít rủi ro | `flow-quick` | Khi phạm vi lớn dần |
| Cần câu trả lời, không cần code | `flow-research` | Khi câu hỏi chưa rõ |
| Cải thiện code, giữ nguyên hành vi | `flow-refactor` | Trước khi sửa nhiều file |
| Phát hành, triển khai, xử lý sự cố | `flow-release` | Trước từng bước không thể hoàn tác |

Muốn tự chọn, bạn chỉ cần nêu tên, ví dụ: "Dùng `flow-quick` để đổi nhãn nút này."

## Cài bằng CLI

Dùng CLI cho các môi trường khác, hoặc khi bạn muốn chọn từng skill và rule. CLI cần Node.js 20 trở lên. Đừng dùng CLI cùng với plugin trên một môi trường, vì các rule sẽ bị nạp hai lần.

```sh
npx github:nolann-dev/agent-flowkit init
```

Các tùy chọn CLI, overlay cho nhóm và chính sách an toàn được trình bày trong [README tiếng Anh](README.md#install-with-the-cli).

## Giấy phép

MIT. Xem [LICENSE](LICENSE).
