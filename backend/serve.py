"""Serve only the lab's public entry points and assets from a local Linux build."""
import argparse
import errno
import os
import re
import stat
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import webbrowser


LIVE = {
    "live.html": "text/html; charset=utf-8",
    "worker.js": "text/javascript",
    "mujoco.js": "text/javascript",
    "mujoco.wasm": "application/wasm",
    "tensors.json": "application/json",
}
PUBLIC = {**LIVE, "demo.html": LIVE["live.html"], "index.html": LIVE["live.html"]}
COMPRESSIBLE = {"live.html", "demo.html", "mujoco.js", "mujoco.wasm", "tensors.json"}


def accepts_gzip(header):
    for item in header.split(","):
        match = re.fullmatch(r"gzip(?:\s*;\s*q\s*=\s*(\d+(?:\.\d*)?))?", item.strip(), re.I)
        if match and 0 < float(match[1] or "1") <= 1:
            return True
    return False


@contextmanager
def directory_fd(path, parent=None):
    fd = os.open(path, os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
    try:
        yield fd
    finally:
        os.close(fd)


def open_asset(directory, name):
    # The caller already matched an exact public route. Open each component
    # relative to its directory descriptor to avoid following links on rename.
    flags = os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW
    with directory_fd(directory) as root:
        if name.startswith("episodes/"):
            with directory_fd("episodes", root) as folder:
                fd = os.open(name.removeprefix("episodes/"), flags, dir_fd=folder)
        else:
            fd = os.open(name, flags, dir_fd=root)
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_size == 0:
            raise OSError("Not a usable asset")
        return os.fdopen(fd, "rb"), info
    except OSError:
        os.close(fd)
        raise


def live_ready(directory):
    """Availability check only. The browser still verifies runtime digests."""
    for name in LIVE:
        try:
            source, _ = open_asset(directory, name)
        except OSError:
            return False
        source.close()
    return True


class Handler(SimpleHTTPRequestHandler):
    def send_head(self):
        # dist may also contain screenshots, test output and internal notes.
        path = self.path.partition("?")[0]
        if path == "/healthz":
            self.send_response(200 if live_ready(self.directory) else 503)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None
        name = "live.html" if path == "/" else path.removeprefix("/")
        mime = PUBLIC.get(name)
        if re.fullmatch(r"episodes/[0-9a-f]{64}\.json", name):
            mime = "application/json"
        if not path.startswith("/") or not mime:
            self.send_error(404)
            return None
        try:
            source, info = open_asset(self.directory, name)
        except OSError:
            self.send_error(404)
            return None

        compressed = False
        if name in COMPRESSIBLE and accepts_gzip(self.headers.get("Accept-Encoding", "")):
            try:
                sidecar, side_info = open_asset(self.directory, name + ".gz")
            except OSError:
                pass  # Missing or unsafe sidecars never prevent serving the original.
            else:
                if side_info.st_mtime_ns >= info.st_mtime_ns:
                    source.close()
                    source, info = sidecar, side_info
                    compressed = True
                else:
                    sidecar.close()
        try:
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(info.st_size))
            if compressed:
                self.send_header("Content-Encoding", "gzip")
            self.end_headers()
        except OSError:
            source.close()
            raise
        return source

    def end_headers(self):
        self.send_header("Vary", "Accept-Encoding")
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def bind_server(container=False, port=None):
    host = "0.0.0.0" if container else "127.0.0.1"
    dist = Path(__file__).resolve().parents[1] / "dist"
    handler = partial(Handler, directory=dist)
    # Bind directly. Probing and closing a socket first would race other apps.
    try:
        return ThreadingHTTPServer((host, 8765 if port is None else port), handler)
    except OSError as error:
        # Only an implicit default may move to a different port.
        if container or port is not None or error.errno != errno.EADDRINUSE:
            raise
    return ThreadingHTTPServer((host, 0), handler)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--container", action="store_true", help="Serve on all interfaces on port 8765")
    mode.add_argument("--open", action="store_true", help="Open the local lab in the default browser")
    parser.add_argument("--port", type=int, help="Require this exact local port")
    args = parser.parse_args(argv)
    if args.port is not None:
        if args.container:
            parser.error("Container health checks require the default port. Omit --port.")
        if not 1 <= args.port <= 65535:
            parser.error("Choose a port between 1 and 65535.")
    dist = Path(__file__).resolve().parents[1] / "dist"
    if not live_ready(dist):
        parser.exit(1, "Aftermath is missing live files. Run npm run build before starting.\n")
    try:
        bound = bind_server(args.container, args.port)
    except PermissionError:
        if args.container:
            raise
        # A denied bind is different from a busy port. Never advertise a
        # localhost address for a socket we don't own.
        fallback = dist / "index.html"
        message = "Aftermath could not start. Local socket access was denied.\n"
        if fallback.is_file():
            message += f"Recorded trials are available offline at {fallback.as_uri()}\n"
        parser.exit(1, message)
    except OSError as error:
        if args.port is None or error.errno != errno.EADDRINUSE:
            raise
        parser.exit(1, f"Port {args.port} is busy. Stop the previous server or omit --port.\n")
    with bound as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        if args.port is None and server.server_port != 8765:
            print("Port 8765 is busy. Aftermath selected a free port.")
        print(f"Aftermath • {url}", flush=True)
        if args.open:
            Thread(target=webbrowser.open_new_tab, args=(url,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
