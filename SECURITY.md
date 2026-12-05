# What Spinbloom does on your computer

Spinbloom is a music player for the Omarchy shell. This page lists everything it runs, stores, changes and connects to, so you can decide whether to install it.

## What it runs

- **A hidden Chromium window** (your installed Chromium-based browser), opened in its own separate profile, showing music.youtube.com. It is the music engine and is parked on a hidden Hyprland workspace. It never shares your normal browser profile, history or passwords.
  - It is controlled through `--remote-debugging-pipe`: a private pipe between two processes, not a network port. Nothing on your network or on other user accounts can reach it.
  - Extensions, sync and Chromium's background services are turned off in that profile.
- **A small Python helper** (`bin/spinbloom-engine`), started as a user service (`systemd-run --user`, unit `spinbloom-engine`). It talks to the shell through a Unix socket that only your user can open (folder `0700`, socket `0600`).
- **Standard desktop tools**, always called with fixed program paths and separate arguments, never through a shell with outside text in it:
  - `hyprctl` (window rules, keyboard shortcuts),
  - `notify-send` (song notifications),
  - `pactl` and `pw-metadata` (the "Play music on" device picker),
  - `wl-copy` ("Copy song link").

No `sudo` or `pkexec` is required: Spinbloom never asks for admin rights, and never downloads or runs code from the internet.

## What it connects to

Only these, all over HTTPS:

- `music.youtube.com`, `www.youtube.com` and `accounts.google.com`: YouTube Music itself and its sign-in.
- Google's and YouTube's image servers (`i.ytimg.com`, `lh3.googleusercontent.com`, `yt3.googleusercontent.com`, `yt3.ggpht.com`, `lh3.ggpht.com`): album covers, for the player, lists and notifications. Only the engine downloads them: an address must be https on one of these hosts (no other port, no user name), a redirect may only go to another of them, a download is capped at 2 MB, and only real JPEG, PNG, WebP or GIF files are kept. The player shows covers from that local copy and never loads a web address itself; an address from the catalog that is not https on these hosts (a local `file:` address, for example) is refused and never shown.
- `github.com`: only if you click a link on the About page.

Spinbloom has no analytics, tracking or telemetry.

## What it stores

| Folder | What | Removed by |
|---|---|---|
| `~/.local/share/spinbloom` | The hidden browser profile (your YouTube Music sign-in) | Settings → Advanced → Erase, or uninstalling |
| `~/.cache/spinbloom` | Album covers: up to 200 for notifications, and up to 600 in `covers/` for the player and lists | Settings → Advanced → Clear cache or Erase, or uninstalling |
| `~/.local/state/spinbloom` | Small markers (for example whether you turned on desktop blur). Never read, written or deleted through a symlink | Uninstalling |
| `/run/user/<you>/spinbloom` | The socket, and the song to resume after a restart | Your next log-out |

Your settings live in your own `~/.config/omarchy/shell.json`, in Spinbloom's bar entry.

**After you uninstall:** if the plugin folder is gone and no player has connected for two minutes, the helper closes the hidden browser and deletes the four folders above (only folders whose name ends in `spinbloom`). Before deleting, it checks every path.

## What it changes in your desktop

Everything below is set while Hyprland runs and is never written into your Hyprland config files. A Hyprland reload or restart undoes it, and Spinbloom sets it again next time it starts.

- **Window and layer rules:** they keep the hidden browser off your screen and blur the glass behind Spinbloom's own panels.
- **Keyboard shortcuts** are **off by default** (Settings → Keys, `useShortcuts`): Super+Alt+M (player), Super+Alt+P (play/pause), Super+Alt+N (next), Super+Alt+B (previous) and Super+Alt+L (like).
  - A key another app already uses is never taken; Spinbloom uses its next choice instead.
  - Spinbloom only ever touches its own shortcuts, through the handles Hyprland gave back when it added them. It switches them off when the plugin is removed or disabled, or when you turn them off, and back on when it starts again. Each message to Hyprland carries the Spinbloom instance and a number, so a late "on" can never undo a later "off", and a handle is used only while it still describes itself as Spinbloom's.
  - It never removes a key combination: Hyprland can only remove a whole combination, which could take someone else's shortcut with it. A switched-off Spinbloom shortcut does nothing and disappears from Hyprland's list at the next login or config reload.
- **"Use desktop blur"** (Settings → Appearance, `useDesktopBlur`) is **off by default**. It only matters when Hyprland's blur is off (Omarchy's default); the player then shows solid glass, with a tip offering to turn it on. When you turn it on, Spinbloom first saves the current value of each blur option it changes, then switches blur on for panels only (a rule makes every app window opt out, so windows look as before). Turn it off, or remove or disable Spinbloom, and it switches its own rules off and puts each saved value back, except an option you changed since, which stays as you set it. If your own Hyprland config already uses blur, Spinbloom leaves it alone.

Spinbloom never touches another plugin's files. If **Solfa**, the player Spinbloom is based on, is installed too, both run side by side and Spinbloom leaves Solfa's folders alone.

## Text from the internet

Song titles, artists, playlist names and lyrics come from YouTube, and anyone can upload them. Spinbloom always shows them as plain text, and escapes them in notifications, so a title can't change how anything looks or behaves. When a song or playlist value is sent to the YouTube Music page, it is encoded as data (JSON), never as code.

## Reporting a problem

If you find a security problem, please open an issue on the project's GitHub page. For anything sensitive, ask there for a private contact first.
