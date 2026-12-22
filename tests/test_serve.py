"""Exercise HTTP content negotiation in memory without binding a socket."""
from contextlib import redirect_stderr, redirect_stdout
import errno
import gzip
from io import BytesIO, StringIO
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch

from backend.serve import Handler, bind_server, main


class StartupTest(unittest.TestCase):
    @patch("backend.serve.ThreadingHTTPServer")
    def test_available_default_stays_on_loopback(self, factory):
        self.assertIs(bind_server(), factory.return_value)
        self.assertEqual(factory.call_args.args[0], ("127.0.0.1", 8765))
        factory.assert_called_once()

    @patch("backend.serve.Thread")
    @patch("backend.serve.ThreadingHTTPServer")
    @patch("backend.serve.live_ready", return_value=True)
    def test_busy_port_opens_only_the_actual_bound_address(self, ready, factory, thread):
        server = MagicMock(server_port=41234)
        server.__enter__.return_value = server
        factory.side_effect = [OSError(errno.EADDRINUSE, "occupied"), server]
        output = StringIO()
        with redirect_stdout(output):
            main(["--open"])
        self.assertEqual([call.args[0] for call in factory.call_args_list],
                         [("127.0.0.1", 8765), ("127.0.0.1", 0)])
        url = "http://127.0.0.1:41234/"
        self.assertIn(url, output.getvalue())
        self.assertNotIn("http://127.0.0.1:8765", output.getvalue())
        self.assertEqual(thread.call_args.kwargs["args"], (url,))
        thread.return_value.start.assert_called_once()
        server.serve_forever.assert_called_once()

    @patch("backend.serve.Thread")
    @patch("backend.serve.bind_server")
    def test_missing_build_or_denied_socket_never_opens_a_stale_server(self, bind, thread):
        for built in (False, True):
            output = StringIO()
            bind.side_effect = PermissionError(errno.EPERM, "denied")
            with (
                patch("backend.serve.live_ready", return_value=built),
                patch("backend.serve.Path.is_file", return_value=True),
                redirect_stderr(output),
                self.assertRaises(SystemExit) as stopped,
            ):
                main(["--open"])
            self.assertEqual(stopped.exception.code, 1)
            self.assertIn("index.html" if built else "npm run build", output.getvalue())
            self.assertNotIn("127.0.0.1", output.getvalue())
            thread.assert_not_called()
        bind.assert_called_once_with(False, None)

    @patch("backend.serve.Thread")
    @patch("backend.serve.ThreadingHTTPServer")
    @patch("backend.serve.live_ready", return_value=True)
    def test_explicit_port_opens_only_that_port(self, ready, factory, thread):
        server = MagicMock(server_port=45695)
        server.__enter__.return_value = server
        factory.return_value = server
        output = StringIO()
        with redirect_stdout(output):
            main(["--port", "45695", "--open"])
        self.assertEqual(factory.call_args.args[0], ("127.0.0.1", 45695))
        self.assertNotIn("busy", output.getvalue())
        self.assertEqual(thread.call_args.kwargs["args"], ("http://127.0.0.1:45695/",))
        factory.reset_mock()
        thread.reset_mock()
        factory.side_effect = OSError(errno.EADDRINUSE, "occupied")
        with redirect_stderr(output), self.assertRaises(SystemExit) as stopped:
            main(["--port", "45695", "--open"])
        self.assertEqual(stopped.exception.code, 1)
        self.assertIn("45695 is busy", output.getvalue())
        factory.assert_called_once()
        thread.assert_not_called()

    @patch("backend.serve.bind_server")
    def test_invalid_or_container_port_rejected_before_binding(self, bind):
        for args in [["0"], ["65536"], ["45695", "--container"]]:
            with redirect_stderr(StringIO()), self.assertRaises(SystemExit) as stopped:
                main(["--port", *args])
            self.assertEqual(stopped.exception.code, 2)
        bind.assert_not_called()

    @patch("backend.serve.ThreadingHTTPServer")
    def test_container_never_changes_health_check_port(self, factory):
        factory.side_effect = OSError(errno.EADDRINUSE, "occupied")
        with self.assertRaises(OSError):
            bind_server(container=True)
        factory.assert_called_once()
        self.assertEqual(factory.call_args.args[0], ("0.0.0.0", 8765))

    @patch("backend.serve.ThreadingHTTPServer")
    def test_permission_error_does_not_trigger_fallback(self, factory):
        factory.side_effect = PermissionError(errno.EPERM, "denied")
        with self.assertRaises(PermissionError):
            bind_server()
        factory.assert_called_once()


def request(directory, path, encoding="", method="GET"):
    # Drive SimpleHTTPRequestHandler's normal GET method and header writer.
    handler = Handler.__new__(Handler)
    handler.log_message = lambda *_: None
    handler.directory = str(directory)
    handler.rfile = BytesIO(f"{method} {path} HTTP/1.0\r\nAccept-Encoding: {encoding}\r\n\r\n".encode())
    handler.wfile = BytesIO()
    handler.handle_one_request()
    head, body = handler.wfile.getvalue().split(b"\r\n\r\n", 1)
    return head, body


class ServeTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        for name in ["live.html", "mujoco.wasm"]:
            (self.root / name).write_bytes(name.encode())
            (self.root / (name + ".gz")).write_bytes(gzip.compress(name.encode()))

    def test_gzip_retains_mime_type_and_isolation(self):
        for path, mime, data in [("/", b"text/html", b"live.html"),
                                 ("/mujoco.wasm?v=3", b"application/wasm", b"mujoco.wasm")]:
            head, body = request(self.root, path, "br, GZip; q=0.8")
            self.assertIn(b"content-type: " + mime, head.lower())
            self.assertIn(b"Content-Encoding: gzip", head)
            self.assertIn(b"Vary: Accept-Encoding", head)
            self.assertIn(b"Cross-Origin-Opener-Policy: same-origin", head)
            self.assertIn(b"Cross-Origin-Embedder-Policy: require-corp", head)
            self.assertIn(b"Cross-Origin-Resource-Policy: same-origin", head)
            self.assertIn(b"X-Content-Type-Options: nosniff", head)
            self.assertEqual(gzip.decompress(body), data)
            meta, empty = request(self.root, path, "gzip", method="HEAD")
            self.assertIn(b"200 OK", meta)
            self.assertIn(b"Content-Encoding: gzip", meta)
            self.assertIn(f"Content-Length: {len(body)}".encode(), meta)
            self.assertEqual(empty, b"")

    def test_only_lab_files_are_served(self):
        for name in ["PRODUCT.md", "landing-390.png", "episodes/private.json",
                     ".pomeranian/reader.md", "episodes/" + "f" * 63 + ".json"]:
            target = self.root / name
            target.parent.mkdir(exist_ok=True)
            target.write_text("internal data")
            self.assertIn(b"404", request(self.root, "/" + name)[0])
        for path in ["/episodes", "/episodes/", "/.pomeranian/", "/live.html.gz",
                     "/%50RODUCT.md", "/demo.html", "/../live.html", "/live.html/"]:
            with self.subTest(path=path):
                head, body = request(self.root, path, "gzip")
                self.assertIn(b"404", head)
                self.assertNotIn(b"Content-Encoding", head)
                self.assertNotIn(b"internal data", body)

    def test_episode_path_and_mime(self):
        name = "episodes/" + "a" * 64 + ".json"
        (self.root / "episodes").mkdir()
        (self.root / name).write_bytes(b"{}")
        head, body = request(self.root, "/" + name + "?v=1")
        self.assertIn(b"200 OK", head)
        self.assertIn(b"Content-Type: application/json", head)
        self.assertEqual(body, b"{}")

    def test_no_symlink_or_non_regular_asset(self):
        blocked = self.root / "private"
        blocked.mkdir()
        name = "a" * 64 + ".json"
        (blocked / name).write_bytes(b"hidden")
        (self.root / "episodes").symlink_to(blocked)
        (self.root / "worker.js").symlink_to(blocked / name)
        (self.root / "index.html").mkdir()
        os.mkfifo(self.root / "demo.html")
        for path in ["/episodes/" + name, "/worker.js", "/index.html", "/demo.html"]:
            self.assertIn(b"404", request(self.root, path)[0])
        sidecar = self.root / "live.html.gz"
        sidecar.unlink()
        sidecar.symlink_to(blocked / name)
        head, body = request(self.root, "/", "gzip")
        self.assertIn(b"200 OK", head)
        self.assertNotIn(b"Content-Encoding", head)
        self.assertEqual(body, b"live.html")

    def test_live_health_checks_every_required_asset(self):
        names = ["live.html", "worker.js", "mujoco.js", "mujoco.wasm", "tensors.json"]
        for name in names:
            (self.root / name).write_bytes(b"available")
        for name in names:
            with self.subTest(name=name):
                head, body = request(self.root, "/healthz")
                self.assertIn(b"200 OK", head)
                self.assertEqual(body, b"")
                target = self.root / name
                target.unlink()
                self.assertIn(b"503", request(self.root, "/healthz")[0])
                target.touch()
                self.assertIn(b"503", request(self.root, "/healthz")[0])
                target.write_bytes(b"available")

    def test_raw_when_not_accepted_or_sidecar_stale(self):
        for encoding in ["br", "", "gzip;q=0, br"]:
            head, body = request(self.root, "/", encoding)
            self.assertNotIn(b"Content-Encoding", head)
            self.assertEqual(body, b"live.html")
        os.utime(self.root / "live.html.gz", (1000, 1000))
        head, body = request(self.root, "/", "gzip")
        self.assertNotIn(b"Content-Encoding", head)
        self.assertEqual(body, b"live.html")


@unittest.skipUnless(Path("dist/live.html.gz").exists(), "Run npm run build for transfer checks")
class TransferTest(unittest.TestCase):
    def test_initial_payload(self):
        # Count response bodies only. This does not measure browser latency.
        def size(name):
            head, body = request("dist", "/" + name, "gzip, br")
            self.assertIn(b"200 OK", head)
            self.assertIn(f"content-length: {len(body)}".encode(), head.lower())
            if name == "worker.js":
                decoded = body
            else:
                self.assertIn(b"Content-Encoding: gzip", head)
                decoded = gzip.decompress(body)
            self.assertTrue(decoded == (Path("dist") / name).read_bytes(), name)
            return len(body)

        self.assertIn(b"200 OK", request("dist", "/healthz")[0])
        self.assertIn(b"200 OK", request("dist", "/index.html", method="HEAD")[0])
        live = sum(size(name) for name in ["live.html", "worker.js", "mujoco.js",
                                          "mujoco.wasm", "tensors.json"])
        demo = size("demo.html")
        offline = Path("dist/index.html").stat().st_size
        # Baseline 891f037 sent these same five live resources uncompressed.
        self.assertLess(live, 24_301_592 // 2)
        self.assertLess(demo, live)
        print(f"Initial bytes · live {live:,} · demo {demo:,} · offline file {offline:,}")
