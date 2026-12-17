<div align="center">

<img src="packages/desktop/assets/icon.svg" width="84" height="84" alt="PYP Logo" />

# PYP — Push Your Problem

**The complete multi-language TypeScript SDK, CLI, and native Desktop IDE for the Codeforces Polygon API.**

**English** | [Tiếng Việt](docs/README.vi.md) | [简体中文](docs/README.zh.md) | [日本語](docs/README.ja.md) | [Русский](docs/README.ru.md)

<p>
  <a href="https://github.com/DangMinhSang/pyp/releases"><img src="https://img.shields.io/github/v/release/DangMinhSang/pyp?style=flat-square&logo=github&color=4f46e5" alt="GitHub Release" /></a>
  <a href="https://www.npmjs.com/package/pyp-polygon"><img src="https://img.shields.io/npm/v/pyp-polygon?style=flat-square&logo=npm&color=cb3837" alt="npm version" /></a>
  <a href="https://github.com/DangMinhSang/pyp/actions"><img src="https://img.shields.io/github/actions/workflow/status/DangMinhSang/pyp/release.yml?style=flat-square&logo=githubactions&label=Release%20CI" alt="Release CI" /></a>
  <img src="https://img.shields.io/badge/Polygon%20API-80%2F80%20Methods-10b981?style=flat-square" alt="Polygon API 80/80 Methods" />
  <img src="https://img.shields.io/badge/i18n-5%20UI%20%7C%2024%2B%20Statements-0ea5e9?style=flat-square" alt="i18n 5 UI | 24+ Statements" />
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 18" />
  <img src="https://img.shields.io/badge/Desktop-Electron-47848f?style=flat-square&logo=electron&logoColor=white" alt="Desktop Electron" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square" alt="License MIT" /></a>
</p>

<p>
  <a href="#features">Features</a> •
  <a href="#installation">Installation</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#cli-reference">CLI Reference</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#development">Development</a> •
  <a href="#contributors">Contributors</a>
</p>

</div>

---

## Overview

**Authoring workflow:** see [Create, test, and publish a problem](docs/AUTHORING.md) for checker presets, bundled offline testlib assets, one-command publishing, and READ / READ-WRITE sharing.

**PYP (Push Your Problem)** streamlines competitive programming problem setting for Codeforces, ICPC, and IOI contests. Author multi-language statements locally with live KaTeX preview, manage generators, checkers, validators, interactors, solutions, tests, and packages, and synchronize seamlessly with **Codeforces Polygon** through either a standalone **Windows Desktop IDE** or an ergonomic **CLI**.

---

## Features

| Pillar | Capabilities |
| --- | --- |
| **100% Polygon API Coverage** | Implements all **80 / 80** official methods from [`Codeforces/polygon-misc/API.md`](https://github.com/Codeforces/polygon-misc/blob/master/API.md) across 16 categories: Problems & Contests, Access Control, Info & Metadata (`runTwice`, `interactiveSecondRun`, `skipDuplicatedTestsValidation`), Working Copy VCS, Statements & Rendering, Binary Statement Resources, Judge (Checker / Validator / Interactor + Validator & Checker Tests), Files & IOI Graders (`ResourceAdvancedProperties`), Solutions & Extra Tags, Generator Scripts, Tests & Previews, Test Groups & Scoring, Publishable Materials, Packages (Build + ZIP Download), Invocations & Cautions, Issues, Stresses, plus a generic `callRaw()` escape hatch. |
| **Exact SHA-512 Request Signing** | Cryptographically accurate `<6-char rand><sha512(rand/method?sorted_params#secret)>` signing with full multi-byte UTF-8 fidelity (Vietnamese, Chinese, Japanese, Russian), repeated parameters (`testIndex`), explicit empty-string preservation, and raw binary `multipart/form-data` uploads. |
| **Native Electron Desktop IDE** | Standalone Windows desktop application (Electron + React + Tailwind CSS + KaTeX) with crisp **Graphite Dark** and **Paper Light** themes, native OS menus, folder/file/Save-As dialogs, and direct Node IPC to `@pyp/core` (zero browser or localhost required). |
| **High-Speed Prefetch & Deferred Preview** | Single-IPC **sliding-window concurrency=8** prefetcher with warm HTTP Keep-Alive `PolygonClient` pooling, atomic cache commits, dual-ring progress spinners, **fetch-first / compile-after** asynchronous KaTeX rendering, 150ms typing debounce, and a **32-entry LRU cache** to reuse previews when switching languages. |
| **Complete Sample I/O Preview** | Automatically resolves and caches both sample inputs and expected outputs (`problem.testInput` & `problem.testAnswer`, respecting `inputForStatement` / `outputForStatement` overrides) and persists local sample answers in `tests/*.ans`. |
| **In-App Auto-Updater** | Checks GitHub Releases directly from inside the Desktop App, streams updates over HTTPS with live transfer speed/progress, and automatically updates in both **NSIS Installer** and **Portable `.exe`** (rollback-safe self-replace) modes. |
| **Multi-Language First** | Complete UI & CLI localization in **5 languages** (`vi`, `en`, `zh`, `ja`, `ru` — **451** synchronized translation keys) plus native authoring & localized Codeforces-style preview for **24+ Polygon statement languages** (including RTL support). |
| **Ergonomic CLI & API Playground** | Scriptable `pyp` CLI (`--json`, `--profile`, `--lang`, `@file` uploads) plus a schema-driven 80-endpoint **API Playground** inside the Desktop IDE. |

---

## Installation

### Option 1 — Windows Desktop App (`.exe`)

Download the latest release (`v1.1.0`) from [**GitHub Releases**](https://github.com/DangMinhSang/pyp/releases):

- **NSIS Installer:** `PYP-Push-Your-Problem-1.2.0-x64-Setup.exe`
- **Portable Executable:** `PYP-Push-Your-Problem-1.2.0-x64-Portable.exe`

Both editions include the built-in **In-App Auto-Updater** (`Help -> Check for Updates` or Settings).

### Option 2 — Global CLI via npm

```bash
npm install -g pyp-polygon
```

### Option 3 — Install Directly from GitHub

```bash
npm install -g https://github.com/DangMinhSang/pyp/releases/download/v1.2.0/pyp-polygon-1.2.0.tgz
```

Verify your installation:

```bash
pyp --version
pyp --help
pyp api methods
```

---

## Quick Start

### Desktop App

1. Launch **PYP — Push Your Problem** (Setup or Portable `.exe`).
2. Open **Settings** and add your Polygon **API Key** and **API Secret** (generated at `https://polygon.codeforces.com/settings`), then click **Test Connection**.
3. Open **Problems** to browse your Polygon problems, click **Prefetch All** (or open any problem) to populate the local cache, and author statements, tests, files, solutions, and packages seamlessly.
4. Use **Create Problem** to initialize a local multi-language workspace. Edit and test locally, then choose **Create remote problem** when you are ready to publish to Polygon.

### AI Agents (MCP)

Install the CLI and configure a local stdio server in your MCP client. Pass an absolute path to one existing PYP workspace:

```json
{
  "mcpServers": {
    "pyp": {
      "command": "pyp",
      "args": ["mcp", "serve", "--workspace", "C:/problems/my-problem"]
    }
  }
}
```

PYP MCP edits local statement sections only. It does not publish to Polygon or expose API credentials. Review AI changes in your local workspace before publishing.

### CLI

#### 1. Save a Polygon API Profile

Credentials are saved locally in `~/.pyp/config.json` with restricted permissions (`0600` where supported):

```bash
pyp auth add default --key <API_KEY> --secret <API_SECRET>
pyp auth test
```

Environment variable overrides are also supported for CI and scripting:

```bash
export POLYGON_API_KEY="your-api-key"
export POLYGON_API_SECRET="your-api-secret"
export POLYGON_API_URL="https://polygon.codeforces.com/api"  # optional
export POLYGON_PIN="1234"                                     # optional
```

#### 2. Initialize, Author, Pull & Push a Local Problem

```bash
# Initialize a new multi-language local problem (Vietnamese, English, Chinese)
pyp init ./my-problem --name "Two Sum" --langs vi,en,zh

# Pull an existing problem (statements, resources, files, solutions, tests & sample answers)
pyp pull 123456 ./my-problem

# Push selected sections & languages back to Polygon and commit
pyp push 123456 ./my-problem --langs vi,en,zh --commit --message "Update statements and tests"
```

#### 3. Switch CLI Display Language

```bash
pyp config lang vi   # Supported: vi | en | zh | ja | ru
```

---

## CLI Reference

Global options available on all commands: `--profile <name>`, `--lang <vi|en|zh|ja|ru>`, `--json`, `--api-url <url>`, `--pin <pin>`, `-V / --version`.

| Command Group | Example Commands | Polygon API Coverage |
| --- | --- | --- |
| **Auth & Config** | `pyp auth add\|list\|use\|remove\|test`, `pyp config lang\|workspace\|show` | Local profile store & credentials check |
| **Workspace & UI** | `pyp init [dir]`, `pyp pull <id> [dir]`, `pyp push <id> [dir]`, `pyp ui [--web]` | Full dependency-ordered local ↔ Polygon sync |
| **Problems & Contests** | `pyp problems list`, `pyp problems create <name>`, `pyp contest problems <cid>` | `problems.list`, `problem.create`, `contest.problems` |
| **Access Control** | `pyp access list <id>`, `pyp access set <id> --login u --type WRITE` | `problem.accesses`, `problem.setAccess` |
| **Info & Metadata** | `pyp info get\|update <id>`, `pyp meta desc-get\|desc-save\|tutorial-get\|tutorial-save\|tags-get\|tags-save\|note-get\|note-save <id>` | `problem.info`, `updateInfo`, `view/saveGeneralDescription`, `view/saveGeneralTutorial`, `view/saveTags`, `note`, `saveNote` |
| **Working Copy VCS** | `pyp vcs update\|discard\|commit <id>` | `problem.updateWorkingCopy`, `discardWorkingCopy`, `commitChanges` |
| **Statements** | `pyp statement list\|render\|save\|delete\|resources\|view-resource\|save-resource\|delete-resource <id>` | All 8 statement & resource endpoints |
| **Judge Programs** | `pyp checker get\|set\|tests\|save-test\|delete-test <id>`, `pyp validator get\|set\|extra\|tests\|save-test\|delete-test <id>`, `pyp interactor get\|set <id>` | All 13 checker, validator, interactor & test endpoints |
| **Files & Solutions** | `pyp file list\|view\|save\|delete <id>`, `pyp solution list\|view\|save\|extra-tags\|delete <id>` | All 9 file & solution endpoints |
| **Tests, Script & Groups** | `pyp script get\|save\|clear <id>`, `pyp test list\|preview\|input\|answer\|save\|delete\|set-group <id>`, `pyp group enable\|enable-points\|checker-percent\|view\|save <id>` | All 15 script, test & test-group endpoints |
| **Materials & Packages** | `pyp material list\|set <id>`, `pyp package list\|download\|build <id>` | `problem.materials`, `setMaterial`, `packages`, `package`, `buildPackage` |
| **Invocations, Issues & Stresses** | `pyp invocation list\|get\|cautions <id>`, `pyp issue list\|add\|update <id>`, `pyp stress list\|save\|delete\|run\|cancel\|add-countertest <id>` | All 12 diagnostics, issues & stress-testing endpoints |
| **Raw API Escape Hatch** | `pyp api methods`, `pyp api call <method> key=value file=@path.png` | **Any** of the 80+ Polygon API endpoints directly |

---

## Local Problem Workspace Layout

`pyp init` and `pyp pull` manage a clean, git-friendly directory structure supporting either `problem.json` or `problem.yaml`:

```text
my-problem/
├── problem.json              # Manifest: limits, tags, judge config, files, solutions, test metadata
├── script.txt                # Test generator script
├── meta/
│   ├── description.txt       # Polygon general description
│   └── tutorial.txt          # Polygon general tutorial
├── statements/
│   ├── english/
│   │   ├── statement.json    # { lang, encoding: "UTF-8", name, ... }
│   │   ├── legend.tex
│   │   ├── input.tex
│   │   ├── output.tex
│   │   ├── interaction.tex   # optional (interactive problems)
│   │   ├── scoring.tex       # optional
│   │   ├── notes.tex
│   │   └── tutorial.tex
│   ├── vietnamese/ ...
│   └── chinese/ ...
├── resources/                # Binary & text statement resources (PNG, PDF, SVG, etc.)
├── files/
│   ├── source/               # Generators, checker, validator, interactor
│   ├── resource/             # Headers, testlib.h, IOI graders
│   └── aux/                  # Auxiliary files
├── solutions/                # Main, AC, WA, TL, ML, RE solutions
└── tests/                    # Manual inputs & sample answers (01.in, 01.ans, ...)
```

---

## Architecture

```mermaid
flowchart LR
  subgraph Desktop["Native Desktop App (@pyp/desktop)"]
    UI["React + Tailwind + KaTeX UI\n(@pyp/web)"]
    IPC["Sandboxed Preload & IPC\n(Keep-Alive + Concurrency-8 Prefetch\n+ GitHub Releases Auto-Updater)"]
    UI <--> IPC
  end

  subgraph CLI["Command Line (@pyp/cli)"]
    Bin["pyp CLI\n(Standalone bin/pyp.mjs)"]
    Srv["Optional HTTP Server\n(@pyp/server)"]
    Bin -. "--web" .-> Srv
  end

  Core["@pyp/core\n80-Endpoint Polygon SDK\nSHA-512 Signer • Profiles • Workspace Sync"]
  I18n["@pyp/i18n\n5 UI Locales\n24+ Polygon Statement Languages"]

  IPC --> Core
  IPC --> I18n
  UI --> I18n
  Bin --> Core
  Bin --> I18n
  Srv --> Core
  Core -- "HTTPS POST + SHA-512 apiSig\n(x-www-form-urlencoded / multipart)" --> Polygon[("Codeforces Polygon API")]
  Core <--> LocalWS[("Local Problem Workspace\n(problem.json / .tex / .in / .ans)")]
```

### Monorepo Packages

| Package | Description | Tests |
| --- | --- | --- |
| [`@pyp/core`](packages/core) | Complete TypeScript SDK for all **80** official Polygon API endpoints, SHA-512 signer, `POLYGON_API_CATALOG`, `ProfileStore`, and local workspace pull/push engine | 22 / 22 |
| [`@pyp/i18n`](packages/i18n) | Zero-dependency i18n package (translation-key parity across `vi`, `en`, `zh`, `ja`, `ru`) and 24-language Polygon statement registry | 11 / 11 |
| [`@pyp/server`](packages/server) | Local Express HTTP backend & Polygon API proxy (`--web` fallback mode & integration testing) | 5 / 5 |
| [`@pyp/cli`](packages/cli) | Multi-language `pyp` CLI covering every Polygon workflow and all 80 API endpoints | 5 / 5 |
| [`@pyp/web`](packages/web) | React 18 + Vite + TypeScript + Tailwind CSS + KaTeX Studio UI (dual Electron IPC + HTTP adapter) | 17 / 17 |
| [`@pyp/desktop`](packages/desktop) | Native Electron Desktop App with OS menus, file/folder dialogs, concurrency-8 prefetcher, In-App Auto-Updater, and Windows `.exe` packaging | 26 / 26 |

Run `npm test` for current results. Regression coverage includes workspace publishing, path confinement, authentication, request signing, preview rendering, permissions, and desktop IPC/updater behavior.

---

## Development

Development requires **Node.js >= 22.12** (Node 24 recommended) for the current test runner and Electron tooling. The prebuilt CLI targets Node.js 18 and later.

```bash
# 1. Install all workspace dependencies
npm install

# 2. Build all 6 packages in dependency order
npm run build

# 3. Run all unit & integration tests across every workspace
npm test

# 4. Launch the native Electron Desktop App locally
npm run app

# 5. Bundle standalone CLI executable (bin/pyp.mjs)
npm run bundle:cli

# 6. Build Windows NSIS Installer & Portable .exe (packages/desktop/release/)
npm run dist:win
```

---

## Security & Privacy

- **Local-only credentials:** Polygon API secrets are stored exclusively on your local machine in `~/.pyp/config.json` (mode `0600` where supported) and are masked (`maskSecret`) in all UI/CLI output and logs.
- **Hardened Electron runtime:** The Desktop App runs with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`; all Polygon SHA-512 signing happens inside the Node main process via `@pyp/core`.
- **XSS-safe LaTeX Preview:** HTML special characters are escaped prior to Polygon TeX macro expansion, KaTeX runs with `trust: false`, and unsafe URL protocols (such as `javascript:`) are redacted.
- **Verified Auto-Updater Downloads:** The In-App Auto-Updater enforces an HTTPS GitHub host allowlist (`github.com` / `*.githubusercontent.com`), atomic `.part` downloads, and byte-size verification before installation.

---

## Contributing

Contributions, bug reports, translations, and feature suggestions are warmly welcome!

1. Fork the repository and create a feature branch (`git checkout -b feat/my-feature`).
2. Run `npm run build && npm test` to ensure all 6 packages build cleanly and all tests pass.
3. Open a pull request against `main` on [GitHub](https://github.com/DangMinhSang/pyp/pulls).

---

## Contributors

<table>
  <tr>
    <td align="center" width="180">
      <a href="https://github.com/DangMinhSang">
        <img src="https://github.com/DangMinhSang.png?size=100" width="90" alt="DangMinhSang" /><br />
        <sub><b>DangMinhSang</b></sub>
      </a><br />
      <sub>Creator &amp; Lead Maintainer</sub>
    </td>
  </tr>
</table>

See the full list of contributors on [GitHub Contributors](https://github.com/DangMinhSang/pyp/graphs/contributors).

---

## License

Released under the [MIT License](LICENSE) © [DangMinhSang](https://github.com/DangMinhSang).
