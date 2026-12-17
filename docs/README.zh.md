<div align="center">

# PYP — Push Your Problem

**面向 Codeforces Polygon API 的原生桌面 IDE、多语言命令行工具与全功能 TypeScript SDK**

[English](../README.md) | [Tiếng Việt](README.vi.md) | **简体中文** | [日本語](README.ja.md) | [Русский](README.ru.md)

[![GitHub Release](https://img.shields.io/github/v/release/DangMinhSang/pyp?style=flat-square&logo=github&color=4f46e5)](https://github.com/DangMinhSang/pyp/releases)
[![npm](https://img.shields.io/npm/v/pyp-polygon?style=flat-square&logo=npm&color=cb3837)](https://www.npmjs.com/package/pyp-polygon)
[![Release CI](https://img.shields.io/github/actions/workflow/status/DangMinhSang/pyp/release.yml?style=flat-square&logo=githubactions&label=Release%20CI)](https://github.com/DangMinhSang/pyp/actions)
![Polygon API](https://img.shields.io/badge/Polygon%20API-80%2F80%20Methods-10b981?style=flat-square)
![i18n](https://img.shields.io/badge/i18n-5%20UI%20%7C%2024%2B%20Statements-0ea5e9?style=flat-square)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?style=flat-square&logo=node.js&logoColor=white)
![Desktop](https://img.shields.io/badge/Desktop-Electron-47848f?style=flat-square&logo=electron&logoColor=white)
[![License](https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square)](../LICENSE)

[核心特性](#features) • [安装指南](#installation) • [快速开始](#quick-start) • [CLI 命令参考](#cli-reference) • [项目架构](#architecture) • [本地开发](#development) • [贡献者](#contributors)

</div>

---

**新的出题流程仅在当前源码中可用**，尚未包含在已发布的 npm 包或 `.exe` 中。参阅[出题指南（英文）](AUTHORING.md)。

**PYP (Push Your Problem)** 是一套面向 **Codeforces Polygon API** 的全功能 **原生桌面端出题工作室（`.exe`）**、**多语言 CLI 工具（`pyp`）** 与 **TypeScript SDK**——专为算法竞赛出题人打造，支持在本地编写多语言题面（简体中文、English、Tiếng Việt、日本語、Русский 及 24+ 种 Polygon 题面语言）并与 Polygon 无缝双向同步。

<a id="features"></a>

## ✨ 核心特性

| 类别 | 详情 |
| --- | --- |
| **100% Polygon API 覆盖（80/80 方法）** | 完整覆盖 [`Codeforces/polygon-misc/API.md`](https://github.com/Codeforces/polygon-misc/blob/master/API.md) 中的全部接口：题目与比赛、访问权限控制、基本信息与元数据（含 `runTwice`、`interactiveSecondRun`、`skipDuplicatedTestsValidation`）、工作副本 VCS、多语言题面与二进制资源、Checker/Validator/Interactor 及其测试用例、文件管理（source/resource/aux + IOI grader）、标程与额外标签、数据生成脚本、测试点分组与计分策略、数据包构建与 `.zip` 下载、评测记录、警告、Issues、对拍（Stresses），以及通用 `callRaw()` 接口。 |
| **精确 SHA-512 签名（`apiSig`）** | 严格实现 Polygon 官方 `<6位随机串><sha512(rand/method?sorted_params#secret)>` 签名规范，全程保障 UTF-8 字符完整性（中文、越南语、日语、俄语等）、重复参数（`testIndex`）、空字符串保留以及 `multipart/form-data` 二进制上传。 |
| **原生多语言支持** | 应用界面与 CLI 内置 **5 种语言**（`vi`、`en`、`zh`、`ja`、`ru`），**451 个翻译键** 100% 严格对齐；内置 **24+ 种 Polygon 题面语言**模板与实时 KaTeX/Polygon-TeX 预览（含阿拉伯语、波斯语、希伯来语 RTL 支持）。 |
| **原生 Electron 桌面 IDE（`.exe`）** | 独立 Windows 桌面应用，无需浏览器：配备 **Midnight Slate 深色与浅色主题**（同步原生标题栏）、系统原生菜单、文件夹/文件/另存为对话框，并通过 IPC 直连 `@pyp/core`。 |
| **预加载与缓存** | 支持单题或批量预加载，并通过延迟渲染 KaTeX 和按语言缓存来降低输入与切换标签页的开销。 |
| **完整样例输入与输出预览** | Codeforces 风格实时题面预览自动拉取并缓存样例输入与标准输出（`problem.testInput` / `problem.testAnswer`），本地工作区同时在 `tests/01.ans` 中持久化样例答案。 |
| **内置应用内自动更新** | 在桌面应用内直接检测 **GitHub Releases** 新版本，支持实时进度流式下载，并在 **NSIS 安装版** 与 **Portable 便携版 `.exe`** 下均可自动完成升级。 |
| **高效命令行工具（`pyp`）** | 支持本地建题、拉取/推送同步、脚本化 CI 流水线（`--json` 输出）以及直接调用任意 Polygon API 接口。 |

---

<a id="installation"></a>

## 📦 安装指南

### 方式 1 — Windows 桌面端应用（`.exe`）

前往 [**GitHub Releases**](https://github.com/DangMinhSang/pyp/releases) 下载最新版本（`v1.1.0`）：

- **NSIS 安装包：** `PYP-Push-Your-Problem-1.1.0-x64-Setup.exe`
- **便携绿色版（Portable）：** `PYP-Push-Your-Problem-1.1.0-x64-Portable.exe`

### 方式 2 — 通过 npm 全局安装 CLI

```bash
npm install -g pyp-polygon
```

或直接从 GitHub 安装：

```bash
npm install -g github:DangMinhSang/pyp#v1.1.0
```

验证安装：

```bash
pyp --help
pyp api methods
```

---

<a id="quick-start"></a>

## 🚀 快速开始

### 桌面端应用

1. 启动 **PYP — Push Your Problem**（或在终端中执行 `pyp ui` / `pyp app`）。
2. 进入 **设置 (Settings)** -> **添加配置**，填写在 [Polygon Settings -> API Keys](https://polygon.codeforces.com/settings) 生成的 **API Key** 与 **API Secret**，点击 **测试连接**。
3. 在顶部或菜单中选择界面语言（**简体中文**、English、Tiếng Việt、日本語、Русский）及深浅色主题。
4. 打开 **本地题目工作区**，选择空目录和检查器。保留库选项，即可离线使用 `testlib.h` 和标准检查器。修改并测试 A+B 模板后再发布；仅在确实要在 Polygon 上新建题目时确认创建。
5. 打开 Polygon 题目的 **基本信息**，在共享面板输入用户名并选择 **READ** 或 **READ / WRITE**。权限变更立即生效，无需提交；不能在此修改 `OWNER` 或 `@group` 条目。

### 命令行（CLI）

#### 1. 配置 Polygon API 凭据

```bash
pyp auth add default --key YOUR_API_KEY
pyp auth test
```

亦可通过环境变量覆盖凭据：

```bash
export POLYGON_API_KEY="your-api-key"
export POLYGON_API_SECRET="your-api-secret"
export POLYGON_API_URL="https://polygon.codeforces.com/api"  # 可选
export POLYGON_PIN="1234"                                     # 可选
```

#### 2. 初始化并发布多语言题目

```bash
# 查看检查器预设并初始化本地工作区
pyp init --list-checkers
pyp init ./my-problem --name my-problem --langs zh,en,vi --checker tokens

# 编辑并测试后，在 Polygon 上实际创建题目并上传内容
pyp publish ./my-problem --create

# 使用已保存的题目 ID 重试或更新
pyp publish ./my-problem
```

新题目的 ID 会在上传前保存。若部分上传失败，请保留该 ID，重试时不加 `--create`。已有题目仍可使用 `pyp pull <id> [dir]` 和 `pyp push <id> [dir]`。

#### 3. 切换 CLI 语言

```bash
pyp config lang zh   # vi | en | zh | ja | ru
```

---

<a id="cli-reference"></a>

## ⌨️ CLI 命令参考

所有命令均支持全局参数 `--lang <vi|en|zh|ja|ru>`、`--profile <名称>` 与 `--json`。

| 命令 | 说明 | 示例 |
| --- | --- | --- |
| `pyp auth` | 管理 Polygon API Key 与 Secret 配置（`add`、`list`、`use`、`remove`、`test`） | `pyp auth list` |
| `pyp config` | 查看或设置 CLI 与 UI 默认语言（`lang`、`show`） | `pyp config lang zh` |
| `pyp init [dir]` | 初始化本地多语言 Polygon 题目工作区 | `pyp init ./prob-a --langs zh,en` |
| `pyp pull <id> [dir]` | 从 Polygon 拉取题目到本地工作区 | `pyp pull 123456 ./prob-a` |
| `pyp publish [dir]` | 按已保存的 ID 发布；没有 ID 时用 `--create` 指定新建题目 | `pyp publish ./prob-a --create` |
| `pyp push <id> [dir]` | 将本地工作区推送至 Polygon（支持 `--sections`、`--langs`、`--commit`） | `pyp push 123456 ./prob-a --commit` |
| `pyp ui` / `pyp app` | 启动 PYP 原生桌面应用（添加 `--web` 可启动本地 Web 服务） | `pyp ui --dir ./prob-a` |
| `pyp problems` / `pyp contest` | 列出题目或查看比赛中的题目列表 | `pyp problems list` / `pyp contest problems 54321` |
| `pyp info` | 查看或更新时空限制、通用描述、通用题解与标签 | `pyp info get 123456` |
| `pyp statement` | 管理多语言题面与题面图片资源 | `pyp statement list 123456` |
| `pyp file` | 管理源文件（`source`）、资源文件（`resource`）与辅助文件（`aux`） | `pyp file list 123456` |
| `pyp checker` / `validator` / `interactor` | 查看或设置 Checker、Validator（含测试用例）与 Interactor | `pyp checker get 123456` |
| `pyp solution` | 列出、查看、上传或管理解法标签（`MA`、`OK`、`WA`、`TL` 等） | `pyp solution list 123456` |
| `pyp test` | 管理测试点、数据生成脚本、测试分组（Subtasks）与分值 | `pyp test list 123456 --testset tests` |
| `pyp package` | 列出、构建（`--full --verify`）并下载数据包 `.zip` | `pyp package build 123456 --full --verify` |
| `pyp vcs` | 更新（`update`）、提交（`commit`）或丢弃（`discard`）工作副本改动 | `pyp vcs commit 123456 -m "准备就绪"` |
| `pyp api` | 列出或直接调用全部 **80** 个官方 Polygon API 方法 | `pyp api call problem.cautions problemId=123456 --json` |

---

## 📁 本地题目工作区目录结构

`pyp init` 与 `pyp pull` 采用清晰、适合 Git 版本控制的目录布局（支持 `problem.json` 或 `problem.yaml`）：

```text
my-problem/
├── problem.json              # 题目清单（时空限制、标签、Checker/Validator、测试点元数据）
├── script.txt                # 数据生成脚本 (Generator Script)
├── meta/
│   ├── description.txt       # Polygon 通用描述
│   └── tutorial.txt          # Polygon 通用题解
├── statements/
│   ├── chinese/
│   │   ├── statement.json    # { lang, encoding: "UTF-8", name, ... }
│   │   ├── legend.tex
│   │   ├── input.tex
│   │   ├── output.tex
│   │   ├── interaction.tex   # 可选（交互题）
│   │   ├── scoring.tex       # 可选（评分标准）
│   │   ├── notes.tex
│   │   └── tutorial.tex
│   ├── english/ ...
│   └── vietnamese/ ...
├── resources/                # 题面图片与附件（PNG、PDF 等）
├── files/
│   ├── source/               # 生成器、Checker、Validator、Interactor
│   ├── resource/             # 头文件、testlib.h、IOI grader
│   └── aux/                  # 辅助文件
├── solutions/                # 标程与各类解法
└── tests/                    # 手动测试输入与样例输出（01.in、01.ans 等）
```

---

<a id="architecture"></a>

## 🏗️ Monorepo 架构

```mermaid
flowchart TB
  subgraph Desktop["@pyp/desktop (Electron 桌面应用)"]
    Main["主进程 + 原生菜单与系统对话框"]
    Updater["应用内自动更新器 (NSIS & Portable)"]
    IPC["单 IPC 预加载桥接 (concurrency=8)"]
  end

  subgraph UI["@pyp/web (React + Tailwind + KaTeX)"]
    AppCtx["AppContext 预加载缓存 + LRU"]
    Views["出题视图与实时 LaTeX 预览"]
  end

  CLI["@pyp/cli (pyp 命令行)"]
  Server["@pyp/server (Express 代理 --web)"]
  Core["@pyp/core (80/80 API + SHA-512 + 工作区)"]
  I18n["@pyp/i18n (5 种界面语言 / 451 键 + 24+ 题面语言)"]
  Polygon(("Codeforces Polygon API"))
  Disk[("本地工作区与 ~/.pyp/config.json")]

  UI <--> IPC
  Main --> IPC
  Main --> Updater
  IPC --> Core
  CLI --> Core
  CLI --> Desktop
  Server --> Core
  UI -.->|可选 --web| Server
  UI --> I18n
  CLI --> I18n
  Desktop --> I18n
  Core --> Polygon
  Core --> Disk
```

| 子包（Package） | 说明 |
| --- | --- |
| [`@pyp/core`](../packages/core) | 覆盖全部 **80** 个官方 Polygon API 端点的 TypeScript SDK、SHA-512 签名器、`POLYGON_API_CATALOG`、`ProfileStore` 与本地拉取/推送同步引擎 |
| [`@pyp/i18n`](../packages/i18n) | 零运行时依赖国际化词典（**451 个翻译键**，100% 覆盖 `vi`、`en`、`zh`、`ja`、`ru`）及 **24+ 种 Polygon 题面语言**注册表 |
| [`@pyp/server`](../packages/server) | 本地 Express HTTP 后端与 Polygon API 代理（用于可选 `--web` 模式与集成测试） |
| [`@pyp/cli`](../packages/cli) | 多语言 `pyp` 命令行工具，支持完整出题工作流与全部 80 个 API 端点 |
| [`@pyp/web`](../packages/web) | 基于 React + Vite + TypeScript + Tailwind CSS + KaTeX 的出题工作室界面（双模式 Electron IPC + HTTP 适配） |
| [`@pyp/desktop`](../packages/desktop) | 原生 Electron 桌面端应用，支持原生菜单、文件/文件夹对话框、应用内自动更新与 Windows `.exe` 打包 |

---

<a id="development"></a>

## 🛠️ 本地开发

环境要求：**Node.js >= 18**（已在 Node 22 / 24 上完整测试）。

```bash
# 安装所有工作区依赖
npm install

# 按依赖顺序构建全部 6 个子包
npm run build

# 运行所有工作区的测试
npm test

# 在本地启动 Electron 原生桌面应用
npm run app

# 打包独立 CLI 产物 (bin/pyp.mjs)
npm run bundle:cli

# 构建 Windows NSIS 安装包与 Portable 便携版 .exe
npm run dist:win
```

---

## 🔒 安全与隐私

- **Polygon API Secret** 仅存储于您的本地设备 `~/.pyp/config.json`（在支持的系统上设置 `0600` 权限），绝不上传至任何第三方服务器，且所有界面与 CLI 展示均通过 `maskSecret` 脱敏处理。
- 桌面端 Electron 严格启用 `contextIsolation: true`、`nodeIntegration: false` 与 `sandbox: true`，所有 Polygon API 请求均在 Node 主进程中通过 `@pyp/core` 完成 SHA-512 签名。

---

## 🤝 参与贡献

欢迎提交 Issue 反馈问题、提出功能建议、完善多语言翻译或发起 Pull Request！

1. Fork 本仓库并从 `main` 创建特性分支。
2. 运行 `npm install`，并在提交前确保 `npm run build && npm test` 全部通过。
3. 提交 Pull Request 并清晰说明您的改动。

---

<a id="contributors"></a>

## 👥 贡献者

<div align="center">
  <table>
    <tr>
      <td align="center">
        <a href="https://github.com/DangMinhSang">
          <img src="https://github.com/DangMinhSang.png?size=100" width="90" alt="DangMinhSang" /><br />
          <b>DangMinhSang</b>
        </a><br />
        <sub>项目创建者与首席维护者</sub>
      </td>
    </tr>
  </table>
</div>

在 [GitHub Contributors](https://github.com/DangMinhSang/pyp/graphs/contributors) 查看完整贡献者列表。

---

## 📄 开源许可证

[MIT](../LICENSE) © DangMinhSang
