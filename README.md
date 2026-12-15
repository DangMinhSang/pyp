# PYP — Push Your Problem

**PYP (Push Your Problem)** is a complete, multi-language TypeScript SDK, CLI, and native Desktop IDE for the **Codeforces Polygon API** — built for competitive programming problem setters who author problems locally (including Vietnamese, Chinese, English, Japanese, Russian, and 20+ Polygon statement languages) and synchronize seamlessly with Polygon.

---

## Highlights

- **100% Official Codeforces Polygon API Coverage (All 80 Methods)**
  - Covers every endpoint in [`Codeforces/polygon-misc/API.md`](https://github.com/Codeforces/polygon-misc/blob/master/API.md): problems & contests, direct access control, info & metadata (including `runTwice`, `interactiveSecondRun`, `skipDuplicatedTestsValidation`), working copy VCS, statements & rendering, binary statement resources, checker/validator/interactor + validator & checker tests, files (source/resource/aux + IOI grader `ResourceAdvancedProperties`), solutions & extra tags, test scripts & tests & previews & test deletion, test groups & scoring policies, publishable materials, packages (build + ZIP download), invocations & cautions, issues, stresses, plus a `callRaw()` escape hatch.
- **Exact SHA-512 Request Signing (`apiSig`)**
  - Implements Polygon's `<6-char rand><sha512(rand/method?sorted_params#secret)>` signing with full UTF-8 integrity (Vietnamese, Chinese, Japanese, Russian, etc.), repeated parameters (`testIndex`), empty-string preservation, and raw binary `multipart/form-data` uploads.
- **Multi-Language First**
  - App UI & CLI localized in **5 languages**: Tiếng Việt (`vi`), English (`en`), 简体中文 (`zh`), 日本語 (`ja`), Русский (`ru`).
  - Native authoring & live KaTeX/Polygon-TeX preview for **24+ Polygon statement languages** with UTF-8 encoding end-to-end.
- **Native Desktop IDE (`.exe`) + Ergonomic CLI (`pyp`)**
  - Standalone Windows Desktop App (Electron + React + Tailwind + KaTeX) with crisp Midnight Slate Dark & Light themes, native OS menus, folder/file/Save-As dialogs, and direct IPC to `@pyp/core` (no browser required).
  - **Global Prefetch Cache & Live Progress Spinners**: Prefetch problem data across all endpoints in the background (`Prefetch All` or per-problem) for instant 0ms tab switching with clear dual-ring loading indicators.
  - **Complete Sample Input & Output Preview**: Live Codeforces-style statement preview automatically fetches & caches both sample inputs and expected answers (`problem.testInput` / `problem.testAnswer`), and local workspaces persist answers in `tests/*.ans`.
  - **Built-in In-App Auto-Updater**: Checks GitHub Releases directly from inside the Desktop App, streams updates with live progress, and installs automatically in both NSIS Installer and Portable `.exe` modes.
  - Full-featured CLI (`pyp`) for local authoring, scripted workflows, CI pipelines, and direct Polygon API invocation.

---

## Installation

### Option 1 — Windows Desktop App (`.exe`)

Download the latest Windows installer or portable executable from [**GitHub Releases**](https://github.com/DangMinhSang/pyp/releases):

- **NSIS Installer:** `PYP-Push-Your-Problem-1.1.0-x64-Setup.exe`
- **Portable Executable:** `PYP-Push-Your-Problem-1.1.0-x64-Portable.exe`

### Option 2 — Global CLI via npm

```bash
npm install -g pyp-polygon
```

Or install directly from GitHub:

```bash
npm install -g github:DangMinhSang/pyp#v1.1.0
```

Verify installation:

```bash
pyp --help
pyp api methods
```

---

## Quick Start (CLI)

### 1. Configure your Polygon API Key & Secret

Generate an API key & secret in your Polygon account settings (`https://polygon.codeforces.com/settings`), then save a named profile (stored locally in `~/.pyp/config.json` with restricted permissions):

```bash
pyp auth add default --key <API_KEY> --secret <API_SECRET>
pyp auth test
```

You can also override credentials via environment variables:

```bash
export POLYGON_API_KEY="your-api-key"
export POLYGON_API_SECRET="your-api-secret"
export POLYGON_API_URL="https://polygon.codeforces.com/api"  # optional
export POLYGON_PIN="1234"                                     # optional
```

### 2. Initialize, Author & Push a Multi-Language Problem

```bash
# Create a local problem project with Vietnamese, English & Chinese statements
pyp init ./my-problem --name "Two Sum" --langs vi,en,zh

# Pull an existing problem from Polygon into a local folder
pyp pull 123456 ./my-problem

# Push local changes back to Polygon (optionally selecting sections/languages & committing)
pyp push 123456 ./my-problem --langs vi,en,zh --commit --message "Update statements and tests"
```

### 3. Direct Polygon API Commands

```bash
# List problems & contest problems
pyp problems list
pyp contest problems 54321

# Info, metadata, statements, solutions, tests, packages, VCS
pyp info get 123456
pyp statement list 123456
pyp solution list 123456
pyp test list 123456 --testset tests
pyp package build 123456 --full --verify
pyp vcs commit 123456 --message "Ready for testing"

# Invoke ANY of the 80 official Polygon API endpoints directly
pyp api methods
pyp api call problem.cautions problemId=123456 --json
```

### 4. Switch CLI Language

```bash
pyp config lang vi   # vi | en | zh | ja | ru
```

---

## Local Problem Workspace Layout

`pyp init` and `pyp pull` use a clean, git-friendly folder structure supporting either `problem.json` or `problem.yaml`:

```text
my-problem/
├── problem.json              # Problem manifest (limits, tags, checker/validator, test metadata)
├── script.txt                # Test generator script
├── meta/
│   ├── description.txt       # Polygon general description
│   └── tutorial.txt          # Polygon general tutorial
├── statements/
│   ├── vietnamese/
│   │   ├── statement.json    # { lang, encoding: "UTF-8", name, ... }
│   │   ├── legend.tex
│   │   ├── input.tex
│   │   ├── output.tex
│   │   ├── interaction.tex   # optional (interactive problems)
│   │   ├── scoring.tex       # optional
│   │   ├── notes.tex
│   │   └── tutorial.tex
│   ├── english/ ...
│   └── chinese/ ...
├── resources/                # Statement images/attachments (PNG, PDF, etc.)
├── files/
│   ├── source/               # Generators, checker, validator, interactor
│   ├── resource/             # Headers, testlib.h, IOI graders
│   └── aux/                  # Auxiliary files
├── solutions/                # Official & stress solutions
└── tests/                    # Manual test inputs & sample answers (01.in, 01.ans, ...)
```

---

## Monorepo Architecture

| Package | Description |
| --- | --- |
| [`@pyp/core`](packages/core) | Complete TypeScript SDK for all 80 official Polygon API endpoints, SHA-512 signer, `POLYGON_API_CATALOG`, `ProfileStore`, and local workspace pull/push engine |
| [`@pyp/i18n`](packages/i18n) | Zero-dependency i18n dictionary (423 keys across `vi`, `en`, `zh`, `ja`, `ru`) and 24-language Polygon statement registry |
| [`@pyp/server`](packages/server) | Local Express HTTP backend & Polygon API proxy (optional `--web` mode & integration tests) |
| [`@pyp/cli`](packages/cli) | Multi-language `pyp` command-line interface covering all Polygon workflows and API endpoints |
| [`@pyp/web`](packages/web) | React + Vite + TypeScript + Tailwind CSS + KaTeX Studio UI (dual Electron IPC + HTTP adapter) |
| [`@pyp/desktop`](packages/desktop) | Native Electron Desktop Application with OS menus, native file/folder dialogs, direct `@pyp/core` IPC, and Windows `.exe` `electron-builder` packaging |

---

## Development

Requirements: **Node.js >= 18** (tested on Node 22 / 24).

```bash
# Install all workspace dependencies
npm install

# Build all 6 packages in dependency order
npm run build

# Run all unit tests across every workspace
npm test

# Launch the native Desktop App locally
npm run app

# Bundle standalone CLI (bin/pyp.mjs)
npm run bundle:cli

# Build Windows NSIS Installer & Portable .exe
npm run dist:win
```

---

## Security Notes

- Polygon API secrets are stored exclusively on your local machine in `~/.pyp/config.json` (mode `0600` where supported) and are never logged in plaintext (`maskSecret` masks secrets in all UI/CLI displays).
- In the Desktop App, Electron runs with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`; all Polygon requests are signed inside the Node main process via `@pyp/core`.

---

## License

[MIT](LICENSE) © DangMinhSang
