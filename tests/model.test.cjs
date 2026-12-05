// Tests for lib/Model.js (the QML's logic), loaded as QML would load it.
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")

const src = fs.readFileSync(path.join(__dirname, "..", "lib", "Model.js"), "utf8").replace(/^\.pragma library\s*$/m, "")
const M = {}
vm.createContext(M)
vm.runInContext(src, M)
// Objects made in the vm realm: compare them as JSON.
const deep = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b))

test("position runs on while playing and stops at the end", () => {
  const p = { videoId: "AAAAAAAAAAA", position: 10, at: 1000, playing: true, duration: 30 }
  assert.equal(M.positionAt(p, 6000), 15)
  assert.equal(M.positionAt(p, 100000), 30)
  assert.equal(M.positionAt(Object.assign({}, p, { playing: false }), 6000), 10)
  assert.equal(M.positionAt(Object.assign({}, p, { buffering: true }), 6000), 10)
  assert.equal(M.positionAt(Object.assign({}, p, { ad: true }), 6000), 10)
  assert.equal(M.positionAt({}, 6000), 0)
})

test("times", () => {
  assert.equal(M.fmtTime(0), "0:00")
  assert.equal(M.fmtTime(65.9), "1:05")
  assert.equal(M.fmtTime(3723), "1:02:03")
  assert.equal(M.fmtTime(-3), "0:00")
})

test("artists and row subtitles", () => {
  assert.equal(M.artistsText([{ name: "Mira" }, { name: "Tor" }, null]), "Mira, Tor")
  assert.equal(M.rowSubtitle({ videoId: "x", artists: [], album: { name: "Harbour" } }), "Harbour")
  assert.equal(M.rowSubtitle({ browseId: "MPRE", subtitle: "Album · Mira · 2019" }), "Album · Mira · 2019")
})

test("repeat and like cycle", () => {
  assert.equal(M.nextRepeat("NONE"), "ALL")
  assert.equal(M.nextRepeat("ALL"), "ONE")
  assert.equal(M.nextRepeat("ONE"), "NONE")
  assert.equal(M.nextLike("LIKE"), "INDIFFERENT")
  assert.equal(M.nextLike("DISLIKE"), "LIKE")
  assert.equal(M.volumeAfter(98, 1), 100)
  assert.equal(M.volumeAfter(3, -1), 0)
  assert.equal(M.volumeAfter(50, -2), 40)
})

test("search rows: groups with headers, capped, and a filter shows one group whole", () => {
  const song = (i) => ({ kind: "song", videoId: "S" + i })
  const r = { top: { kind: "artist", browseId: "UC1" }, songs: [1, 2, 3, 4, 5, 6, 7, 8].map(song), albums: [{ browseId: "MPRE1" }], artists: [], playlists: [], videos: [] }
  const rows = M.searchRows(r, "")
  deep(rows.filter((x) => x.header).map((x) => x.header), ["Top result", "Songs", "Albums"])
  assert.equal(rows.filter((x) => x.item && x.item.videoId).length, 6)
  assert.equal(rows.find((x) => x.header === "Songs").more, "songs")
  const only = M.searchRows(r, "songs")
  assert.equal(only.length, 8)
  assert.ok(only.every((x) => x.item))
})

test("search rows with no filter follow the reply's order and drop nothing", () => {
  const P = require("../engine/parse.js")
  const fixture = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "innertube", n + ".json"), "utf8"))
  const r = P.search(fixture("search-mixed"))
  const rows = M.searchRows(r, "")
  deep(rows.filter((x) => x.header).map((x) => x.header), ["Top result", "More results"])
  const items = rows.filter((x) => x.item)
  assert.equal(items.length, 1 + r.all.length)
  assert.equal(items[0].item, r.top)
  // Songs and videos side by side, in the reply's order; episodes and
  // podcasts are there too.
  deep(items.slice(1).map((x) => x.item.kind), r.all.map((x) => x.kind))
  deep(items.slice(1).map((x) => x.label), ["Video", "Video", "Video", "Song", "Video", "Song", "Video", "", "Episode", ""])
  assert.equal(M.labelled("Video", "Some Artist"), "Video · Some Artist")
  assert.equal(M.labelled("Episode", ""), "Episode")
  assert.equal(M.labelled("", "Album"), "Album")
  // A filter still shows its own group whole.
  const only = M.searchRows(r, "videos")
  assert.ok(only.every((x) => x.item && x.item.kind === "video"))
  assert.equal(only.length, r.videos.length)
})

test("queue rows: queued, then autoplay under its own header", () => {
  const rows = M.queueRows({ items: [{ videoId: "A" }, { videoId: "B" }], automix: [{ videoId: "C" }], index: 1 })
  assert.equal(rows.length, 4)
  assert.equal(rows[1].current, true)
  assert.equal(rows[2].header, "Autoplay")
  assert.equal(rows[3].automix, true)
  assert.equal(rows[3].queueIndex, 0)
})

test("the cursor skips headers and stays inside the list", () => {
  const rows = [{ header: "A" }, { item: 1 }, { item: 2 }, { header: "B" }, { item: 3 }]
  assert.equal(M.firstRow(rows), 1)
  assert.equal(M.moveCursor(rows, 1, 1), 2)
  assert.equal(M.moveCursor(rows, 2, 1), 4)
  assert.equal(M.moveCursor(rows, 4, 1), 4)
  assert.equal(M.moveCursor(rows, 4, -1), 2)
  assert.equal(M.moveCursor(rows, 1, -1), 1)
  assert.equal(M.moveCursor(rows, -1, 1), 1)
  assert.equal(M.moveCursor([], 0, 1), -1)
})

test("the lyric line being sung", () => {
  const lines = [{ t: 0 }, { t: 1000 }, { t: 5000 }]
  assert.equal(M.lyricIndex(lines, -5), -1)
  assert.equal(M.lyricIndex(lines, 0), 0)
  assert.equal(M.lyricIndex(lines, 4999), 1)
  assert.equal(M.lyricIndex(lines, 99999), 2)
  assert.equal(M.lyricIndex([], 10), -1)
})

test("expired requests", () => {
  deep(M.expired({ 1: { deadline: 5 }, 2: { deadline: 50 } }, 10), [1])
})

test("global keys: first free choice per command, ours do not count as taken", () => {
  const binds = JSON.stringify([
    { modmask: 64, key: "m", description: "Omarchy minimize" },
    { modmask: 72, key: "P", description: "Solfa: play or pause" },
    { modmask: 72, key: "B", description: "Someone else's" },
    { modmask: 72, key: "N", description: "Spinbloom: next song" },
    { modmask: 72, key: "M", description: "Spinbloom: play or pause" }
  ])
  const got = Object.fromEntries(M.freeKeys(binds).map((k) => [k.command, k.keys]))
  assert.equal(got.toggle, "SUPER + ALT + M", "our own key is ours to take back")
  assert.equal(got.playPause, "SUPER + SHIFT + P", "taken first choice falls back")
  assert.equal(got.next, "SUPER + ALT + N")
  assert.equal(got.previous, "SUPER + ALT + V")
  assert.ok(!Object.values(got).includes("SUPER + M"), "Super+M is never taken")
  assert.equal(M.freeKeys("not json").length, 0)
})

const ID = "abc123", offs = () => [M.keysOffLuaFor(ID, 2, "user"), M.keysOffLuaFor(ID, 3, "teardown"), M.keysOffLuaFor(ID, 4, "start")]

test("shortcut Lua only ever switches Spinbloom's own handles, never removes", () => {
  const on = M.keysOnLua(M.freeKeys("[]"), undefined, "[]", ID, 1)
  for (const lua of [on, ...offs()]) {
    assert.doesNotMatch(lua, /unbind|:remove|\.remove/, "no removal by key combo: Hyprland 0.56 can only remove a whole combo")
    assert.match(lua, /tostring\(h\) ~= "HL\.Keybind\(expired\)"/, "an expired handle is never called (Hyprland 0.56.2 aborts)")
    assert.match(lua, /d:sub\(1, 10\) == "Spinbloom:"/, "a handle is used only while it still describes itself as Spinbloom's")
  }
  for (const off of offs()) {
    assert.match(off, /h:set_enabled\(false\)/)
    assert.doesNotMatch(off, /hl\.bind/, "switching off adds nothing")
  }
  assert.match(on, /h:set_enabled\(true\)/, "a live handle of ours is switched back on, not bound again")
  assert.match(on, /_G\.__spinbloom_keys = type\(_G\.__spinbloom_keys\) == "table" and _G\.__spinbloom_keys or \{\}/, "handles survive a shell restart (the table is reused)")
  assert.match(on, /hl\.bind\(\[\[SUPER \+ ALT \+ M\]\], hl\.dsp\.exec_cmd\(\[\[\/usr\/share\/omarchy\/bin\/omarchy-shell shell toggle spinbloom '\{\}'\]\]\)/)
  assert.match(on, /exec_cmd\(\[\[\/usr\/share\/omarchy\/bin\/omarchy-shell spinbloom playPause\]\]\)/)
  const svc = fs.readFileSync(path.join(__dirname, "..", "Service.qml"), "utf8")
  for (const k of M.KEY_CHOICES) if (k.command !== "toggle") assert.match(svc, new RegExp("function " + k.command + "\\(\\): void"))
  assert.doesNotMatch(svc, /pluginDir \+ "\/bin\/spinbloom-keys|python3", -I", root\.keys/, "teardown needs no file from the plugin folder")
})

test("shortcut messages are ordered: a late 'on' can never undo an 'off'", () => {
  const on = M.keysOnLua(M.freeKeys("[]"), undefined, "[]", ID, 5)
  assert.match(on, /local I, N = "abc123", 5; if C\.dead\[I\] or \(C\.last\[I\] or 0\) >= N then return end; C\.last\[I\] = N; C\.owner = I;/)
  const user = M.keysOffLuaFor(ID, 6, "user")
  assert.match(user, /if C\.dead\[I\] or \(C\.last\[I\] or 0\) >= N then return end; C\.last\[I\] = N; if C\.owner == nil or C\.owner == I then sb_off_all\(\) end/)
  const down = M.keysOffLuaFor(ID, 7, "teardown")
  assert.match(down, /C\.dead\[I\] = true;/, "teardown marks the instance finished")
  assert.doesNotMatch(down, /then return end/, "teardown is never dropped")
  assert.match(M.keysOffLuaFor(ID, 1, "start"), /C\.owner = I; sb_off_all\(\)/, "a start without shortcuts switches off what any earlier instance left on")
  // Nothing goes out with a bad id or number.
  for (const [id, n] of [["", 1], ["A-B", 1], ["x\"]]", 1], [ID, 0], [ID, 1.5], [ID, -3], [ID, "4"]]) {
    assert.equal(M.keysOnLua(M.freeKeys("[]"), undefined, "[]", id, n), "")
    assert.equal(M.keysOffLuaFor(id, n, "user"), "")
  }
  assert.match(M.newKeysInstance(), /^[a-z0-9]{1,32}$/)
  assert.notEqual(M.newKeysInstance(), M.newKeysInstance())
})

test("only checked values reach the shortcut Lua", () => {
  assert.equal(M.shellBinFor("/usr/share/omarchy"), "/usr/share/omarchy/bin/omarchy-shell")
  assert.equal(M.shellBinFor("/opt/omarchy/"), "/opt/omarchy/bin/omarchy-shell")
  for (const bad of ["", "relative/path", "/a/../etc", "/a b", "/x;rm -rf ~", "/x]]..os.exit()--", "/x$(id)", "/x`id`", "/x\nnext"])
    assert.equal(M.shellBinFor(bad), "/usr/share/omarchy/bin/omarchy-shell", JSON.stringify(bad))
  const evil = [{ keys: "SUPER + ALT + M]] os.exit() --", description: "Spinbloom: x", command: "toggle" },
                { keys: "SUPER + ALT + Q", description: "Not ours", command: "toggle" },
                { keys: "SUPER + ALT + R", description: "Spinbloom: y", command: "next; id" }]
  const lua = M.keysOnLua(evil, "/opt/x]] os.exit() --", "[]", ID, 1)
  assert.doesNotMatch(lua, /os\.exit|Not ours|next; id|ALT \+ Q|ALT \+ R/, "unsafe entries are dropped, not escaped")
  assert.doesNotMatch(lua, /\/opt\/x/, "an unsafe program path falls back to Omarchy's own")
})

test("a 2.0.0/2.0.1 shortcut with no handle is not doubled", () => {
  const binds = JSON.stringify([{ modmask: 72, key: "P", description: "Spinbloom: play or pause" }])
  const lua = M.keysOnLua(M.freeKeys(binds), undefined, binds, ID, 1)
  const p = lua.slice(lua.indexOf("do local e = T[ [[SUPER + ALT + P]] ]"))
  assert.match(p.slice(0, p.indexOf("end end;")), /else T\[ \[\[SUPER \+ ALT \+ P\]\] \] = nil/, "no second bind on a combo that already has a working Spinbloom bind")
  assert.equal(M.ownCombos(JSON.stringify([{ modmask: 72, key: "x]]; os.exit() --", description: "Spinbloom: like" }]))["SUPER + ALT + X]]; OS.EXIT() --"], undefined, "unsafe key names never reach Lua")
  assert.deepEqual(Object.keys(M.ownCombos(JSON.stringify([{ modmask: 72, key: "P", description: "Solfa: play or pause" }]))), [], "never another app's bind")
})

test("every shortcut Lua string compiles", { skip: !fs.existsSync("/usr/bin/luac") }, () => {
  const { execFileSync } = require("node:child_process")
  const shared = JSON.stringify([{ modmask: 72, key: "M", description: "My own thing" }, { modmask: 72, key: "P", description: "Spinbloom: play or pause" }])
  for (const lua of [...offs(), M.keysOnLua(M.freeKeys("[]"), undefined, "[]", ID, 1), M.keysOnLua(M.freeKeys(shared), "/opt/x/omarchy-shell", shared, ID, 2)])
    execFileSync("/usr/bin/luac", ["-p", "-"], { input: lua })
})

test("opt-in settings: only an explicit true counts", () => {
  assert.equal(M.settingOn(true), true)
  assert.equal(M.settingOn("true"), true)
  for (const v of [undefined, null, false, "false", 1, "1", "yes", {}, []]) assert.equal(M.settingOn(v), false, JSON.stringify(v))
  assert.equal(M.SETTINGS_DEFAULTS.useShortcuts, false, "shortcuts are opt-in")
  assert.equal(M.SETTINGS_DEFAULTS.useDesktopBlur, false, "desktop blur is opt-in")
  assert.ok(!("globalKeys" in M.SETTINGS_DEFAULTS) && !("desktopBlur" in M.SETTINGS_DEFAULTS), "the old keys (true under 2.0.0's defaults) are not read")
  for (const f of ["Service.qml", "GlassBlur.qml", "views2/SettingsView.qml", "MiniPlayer2.qml"]) {
    const src = fs.readFileSync(path.join(__dirname, "..", f), "utf8")
    assert.doesNotMatch(src, /setting\("(globalKeys|desktopBlur)"/, f + " reads an old key")
  }
})

// M3: no bare program name goes through Hyprland's exec (a PATH lookup, sh -c).
test("shortcut Lua always runs an absolute omarchy-shell, never a bare name", () => {
  const one = M.freeKeys("[]").slice(0, 1)
  assert.match(M.keysOnLua(one, "/opt/omarchy/bin/omarchy-shell", "[]", ID, 1), /exec_cmd\(\[\[\/opt\/omarchy\/bin\/omarchy-shell /)
  const withDefault = M.keysOnLua(one, undefined, "[]", ID, 1)
  assert.match(withDefault, /exec_cmd\(\[\[\/usr\/share\/omarchy\/bin\/omarchy-shell /)
  assert.doesNotMatch(withDefault, /exec_cmd\(\[\[omarchy-shell /, "never a bare name")
})

test("no Image loads a web address: every cover goes through Covers.src", () => {
  const root = path.join(__dirname, "..")
  const files = []
  const walk = (d) => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (n === "tests" || n === "node_modules" || n.startsWith(".")) continue; if (fs.statSync(p).isDirectory()) walk(p); else if (n.endsWith(".qml")) files.push(p) } }
  walk(root)
  for (const f of files) {
    const src = fs.readFileSync(f, "utf8")
    // Any source that names a thumb must pass through Covers.src (directly,
    // or through sharpCover / a cover component that does).
    for (const m of src.matchAll(/^\s*source:\s*(.*)$/gm)) {
      const line = m[1]
      if (!/thumb|liveThumb|heldThumb/i.test(line)) continue
      // A cover component (it calls Covers.src itself) may take the address.
      const before = src.slice(0, m.index).split("\n").reverse().find((l) => /^\s*[A-Z][\w.]*\s*\{/.test(l)) || ""
      if (/(BarCover|RoundCover|SquareCover|AlbumColor)\s*\{/.test(before)) continue
      assert.match(line, /Covers\.src|sharpCover/, path.relative(root, f) + ": " + line)
    }
  }
  for (const f of ["views2/SquareCover.qml", "views2/RoundCover.qml"])
    assert.match(fs.readFileSync(path.join(root, f), "utf8"), /source: root\.bundled \? root\.source : SpinTheme\.Covers\.src\(root\.source\)/)
  const mini = fs.readFileSync(path.join(root, "MiniPlayer2.qml"), "utf8")
  const sharp = mini.slice(mini.indexOf("function sharpCover"), mini.indexOf("\n  }\n", mini.indexOf("function sharpCover")))
  assert.equal((sharp.match(/return /g) || []).length, (sharp.match(/return SpinTheme\.Covers\.src\(/g) || []).length, "every sharpCover result goes through Covers")
})

test("engine words and error words", () => {
  assert.equal(M.engineLine({ status: "ready" }, { host: "music.youtube.com" }), "")
  assert.equal(M.engineLine({ status: "ready" }, { host: "consent.youtube.com" }), "Waiting for sign-in")
  assert.match(M.engineLine({ status: "stuck" }, {}), /stopped answering/)
  assert.equal(M.engineLine({ status: "signing-in" }, {}), "Signing in, in the Google window")
  assert.equal(M.errorText("engine-signing-in"), "Finish signing in first")
  assert.equal(M.errorText("signin-required"), "Sign in to do that")
  assert.match(M.errorText("http-429"), /429/)
  assert.match(M.errorText("engine-starting"), /not ready/)
  assert.match(M.errorText("engine-busy"), /did not close/)
  assert.match(M.errorText("signin-failed"), /still signed out/)
  assert.match(M.errorText("erase-refused"), /nothing was deleted/)
  assert.match(M.errorText("erase-failed"), /could not be deleted/)
  assert.match(M.errorText("sleep-pause-failed"), /could not pause/)
})

test("notification text", () => {
  deep(M.notifyText({ title: "Harbour", artists: [{ name: "Mira" }], album: { name: "Lights" } }), { summary: "Harbour", body: "Mira — Lights" })
  assert.equal(M.notifyText({}), null)
})

test("footer hints: the view's main key, then play, next and like; never more than four", () => {
  const queue = [["↵", "play"], ["x", "remove"], ["J K", "move"]]
  deep(M.footerHints(queue, true), [["↵", "play"], ["space", "play/pause"], ["n p", "next/previous"], ["f", "like"]])
  deep(M.footerHints(queue, false), [["↵", "play"], ["space", "play/pause"], ["n p", "next/previous"]], "no like without a song to like")
  deep(M.footerHints([], true), [["space", "play/pause"], ["n p", "next/previous"], ["f", "like"]])
  deep(M.footerHints(null, true), [["space", "play/pause"], ["n p", "next/previous"], ["f", "like"]])
  deep(M.footerHints([["space", "pause"]], true), [["space", "play/pause"], ["n p", "next/previous"], ["f", "like"]], "a key is shown once")
})

test("the full key list names the like key", () => {
  assert.ok(M.ALL_KEY_HINTS.some((h) => /(^|\s)f(\s|$)/.test(h[0]) && /like/.test(h[1])))
  assert.ok(M.ALL_KEY_HINTS.some((h) => h[0] === "?"), "and how to close it again")
})

test("footer hints: while typing in a field, only the field's own keys", () => {
  const field = [["↵", "search"], ["↓", "results"], ["esc", "clear"]]
  deep(M.footerHints(field, true, true), field, "space, n, p and f would type into the field")
})

// ------------------------------------------------------------------ settings

test("CODE_VERSION matches manifest.json's version", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "manifest.json"), "utf8"))
  assert.equal(M.CODE_VERSION, manifest.version)
})

test("engineLineWhileDown asks for a shell restart only when the code on disk is newer", () => {
  assert.equal(M.engineLineWhileDown(M.CODE_VERSION), "Starting Spinbloom")
  assert.equal(M.engineLineWhileDown(""), "Starting Spinbloom")
  assert.equal(M.engineLineWhileDown("9.9.9"), "Spinbloom was updated. Restart the shell to finish")
})

test("SETTINGS_DEFAULTS matches manifest.json's barWidget.defaults exactly", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "manifest.json"), "utf8"))
  deep(M.SETTINGS_DEFAULTS, manifest.barWidget.defaults)
  // Every default also has a schema row with a label (Omarchy's own settings UI).
  const keys = manifest.barWidget.schema.map((s) => s.key)
  for (const k of Object.keys(M.SETTINGS_DEFAULTS)) {
    assert.ok(keys.includes(k), k + " has no schema row")
    const row = manifest.barWidget.schema.find((s) => s.key === k)
    assert.ok(row.label && row.label.length > 0, k + " has no label")
  }
})

test("equalizer presets: 10 bands, custom keeps what was there", () => {
  for (const name of ["flat", "bass", "treble", "vocal", "loudness"]) {
    assert.equal(M.eqBandsFor(name, null).length, 10, name)
  }
  deep(M.eqBandsFor("flat", null), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  deep(M.eqBandsFor("custom", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  deep(M.eqBandsFor("custom", null), M.EQ_PRESETS.flat, "no custom bands yet: flat")
  assert.equal(M.EQ_BAND_HZ.length, 10)
})

test("eqBands settings value round-trips through JSON and clamps to +/-12 dB", () => {
  deep(M.parseEqBands("[1,2,3,4,5,6,7,8,9,10]"), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  deep(M.parseEqBands("[99,-99,0,0,0,0,0,0,0,0]"), [12, -12, 0, 0, 0, 0, 0, 0, 0, 0], "clamped to the pedal's range")
  deep(M.parseEqBands("not json"), M.EQ_PRESETS.flat, "garbage falls back to flat")
  deep(M.parseEqBands("[1,2,3]"), M.EQ_PRESETS.flat, "wrong length falls back to flat")
  assert.equal(M.eqBandDb([1, 2], 0), 1)
  assert.equal(M.eqBandDb([1, 2], 5), 0, "missing band reads as 0 dB")
})

test("eqPayload: off is always flat, whatever preset or custom bands are stored", () => {
  const custom = [7, 0, 0, 0, 0, 0, 0, 0, 0, -3]
  deep(M.eqPayload(false, "bass", custom, -6, true), { preset: "flat", bands: M.EQ_PRESETS.flat, preamp: 0, loudness: false })
  deep(M.eqPayload(true, "bass", custom, -6, true), { preset: "bass", bands: M.EQ_PRESETS.bass, preamp: -6, loudness: true })
  deep(M.eqPayload(true, "custom", custom, -3, false), { preset: "custom", bands: custom, preamp: -3, loudness: false })
  // preamp is always <= 0 (the design's own range), even if asked for more
  assert.equal(M.eqPayload(true, "flat", null, 5, false).preamp, 0)
})

test("settings writes: a stale echo from the shell never undoes a write it has not caught up with", () => {
  // Two quick writes; the shell's echo of the first arrives after both.
  let pending = { eqBands: "[1,0,0,0,0,0,0,0,0,0]", eqPreset: "custom" }
  let r = M.mergePendingSettings({ id: "spinbloom", eqBands: "[1,0,0,0,0,0,0,0,0,0]", eqPreset: "flat" }, pending)
  assert.equal(r.settings.eqPreset, "custom", "write #2 is kept over the stale echo")
  assert.equal(r.settings.eqBands, "[1,0,0,0,0,0,0,0,0,0]")
  assert.deepEqual(Object.keys(r.pending), ["eqPreset"], "write #1 is confirmed by its echo")
  r = M.mergePendingSettings({ id: "spinbloom", eqBands: "[1,0,0,0,0,0,0,0,0,0]", eqPreset: "custom" }, r.pending)
  assert.equal(Object.keys(r.pending).length, 0, "all confirmed")
  assert.equal(r.settings.id, "spinbloom", "other keys of the entry are kept")
})

test("launch key: one string from one settings snapshot, as the bridge parses it", () => {
  assert.equal(M.launchKey({}), "true||false", "defaults")
  assert.equal(M.launchKey({ autostart: false, browser: "/usr/bin/brave", braveAdBlock: true }), "false|/usr/bin/brave|true")
  assert.equal(M.launchKey({ browser: "/opt/my|browser/brave" }), "true|/opt/my|browser/brave|false", "a path with | goes in whole")
  // A hand-edited shell.json can hold the string "false": the shell treats
  // any non-empty string as on, so the key says on as well.
  assert.equal(M.launchKey({ autostart: "false", braveAdBlock: "false" }), "true||true")
  assert.equal(M.launchKey(null), "true||false")
})

test("settings pushed before the shell has handed over the entry are not real", () => {
  assert.equal(M.hasSettings({}), false, "the widget's default, before the shell assigns its entry")
  assert.equal(M.hasSettings(null), false)
  assert.equal(M.hasSettings(undefined), false)
  assert.equal(M.hasSettings({ id: "spinbloom" }), true, "an entry with only its id is real")
  assert.equal(M.hasSettings({ browser: "/usr/bin/brave" }), true)
})

test("settings reset: defaults over the current entry, other keys kept", () => {
  const next = M.settingsAfterReset({ id: "spinbloom", eqEnabled: true, recycleHours: 30, somethingElse: 7 })
  assert.equal(next.eqEnabled, false)
  assert.equal(next.recycleHours, 12)
  assert.equal(next.somethingElse, 7)
  assert.equal(next.id, "spinbloom")
})

test("recycle knobs are clamped to a range the page can live with", () => {
  assert.equal(M.recycleHeapMbFor(undefined), 400)
  assert.equal(M.recycleHeapMbFor("abc"), 400)
  assert.equal(M.recycleHeapMbFor(-5), 200)
  assert.equal(M.recycleHeapMbFor(5000), 700)
  assert.equal(M.recycleHeapMbFor(450), 450)
  assert.equal(M.recycleHoursFor(0.001), 1)
  assert.equal(M.recycleHoursFor(500), 72)
  assert.equal(M.recycleHoursFor(null), 12)
  assert.equal(M.recycleHoursFor(24), 24)
})

test("sleep timer: a fade cut short gives the volume back", () => {
  assert.equal(M.sleepVolumeToRestore(-1), null, "no fade running: nothing to give back")
  assert.equal(M.sleepVolumeToRestore(0), 0)
  assert.equal(M.sleepVolumeToRestore(64), 64)
})

test("sleep timer: after the fade, the volume comes back only once the song is paused", () => {
  assert.equal(M.sleepAfterPause(false, 0), "restore")
  assert.equal(M.sleepAfterPause(true, 0), "retry", "the pause did not land: ask once more")
  assert.equal(M.sleepAfterPause(true, 1), "give-up", "still playing: stay faded down rather than blast a sleeper")
  assert.equal(M.sleepAfterPause(false, 1), "restore")
})

test("sleep timer options cycle and label", () => {
  assert.equal(M.sleepLabel("off"), "Off")
  assert.equal(M.sleepLabel("30"), "30 min")
  assert.equal(M.sleepLabel("end"), "End of song")
  assert.equal(M.nextSleepOption("off", 1), "15")
  assert.equal(M.nextSleepOption("end", 1), "off", "wraps around")
  assert.equal(M.nextSleepOption("off", -1), "end", "wraps the other way")
  assert.equal(M.sleepFadeDelayMs("15"), 15 * 60000 - 10000)
  assert.equal(M.sleepFadeDelayMs("off"), -1)
  assert.equal(M.sleepFadeDelayMs("end"), -1)
})

test("sleep timer 'end of song': fires only for the armed song, in its last 10 s, once", () => {
  assert.equal(M.shouldStartSleepFade("end", "A", "A", 200, 190, false), true, "exactly 10 s left")
  assert.equal(M.shouldStartSleepFade("end", "A", "A", 200, 189, false), false, "11 s left: not yet")
  assert.equal(M.shouldStartSleepFade("end", "A", "A", 200, 200, false), true, "at the very end")
  assert.equal(M.shouldStartSleepFade("end", "A", "B", 200, 199, false), false, "a different song is playing: never fires for it")
  assert.equal(M.shouldStartSleepFade("end", "A", "A", 200, 195, true), false, "already fading: one-shot")
  assert.equal(M.shouldStartSleepFade("15", "A", "A", 200, 195, false), false, "not the end-of-song mode")
  assert.equal(M.shouldStartSleepFade("end", "", "A", 200, 195, false), false, "not armed")
  assert.equal(M.shouldStartSleepFade("end", "A", "A", 0, 0, false), false, "no duration yet: never fires early")
})

test("sleep timer fade: even steps down to zero, never negative", () => {
  const steps = M.fadeVolumeSteps(100, 10)
  assert.equal(steps.length, 10)
  assert.equal(steps[9], 0)
  assert.ok(steps.every((v) => v >= 0 && v <= 100))
  deep(M.fadeVolumeSteps(0, 5), [0, 0, 0, 0, 0])
})

test("start volume: \"last\" changes nothing, a percent is clamped", () => {
  assert.equal(M.startVolumeFor("last"), null)
  assert.equal(M.startVolumeFor(undefined), null)
  assert.equal(M.startVolumeFor(""), null)
  assert.equal(M.startVolumeFor("80"), 80)
  assert.equal(M.startVolumeFor(150), 100)
  assert.equal(M.startVolumeFor(-5), 0)
  assert.equal(M.startVolumeFor("not a number"), null)
})

test("stepNumber clamps; cycleList wraps both ways", () => {
  assert.equal(M.stepNumber(10, 5, 0, 100), 15)
  assert.equal(M.stepNumber(98, 5, 0, 100), 100)
  assert.equal(M.stepNumber(2, -5, 0, 100), 0)
  const list = ["a", "b", "c"]
  assert.equal(M.cycleList(list, "a", 1), "b")
  assert.equal(M.cycleList(list, "c", 1), "a")
  assert.equal(M.cycleList(list, "a", -1), "c")
  assert.equal(M.cycleList(list, "?", 1), "b", "unknown current starts from the top")
})

// H1: the shell must keep retrying the bridge, with backoff, never a tight loop.
test("bridge retry backoff doubles and caps; never a zero-delay retry", () => {
  let d = 1000
  const seen = []
  for (let i = 0; i < 8; i++) { d = M.nextRetryDelay(d); seen.push(d) }
  assert.deepEqual(seen, [2000, 4000, 8000, 16000, 30000, 30000, 30000, 30000], "doubles, then caps at 30s")
  assert.equal(M.retryTimerInterval(1000), 3000, "never less than 3s even right after a reset")
  assert.equal(M.retryTimerInterval(30000), 30000)
})

// H2: a mismatch is fixed at most once per (launch key, version) — never a loop.
test("stale-key/version restart fires once per tag, then holds off on the same tag", () => {
  const tag1 = M.restartTag("true|/usr/bin/brave", "0.2.0")
  assert.equal(M.shouldRestartForStale(true, false, "", tag1), true, "first mismatch: restart")
  assert.equal(M.shouldRestartForStale(true, false, tag1, tag1), false, "same tag again: no loop")
  assert.equal(M.shouldRestartForStale(false, true, tag1, tag1), false, "still the same tag: no loop")
  const tag2 = M.restartTag("true|/usr/bin/brave", "0.2.1")
  assert.equal(M.shouldRestartForStale(false, true, tag1, tag2), true, "a genuinely new version: restart once")
  assert.equal(M.shouldRestartForStale(false, false, tag1, tag2), false, "nothing stale: never restart")
})

test("history rows: one header per dated shelf, its songs under it, newest shelf first", () => {
  const song = (id) => ({ kind: "song", videoId: id, title: id })
  const rows = M.sectionRows([
    { title: "Today", items: [song("a"), song("b")] },
    { title: "Yesterday", items: [song("c")] },
    { title: "Empty", items: [] }
  ])
  deep(rows.map((r) => r.header || r.item.videoId), ["Today", "a", "b", "Yesterday", "c"])
  deep(M.sectionRows(undefined), [])
})

test("Settings names the engine browser with a capital", () => {
  assert.equal(M.browserLabel(""), "Auto")
  assert.equal(M.browserLabel(undefined), "Auto")
  assert.equal(M.browserLabel("/usr/bin/chromium"), "Chromium")
  assert.equal(M.browserLabel("/usr/bin/brave"), "Brave")
  assert.equal(M.browserLabel("/usr/bin/brave-browser"), "Brave")
  assert.equal(M.browserLabel("/usr/bin/google-chrome-stable"), "Google Chrome")
  assert.equal(M.browserLabel("/opt/acme/browser"), "Browser")
})

test("only a Brave engine shows the ad-blocker row", () => {
  assert.equal(M.isBraveBrowser("/usr/bin/brave"), true)
  assert.equal(M.isBraveBrowser("/usr/bin/brave-browser"), true)
  assert.equal(M.isBraveBrowser("/usr/bin/chromium"), false)
  assert.equal(M.isBraveBrowser(""), false)
  assert.equal(M.isBraveBrowser(undefined), false)
})

test("the engine's browser choices are Auto and what is installed", () => {
  // Settings once cycled through Chrome, Brave and Vivaldi on a machine with
  // only Chromium: each step restarted the engine on a missing file and left
  // Spinbloom off.
  deep(M.browserChoices(["/usr/bin/chromium"], ""), ["", "/usr/bin/chromium"])
  deep(M.browserChoices(["/usr/bin/chromium", "/usr/bin/brave"], "/usr/bin/brave"), ["", "/usr/bin/chromium", "/usr/bin/brave"])
  // A path set by hand (or one uninstalled since) stays reachable, so the
  // cycle can leave it, and is not lost from the list it is shown in.
  deep(M.browserChoices(["/usr/bin/chromium"], "/opt/acme/browser"), ["", "/usr/bin/chromium", "/opt/acme/browser"])
  // Before the bridge has said (or an older bridge that never does): Auto only.
  deep(M.browserChoices(undefined, ""), [""])
  assert.equal(M.cycleList(M.browserChoices(["/usr/bin/chromium"], ""), "", 1), "/usr/bin/chromium")
  assert.equal(M.cycleList(M.browserChoices(["/usr/bin/chromium"], ""), "/usr/bin/chromium", 1), "")
})

test("Settings cycles the engine's browser over what the bridge found installed", () => {
  const view = fs.readFileSync(path.join(__dirname, "..", "views2", "SettingsView.qml"), "utf8")
  const line = view.split("\n").find(l => l.includes('saveSetting("browser"'))
  assert.ok(line, "the browser row's change handler")
  assert.match(line, /Model\.browserChoices\(svc\.browsers,/)
  assert.doesNotMatch(line, /\/usr\/bin\//, "no fixed list of paths that may not exist here")
  const service = fs.readFileSync(path.join(__dirname, "..", "Service.qml"), "utf8")
  assert.match(service, /root\.browsers = data\.browsers/)
})

test("Covers.src takes catalog web addresses only: never a local file", () => {
  const q = fs.readFileSync(path.join(__dirname, "..", "theme2", "Covers.qml"), "utf8")
  const fn = (name) => { const i = q.indexOf("  function " + name + "("); return q.slice(i, q.indexOf("\n  }\n", i) + 4) }
  const asked = []
  const c = { rev: 0, known: {}, queue: [], hosts: eval(q.match(/readonly property var hosts: (\[[^\]]*\])/)[1]) }
  const Qt = { callLater: () => {} }
  eval("c.allowed = " + fn("allowed").replace("function allowed", "function"))
  eval("c.src = " + fn("src").replace("function src", "function"))
  c.flush = () => {}
  for (const bad of ["file:///home/me/.ssh/id_ed25519", "FILE:///etc/passwd", "qrc:/icons/x.png", "data:image/png;base64,AAAA", "/etc/passwd",
                     "x.png", "http://i.ytimg.com/a.jpg", "https://evil.example/a.jpg", "https://user@i.ytimg.com/a", "https://i.ytimg.com:444/a"]) {
    assert.equal(c.src(bad), "", bad)
    assert.equal(c.queue.length, 0, "never asked for: " + bad)
  }
  assert.equal(c.src("https://i.ytimg.com/vi/x/hq.jpg"), "", "a good address waits for the engine's copy")
  assert.deepEqual(c.queue, ["https://i.ytimg.com/vi/x/hq.jpg"])
  c.known["https://i.ytimg.com/vi/x/hq.jpg"] = "file:///cache/covers/ab.jpg"
  assert.equal(c.src("https://i.ytimg.com/vi/x/hq.jpg"), "file:///cache/covers/ab.jpg", "only the engine's own cached file comes back")
  assert.doesNotMatch(fn("src"), /file\|qrc|startsWith\("file/, "no local pass-through")
  // The plugin's own art takes a separate path, set in code.
  for (const f of ["views2/RoundCover.qml", "views2/SquareCover.qml"])
    assert.match(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), /source: root\.bundled \? root\.source : SpinTheme\.Covers\.src\(root\.source\)/)
  const root = path.join(__dirname, "..")
  const uses = []
  const walk = (d) => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (n === "tests" || n.startsWith(".")) continue; if (fs.statSync(p).isDirectory()) walk(p); else if (n.endsWith(".qml") && /\bbundled:\s*true/.test(fs.readFileSync(p, "utf8"))) uses.push(n) } }
  walk(root)
  assert.deepEqual(uses, [], "no plugin code marks a cover as bundled (only tests do)")
})
