import QtQuick
import qs.Ui
import qs.Commons
import qs.Commons as Commons
import "../lib/Model.js" as Model

// Your library: playlists, liked songs, albums, artists. Needs sign-in.
Item {
  id: view

  property var svc: null
  property QtObject bar: null
  property var panel: null
  readonly property color fg: bar ? bar.foreground : Commons.Color.foreground
  readonly property string family: "Inter"

  readonly property var sections: [
    { key: "playlists", label: "Playlists" }, { key: "songs", label: "Liked songs" },
    { key: "albums", label: "Albums" }, { key: "artists", label: "Artists" }
  ]
  property string section: "playlists"
  property var cache: ({})
  property bool busy: false
  property string error: ""
  readonly property bool signedIn: svc ? svc.signedIn : false
  readonly property var info: cache[section] || null
  // Spinbloom: playlists, albums and artists as an artwork grid (default) or
  // a list; the choice is kept in the "libraryLayout" setting.
  readonly property bool grid: !svc || String(svc.setting("libraryLayout", "grid")) !== "list"
  readonly property var rows: !info ? [] : info.tracks ? Model.trackRows(info.tracks)
    : grid ? Model.gridRows(info.sections) : Model.sectionRows(info.sections)
  property alias cursor: list.cursor
  readonly property var current: cursor >= 0 && cursor < rows.length ? rows[cursor] : null
  readonly property var hints: signedIn ? [["↵", "play or open"], ["[ ]", "section"], ["e", "play next"]] : [["↵", "sign in"]]

  function shown() { if (signedIn && !cache[section]) load() }
  function move(dy) { list.cursor = Model.moveCursor(rows, list.cursor, dy) }

  function load() {
    if (!svc || !signedIn) return
    var sec = view.section
    view.busy = true
    view.error = ""
    svc.request("library", { section: sec }, function (r) {
      view.busy = false
      if (!r.ok) { view.error = Model.errorText(r.error); return }
      var c = Object.assign({}, view.cache)
      c[sec] = r.data
      view.cache = c
      if (sec === view.section) list.cursor = Model.firstRow(view.rows)
    }, 60000)
  }

  function setSection(key) { view.section = key; list.cursor = Model.firstRow(view.rows); if (!cache[key]) load() }
  function cycleSection(d) {
    var i = 0
    for (var k = 0; k < sections.length; k++) if (sections[k].key === view.section) i = k
    setSection(sections[(i + d + sections.length) % sections.length].key)
  }
  function refresh() { var c = Object.assign({}, view.cache); delete c[view.section]; view.cache = c; load() }

  // On screen: the panel is open on this view (see QueueView).
  property bool active: false
  onSignedInChanged: { view.cache = ({}); if (signedIn && active) load() }

  // Grid / list switch, right of the section chips (not for Liked songs).
  Row {
    anchors.right: parent.right
    anchors.verticalCenter: chips.verticalCenter
    visible: view.signedIn && !(view.info && view.info.tracks)
    spacing: Style.space(2)
    Repeater {
      model: [{ key: "grid", icon: "grid", tip: "Show as a grid" }, { key: "list", icon: "list", tip: "Show as a list" }]
      delegate: HitButton {
        required property var modelData
        minSize: Style.space(28)
        iconName: modelData.icon
        iconSize: Style.space(14)
        foreground: (modelData.key === "grid") === view.grid ? "white" : Qt.rgba(1, 1, 1, 0.45)
        tooltipText: modelData.tip
        onClicked: if (view.svc) view.svc.saveSetting("libraryLayout", modelData.key)
      }
    }
  }

  Row {
    id: chips
    spacing: Style.space(4)
    visible: view.signedIn
    Repeater {
      model: view.sections
      delegate: Button {
        required property var modelData
        text: modelData.label
        fontFamily: view.family
        fontSize: Style.font.caption
        selected: view.section === modelData.key
        foreground: view.fg
        verticalPadding: Style.space(3)
        horizontalPadding: Style.space(8)
        onClicked: view.setSection(modelData.key)
      }
    }
  }

  SignInCard {
    anchors.centerIn: parent
    width: parent.width - Style.space(40)
    visible: !view.signedIn
    svc: view.svc
    bar: view.bar
  }

  RowList {
    id: list
    swirlTint: view.panel ? view.panel.swirlTint : "white"
    visible: view.signedIn
    anchors.top: chips.bottom
    anchors.topMargin: Style.space(8)
    anchors.left: parent.left
    anchors.right: parent.right
    anchors.bottom: parent.bottom
    bar: view.bar
    rows: view.rows
    playingId: view.svc ? view.svc.videoId : ""
    pendingId: view.svc ? view.svc.pendingId : ""
    actionsFor: function (row) { return view.panel ? view.panel.itemActions(row) : [] }
    emptyText: view.busy ? "Loading" : view.error !== "" ? view.error : "Nothing here yet"
    onActivated: function (i) { view.panel.activateRow(view.rows[i], view.info && view.info.playlistId ? view.info.playlistId : "") }
    onAction: function (name, i) { view.panel.runAction(name, view.rows[i]) }
    onTileActivated: function (it) { if (view.panel) view.panel.activateTile(it) }
  }
}
