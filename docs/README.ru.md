<div align="center">

# PYP — Push Your Problem

**Нативная настольная IDE, многоязычный CLI и полный TypeScript SDK для Codeforces Polygon API**

[English](../README.md) | [Tiếng Việt](README.vi.md) | [简体中文](README.zh.md) | [日本語](README.ja.md) | **Русский**

[![GitHub Release](https://img.shields.io/github/v/release/DangMinhSang/pyp?style=flat-square&logo=github&color=4f46e5)](https://github.com/DangMinhSang/pyp/releases)
[![npm](https://img.shields.io/npm/v/pyp-polygon?style=flat-square&logo=npm&color=cb3837)](https://www.npmjs.com/package/pyp-polygon)
[![Release CI](https://img.shields.io/github/actions/workflow/status/DangMinhSang/pyp/release.yml?style=flat-square&logo=githubactions&label=Release%20CI)](https://github.com/DangMinhSang/pyp/actions)
![Polygon API](https://img.shields.io/badge/Polygon%20API-80%2F80%20Methods-10b981?style=flat-square)
![i18n](https://img.shields.io/badge/i18n-5%20UI%20%7C%2024%2B%20Statements-0ea5e9?style=flat-square)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?style=flat-square&logo=node.js&logoColor=white)
![Desktop](https://img.shields.io/badge/Desktop-Electron-47848f?style=flat-square&logo=electron&logoColor=white)
[![License](https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square)](../LICENSE)

[Возможности](#features) • [Установка](#installation) • [Быстрый старт](#quick-start) • [Справочник CLI](#cli-reference) • [Архитектура](#architecture) • [Разработка](#development) • [Участники](#contributors)

</div>

---

**Новый процесс подготовки задач доступен в текущем исходном коде.** В выпущенном npm-пакете и `.exe` его пока нет. См. [руководство автора на английском](AUTHORING.md).

**PYP (Push Your Problem)** — это полноценный набор инструментов для работы с **Codeforces Polygon API**, включающий **нативную настольную IDE (`.exe`)**, **многоязычный CLI (`pyp`)** и **TypeScript SDK**. Инструмент создан для авторов олимпиадных задач, которым удобно разрабатывать условия локально (на русском, английском, вьетнамском, китайском, японском и других языках Polygon) и синхронизировать проекты с Polygon.

<a id="features"></a>

## ✨ Ключевые возможности

| Категория | Подробности |
| --- | --- |
| **100% покрытие Polygon API (80/80 методов)** | Реализованы все методы из [`Codeforces/polygon-misc/API.md`](https://github.com/Codeforces/polygon-misc/blob/master/API.md): задачи и контесты, права доступа, ограничения и метаданные (`runTwice`, `interactiveSecondRun`, `skipDuplicatedTestsValidation`), рабочая копия VCS, условия и бинарные ресурсы, чекер/валидатор/интерактор и их тесты, файлы (source/resource/aux + IOI grader), решения и доп. теги, скрипт генерации, группы тестов и политика баллов, сборка и скачивание пакетов (`.zip`), запуски (invocations), предупреждения, issues, стрессы, а также универсальный `callRaw()`. |
| **Точная подпись SHA-512 (`apiSig`)** | Полное соответствие спецификации `<6-char rand><sha512(rand/method?sorted_params#secret)>`: корректная работа с UTF-8 (кириллица, вьетнамский, CJK), повторяющиеся параметры (`testIndex`), сохранение пустых строк и бинарные загрузки `multipart/form-data`. |
| **Многоязычность из коробки** | Интерфейс и CLI переведены на **5 языков** (`vi`, `en`, `zh`, `ja`, `ru`) — **451 ключ** со 100% паритетом. Встроен реестр **24+ языков условий Polygon** со стартовыми шаблонами и живым предпросмотром KaTeX/Polygon-TeX (включая RTL для арабского, персидского и иврита). |
| **Нативная настольная IDE на Electron (`.exe`)** | Самостоятельное приложение для Windows без браузера: темы **Midnight Slate Dark и Light** с синхронизацией системного заголовка, нативное меню ОС, системные диалоги выбора папок/файлов и прямой IPC-доступ к `@pyp/core`. |
| **Предзагрузка и кэширование** | Предзагрузка данных отдельных задач или всех сразу, отложенный рендеринг KaTeX и кэш по языкам снижают нагрузку при вводе текста и переключении вкладок. |
| **Полный предпросмотр примеров (Ввод и Вывод)** | Предпросмотр условия в стиле Codeforces автоматически загружает и кэширует как входные данные, так и эталонные ответы примеров (`problem.testInput` / `problem.testAnswer`), а локальный проект сохраняет ответы в `tests/01.ans`. |
| **Встроенное автообновление в приложении** | Проверка **GitHub Releases** прямо из настольного приложения, потоковая загрузка с прогресс-баром и автоматическая установка обновлений как для **NSIS Setup**, так и для **Portable `.exe`**. |
| **Удобный CLI (`pyp`)** | Инициализация, скачивание/отправка локальных проектов, интеграция с CI (`--json`) и прямой вызов любых методов Polygon API. |

---

<a id="installation"></a>

## 📦 Установка

### Вариант 1 — Настольное приложение для Windows (`.exe`)

Скачайте актуальную версию (`v1.1.0`) на странице [**GitHub Releases**](https://github.com/DangMinhSang/pyp/releases):

- **Установщик NSIS:** `PYP-Push-Your-Problem-1.1.0-x64-Setup.exe`
- **Портативная версия (без установки):** `PYP-Push-Your-Problem-1.1.0-x64-Portable.exe`

### Вариант 2 — Глобальная установка CLI через npm

```bash
npm install -g pyp-polygon
```

Или напрямую из GitHub:

```bash
npm install -g github:DangMinhSang/pyp#v1.1.0
```

Проверка установки:

```bash
pyp --help
pyp api methods
```

---

<a id="quick-start"></a>

## 🚀 Быстрый старт

### Настольное приложение

1. Запустите **PYP — Push Your Problem** (или выполните `pyp ui` / `pyp app` в терминале).
2. Откройте **Настройки (Settings)** -> **Добавить профиль**, введите **API Key** и **API Secret** из [Polygon Settings -> API Keys](https://polygon.codeforces.com/settings) и нажмите **Проверить соединение**.
3. Выберите язык интерфейса (**Русский**, English, Tiếng Việt, 简体中文, 日本語) и светлую/тёмную тему.
4. Откройте **Локальный проект задачи**, выберите пустую папку и чекер. Оставьте подключение библиотек включённым, чтобы использовать `testlib.h` и стандартные чекеры без сети. Замените и проверьте шаблон A+B перед публикацией. Подтверждайте создание лишь тогда, когда действительно хотите создать задачу в Polygon.
5. В разделе **Общая информация** задачи Polygon откройте панель доступа, введите имя пользователя и выберите **READ** или **READ / WRITE**. Изменения вступают в силу сразу, без коммита; записи `OWNER` и `@group` здесь нельзя изменить.

### Командная строка (CLI)

#### 1. Настройка ключей Polygon API

```bash
pyp auth add default --key YOUR_API_KEY
pyp auth test
```

Также поддерживаются переменные окружения:

```bash
export POLYGON_API_KEY="your-api-key"
export POLYGON_API_SECRET="your-api-secret"
export POLYGON_API_URL="https://polygon.codeforces.com/api"  # необязательно
export POLYGON_PIN="1234"                                     # необязательно
```

#### 2. Инициализация и публикация многоязычной задачи

```bash
# Посмотреть список чекеров и инициализировать локальный проект
pyp init --list-checkers
pyp init ./my-problem --name my-problem --langs ru,en,vi --checker tokens

# После редактирования и проверки создать задачу в Polygon и загрузить файлы
pyp publish ./my-problem --create

# Повторить загрузку или обновить задачу по сохранённому ID
pyp publish ./my-problem
```

ID новой задачи сохраняется до загрузки файлов. При частичной ошибке загрузки сохраните ID и повторите публикацию без `--create`. Для существующих задач по-прежнему доступны `pyp pull <id> [dir]` и `pyp push <id> [dir]`.

#### 3. Переключение языка CLI

```bash
pyp config lang ru   # vi | en | zh | ja | ru
```

---

<a id="cli-reference"></a>

## ⌨️ Справочник команд CLI

Все команды поддерживают глобальные флаги `--lang <vi|en|zh|ja|ru>`, `--profile <имя>` и `--json`.

| Команда | Описание | Пример |
| --- | --- | --- |
| `pyp auth` | Управление профилями Polygon API (`add`, `list`, `use`, `remove`, `test`) | `pyp auth list` |
| `pyp config` | Просмотр и настройка языка CLI и UI по умолчанию (`lang`, `show`) | `pyp config lang ru` |
| `pyp init [dir]` | Инициализация локального многоязычного проекта задачи Polygon | `pyp init ./task-a --langs ru,en` |
| `pyp pull <id> [dir]` | Скачивание задачи из Polygon в локальную папку | `pyp pull 123456 ./task-a` |
| `pyp publish [dir]` | Публикация по сохранённому ID; `--create` разрешает создание при отсутствии ID | `pyp publish ./task-a --create` |
| `pyp push <id> [dir]` | Отправка локального проекта в Polygon (`--sections`, `--langs`, `--commit`) | `pyp push 123456 ./task-a --commit` |
| `pyp ui` / `pyp app` | Запуск настольного приложения PYP (или `--web` для локального веб-сервера) | `pyp ui --dir ./task-a` |
| `pyp problems` / `pyp contest` | Список ваших задач или просмотр задач контеста | `pyp problems list` / `pyp contest problems 54321` |
| `pyp info` | Просмотр и изменение ограничений, общего описания, разбора и тегов | `pyp info get 123456` |
| `pyp statement` | Управление многоязычными условиями и ресурсами (изображениями) | `pyp statement list 123456` |
| `pyp file` | Управление файлами категорий `source`, `resource` и `aux` | `pyp file list 123456` |
| `pyp checker` / `validator` / `interactor` | Просмотр и назначение чекера, валидатора (и его тестов), интерактора | `pyp checker get 123456` |
| `pyp solution` | Просмотр, загрузка и тегирование решений (`MA`, `OK`, `WA`, `TL` и др.) | `pyp solution list 123456` |
| `pyp test` | Управление тестами, скриптом генерации, группами тестов и баллами | `pyp test list 123456 --testset tests` |
| `pyp package` | Список, сборка (`--full --verify`) и скачивание `.zip` пакетов задачи | `pyp package build 123456 --full --verify` |
| `pyp vcs` | Обновление (`update`), коммит (`commit`) и сброс (`discard`) рабочей копии | `pyp vcs commit 123456 -m "Готово"` |
| `pyp api` | Список или прямой вызов любого из **80** официальных методов Polygon API | `pyp api call problem.cautions problemId=123456 --json` |

---

## 📁 Структура локального проекта задачи

Команды `pyp init` и `pyp pull` формируют удобную для Git структуру (поддерживаются `problem.json` и `problem.yaml`):

```text
my-problem/
├── problem.json              # Манифест задачи (ограничения, теги, чекер/валидатор, метаданные тестов)
├── script.txt                # Скрипт генерации тестов (Generator Script)
├── meta/
│   ├── description.txt       # Общее описание в Polygon
│   └── tutorial.txt          # Общий разбор в Polygon
├── statements/
│   ├── russian/
│   │   ├── statement.json    # { lang, encoding: "UTF-8", name, ... }
│   │   ├── legend.tex
│   │   ├── input.tex
│   │   ├── output.tex
│   │   ├── interaction.tex   # необязательно (интерактивные задачи)
│   │   ├── scoring.tex       # необязательно (система оценки)
│   │   ├── notes.tex
│   │   └── tutorial.tex
│   ├── english/ ...
│   └── vietnamese/ ...
├── resources/                # Изображения и вложения условия (PNG, PDF и др.)
├── files/
│   ├── source/               # Генераторы, чекер, валидатор, интерактор
│   ├── resource/             # Заголовки, testlib.h, IOI-грейдеры
│   └── aux/                  # Вспомогательные файлы
├── solutions/                # Авторские и тестовые решения
└── tests/                    # Ручные тесты и эталонные ответы примеров (01.in, 01.ans, ...)
```

---

<a id="architecture"></a>

## 🏗️ Архитектура монорепозитория

```mermaid
flowchart TB
  subgraph Desktop["@pyp/desktop (Приложение Electron)"]
    Main["Главный процесс + Нативное меню и диалоги"]
    Updater["Встроенное автообновление (NSIS & Portable)"]
    IPC["Единый IPC-мост предзагрузки (concurrency=8)"]
  end

  subgraph UI["@pyp/web (React + Tailwind + KaTeX)"]
    AppCtx["AppContext кэш предзагрузки + LRU"]
    Views["Интерфейс студии и живой предпросмотр LaTeX"]
  end

  CLI["@pyp/cli (pyp CLI)"]
  Server["@pyp/server (Express-прокси --web)"]
  Core["@pyp/core (80/80 API + SHA-512 + Workspace)"]
  I18n["@pyp/i18n (5 языков UI / 451 ключ + 24+ языков условий)"]
  Polygon(("Codeforces Polygon API"))
  Disk[("Локальный проект и ~/.pyp/config.json")]

  UI <--> IPC
  Main --> IPC
  Main --> Updater
  IPC --> Core
  CLI --> Core
  CLI --> Desktop
  Server --> Core
  UI -.->|опц. --web| Server
  UI --> I18n
  CLI --> I18n
  Desktop --> I18n
  Core --> Polygon
  Core --> Disk
```

| Пакет | Описание |
| --- | --- |
| [`@pyp/core`](../packages/core) | Полный TypeScript SDK для всех **80** официальных методов Polygon API, генератор SHA-512 подписей, `POLYGON_API_CATALOG`, `ProfileStore` и движок локальной синхронизации |
| [`@pyp/i18n`](../packages/i18n) | Словарь интернационализации без внешних зависимостей (**451 ключ** со 100% паритетом в `vi`, `en`, `zh`, `ja`, `ru`) и реестр **24+ языков условий Polygon** |
| [`@pyp/server`](../packages/server) | Локальный HTTP-сервер Express и прокси Polygon API (для опционального режима `--web` и интеграционных тестов) |
| [`@pyp/cli`](../packages/cli) | Многоязычный CLI `pyp`, покрывающий все рабочие процессы и 80 методов Polygon API |
| [`@pyp/web`](../packages/web) | Интерфейс студии на React + Vite + TypeScript + Tailwind CSS + KaTeX (двойной адаптер Electron IPC + HTTP) |
| [`@pyp/desktop`](../packages/desktop) | Нативное приложение Electron с системным меню, диалогами ОС, автообновлением внутри приложения и сборкой `.exe` для Windows |

---

<a id="development"></a>

## 🛠️ Разработка

Требования: **Node.js >= 18** (протестировано на Node 22 / 24).

```bash
# Установка всех зависимостей воркспейсов
npm install

# Сборка всех 6 пакетов в порядке зависимостей
npm run build

# Запуск тестов во всех пакетах
npm test

# Локальный запуск настольного приложения Electron
npm run app

# Сборка автономного CLI-бандла (bin/pyp.mjs)
npm run bundle:cli

# Сборка Windows NSIS Setup и Portable .exe
npm run dist:win
```

---

## 🔒 Безопасность и конфиденциальность

- **Секретные ключи Polygon API** хранятся исключительно локально в `~/.pyp/config.json` (с правами `0600` там, где поддерживается ОС), никогда не передаются сторонним серверам и всегда маскируются (`maskSecret`) в интерфейсе и CLI.
- В настольном приложении Electron работают строгие настройки изоляции (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`), а все запросы к Polygon подписываются SHA-512 в главном процессе Node через `@pyp/core`.

---

## 🤝 Участие в развитии

Будем рады сообщениям об ошибках, предложениям новых функций, улучшению переводов и Pull Request'ам!

1. Сделайте Fork репозитория и создайте ветку от `main`.
2. Выполните `npm install` и убедитесь, что `npm run build && npm test` проходят без ошибок.
3. Откройте Pull Request с понятным описанием изменений.

---

<a id="contributors"></a>

## 👥 Участники

<div align="center">
  <table>
    <tr>
      <td align="center">
        <a href="https://github.com/DangMinhSang">
          <img src="https://github.com/DangMinhSang.png?size=100" width="90" alt="DangMinhSang" /><br />
          <b>DangMinhSang</b>
        </a><br />
        <sub>Создатель и ведущий мейнтейнер</sub>
      </td>
    </tr>
  </table>
</div>

Полный список участников доступен на странице [GitHub Contributors](https://github.com/DangMinhSang/pyp/graphs/contributors).

---

## 📄 Лицензия

[MIT](../LICENSE) © DangMinhSang
