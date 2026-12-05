"""The desktop-blur marker (GlassBlur.qml): written, read and removed by
small sh scripts. These run the exact scripts from GlassBlur.qml against a
throwaway folder, with symlinks planted where an attacker could put them:
nothing may be written, read or deleted through a symlink."""
import testenv  # noqa: F401 - isolates HOME/XDG_*/SPINBLOOM_* before anything else runs

import json
import os
import pathlib
import re
import stat
import subprocess
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
QML = (ROOT / "GlassBlur.qml").read_text()


def js_string_expr(src):
    """Evaluate a QML/JS string expression ("a" + "b" ...) with node."""
    return subprocess.run(["node", "-e", "process.stdout.write(eval(process.argv[1]))", src],
                          check=True, capture_output=True, text=True).stdout


def between(start, end):
    i = QML.index(start)
    return QML[i + len(start):QML.index(end, i + len(start))]


WRITE = js_string_expr(between('Quickshell.execDetached(["/bin/sh", "-c",\n        ', ', "sh", markDir, sig, markPath]'))
READ = js_string_expr(between('"/usr/bin/hyprctl -j getoption decoration:blur:enabled; echo; echo \'@@\'; " +\n      ', ', "sh", g.markDir, g.markPath]'))
REMOVE = js_string_expr(between("readonly property string removeMarkSh: ", "\n"))
TEARDOWN = js_string_expr('"/usr/bin/hyprctl eval' + between('Quickshell.execDetached(["/bin/sh", "-c", "/usr/bin/hyprctl eval', ', "sh", code, g.markDir, g.markPath])').replace("g.removeMarkSh", json.dumps(REMOVE)))


# Never the real compositor: teardown's hyprctl call goes to an instance
# that does not exist.
NO_HYPR = dict(os.environ, HYPRLAND_INSTANCE_SIGNATURE="spinbloom-test-no-such-instance")


def sh(script, *args):
    return subprocess.run(["/bin/sh", "-c", script, "sh", *args], capture_output=True, text=True, env=NO_HYPR).stdout


class Marker(unittest.TestCase):
    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp(prefix="spinbloom-marker."))
        self.dir = self.tmp / "state" / "spinbloom"
        self.mark = self.dir / "desktop-blur"
        self.secret = self.tmp / "secret"
        self.secret.mkdir()
        (self.secret / "desktop-blur").write_text("precious")
        (self.secret / "file").write_text("precious")

    def tearDown(self):
        subprocess.run(["rm", "-rf", str(self.tmp)])

    def test_scripts_were_found(self):
        self.assertIn("mktemp", WRITE)
        self.assertIn("head -c 160", READ)
        self.assertIn("rm -f --", REMOVE)
        self.assertIn("hyprctl eval", TEARDOWN)
        self.assertIn(REMOVE, TEARDOWN)

    def test_normal_write_read_remove(self):
        sh(WRITE, str(self.dir), "SIG_A", str(self.mark))
        self.assertEqual(sh(READ, str(self.dir), str(self.mark)), "SIG_A")
        self.assertEqual(stat.S_IMODE(self.mark.stat().st_mode), 0o600)
        sh(REMOVE, str(self.dir), str(self.mark))
        self.assertFalse(self.mark.exists())

    def test_symlink_at_marker_is_never_followed(self):
        self.dir.mkdir(parents=True)
        os.symlink(self.secret / "file", self.mark)
        self.assertEqual(sh(READ, str(self.dir), str(self.mark)), "", "not read through a symlink")
        sh(WRITE, str(self.dir), "SIG_B", str(self.mark))
        self.assertEqual((self.secret / "file").read_text(), "precious", "not written through a symlink")
        self.assertFalse(self.mark.is_symlink())
        os.unlink(self.mark)
        os.symlink(self.secret / "file", self.mark)
        sh(REMOVE, str(self.dir), str(self.mark))
        self.assertTrue((self.secret / "file").exists(), "removing removes the link, never its target")

    def test_symlinked_folder_is_refused_for_everything(self):
        self.dir.parent.mkdir(parents=True)
        os.symlink(self.secret, self.dir)
        sh(WRITE, str(self.dir), "SIG_C", str(self.mark))
        self.assertEqual((self.secret / "desktop-blur").read_text(), "precious")
        self.assertEqual(sorted(p.name for p in self.secret.iterdir()), ["desktop-blur", "file"], "nothing written")
        self.assertEqual(sh(READ, str(self.dir), str(self.mark)), "")
        sh(REMOVE, str(self.dir), str(self.mark))
        self.assertTrue((self.secret / "desktop-blur").exists(), "not deleted through a symlinked folder")
        # Teardown's combined script: the hyprctl part is harmless here (a bad
        # Lua string to a missing or test socket); the removal must refuse.
        sh(TEARDOWN, "-- not lua", str(self.dir), str(self.mark))
        self.assertTrue((self.secret / "desktop-blur").exists(), "teardown does not delete through it either")

    def test_teardown_removes_a_real_marker(self):
        sh(WRITE, str(self.dir), "SIG_D", str(self.mark))
        sh(TEARDOWN, "-- not lua", str(self.dir), str(self.mark))
        self.assertFalse(self.mark.exists())

    def test_read_is_capped(self):
        self.dir.mkdir(parents=True)
        self.mark.write_text("A" * 5_000_000)
        self.assertEqual(len(sh(READ, str(self.dir), str(self.mark))), 160)


if __name__ == "__main__":
    unittest.main()
