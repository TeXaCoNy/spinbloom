"""bin/spinbloom-keys: Spinbloom takes away its own shortcuts, and only those."""
import importlib.machinery
import importlib.util
import os
import shutil
import subprocess
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
TOOL = os.path.join(HERE, "..", "bin", "spinbloom-keys")

loader = importlib.machinery.SourceFileLoader("spinbloom_keys", TOOL)
spec = importlib.util.spec_from_loader("spinbloom_keys", loader)
keys = importlib.util.module_from_spec(spec)
loader.exec_module(keys)


def bind(mods, key, desc):
    return {"modmask": mods, "key": key, "description": desc, "submap": ""}


class OffLua(unittest.TestCase):
    def test_only_ours_on_the_combo_unbinds_it(self):
        lua = keys.off_lua([bind(72, "M", "Spinbloom: open or close")])
        self.assertIn("pcall(hl.unbind, [[SUPER + ALT + M]]);", lua)
        self.assertNotIn("set_enabled", lua)

    def test_shared_combo_is_never_unbound(self):
        lua = keys.off_lua([bind(72, "M", "Spinbloom: open or close"),
                            bind(72, "m", "My own thing")])
        self.assertNotIn("hl.unbind", lua, "the other bind on the combo must survive")
        self.assertIn('T[ [[SUPER + ALT + M]] ]', lua)
        self.assertIn('tostring(h) ~= "HL.Keybind(expired)"', lua,
                      "a handle whose bind is gone is never called (Hyprland 0.56.2 aborts)")
        self.assertIn("h:set_enabled(false)", lua)

    def test_never_remove_on_a_handle(self):
        lua = keys.off_lua([bind(72, "M", "Spinbloom: x"), bind(72, "M", "other"),
                            bind(72, "P", "Spinbloom: y")])
        self.assertNotIn(":remove", lua)
        self.assertNotIn(":unbind", lua)

    def test_other_apps_keys_are_left_alone(self):
        self.assertEqual(keys.off_lua([bind(72, "P", "Solfa: play or pause"),
                                       bind(64, "M", "")]), "")

    def test_each_combo_once(self):
        lua = keys.off_lua([bind(72, "N", "Spinbloom: next song"),
                            bind(72, "n", "Spinbloom: next song")])
        self.assertEqual(lua.count("hl.unbind"), 1)

    def test_key_names_that_could_end_the_lua_string_are_never_written(self):
        self.assertEqual(keys.off_lua([bind(72, "x]]; os.exit() --", "Spinbloom: like")]), "")
        self.assertEqual(keys.off_lua("not a list"), "")

    @unittest.skipUnless(shutil.which("luac"), "luac not installed")
    def test_lua_compiles(self):
        lua = keys.off_lua([bind(72, "M", "Spinbloom: a"), bind(72, "M", "b"),
                            bind(72, "P", "Spinbloom: c")])
        r = subprocess.run(["luac", "-p", "-"], input=lua, text=True, capture_output=True)
        self.assertEqual(r.returncode, 0, r.stderr)


if __name__ == "__main__":
    unittest.main()
