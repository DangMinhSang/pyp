<div align="center">

# PYP — Push Your Problem

**Studio Desktop độc lập, CLI đa ngôn ngữ & TypeScript SDK toàn diện cho Codeforces Polygon API**

[English](../README.md) | **Tiếng Việt** | [简体中文](README.zh.md) | [日本語](README.ja.md) | [Русский](README.ru.md)

[![GitHub Release](https://img.shields.io/github/v/release/DangMinhSang/pyp?style=flat-square&logo=github&color=4f46e5)](https://github.com/DangMinhSang/pyp/releases)
[![npm](https://img.shields.io/npm/v/pyp-polygon?style=flat-square&logo=npm&color=cb3837)](https://www.npmjs.com/package/pyp-polygon)
[![Release CI](https://img.shields.io/github/actions/workflow/status/DangMinhSang/pyp/release.yml?style=flat-square&logo=githubactions&label=Release%20CI)](https://github.com/DangMinhSang/pyp/actions)
![Polygon API](https://img.shields.io/badge/Polygon%20API-80%2F80%20Methods-10b981?style=flat-square)
![i18n](https://img.shields.io/badge/i18n-5%20UI%20%7C%2024%2B%20Statements-0ea5e9?style=flat-square)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?style=flat-square&logo=node.js&logoColor=white)
![Desktop](https://img.shields.io/badge/Desktop-Electron-47848f?style=flat-square&logo=electron&logoColor=white)
[![License](https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square)](../LICENSE)

[Tính năng](#features) • [Cài đặt](#installation) • [Bắt đầu nhanh](#quick-start) • [Tham chiếu CLI](#cli-reference) • [Kiến trúc](#architecture) • [Phát triển](#development) • [Đóng góp](#contributors)

</div>

---

**Quy trình soạn bài mới có trong mã nguồn hiện tại**, chưa có trong gói npm hoặc bản `.exe` đã phát hành. Xem [hướng dẫn tiếng Việt](AUTHORING.vi.md) hoặc [hướng dẫn tiếng Anh](AUTHORING.md).

**PYP (Push Your Problem)** là bộ công cụ hoàn chỉnh gồm **ứng dụng Desktop độc lập (`.exe`)**, **công cụ dòng lệnh (`pyp`)** và **TypeScript SDK** dành cho **Codeforces Polygon API** — được thiết kế riêng cho các tác giả ra đề lập trình thi đấu soạn bài cục bộ (hỗ trợ Tiếng Việt, Tiếng Anh, Tiếng Trung, Tiếng Nhật, Tiếng Nga và hơn 24 ngôn ngữ đề bài Polygon) rồi đồng bộ mượt mà lên Polygon.

<a id="features"></a>

## ✨ Tính năng nổi bật

| Nhóm tính năng | Chi tiết |
| --- | --- |
| **100% Polygon API (80/80 phương thức)** | Bao phủ toàn bộ endpoint trong [`Codeforces/polygon-misc/API.md`](https://github.com/Codeforces/polygon-misc/blob/master/API.md): bài tập & kỳ thi, phân quyền, thông tin & metadata (`runTwice`, `interactiveSecondRun`, `skipDuplicatedTestsValidation`), bản sao làm việc VCS, đề bài & tài nguyên nhị phân, checker/validator/interactor & bộ test của chúng, tệp tin (source/resource/aux + IOI grader), lời giải & nhãn bổ sung, script sinh test, nhóm test & thang điểm, gói bài (`.zip`), invocations, cautions, issues, stresses, cùng `callRaw()`. |
| **Ký yêu cầu SHA-512 chuẩn xác (`apiSig`)** | Triển khai chính xác `<6-char rand><sha512(rand/method?sorted_params#secret)>` với toàn vẹn UTF-8 (Tiếng Việt, 中文, 日本語, Русский…), tham số lặp (`testIndex`), bảo toàn chuỗi rỗng và tải lên nhị phân `multipart/form-data`. |
| **Đa ngôn ngữ ngay từ cốt lõi** | Giao diện App & CLI hỗ trợ **5 ngôn ngữ** (`vi`, `en`, `zh`, `ja`, `ru`) với **451 khóa dịch** đồng bộ 100%, cùng trình soạn & xem trước KaTeX/Polygon-TeX cho **24+ ngôn ngữ đề bài Polygon** (hỗ trợ cả RTL cho tiếng Ả Rập, Ba Tư, Do Thái). |
| **Ứng dụng Desktop Electron (`.exe`)** | Ứng dụng Windows độc lập không cần trình duyệt: giao diện **Midnight Slate Dark & Light** đồng bộ thanh tiêu đề hệ thống, menu gốc của HĐH, hộp thoại chọn thư mục / lưu tệp native, và IPC trực tiếp tới `@pyp/core`. |
| **Tải trước và bộ nhớ đệm** | Tải trước dữ liệu cho một hoặc nhiều bài, kết xuất KaTeX trì hoãn và lưu bộ nhớ đệm theo ngôn ngữ để giảm tải khi nhập liệu và chuyển tab. |
| **Xem trước đầy đủ Input & Output ví dụ** | Trình xem trước đề bài kiểu Codeforces tự động tải & lưu đệm cả dữ liệu vào lẫn đáp án chuẩn (`problem.testInput` / `problem.testAnswer`), đồng thời thư mục cục bộ lưu sẵn đáp án trong `tests/01.ans`. |
| **Tự động cập nhật trong ứng dụng** | Kiểm tra trực tiếp **GitHub Releases** ngay trong ứng dụng Desktop, tải xuống kèm thanh tiến độ theo thời gian thực và tự động cài đặt cho cả bản **NSIS Setup** lẫn bản **Portable `.exe`**. |
| **CLI tiện dụng (`pyp`)** | Dễ dàng khởi tạo, kéo/đẩy bài cục bộ, tích hợp quy trình Git/CI với cờ `--json` và gọi trực tiếp bất kỳ phương thức Polygon API nào. |

---

<a id="installation"></a>

## 📦 Cài đặt

### Cách 1 — Ứng dụng Desktop cho Windows (`.exe`)

Tải trực tiếp bộ cài đặt hoặc bản chạy ngay (Portable) mới nhất (`v1.1.0`) từ [**GitHub Releases**](https://github.com/DangMinhSang/pyp/releases):

- **Trình cài đặt NSIS:** `PYP-Push-Your-Problem-1.1.0-x64-Setup.exe`
- **Bản Portable (chạy ngay, không cần cài đặt):** `PYP-Push-Your-Problem-1.1.0-x64-Portable.exe`

### Cách 2 — Cài đặt CLI toàn cục qua npm

```bash
npm install -g pyp-polygon
```

Hoặc cài trực tiếp từ GitHub:

```bash
npm install -g github:DangMinhSang/pyp#v1.1.0
```

Kiểm tra cài đặt thành công:

```bash
pyp --help
pyp api methods
```

---

<a id="quick-start"></a>

## 🚀 Bắt đầu nhanh

### Ứng dụng Desktop

1. Mở **PYP — Push Your Problem** (hoặc chạy `pyp ui` / `pyp app` trong terminal).
2. Vào **Cài đặt (Settings)** -> **Thêm hồ sơ API**, nhập **API Key** & **API Secret** tạo từ [Polygon Settings -> API Keys](https://polygon.codeforces.com/settings), sau đó nhấn **Kiểm tra kết nối**.
3. Chọn ngôn ngữ giao diện ưa thích (**Tiếng Việt**, English, 简体中文, 日本語, Русский) và giao diện Sáng/Tối.
4. Mở **Thư mục bài tập cục bộ**, chọn thư mục trống và checker. Giữ **Kèm thư viện** để có `testlib.h` và checker chuẩn dùng offline. Sửa và kiểm thử mẫu A+B trước khi xuất bản. Chỉ xác nhận **Tạo bài toán từ xa** nếu muốn tạo bài thật trên Polygon.
5. Với bài trên Polygon, mở **Thông tin chung** → **Chia sẻ bài toán**, nhập tên người dùng và chọn **READ** hoặc **READ / WRITE**. Thay đổi có hiệu lực ngay, không cần commit; không thể sửa mục `OWNER` hoặc `@group` tại đây.

### Dòng lệnh (CLI)

#### 1. Cấu hình Polygon API Key & Secret

```bash
pyp auth add default --key YOUR_API_KEY
pyp auth test
```

Hoặc ghi đè bằng biến môi trường:

```bash
export POLYGON_API_KEY="your-api-key"
export POLYGON_API_SECRET="your-api-secret"
export POLYGON_API_URL="https://polygon.codeforces.com/api"  # tùy chọn
export POLYGON_PIN="1234"                                     # tùy chọn
```

#### 2. Khởi tạo và xuất bản bài đa ngôn ngữ

```bash
# Xem các checker có sẵn và khởi tạo thư mục bài cục bộ
pyp init --list-checkers
pyp init ./my-problem --name my-problem --langs vi,en,zh --checker tokens

# Sau khi sửa và kiểm thử: tạo bài thật trên Polygon và tải nội dung lên
pyp publish ./my-problem --create

# Thử lại hoặc cập nhật bài bằng ID đã lưu
pyp publish ./my-problem
```

ID bài mới được lưu trước khi tải nội dung lên. Nếu chỉ tải lên được một phần, giữ nguyên ID và chạy lại không kèm `--create`. Với bài có sẵn, vẫn dùng được `pyp pull <id> [dir]` và `pyp push <id> [dir]`.

#### 3. Đổi ngôn ngữ hiển thị CLI

```bash
pyp config lang vi   # vi | en | zh | ja | ru
```

---

<a id="cli-reference"></a>

## ⌨️ Tham chiếu lệnh CLI

Mọi lệnh đều hỗ trợ cờ toàn cục `--lang <vi|en|zh|ja|ru>`, `--profile <tên>`, và `--json`.

| Lệnh | Mô tả | Ví dụ |
| --- | --- | --- |
| `pyp auth` | Quản lý hồ sơ Polygon API Key & Secret (`add`, `list`, `use`, `remove`, `test`) | `pyp auth list` |
| `pyp config` | Xem hoặc đặt ngôn ngữ mặc định cho CLI & UI (`lang`, `show`) | `pyp config lang vi` |
| `pyp init [dir]` | Khởi tạo thư mục bài Polygon đa ngôn ngữ cục bộ | `pyp init ./bai-a --langs vi,en` |
| `pyp pull <id> [dir]` | Kéo toàn bộ bài từ Polygon về thư mục cục bộ | `pyp pull 123456 ./bai-a` |
| `pyp publish [dir]` | Xuất bản theo ID đã lưu; `--create` cho phép tạo bài mới khi chưa có ID | `pyp publish ./bai-a --create` |
| `pyp push <id> [dir]` | Đẩy thư mục cục bộ lên Polygon (hỗ trợ `--sections`, `--langs`, `--commit`) | `pyp push 123456 ./bai-a --commit` |
| `pyp ui` / `pyp app` | Mở ứng dụng Desktop PYP (hoặc dùng `--web` để chạy máy chủ web cục bộ) | `pyp ui --dir ./bai-a` |
| `pyp problems` / `pyp contest` | Liệt kê bài tập của bạn hoặc xem danh sách bài trong kỳ thi | `pyp problems list` / `pyp contest problems 54321` |
| `pyp info` | Xem hoặc cập nhật giới hạn, mô tả chung, lời giải chung và thẻ (`tags`) | `pyp info get 123456` |
| `pyp statement` | Quản lý đề bài đa ngôn ngữ & tài nguyên hình ảnh đính kèm | `pyp statement list 123456` |
| `pyp file` | Quản lý tệp mã nguồn (`source`), tài nguyên (`resource`), phụ trợ (`aux`) | `pyp file list 123456` |
| `pyp checker` / `validator` / `interactor` | Xem hoặc đặt checker, validator (kèm validator tests), interactor | `pyp checker get 123456` |
| `pyp solution` | Liệt kê, xem, tải lên hoặc gắn nhãn lời giải (`MA`, `OK`, `WA`, `TL`…) | `pyp solution list 123456` |
| `pyp test` | Quản lý bộ test, script sinh test, nhóm test (subtasks) và thang điểm | `pyp test list 123456 --testset tests` |
| `pyp package` | Liệt kê, kích hoạt đóng gói (`--full --verify`) và tải tệp `.zip` | `pyp package build 123456 --full --verify` |
| `pyp vcs` | Cập nhật (`update`), `commit`, hoặc hủy (`discard`) bản sao làm việc | `pyp vcs commit 123456 -m "Sẵn sàng"` |
| `pyp api` | Liệt kê hoặc gọi trực tiếp bất kỳ endpoint nào trong **80** API của Polygon | `pyp api call problem.cautions problemId=123456 --json` |

---

## 📁 Cấu trúc thư mục bài cục bộ

`pyp init` và `pyp pull` tạo cấu trúc thư mục rõ ràng, thân thiện với Git (hỗ trợ `problem.json` hoặc `problem.yaml`):

```text
my-problem/
├── problem.json              # Siêu dữ liệu bài toán (giới hạn, thẻ, checker/validator, test)
├── script.txt                # Script sinh test (Generator Script)
├── meta/
│   ├── description.txt       # Mô tả chung trên Polygon
│   └── tutorial.txt          # Lời giải chung trên Polygon
├── statements/
│   ├── vietnamese/
│   │   ├── statement.json    # { lang, encoding: "UTF-8", name, ... }
│   │   ├── legend.tex
│   │   ├── input.tex
│   │   ├── output.tex
│   │   ├── interaction.tex   # tùy chọn (bài tương tác)
│   │   ├── scoring.tex       # tùy chọn (thang điểm)
│   │   ├── notes.tex
│   │   └── tutorial.tex
│   ├── english/ ...
│   └── chinese/ ...
├── resources/                # Hình ảnh / tệp đính kèm đề bài (PNG, PDF, ...)
├── files/
│   ├── source/               # Generator, checker, validator, interactor
│   ├── resource/             # Header, testlib.h, IOI grader
│   └── aux/                  # Tệp phụ trợ
├── solutions/                # Lời giải chuẩn & các lời giải kiểm thử
└── tests/                    # Dữ liệu test thủ công & đáp án mẫu (01.in, 01.ans, ...)
```

---

<a id="architecture"></a>

## 🏗️ Kiến trúc Monorepo

```mermaid
flowchart TB
  subgraph Desktop["@pyp/desktop (Electron App)"]
    Main["Main Process + Native Menus & Dialogs"]
    Updater["In-App Auto-Updater (NSIS & Portable)"]
    IPC["Single-IPC Prefetch Bridge (concurrency=8)"]
  end

  subgraph UI["@pyp/web (React + Tailwind + KaTeX)"]
    AppCtx["AppContext Prefetch Cache + LRU"]
    Views["Studio Views & Live LaTeX Preview"]
  end

  CLI["@pyp/cli (pyp CLI)"]
  Server["@pyp/server (Express Proxy --web)"]
  Core["@pyp/core (80/80 API + SHA-512 + Workspace)"]
  I18n["@pyp/i18n (5 UI Locales / 451 Keys + 24+ Langs)"]
  Polygon(("Codeforces Polygon API"))
  Disk[("Local Workspace & ~/.pyp/config.json")]

  UI <--> IPC
  Main --> IPC
  Main --> Updater
  IPC --> Core
  CLI --> Core
  CLI --> Desktop
  Server --> Core
  UI -.->|tùy chọn --web| Server
  UI --> I18n
  CLI --> I18n
  Desktop --> I18n
  Core --> Polygon
  Core --> Disk
```

| Gói (Package) | Mô tả |
| --- | --- |
| [`@pyp/core`](../packages/core) | TypeScript SDK đầy đủ cho cả **80** endpoint chính thức của Polygon API, bộ ký SHA-512, `POLYGON_API_CATALOG`, `ProfileStore` và bộ đồng bộ pull/push cục bộ |
| [`@pyp/i18n`](../packages/i18n) | Gói đa ngôn ngữ không phụ thuộc ngoài (**451 khóa dịch** đồng bộ 100% qua `vi`, `en`, `zh`, `ja`, `ru`) và danh mục **24+ ngôn ngữ đề bài Polygon** |
| [`@pyp/server`](../packages/server) | Máy chủ HTTP Express cục bộ & proxy Polygon API (dùng cho chế độ `--web` tùy chọn và kiểm thử tích hợp) |
| [`@pyp/cli`](../packages/cli) | Công cụ dòng lệnh `pyp` đa ngôn ngữ bao phủ toàn bộ quy trình làm việc & 80 phương thức Polygon API |
| [`@pyp/web`](../packages/web) | Giao diện Studio xây dựng bằng React + Vite + TypeScript + Tailwind CSS + KaTeX (hỗ trợ kép Electron IPC & HTTP) |
| [`@pyp/desktop`](../packages/desktop) | Ứng dụng Electron Desktop độc lập với menu hệ thống, hộp thoại tệp/thư mục gốc, tự động cập nhật trong ứng dụng và đóng gói Windows `.exe` |

---

<a id="development"></a>

## 🛠️ Phát triển cục bộ

Yêu cầu: **Node.js >= 18** (đã kiểm chứng trên Node 22 / 24).

```bash
# Cài đặt toàn bộ gói phụ thuộc trong workspace
npm install

# Biên dịch toàn bộ 6 gói theo thứ tự phụ thuộc
npm run build

# Chạy bộ kiểm thử trên tất cả các workspace
npm test

# Khởi chạy ứng dụng Desktop Electron ở máy cục bộ
npm run app

# Đóng gói bản CLI độc lập (bin/pyp.mjs)
npm run bundle:cli

# Đóng gói bộ cài NSIS & bản Portable .exe cho Windows
npm run dist:win
```

---

## 🔒 Bảo mật & Quyền riêng tư

- **API Key & Secret** chỉ được lưu cục bộ trên máy của bạn tại `~/.pyp/config.json` (quyền tệp `0600` trên hệ thống hỗ trợ), không bao giờ gửi tới bất kỳ máy chủ bên thứ ba nào và luôn được che giấu (`maskSecret`) trên giao diện cũng như CLI.
- Trong ứng dụng Desktop, Electron chạy ở chế độ bảo mật cao với `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`; mọi yêu cầu Polygon đều được ký SHA-512 trong tiến trình chính Node thông qua `@pyp/core`.

---

## 🤝 Đóng góp cho dự án

Mọi đóng góp (báo lỗi, đề xuất tính năng, cải thiện bản dịch hoặc gửi Pull Request) đều rất được hoan nghênh!

1. Fork kho lưu trữ và tạo nhánh mới từ `main`.
2. Cài đặt gói phụ thuộc với `npm install` và đảm bảo `npm run build && npm test` chạy xanh hoàn toàn.
3. Gửi Pull Request kèm mô tả rõ ràng thay đổi của bạn.

---

<a id="contributors"></a>

## 👥 Người đóng góp

<div align="center">
  <table>
    <tr>
      <td align="center">
        <a href="https://github.com/DangMinhSang">
          <img src="https://github.com/DangMinhSang.png?size=100" width="90" alt="DangMinhSang" /><br />
          <b>DangMinhSang</b>
        </a><br />
        <sub>Tác giả &amp; Người duy trì chính</sub>
      </td>
    </tr>
  </table>
</div>

Xem danh sách đầy đủ các đóng góp tại [GitHub Contributors](https://github.com/DangMinhSang/pyp/graphs/contributors).

---

## 📄 Giấy phép

[MIT](../LICENSE) © DangMinhSang
