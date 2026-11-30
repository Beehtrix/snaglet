# Uninstall

Snaglet is one app and one folder. Removing the app takes a drag to the Trash, and your data stays
until you choose to delete it.

## Remove the app

1. Quit Snaglet.
2. Drag **Snaglet** from **Applications** to the Trash.

Your workspace stays in the Snaglet home, `~/.snaglet`. Install Snaglet again and it opens where
you left off.

## Remove your data too

This deletes every thread, doc, table, snapshot and saved credential. It cannot be undone, so copy
out anything you want to keep first: [Backups](./backups.md) covers snapshots and exports.

With Snaglet quit, run this in Terminal:

```bash
rm -rf ~/.snaglet ~/.local/bin/snaglet \
  ~/Library/Application\ Support/com.snaglet.app \
  ~/Library/Caches/com.snaglet.app \
  ~/Library/WebKit/com.snaglet.app \
  ~/Library/Preferences/com.snaglet.app.plist
```

| Path                                            | What it is                                             |
| ----------------------------------------------- | ------------------------------------------------------ |
| `~/.snaglet`                                    | The Snaglet home: database, snapshots, logs and models |
| `~/.local/bin/snaglet`                          | The `snaglet` terminal command, a launcher for the app |
| `~/Library/Application Support/com.snaglet.app` | Remembers that you removed the terminal command        |
| `~/Library/Caches/com.snaglet.app`              | The app window's cache                                 |
| `~/Library/WebKit/com.snaglet.app`              | The app window's browser storage                       |
| `~/Library/Preferences/com.snaglet.app.plist`   | Window settings macOS keeps for the app                |

Linked project folders are your own files. Snaglet never deletes them.

### If you moved the Snaglet home

`~/.snaglet.json` exists only when the Snaglet home is somewhere other than `~/.snaglet`. Delete
the folder its `homePath` names, then delete `~/.snaglet.json`.

## Start over without uninstalling

**Settings → Backups → Reset to clean slate…** wipes workspace content and keeps the app. See
[Clean slate](./backups.md#clean-slate).

## Remove only the terminal command

**Settings → Command line → Remove CLI** removes the `snaglet` command and stops Snaglet from
installing it again.

## Remove a source checkout's data

Stop `pnpm dev`, then delete `~/.snaglet-dev` and the checkout's `.env` together. The `.env` holds
the key that reads the saved credentials in that folder.

## How it's built

- The Snaglet home and `~/.snaglet.json`: `apps/server/src/services/snagletHome.ts`, described in
  [The Snaglet home](./architecture.md#the-snaglet-home).
- The terminal command and its opt-out marker: `apps/desktop/src-tauri/src/cli_install.rs`.
