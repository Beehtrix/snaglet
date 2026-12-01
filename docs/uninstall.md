# Uninstall

Quit Snaglet and drag it from Applications to the Trash. Your data stays on your Mac.

To permanently delete your local Snaglet data too, run this in Terminal:

```bash
rm -rf ~/.snaglet ~/.local/bin/snaglet \
  ~/Library/Application\ Support/com.snaglet.app \
  ~/Library/Caches/com.snaglet.app \
  ~/Library/WebKit/com.snaglet.app \
  ~/Library/Preferences/com.snaglet.app.plist
```

If you moved your workspace, also delete its folder (listed in `~/.snaglet.json`) and then `~/.snaglet.json`.
