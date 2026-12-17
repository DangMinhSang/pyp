<div align="center">

# PYP — Push Your Problem

**Codeforces Polygon API 向けネイティブデスクトップ IDE・多言語 CLI・完全対応 TypeScript SDK**

[English](../README.md) | [Tiếng Việt](README.vi.md) | [简体中文](README.zh.md) | **日本語** | [Русский](README.ru.md)

[![GitHub Release](https://img.shields.io/github/v/release/DangMinhSang/pyp?style=flat-square&logo=github&color=4f46e5)](https://github.com/DangMinhSang/pyp/releases)
[![npm](https://img.shields.io/npm/v/pyp-polygon?style=flat-square&logo=npm&color=cb3837)](https://www.npmjs.com/package/pyp-polygon)
[![Release CI](https://img.shields.io/github/actions/workflow/status/DangMinhSang/pyp/release.yml?style=flat-square&logo=githubactions&label=Release%20CI)](https://github.com/DangMinhSang/pyp/actions)
![Polygon API](https://img.shields.io/badge/Polygon%20API-80%2F80%20Methods-10b981?style=flat-square)
![i18n](https://img.shields.io/badge/i18n-5%20UI%20%7C%2024%2B%20Statements-0ea5e9?style=flat-square)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?style=flat-square&logo=node.js&logoColor=white)
![Desktop](https://img.shields.io/badge/Desktop-Electron-47848f?style=flat-square&logo=electron&logoColor=white)
[![License](https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square)](../LICENSE)

[主な機能](#features) • [インストール](#installation) • [クイックスタート](#quick-start) • [CLI リファレンス](#cli-reference) • [アーキテクチャ](#architecture) • [開発ガイド](#development) • [コントリビューター](#contributors)

</div>

---

**新しい作問手順は現在のソース版で利用できます。** リリース済みの npm パッケージや `.exe` にはまだ含まれていません。[作問ガイド（英語）](AUTHORING.md)を参照してください。

**PYP (Push Your Problem)** は、**Codeforces Polygon API** のための **ネイティブデスクトップ IDE（`.exe`）**・**多言語 CLI（`pyp`）**・**TypeScript SDK** を一体化した作問ツールキットです。競技プログラミングの作問者がローカル環境で多言語問題文（日本語・英語・ベトナム語・中国語・ロシア語ほか 24 以上の Polygon 言語）を執筆し、Polygon とシームレスに同期できるよう設計されています。

<a id="features"></a>

## ✨ 主な機能

| カテゴリ | 内容 |
| --- | --- |
| **Polygon API 100% 対応（全 80 メソッド）** | [`Codeforces/polygon-misc/API.md`](https://github.com/Codeforces/polygon-misc/blob/master/API.md) の全エンドポイントを網羅：問題・コンテスト、アクセス権限、基本情報・メタデータ（`runTwice`、`interactiveSecondRun`、`skipDuplicatedTestsValidation` 対応）、作業コピー VCS、問題文・バイナリリソース、チェッカー・バリデータ・インタラクタとそのテスト、ファイル管理（source/resource/aux + IOI grader）、解答・追加タグ、生成スクリプト、テストグループ・配点設定、パッケージビルド・`.zip` ダウンロード、インボケーション・警告・Issue・ストレステスト、および汎用 `callRaw()`。 |
| **厳密な SHA-512 署名（`apiSig`）** | Polygon 公式の `<6文字ランダム><sha512(rand/method?sorted_params#secret)>` 署名を完全実装。日本語・ベトナム語・中国語・ロシア語などの UTF-8 整合性、重複パラメータ（`testIndex`）、空文字列保持、バイナリ `multipart/form-data` アップロードに完全対応。 |
| **ネイティブ多言語対応** | UI と CLI を **5 言語**（`vi`, `en`, `zh`, `ja`, `ru`・**451 翻訳キー**で 100% パリティ保証）に完全ローカライズ。さらに **24 以上の Polygon 問題文言語**のスターターテンプレートとリアルタイム KaTeX/Polygon-TeX プレビュー（アラビア語・ペルシャ語・ヘブライ語の RTL 対応）を内蔵。 |
| **Electron ネイティブデスクトップ IDE（`.exe`）** | ブラウザ不要の独立型 Windows アプリ：OS タイトルバー同期対応の **Midnight Slate ダーク／ライトテーマ**、ネイティブメニュー、フォルダ／ファイル／名前を付けて保存ダイアログ、`@pyp/core` への直接 IPC 通信を搭載。 |
| **事前取得とキャッシュ** | 問題ごと、または一括でデータを事前取得。KaTeX の遅延描画と言語別キャッシュで入力時やタブ切り替え時の処理負荷を抑えます。 |
| **サンプル入出力の完全プレビュー** | Codeforces 形式のライブ問題文プレビューでサンプル入力・想定出力（`problem.testInput` / `problem.testAnswer`）を自動取得・キャッシュし、ローカルワークスペースでも `tests/01.ans` に解答を保存。 |
| **アプリ内自動アップデーター** | デスクトップアプリ内から直接 **GitHub Releases** を確認し、進捗表示付きストリーミングダウンロードを実行。**NSIS インストーラー版**と **Portable `.exe` 版**の両方で自動アップデート可能。 |
| **使いやすい CLI（`pyp`）** | ローカル作問・プル／プッシュ同期・`--json` による CI スクリプト連携・全 Polygon API の直接呼び出しに対応。 |

---

<a id="installation"></a>

## 📦 インストール

### 方法 1 — Windows デスクトップアプリ（`.exe`）

[**GitHub Releases**](https://github.com/DangMinhSang/pyp/releases) から最新版（`v1.1.0`）をダウンロードしてください：

- **NSIS インストーラー：** `PYP-Push-Your-Problem-1.1.0-x64-Setup.exe`
- **ポータブル版（インストール不要）：** `PYP-Push-Your-Problem-1.1.0-x64-Portable.exe`

### 方法 2 — npm から CLI をグローバルインストール

```bash
npm install -g pyp-polygon
```

GitHub から直接インストールする場合：

```bash
npm install -g github:DangMinhSang/pyp#v1.1.0
```

インストール確認：

```bash
pyp --help
pyp api methods
```

---

<a id="quick-start"></a>

## 🚀 クイックスタート

### デスクトップアプリ

1. **PYP — Push Your Problem** を起動（またはターミナルから `pyp ui` / `pyp app` を実行）。
2. **設定 (Settings)** -> **プロファイルを追加** を開き、[Polygon Settings -> API Keys](https://polygon.codeforces.com/settings) で発行した **API Key** と **API Secret** を入力して **接続テスト** を実行します。
3. 表示言語（**日本語**、English、Tiếng Việt、简体中文、Русский）とダーク／ライトテーマを切り替えます。
4. **ローカル問題ワークスペース** を開き、空のフォルダとチェッカーを選びます。同梱ライブラリを有効にしておくと、`testlib.h` と標準チェッカーをオフラインで使えます。A+B のサンプルを編集・テストし、Polygon に実際に問題を新規作成するときだけ作成を確定してください。
5. Polygon 上の問題の **基本情報** にある共有パネルで、ユーザー名を入力し、**READ** または **READ / WRITE** を選びます。権限変更はコミット不要で即時に反映されます。`OWNER` や `@group` の項目は変更できません。

### コマンドライン（CLI）

#### 1. Polygon API 認証情報の設定

```bash
pyp auth add default --key YOUR_API_KEY
pyp auth test
```

環境変数での上書きにも対応しています：

```bash
export POLYGON_API_KEY="your-api-key"
export POLYGON_API_SECRET="your-api-secret"
export POLYGON_API_URL="https://polygon.codeforces.com/api"  # 任意
export POLYGON_PIN="1234"                                     # 任意
```

#### 2. 多言語問題の初期化と公開

```bash
# チェッカーの一覧を確認し、ローカルワークスペースを初期化
pyp init --list-checkers
pyp init ./my-problem --name my-problem --langs ja,en,vi --checker tokens

# 編集とテストの後、Polygon に問題を新規作成してアップロード
pyp publish ./my-problem --create

# 保存済みの問題 ID で再試行または更新
pyp publish ./my-problem
```

新しい問題 ID はアップロード前に保存されます。一部のアップロードに失敗した場合は ID を残し、`--create` を付けずに再試行してください。既存の問題には `pyp pull <id> [dir]` と `pyp push <id> [dir]` も引き続き使えます。

#### 3. CLI 表示言語の切り替え

```bash
pyp config lang ja   # vi | en | zh | ja | ru
```

---

<a id="cli-reference"></a>

## ⌨️ CLI コマンドリファレンス

全コマンドで共通オプション `--lang <vi|en|zh|ja|ru>`、`--profile <名前>`、`--json` が利用可能です。

| コマンド | 説明 | 使用例 |
| --- | --- | --- |
| `pyp auth` | Polygon API キー・シークレットプロファイル管理（`add`, `list`, `use`, `remove`, `test`） | `pyp auth list` |
| `pyp config` | CLI・UI のデフォルト言語設定と確認（`lang`, `show`） | `pyp config lang ja` |
| `pyp init [dir]` | ローカル多言語 Polygon 問題ワークスペースを初期化 | `pyp init ./prob-a --langs ja,en` |
| `pyp pull <id> [dir]` | Polygon からローカルワークスペースへ問題をプル | `pyp pull 123456 ./prob-a` |
| `pyp publish [dir]` | 保存済みの ID に公開。ID がない場合のみ `--create` で新規作成を指定 | `pyp publish ./prob-a --create` |
| `pyp push <id> [dir]` | ローカルワークスペースを Polygon へプッシュ（`--sections`, `--langs`, `--commit`） | `pyp push 123456 ./prob-a --commit` |
| `pyp ui` / `pyp app` | PYP デスクトップアプリを起動（`--web` でローカル Web サーバー起動） | `pyp ui --dir ./prob-a` |
| `pyp problems` / `pyp contest` | 問題一覧の表示・コンテストに含まれる問題の取得 | `pyp problems list` / `pyp contest problems 54321` |
| `pyp info` | 制限・概要メモ・共通解説・タグの表示および更新 | `pyp info get 123456` |
| `pyp statement` | 多言語問題文・問題文リソース（画像等）の管理 | `pyp statement list 123456` |
| `pyp file` | ソース（`source`）・リソース（`resource`）・補助（`aux`）ファイルの管理 | `pyp file list 123456` |
| `pyp checker` / `validator` / `interactor` | チェッカー・バリデータ（テスト含む）・インタラクタの確認・設定 | `pyp checker get 123456` |
| `pyp solution` | 解答の一覧・閲覧・アップロード・タグ管理（`MA`, `OK`, `WA`, `TL` など） | `pyp solution list 123456` |
| `pyp test` | テストケース・生成スクリプト・テストグループ・配点の管理 | `pyp test list 123456 --testset tests` |
| `pyp package` | パッケージの一覧・ビルド（`--full --verify`）・`.zip` ダウンロード | `pyp package build 123456 --full --verify` |
| `pyp vcs` | 作業コピーの更新（`update`）・コミット（`commit`）・破棄（`discard`） | `pyp vcs commit 123456 -m "準備完了"` |
| `pyp api` | 全 **80** 種類の公式 Polygon API メソッドの一覧表示・直接実行 | `pyp api call problem.cautions problemId=123456 --json` |

---

## 📁 ローカルワークスペース構成

`pyp init` および `pyp pull` は Git 管理しやすいディレクトリ構造を作成します（`problem.json` / `problem.yaml` 両対応）：

```text
my-problem/
├── problem.json              # 問題マニフェスト（制限・タグ・チェッカー／バリデータ・テスト情報）
├── script.txt                # テスト生成スクリプト (Generator Script)
├── meta/
│   ├── description.txt       # Polygon 概要メモ
│   └── tutorial.txt          # Polygon 共通解説
├── statements/
│   ├── japanese/
│   │   ├── statement.json    # { lang, encoding: "UTF-8", name, ... }
│   │   ├── legend.tex
│   │   ├── input.tex
│   │   ├── output.tex
│   │   ├── interaction.tex   # 任意（インタラクティブ問題）
│   │   ├── scoring.tex       # 任意（配点）
│   │   ├── notes.tex
│   │   └── tutorial.tex
│   ├── english/ ...
│   └── vietnamese/ ...
├── resources/                # 問題文の画像・添付ファイル（PNG, PDF 等）
├── files/
│   ├── source/               # ジェネレータ・チェッカー・バリデータ・インタラクタ
│   ├── resource/             # ヘッダ・testlib.h・IOI grader
│   └── aux/                  # 補助ファイル
├── solutions/                # 想定解・各種解答コード
└── tests/                    # 手動テスト入力とサンプル想定出力（01.in, 01.ans など）
```

---

<a id="architecture"></a>

## 🏗️ モノレポアーキテクチャ

```mermaid
flowchart TB
  subgraph Desktop["@pyp/desktop (Electron アプリ)"]
    Main["メインプロセス + ネイティブメニュー & ダイアログ"]
    Updater["アプリ内自動アップデーター (NSIS & Portable)"]
    IPC["単一 IPC プリフェッチブリッジ (concurrency=8)"]
  end

  subgraph UI["@pyp/web (React + Tailwind + KaTeX)"]
    AppCtx["AppContext プリフェッチキャッシュ + LRU"]
    Views["スタジオ画面 & ライブ LaTeX プレビュー"]
  end

  CLI["@pyp/cli (pyp CLI)"]
  Server["@pyp/server (Express プロキシ --web)"]
  Core["@pyp/core (80/80 API + SHA-512 + ワークスペース)"]
  I18n["@pyp/i18n (5 UI 言語 / 451 キー + 24+ 問題文言語)"]
  Polygon(("Codeforces Polygon API"))
  Disk[("ローカル作業フォルダ & ~/.pyp/config.json")]

  UI <--> IPC
  Main --> IPC
  Main --> Updater
  IPC --> Core
  CLI --> Core
  CLI --> Desktop
  Server --> Core
  UI -.->|任意 --web| Server
  UI --> I18n
  CLI --> I18n
  Desktop --> I18n
  Core --> Polygon
  Core --> Disk
```

| パッケージ | 説明 |
| --- | --- |
| [`@pyp/core`](../packages/core) | 公式 Polygon API 全 **80** エンドポイント対応 TypeScript SDK、SHA-512 署名器、`POLYGON_API_CATALOG`、`ProfileStore`、ローカル同期エンジン |
| [`@pyp/i18n`](../packages/i18n) | ゼロ依存の多言語辞書（`vi`, `en`, `zh`, `ja`, `ru` 全 **451 キー** 100% パリティ）および **24 以上の Polygon 問題文言語**レジストリ |
| [`@pyp/server`](../packages/server) | ローカル Express HTTP バックエンド & Polygon API プロキシ（`--web` モード・結合テスト用） |
| [`@pyp/cli`](../packages/cli) | 全ワークフローと 80 API メソッドをカバーする多言語 `pyp` CLI |
| [`@pyp/web`](../packages/web) | React + Vite + TypeScript + Tailwind CSS + KaTeX によるスタジオ UI（Electron IPC / HTTP 両対応） |
| [`@pyp/desktop`](../packages/desktop) | OS ネイティブメニュー・ファイルダイアログ・アプリ内自動更新・Windows `.exe` パッケージングを備えた Electron デスクトップアプリ |

---

<a id="development"></a>

## 🛠️ 開発ガイド

動作要件：**Node.js >= 18**（Node 22 / 24 にて検証済み）。

```bash
# 全ワークスペースの依存関係をインストール
npm install

# 依存順に全 6 パッケージをビルド
npm run build

# 全ワークスペースのテストを実行
npm test

# Electron デスクトップアプリをローカル起動
npm run app

# 単体 CLI バンドル (bin/pyp.mjs) を生成
npm run bundle:cli

# Windows NSIS インストーラー & Portable .exe をビルド
npm run dist:win
```

---

## 🔒 セキュリティとプライバシー

- **Polygon API シークレット**は端末のローカル `~/.pyp/config.json`（対応環境ではパーミッション `0600`）にのみ保存され、外部サーバーへ送信されることはありません。UI・CLI 上でも常に `maskSecret` でマスク表示されます。
- デスクトップアプリでは Electron の `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true` を有効化し、すべての Polygon API 署名をメインプロセス内の `@pyp/core` で安全に実行します。

---

## 🤝 コントリビュート

バグ報告、機能提案、翻訳改善、Pull Request を歓迎します！

1. リポジトリを Fork し、`main` から作業ブランチを作成します。
2. `npm install` を実行し、変更後に `npm run build && npm test` がすべて通過することを確認します。
3. 変更内容を明記して Pull Request を作成してください。

---

<a id="contributors"></a>

## 👥 コントリビューター

<div align="center">
  <table>
    <tr>
      <td align="center">
        <a href="https://github.com/DangMinhSang">
          <img src="https://github.com/DangMinhSang.png?size=100" width="90" alt="DangMinhSang" /><br />
          <b>DangMinhSang</b>
        </a><br />
        <sub>作成者・リードメンテナー</sub>
      </td>
    </tr>
  </table>
</div>

すべての貢献者一覧は [GitHub Contributors](https://github.com/DangMinhSang/pyp/graphs/contributors) をご覧ください。

---

## 📄 ライセンス

[MIT](../LICENSE) © DangMinhSang
