"""Run both editions and keep their screenshots in one private review directory."""
import os
import subprocess
from functools import partial
from html import escape
from pathlib import Path
from tempfile import mkdtemp
from threading import Thread

if __package__:
    from backend.serve import Handler, ThreadingHTTPServer
else:  # Support the original direct invocation too.
    from serve import Handler, ThreadingHTTPServer

MODES = ("recorded", "live")
# Put the first visitor's path before expert tools in the visual review.
STATES = ("landing", "fall", "split", "divergence", "comparison", "sticky", "platform", "fleet", "mission")
WIDTHS = (390, 320, 900, 1440)


def gallery(directory):
    """Only compare captures made together. Never treat an image as a test receipt."""
    files = {mode: {p.name for p in (directory / mode).glob("*.png")} for mode in MODES}
    for mode in MODES:
        for width in WIDTHS:
            for state in STATES:
                if f"{state}-{width}.png" not in files[mode]:
                    raise ValueError(f"Missing capture for {mode} {state} at {width}")
    parts = ['''<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Aftermath · Visual review</title>
<style>
body{background:#101619;color:#eff5f3;font:1rem system-ui;margin:2vw}
h1,h2{line-height:1.1}a{color:#78dbcb}h2{color:#ffce45}nav a{margin-right:1em}
section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem}
figure{margin:0}img{display:block;max-width:100%;margin-top:.5rem}
@media(max-width:680px){section{grid-template-columns:1fr}}
</style><h1>Aftermath / Visual review</h1>
<p>Private Chromium captures. Open either image at its full resolution.
Check the first action, the shared clock and the reason for rollback.</p><nav>''']
    parts.extend(f'<a href="#w{w}">{w} px</a>' for w in WIDTHS)
    parts.append('</nav>')
    for w in WIDTHS:
        parts.append(f'<h2 id="w{w}">{w} px</h2>')
        suffix = f"-{w}.png"
        states = {name.removesuffix(suffix) for names in files.values()
                  for name in names if name.endswith(suffix)}
        for state in [*STATES, *sorted(states.difference(STATES))]:
            if not state.isascii() or not state.replace("-", "").isalnum():
                raise ValueError("Unexpected capture name")
            parts.append(f'<h3>{escape(state.replace("-", " ").capitalize())}</h3><section>')
            for mode in MODES:
                name = state + suffix
                if name not in files[mode]:
                    parts.append(f'<p>{mode} · No capture</p>')
                    continue
                src = f"{mode}/{name}"
                parts.append(f'<figure><figcaption>{mode.capitalize()}</figcaption>'
                             f'<a href="{src}"><img loading="lazy" src="{src}" '
                             f'alt="{mode} {state} at {w} px"></a></figure>')
            parts.append('</section>')
    parts.append('</html>')
    index = directory / "index.html"
    index.write_text("\n".join(parts), encoding="utf-8")
    return index


def main():
    root = Path(__file__).resolve().parents[1]
    env = os.environ.copy()
    env.pop("LAB_URL", None)
    # A failed second run must not inherit the first run's pictures or PASS.
    directory = Path(mkdtemp(prefix="review-", dir=root / ".artifacts"))
    print("Private captures", directory, flush=True)
    for key in MODES:
        (directory / key).mkdir()
        (root / ".artifacts" / f"browser-{key}.json").unlink(missing_ok=True)
    env["AFTERMATH_CAPTURES"] = str(directory)

    def run():
        subprocess.run(["node", "tests/browser.mjs"], cwd=root, env=env, check=True)

    run()
    handler = partial(Handler, directory=str(root / "dist"))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        env["LAB_URL"] = f"http://127.0.0.1:{server.server_port}/"
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            run()
        finally:
            server.shutdown()
            thread.join()
    print("Compare the two journeys", gallery(directory).as_uri())


if __name__ == "__main__":
    main()
