# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and version
numbers follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Each agent in a thread shows as an avatar above the composer, ringed by how much of its context
  window is in use (a warning color from 80%). Clicking one opens that agent's settings, memories
  and summaries for the thread, and **Remove from thread**; a **+** chip beside them adds an agent.
- An agent's **Summaries** in a thread are a timeline, newest first, with a short preview of each
  and **Open full summary** to read one whole.
- Preview project files and other files on this computer directly from chat links. Zoom and pan images and videos, use audio and video playback controls, read PDFs, and preview Markdown. Project Markdown supports links and images within the project folder; files opened elsewhere display Markdown without loading other files. Local files open in the desktop app without an extra folder prompt. Previewing a file does not add it to search or let agents read it, and choosing a file in the message composer does not include neighboring files.
- Project embedding activity shows the project name and folder path, with a link that opens
  the project and its settings sidebar.
- Cancel buttons in the Embeddings maintenance view and the status bar popovers stop a running
  workspace or project-folder embedding backfill.

### Changed

- The **To:** agent chips above the composer in a thread with several agents show only in voice
  mode and address only what voice mode hears. A typed message is sent as written: mention an
  agent with `@`, or **Who replies** decides.
- An agent's popover above the composer opens on its context use (click it for the token
  breakdown) with **Compact**, then **Provider** and **Model** dropdowns that save as soon as a
  model is picked, then one line for the summary model. **More settings** opens a second page
  with **Back**: thread instructions, tool permissions (**All tools**, **Only these**, **All
  except**), budget and skills, each of the first three tagged **default** or **overridden**.
  **Remove from thread** is at the foot of the popover. A compacting agent's avatar shows a
  moving ring and a "compacting" bubble.
- A thread's project, its working folder and **Clear** are on the right of the thread's top bar. Thread settings no longer has a Folder tab, a project picker in General, or a Clear control in Maintenance.
- Thread settings is one page with no tabs: **Text size** (a row of **A** buttons with a sample
  line), **Who replies** (only in a thread with more than one agent), **Thread instructions**,
  **Limits** and **History** (**Trim…** and **Compact all**, formerly **Compress all contexts**).
  The per-thread run-ended notification setting is no longer shown.
- Thread settings no longer has an **Agents** tab, and a home thread no longer has a **Settings**
  button: per-agent settings are on the agent's avatar above the composer.
- Simplified the seeded **Onboarding** folder to six flat guides (`Welcome to Snaglet`, `Features`, `Using AI & Privacy`, `Where Your Data Lives`, `Keyboard Shortcuts`, and `Contributing`), consolidating the 20 feature docs into a single `Features` doc and streamlining Patty's setup into a short conversational intro.
- The server keeps the local embedding model and OpenAI tokenizers out of memory until needed and
  unloads them when idle, skips automatic embedding backfill at startup, and streams model
  checksum checks instead of buffering the whole file.
- Inline images in chat and Markdown load resized thumbnails while full-resolution previews open in
  the image modal and viewer. Editor image cards use the same thumbnails, preserve animation,
  and share bounded image reads and conversions across concurrent requests.
- Long threads keep a bounded window of recent messages in memory, load tool run details only when
  an activity row is expanded, and batch streaming text updates; the status bar and approval popups
  poll only while work or pending prompts are active.
- Workspace links and saved panes recognize only supported kinds; documents use `doc:` for scheme links; project links are unchanged. Upgrades refuse incompatible node or activity rows without changing stored data.
- The Google model provider is now named **Gemini** in Providers, the model picker and first-run
  setup, so it is not mistaken for the Google Workspace integration. Agents and saved keys on it
  keep working.

### Fixed

- In a thread where **Who replies** is **Everyone**, agents that have already answered no longer
  trade `[PASS]` messages with each other: an agent woken again by another agent's reply can pass
  silently, and the conversation ends once everyone has.
- Facts about you that an agent picks up at compaction are saved, recalled and searchable in
  threads created in the app. They were dropped unless the thread listed you as a participant.
- A stale desktop lock file whose PID belongs to an unrelated process no longer blocks launch.
- Failed voice downloads keep their error message and Retry button visible.
- File preview errors explain unavailable, inaccessible and oversized files, and failed clipboard copies show a message.
- Completed runs on every provider retain their private context note and original tool exchanges
  across messages and reloads, preserving prompt-cache reuse at the start of the next run.
- Streaming voice replies keep their message ID association when persistence finishes before
  the first audio frame, so playback and interruption tracking resolve the saved message.
- Re-reading a file in a later message preserves earlier runs during duplicate-read cleanup,
  improving prompt cache reuse.
- Codex sign-in and OpenAI API keys preserve native reasoning between tool calls and across
  reloads. OpenAI API keys use Responses, supporting reasoning models with tools. Private run
  snapshots preserve context and tool IDs for cache reuse; compaction drops incompatible state.
- Canceling a project-folder backfill stops the job promptly, skips remaining chunks and files,
  and keeps completed file embeddings.
- Project-folder embedding backfills activate the status bar indicator through scanning and embedding,
  and clear it when they finish, are canceled or fail.
- Workspace embedding backfills appear across open tabs and can be canceled from the Workers
  controls. Cancel errors stay visible while the job runs.
- Paging long threads preserves scroll position and restores activity details for messages brought
  back into view. Trim jumps keep their direction, and completed or interrupted runs retain their
  final activity steps.
- Agents on Google Gemini models failed on every run with "Invalid JSON payload received.
  Unknown name "additionalProperties"". Snaglet now sends Gemini tool definitions in the format
  Gemini accepts.
- Threads now compact at the right time. Snaglet uses the token counts the provider reports with
  each reply to decide when to compact, where it used to rely on its own estimate, which ran low.
  The context usage shown for a thread uses the same corrected count.
- A long thread no longer gets stuck when the model rejects a message as too long. Snaglet now
  compacts the thread's history and sends the message again, once. If it still does not fit, the
  error says the thread is too large and what you can do.
- A Backups pane left open now comes back as Backups when the app reloads. It used to reopen as
  Embeddings.

## [1.0.1] - 2026-12-01

A security fix for shell command rules, table links, a simpler first run and smaller agent
requests.

### Security

- A shell deny rule applies to every command in a line. A rule such as `shell(rm -r:*)` was
  checked only against the start of the line, so a chained command, `sudo`, a full path, another
  flag order or an `sh -c` script got past it.

### Added

- Right-click a web link in a doc and pick **Open link** to open it in your browser.
- A table's id, `table-*`, becomes a link wherever a doc or thread id does: typed, pasted or
  written as a link. Links in the `(table:table-*)` form keep working.
- An [Uninstall](docs/uninstall.md) page, and a flow chart in [Tools](docs/tools.md) of how a shell
  command is allowed or denied.

### Changed

- First-run setup with Patty is a conversation with five optional questions, not a long
  worksheet. This applies to new workspaces; docs you have edited are left alone.
- Each agent request sends 12 tool definitions instead of 27, which makes requests smaller.
  The other 15 built-in tools, such as `thread`, `subagent` and `calendar`, are named in the
  system prompt and called through `action`; they show as **On demand** under **Tools**.
- Voice mode is marked as early beta.

### Fixed

- Renaming or creating two tables with the same name at the same moment gives the second one
  a "name already exists" message, not a database error.

### Upgrading

- This release updates the database. Snaglet backs it up first, and a database opened by 1.0.1
  cannot be opened by 1.0.0.

## [1.0.0] - 2026-11-18

First release of Snaglet: a desktop app where you and a team of AI agents share one workspace,
kept in a PostgreSQL database that Snaglet runs on your machine. macOS 14 or later on Apple Silicon
only; Windows and Linux support are still in progress.

- Threads with one or more agents: routing and @mentions, direct messages between agents,
  helper subagents, and approval before risky tool calls.
- Markdown docs with saved versions, and your own tables with grid and board views, relations
  and repeating dates.
- A calendar with events, table dates and reminders; automations that wake an agent on a
  schedule; hooks that run TypeScript scripts on workspace events.
- Keyword and semantic search with a local embedding model, including linked project folders.
- Model providers picked per agent, hosted or local (Ollama, LM Studio), with credentials
  encrypted at rest.
- Snaglet as an MCP server for Claude Code, Cursor and other MCP clients.
- A managed PostgreSQL 17 database with pgvector, snapshots and restore.
