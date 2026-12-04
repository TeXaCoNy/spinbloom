import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland

// Spinbloom: frosted glass for the player, with nothing to set up and no
// config file edited.
//
// 1. The player asks Hyprland itself (at runtime, `hyprctl eval`) to blur
//    what is behind its own window only (a layer rule for the
//    "spinbloom-player" namespace): the same rule a user would otherwise
//    write in their own Hyprland config.
// 2. Hyprland only blurs anything when its blur main switch is on, and
//    Omarchy ships with it off. Then `compositor` is false and the player's
//    glass turns almost solid (apps cannot see other windows on Wayland, so
//    there is nothing honest to show through it), with a one-time tip that
//    offers option 3.
// 3. Opt-in (Settings → Appearance → "Use desktop blur", off by default):
//    Spinbloom turns Hyprland's blur main switch on, for panels only (a rule
//    makes every app window opt out, so windows look as before). Runtime
//    only: nothing is written to a config file, and a Hyprland restart or
//    config reload forgets it.
//
// Spinbloom undoes only what it did itself. Before it changes a blur option
// it saves that option's current value, and turning the switch off, or
// Spinbloom being removed or disabled (this Item is destroyed), puts every
// saved value back and switches off Spinbloom's own rules. Blur the user
// turned on themselves is never touched.
Item {
  id: g
  property var svc: null

  // The player's window (ArtworkPopup2 / LibraryPopup2 layer namespace).
  readonly property string ns: "spinbloom-player"

  readonly property bool wantDesktopBlur: !!svc && String(svc.setting("desktopBlur", false)) === "true"
  // Hyprland's blur main switch is on (whoever turned it on).
  property bool hyprBlur: false
  // It is on because Spinbloom turned it on (option 3).
  property bool ours: false
  property bool known: false
  // Real blur behind the player is available.
  // Test hook (IPC glassPreview solid|auto): show the player as it looks
  // without Hyprland blur, without touching Hyprland.
  property bool previewSolid: false
  readonly property bool compositor: hyprBlur && !previewSolid
  // The user's own Hyprland config already blurs (option 3 not needed).
  readonly property bool userBlur: hyprBlur && !ours

  readonly property string sig: Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE") || ""
  readonly property string markDir: Quickshell.env("HOME") + "/.local/state/spinbloom"
  readonly property string markPath: markDir + "/desktop-blur"

  // The blur options option 3 sets, and the values it sets them to (written
  // exactly as Lua gets them, so 1.0 stays a float).
  readonly property var desktopBlurValues: ({
    enabled: "true", size: "10", passes: "3", new_optimizations: "true", xray: "false",
    contrast: "1.0", brightness: "0.85", noise: "0.015", vibrancy: "0.25",
    vibrancy_darkness: "0.2", popups: "false", special: "false"
  })

  function lua(code) { Quickshell.execDetached(["/usr/bin/hyprctl", "eval", code]) }

  // Lua that switches off the player's own layer rule (rule handles check
  // that their rule still exists, so this is safe after a reload).
  readonly property string ruleOffLua:
    "local R = _G.__spinbloom_player_glass; if R then for _, r in pairs(R) do pcall(function() r:set_enabled(false) end) end end; " +
    "_G.__spinbloom_player_glass = nil; "

  // Lua that undoes option 3: Spinbloom's window rule off, then every blur
  // option back to the value saved before Spinbloom changed it. Without a
  // saved value (Hyprland's Lua state was reset), the main switch goes back
  // off: option 3 only ever turns it on when it was off.
  readonly property string desktopOffLua:
    "local R = _G.__spinbloom_desktop_blur; if R then pcall(function() R:set_enabled(false) end) end; _G.__spinbloom_desktop_blur = nil; " +
    "local P = _G.__spinbloom_blur_prev; _G.__spinbloom_blur_prev = nil; " +
    "if P then pcall(hl.config, { decoration = { blur = P } }) end; " +
    "local en = P and P.enabled; if type(en) ~= \"boolean\" then en = (en == 1) end; " +
    "pcall(hl.config, { decoration = { blur = { enabled = en } } }); "

  // One handle per rule set in a Lua global, so registering again (every
  // shell start, every reload) never stacks rules.
  function registerRule() {
    lua(ruleOffLua +
        "_G.__spinbloom_player_glass = { hl.layer_rule({ match = { namespace = [[^" + ns + "$]] }, " +
        "blur = true, blur_popups = true, ignore_alpha = 0.2, no_anim = true }) }")
  }

  function enableDesktop() {
    var names = Object.keys(desktopBlurValues)
    var set = names.map(function (k) { return k + " = " + desktopBlurValues[k] }).join(", ")
    lua("local R = _G.__spinbloom_desktop_blur; if R then pcall(function() R:set_enabled(false) end) end; " +
        // Save the values Spinbloom is about to change (once: a second
        // enable must not save Spinbloom's own values as "before").
        "if not _G.__spinbloom_blur_prev then local P = {}; " +
        "for _, k in ipairs({ " + names.map(function (k) { return "\"" + k + "\"" }).join(", ") + " }) do " +
        "P[k] = hl.get_config(\"decoration.blur.\" .. k) end; _G.__spinbloom_blur_prev = P end; " +
        "hl.config({ decoration = { blur = { " + set + " } } }); " +
        "_G.__spinbloom_desktop_blur = hl.window_rule({ match = { class = [[.*]] }, no_blur = true })")
    Quickshell.execDetached(["/bin/sh", "-c", "mkdir -p \"$1\" && printf %s \"$2\" > \"$3\"", "sh", markDir, sig, markPath])
    g.ours = true
    g.hyprBlur = true
  }
  function disableDesktop() {
    lua(desktopOffLua)
    Quickshell.execDetached(["/bin/rm", "-f", markPath])
    g.ours = false
    g.hyprBlur = false
  }
  function apply() {
    if (!known) return
    if (wantDesktopBlur && !hyprBlur) enableDesktop()
    else if (!wantDesktopBlur && ours) disableDesktop()
  }
  onWantDesktopBlurChanged: apply()

  // Ask Hyprland whether blur is on, and whether that is our doing.
  function refresh() {
    registerRule()
    if (!query.running) query.running = true
  }
  Process {
    id: query
    command: ["/bin/sh", "-c", "/usr/bin/hyprctl -j getoption decoration:blur:enabled; echo; echo '@@'; cat \"$1\" 2>/dev/null", "sh", g.markPath]
    stdout: StdioCollector {
      onStreamFinished: {
        var parts = String(text).split("@@")
        var on = false
        try {
          var o = JSON.parse(parts[0])
          on = o.bool === true || o.int === 1
        } catch (e) { on = false }
        var mark = parts.length > 1 ? parts[1].trim() : ""
        g.hyprBlur = on
        g.ours = on && mark !== "" && mark === g.sig
        g.known = true
        g.apply()
      }
    }
  }

  // Spinbloom removed, disabled, or the shell restarting: undo what Spinbloom
  // did, in one go, so a following start sees Hyprland as it was. (A shell
  // restart then sets it up again.)
  Component.onDestruction: {
    var code = ruleOffLua + (g.ours ? desktopOffLua : "")
    if (g.ours)
      Quickshell.execDetached(["/bin/sh", "-c", "/usr/bin/hyprctl eval \"$1\" >/dev/null 2>&1; /bin/rm -f \"$2\"", "sh", code, g.markPath])
    else
      lua(code)
  }

  // Started a moment late, so a previous instance's teardown (above) has
  // finished first.
  Timer { interval: 600; running: true; onTriggered: g.refresh() }

  // A Hyprland config reload wipes runtime rules and options, so option 3's
  // change is gone: forget it, then set things up again.
  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (event.name !== "configreloaded") return
      g.lua("local R = _G.__spinbloom_desktop_blur; if R then pcall(function() R:set_enabled(false) end) end; " +
            "_G.__spinbloom_desktop_blur = nil; _G.__spinbloom_blur_prev = nil")
      Quickshell.execDetached(["/bin/rm", "-f", g.markPath])
      g.ours = false
      refreshLater.restart()
    }
  }
  Timer { id: refreshLater; interval: 400; onTriggered: g.refresh() }
}
