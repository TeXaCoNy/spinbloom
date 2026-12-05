"""The engine's cover downloader (bin/spinbloom-engine: check_art_url,
download_image, fetch_cover): the only way a cover from YouTube Music's
catalog reaches the screen (theme2/Covers.qml). No network: urllib's opener
is replaced by a fake server."""
import testenv  # noqa: F401 - isolates HOME/XDG_*/SPINBLOOM_* before anything else runs

import asyncio
import importlib.machinery
import importlib.util
import os
import pathlib
import stat
import unittest
import urllib.error
import urllib.request
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parent.parent
BRIDGE = ROOT / "bin" / "spinbloom-engine"

JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
GOOD = "https://lh3.googleusercontent.com/abc=w120-h120"


def load():
    loader = importlib.machinery.SourceFileLoader("spinbloom_bridge_covers", str(BRIDGE))
    spec = importlib.util.spec_from_loader("spinbloom_bridge_covers", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


M = load()


class FakeRes:
    def __init__(self, body, ctype="image/jpeg", url=GOOD, length=None):
        self.body, self.url = body, url
        self.headers = {"Content-Type": ctype}
        if length is not None:
            self.headers["Content-Length"] = str(length)
        self.asked = None

    def geturl(self):
        return self.url

    def read(self, n):
        self.asked = n
        return self.body[:n]

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def serve(res):
    opener = mock.Mock()
    opener.open = mock.Mock(return_value=res)
    return mock.patch.object(urllib.request, "build_opener", return_value=opener)


class CheckUrl(unittest.TestCase):
    def test_only_image_hosts_over_https(self):
        for ok in (GOOD, "https://i.ytimg.com/vi/x/hq.jpg", "https://yt3.ggpht.com/a=s88", "https://lh3.googleusercontent.com:443/a"):
            self.assertEqual(M.check_art_url(ok), ok)
        for bad in ("http://lh3.googleusercontent.com/a", "https://evil.example/a", "https://lh3.googleusercontent.com.evil.example/a",
                    "https://user@lh3.googleusercontent.com/a", "https://u:p@i.ytimg.com/a", "https://i.ytimg.com:8443/a",
                    "https://i.ytimg.com:bad/a", "file:///etc/passwd", "data:image/png;base64,AAAA", "//i.ytimg.com/a",
                    "https://i.ytimg.com/a b", "https://i.ytimg.com/" + "a" * 2100, "", None, 7):
            with self.assertRaises(M.BadArgs, msg=repr(bad)):
                M.check_art_url(bad)

    def test_picture_kinds_by_their_bytes(self):
        self.assertEqual(M.image_kind(JPEG), "jpg")
        self.assertEqual(M.image_kind(PNG), "png")
        self.assertEqual(M.image_kind(b"RIFF\x00\x00\x00\x00WEBPVP8 "), "webp")
        self.assertEqual(M.image_kind(b"GIF89a...."), "gif")
        for bad in (b"<svg xmlns='http://www.w3.org/2000/svg'/>", b"<html>", b"", b"BM\x00\x00"):
            self.assertIsNone(M.image_kind(bad))


class Download(unittest.TestCase):
    def test_good_picture(self):
        res = FakeRes(JPEG)
        with serve(res):
            self.assertEqual(M.download_image(GOOD), JPEG)
        self.assertEqual(res.asked, M.ART_MAX_BYTES + 1, "never reads more than the limit plus one byte")

    def test_bounded(self):
        with serve(FakeRes(JPEG, length=M.ART_MAX_BYTES + 1)), self.assertRaises(ValueError):
            M.download_image(GOOD)
        big = b"\xff\xd8\xff" + b"\x00" * M.ART_MAX_BYTES
        with serve(FakeRes(big)), self.assertRaises(ValueError):
            M.download_image(GOOD)

    def test_must_be_a_picture(self):
        for res in (FakeRes(JPEG, ctype="text/html"), FakeRes(b"<svg/>", ctype="image/svg+xml"),
                    FakeRes(b"<html>hi</html>", ctype="image/jpeg")):
            with serve(res), self.assertRaises(ValueError):
                M.download_image(GOOD)

    def test_never_leaves_the_image_hosts(self):
        with serve(FakeRes(JPEG, url="https://evil.example/x.jpg")), self.assertRaises(M.BadArgs):
            M.download_image(GOOD)
        with self.assertRaises(M.BadArgs):
            M.download_image("https://evil.example/x.jpg")

    def test_redirect_rule(self):
        # The redirect handler download_image builds refuses any other host.
        captured = {}
        real = urllib.request.build_opener

        def grab(handler):
            captured["h"] = handler
            return real(handler)
        with mock.patch.object(urllib.request, "build_opener", side_effect=grab), \
                mock.patch.object(urllib.request.OpenerDirector, "open", side_effect=urllib.error.URLError("offline")):
            with self.assertRaises(urllib.error.URLError):
                M.download_image(GOOD)
        h = captured["h"]()
        req = urllib.request.Request(GOOD)
        with self.assertRaises(urllib.error.URLError):
            h.redirect_request(req, None, 302, "Found", {}, "https://evil.example/a.jpg")
        with self.assertRaises(urllib.error.URLError):
            h.redirect_request(req, None, 302, "Found", {}, "http://i.ytimg.com/a.jpg")
        self.assertIsNotNone(h.redirect_request(req, None, 302, "Found", {}, "https://i.ytimg.com/a.jpg"))


class FetchCover(unittest.TestCase):
    def setUp(self):
        class Fake:
            fetch_cover = M.Bridge.fetch_cover
            _download_cover = M.Bridge._download_cover
            trim_covers = M.Bridge.trim_covers
        self.b = Fake()
        self.folder = M.CACHE_DIR / "covers"

    def run_(self, coro):
        return asyncio.run(coro)

    def test_cached_private_file(self):
        url = GOOD + "-one"
        with serve(FakeRes(PNG, url=url)) as bo:
            p = pathlib.Path(self.run_(self.b.fetch_cover(url)))
            self.assertEqual(p.parent, self.folder)
            self.assertEqual(p.suffix, ".png", "named by what the bytes are")
            self.assertEqual(p.read_bytes(), PNG)
            self.assertEqual(stat.S_IMODE(p.stat().st_mode), 0o600)
            self.assertEqual(stat.S_IMODE(self.folder.stat().st_mode), 0o700)
            again = self.run_(self.b.fetch_cover(url))
            self.assertEqual(again, str(p))
            self.assertEqual(bo.return_value.open.call_count, 1, "a cached cover is not fetched again")

    def test_refused_before_any_connection(self):
        with serve(FakeRes(JPEG)) as bo:
            with self.assertRaises(M.BadArgs):
                self.run_(self.b.fetch_cover("https://evil.example/a.jpg"))
            self.assertEqual(bo.return_value.open.call_count, 0)

    def test_failure_is_reported_not_stored(self):
        url = GOOD + "-two"
        with serve(FakeRes(b"<html>", ctype="text/html", url=url)):
            with self.assertRaises(M.PageError):
                self.run_(self.b.fetch_cover(url))
        self.assertFalse(any(f.name.startswith(M.hashlib.sha256(url.encode()).hexdigest()[:40]) for f in self.folder.iterdir()))

    def test_symlinked_folder_refused(self):
        url = GOOD + "-three"
        target = M.CACHE_DIR.parent / "elsewhere"
        target.mkdir(exist_ok=True)
        moved = None
        if self.folder.exists():
            moved = self.folder.with_name("covers.keep")
            os.rename(self.folder, moved)
        try:
            os.symlink(target, self.folder)
            with serve(FakeRes(JPEG, url=url)), self.assertRaises(M.PageError):
                self.run_(self.b.fetch_cover(url))
            self.assertEqual(list(target.iterdir()), [], "nothing written through the symlink")
        finally:
            os.unlink(self.folder)
            if moved:
                os.rename(moved, self.folder)

    def test_clear_cache_removes_cover_files_only(self):
        url = GOOD + "-four"
        with serve(FakeRes(JPEG, url=url)):
            p = pathlib.Path(self.run_(self.b.fetch_cover(url)))
        keep = M.CACHE_DIR / "notes.txt"
        keep.write_text("not a cover")
        outside = M.CACHE_DIR.parent / "outside.jpg"
        outside.write_bytes(JPEG)
        link = self.folder / "link.jpg"
        os.symlink(outside, link)
        M.Bridge.clear_covers(self.b)
        self.assertFalse(p.exists())
        self.assertTrue(keep.exists(), "only cover files are removed")
        self.assertTrue(outside.exists(), "a symlink is never followed")
        os.unlink(link)


if __name__ == "__main__":
    unittest.main()
