pragma Singleton
import QtQuick

// Spinbloom: the one way a cover picture reaches the screen.
//
// Cover addresses come from YouTube Music's catalog, which Spinbloom does not
// control, so no Image ever loads one itself. src() hands back a local file
// from the engine's cover cache instead: the engine checks the address (https,
// YouTube Music's image hosts only, no other port, no user name), follows
// redirects only to those hosts, reads at most 2 MiB, and keeps the file only
// if it really is a JPEG, PNG, WebP or GIF (bin/spinbloom-engine
// fetch_cover). Until the file is there, src() returns "" and the cover shows
// its placeholder. A web address that fails the check is never fetched.
//
// src() is for catalog addresses only, which are never trusted: a file:,
// qrc:, data: or any other address is refused, so a catalog entry can never
// make Qt open a local file. The plugin's own pictures do not come through
// here at all (cover components take them through `bundled`, set in code).
QtObject {
  id: c

  // Set by Service.qml: whose request() asks the engine for a cover.
  property var svc: null
  // Bumped when a cover arrives, so every binding that called src() looks
  // again.
  property int rev: 0

  readonly property var hosts: ["lh3.googleusercontent.com", "yt3.googleusercontent.com", "i.ytimg.com", "yt3.ggpht.com", "lh3.ggpht.com"]

  // url -> "file:///..." (ready), true (asked), or the time it failed (ms).
  property var known: ({})
  property int knownCount: 0
  property var queue: []
  property int failed: 0

  function allowed(url) {
    if (url.length > 2048 || /\s/.test(url)) return false
    // https://host/path — no user name, no port, nothing before the host.
    var m = /^https:\/\/([A-Za-z0-9.-]+)(\/[^#]*)?$/.exec(url)
    return !!m && c.hosts.indexOf(m[1].toLowerCase()) >= 0
  }

  function src(value) {
    void c.rev
    var url = String(value || "")
    if (url === "") return ""
    if (url.indexOf("//") === 0) url = "https:" + url
    if (!c.allowed(url)) return ""
    var k = c.known[url]
    if (typeof k === "string") return k
    if (k === true) return ""
    if (typeof k === "number" && Date.now() - k < 30000) return ""
    // Asked for after this binding is done: nothing here may change a
    // property the binding reads (the list and map are changed in place).
    c.known[url] = true
    c.queue.push(url)
    Qt.callLater(c.flush)
    return ""
  }

  function flush() {
    var list = c.queue.splice(0, c.queue.length)
    for (var i = 0; i < list.length; i++) c.ask(list[i])
  }

  function ask(url) {
    if (!c.svc || typeof c.svc.request !== "function") { c.fail(url); return }
    c.svc.request("cover", { url: url }, function (r) {
      var p = r && r.ok && r.data ? r.data.path : ""
      if (typeof p === "string" && /^\/[A-Za-z0-9._\/-]+\.(jpg|png|webp|gif)$/.test(p) && p.indexOf("/..") < 0) {
        if (c.knownCount > 4000) { c.known = ({}); c.knownCount = 0 }
        c.known[url] = "file://" + p
        c.knownCount += 1
        c.rev += 1
      } else c.fail(url)
    }, 20000)
  }

  function fail(url) {
    c.known[url] = Date.now()
    c.failed += 1
    if (!retry.running) retry.start()
  }

  // Failed covers are asked for again after a while (the bridge may have been
  // restarting).
  property Timer retry: Timer {
    interval: 30000
    onTriggered: { if (c.failed > 0) { c.failed = 0; c.rev += 1 } }
  }
}
