# Changelog

## 2.0.5

Two more hardening fixes from the marketplace review, and a cleaner preview image.

- **Covers from the catalog can never be local files.** The player's cover gate now accepts only https addresses on YouTube Music's image hosts: a `file:`, `qrc:`, `data:` or any other address from the catalog is refused, never shown. Catalog addresses are also checked where they are first read (`engine/parse.js`). Spinbloom's own pictures take a separate path that only code can choose.
- **The blur marker is never deleted through a symlinked folder.** Removing it now checks the state folder the same way writing and reading it already did.
- The marketplace preview image no longer shows a thin blue line around the player's corners.

## 2.0.4

Security hardening, from the marketplace review.

- **Global shortcuts and desktop blur are now opt-in, under new setting names** (`useShortcuts`, `useDesktopBlur`). The old `globalKeys` and `desktopBlur` values may still say "on" from 2.0.0's defaults, which is not a real choice, so they are ignored. If you used the shortcuts, turn them back on in Settings → Keys.
- **Shortcut messages arrive in order.** Each message to Hyprland carries the Spinbloom instance and a number, and Hyprland drops one older than the last it ran. Turning shortcuts off while they are being set up can no longer switch them back on, and a late message from a Spinbloom that was removed is ignored.
- **Shortcuts are double-checked before use.** Spinbloom acts on a shortcut handle only if it still describes itself as Spinbloom's. Every value placed in the Lua sent to Hyprland is checked against a strict pattern, and `OMARCHY_PATH` is used only if it is a plain absolute path.
- **Starting with shortcuts off switches off any Spinbloom shortcut left on**, for example by a shell that crashed before cleaning up.
- **Blur clean-up keeps your newer changes.** Turning desktop blur off puts back only the options that still hold Spinbloom's values. An option you changed in the meantime stays as you set it.
- **The blur marker file is never followed through a symlink.** It is written to a new file and renamed into place, read only if it is a regular file, and only its first 160 bytes.
- **Covers go through the engine's checked downloader.** The player and lists no longer load cover addresses from the catalog themselves. The engine allows only YouTube Music's image hosts over https, refuses other ports and user names, allows redirects only to those hosts, reads at most 2 MB, keeps only real JPEG, PNG, WebP or GIF files, and stores them privately in `~/.cache/spinbloom/covers` (up to 600). Settings → Advanced → Clear cache now removes them too.
- **Erase engine data also removes the saved covers.** They show what you played and browsed, so they go with the profile. Only cover files are removed.

## 2.0.3

Shortcut cleanup, from the marketplace review.

- Spinbloom now only ever switches its own shortcuts on or off, through the handles Hyprland gave it. It never removes a key combination, so another app's shortcut on the same keys is never affected, even one added a split second earlier.
- Cleanup is a single command handed straight to Hyprland, with nothing from the plugin's folder involved, so it still runs if the folder is already gone when Spinbloom is removed. The `bin/spinbloom-keys` helper is gone.
- Starting again switches the same shortcuts back on instead of adding new ones, so nothing piles up across shell restarts.

## 2.0.2

Changes asked for in the marketplace review: Spinbloom now undoes only what it did itself.

- **Desktop blur is opt-in.** "Use desktop blur" (Settings → Appearance) is off by default for new installs. When you turn it on, Spinbloom saves each blur option it changes, and turning it off, or removing or disabling Spinbloom, puts them all back and switches its own rules off.
- **Shortcuts:** Spinbloom keeps track of the shortcuts it added and takes away only those, using Hyprland's live list at that moment. Hyprland can only remove a whole key combination, so if something else shares one, Spinbloom leaves it and just switches its own shortcut off.

## 2.0.1

Ready for Omarchy 4.5 and 4.6.

- Theme colours are now looked up as `Commons.Color`, the way Qt 6.12 needs, so they can't be mixed up with Qt's own `Color`.
- New installs place Spinbloom just right of the clock (`centerEnd`), the spot Omarchy 4.5/4.6 means by "center". If Spinbloom is already on your bar, it stays where you put it.

## 2.0.0 — Spinbloom

The first release of Spinbloom: Solfa's YouTube Music engine with a new player on top.

**Before you install**

- Needs **Omarchy 4.5 or newer**. Spinbloom is built and tested on Omarchy 4.5; earlier versions haven't been tried.
- Spinbloom is a separate plugin (id `spinbloom`), not an update to Solfa. It keeps its own sign-in, settings and data, and never touches Solfa's. If you use Solfa, you sign in once more in Spinbloom, and Solfa stays as it is.

**The player**

- A frosted-glass player opens from the bar: a large cover with a wheel of CDs beneath it (Dial), or covers side by side (Flow).
- Pick a disc and it lifts off the wheel and slides into the player, then the album's colours bloom out across the glass. Next, Previous and a song ending by itself fly the new disc in too.
- When a new playlist or radio starts, the songs you played before it sit on the left of the wheel, so you can scroll back through your history.
- Three sizes: Full, Compact and Small, each with or without the CD wheel. Click the corner button to step through them.
- A ••• menu with Radio, Save to playlist, Sleep timer, Go to album, Go to artist, Not for me, Copy song link and Settings.
- Save any song to one of your playlists, or start a new playlist from it.
- Sleep timer: 15 or 30 minutes, an hour, or the end of this song. The music fades out, then pauses.
- Like a song and the heart fills with a swirl; unlike it and the swirl winds back.
- Play music on: send just the music to another output (headphones, speakers, your TV) while the rest of your computer's sound stays put.
- Album colours can be turned off for a calm glass in your theme's own colour, light or dark.
- Calm motion swaps the flying discs, spins and swirls for simple fades.
- A welcome screen to sign in, then "Pick something to play" with search and your own mixes.

**The library panel**

- Home, Library, Queue, Lyrics and History tabs, with artwork shelves, album and artist pages, and a grid or list view for your library.
- Hearts on every song row, kept in step with your Liked music.
- The playing song turns as a small CD in the Queue and History lists.

**In the bar**

- A round cover that swirls in when the song changes, with a glass card of the song when you hover it.

**Everywhere**

- Frosted glass on every desktop: the player sets up its own blur, or uses solid glass when Hyprland blur is off (Settings → Appearance → Use desktop blur).
- Keys: Super+Alt+M opens the player, Super+Alt+P plays or pauses, plus Next, Previous and Like. A key another app already uses is never taken; Spinbloom uses its next choice instead (see the README).
- The Inter font is bundled, so the player looks the same on every system.
- Security review: artwork is only downloaded over HTTPS from YouTube's image servers (2 MB at most), all text from YouTube is shown as plain text, and the engine's private socket is readable only by you. [SECURITY.md](SECURITY.md) lists everything Spinbloom runs, stores, changes and connects to.

**Brought over from newer Solfa**

- Signing in waits for YouTube's own sign-in cookie, so it no longer comes back signed out; a second sign-in or a switch of account is seen.
- Sign in clicked while the engine is still starting says so instead of doing nothing.
- Long queues (playlists, shuffles, radio) load their next page as you reach the end of the list, and no longer stop short after the engine refreshes its page.
- The unfiltered search follows YouTube Music's own ranking and shows videos, episodes and podcasts too.

Spinbloom is based on [Solfa](https://github.com/SirAllap/omarchy-solfa) by SirAllap (MIT). The entries below are Solfa's own history.

## 1.1.0

- New History tab (key `5`): what the account played lately, newest first, under Today / Yesterday / ... Signed out it says to sign in; Premium is not needed.
- Adverts are skipped by themselves: Solfa presses the Skip button every second until the advert is gone.
- New setting (off by default): with Brave as the engine's browser, let its ad blocker fetch its filter lists so it blocks adverts.
- Fixed: Settings > Browser for the engine offered Chrome, Brave and Vivaldi even when they were not installed; picking one left Solfa off with "no Chromium-family browser found". It now offers only the browsers it finds, and a missing one is named.
- Fixed: moving another widget in the bar (or anything else that makes the shell build Solfa's service again) stopped the song and brought it back 3 seconds later when the browser or the Brave ad-blocker setting was not the default. The new service judged the running engine against its own default settings, before the shell had handed over the real ones, and restarted it. It now waits for the settings, and a change of them restarts the engine once.
- Fixed: after the shell reloaded (a bar layout change), the engine could start in Chromium instead of the browser chosen in Settings, and the sign-in was lost (Chromium cannot read another browser's cookies). The shell no longer starts the engine on settings it has not received yet.
- Fixed: the engine now keeps to the browser its profile was built with. A start that is not told the browser takes it from the launch key, then from a `.solfa-browser` mark in the profile. Auto still picks the first installed browser. A start with no settings at all on an existing profile is not opened by a guess: Solfa says "waiting for the browser setting".

## 1.0.2

- Fixed: on a free (non-Premium) account every song stopped at 0:49 and Play did nothing.
- Fixed: Sign out could fail with "YouTube Music is not ready yet" while a song played.
- A fresh install starts off: nothing loads until you turn Solfa on.
- Adverts are clearly marked: a "This is an ad" badge with the time left, and a Skip ad button.
- Google's cookie question (asked in the EU) can be answered from the panel, with the reason it is asked.
- While signing in, Solfa's icon breathes in the bar and in the panel.

## 1.0.1

- Fixed: after the bridge restarted (a plugin update or a settings change), the panel could stay on "Starting Solfa" and never load. The shell now reconnects to the bridge whenever it comes back.
- After an update, if the shell still runs the old Solfa code, the panel now says to restart the shell (`omarchy-restart-shell`) instead of staying on "Starting Solfa".

## 1.0.0

- First release.
