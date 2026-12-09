"""Run from a graphical macOS or Windows session: python scripts/promo-smoke/run.py"""
import json
import os
import queue
import sqlite3
import struct
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = ROOT / "src-tauri" / "Cargo.toml"


def triangle_glb():
    binary = struct.pack("<9f", -1, -1, 0, 1, -1, 0, 0, 1, 0)
    scene = {
        "asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}], "meshes": [{"primitives": [{"attributes": {"POSITION": 0}}]}],
        "buffers": [{"byteLength": len(binary)}], "bufferViews": [{"buffer": 0, "byteLength": len(binary)}],
        "accessors": [{"bufferView": 0, "componentType": 5126, "count": 3,
                       "type": "VEC3", "min": [-1, -1, 0], "max": [1, 1, 0]}],
    }
    doc = json.dumps(scene).encode()
    doc += b" " * (-len(doc) % 4)
    return (b"glTF" + struct.pack("<III4s", 2, 28 + len(doc) + len(binary), len(doc), b"JSON")
            + doc + struct.pack("<I4s", len(binary), b"BIN\0") + binary)


def fixture_server(folder, port, policy, reports):
    library = folder / "library"
    model_id = str(uuid.uuid4())
    state = {"modelId": model_id}
    html = (b'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/smoke.css">'
            b'<main id="root"></main><script src="/smoke.js"></script>')

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def reply(self, mime, data):
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            if mime == "text/html":
                self.send_header("Content-Security-Policy", policy)
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            if self.path == "/":
                self.reply("text/html", html)
            elif self.path in ("/smoke.js", "/smoke.css"):
                mime = "text/javascript" if self.path.endswith(".js") else "text/css"
                self.reply(mime, (folder / self.path[1:]).read_bytes())
            elif self.path == "/state":
                # Only the interactive OS file picker is bypassed. All subsequent
                # reads, captures, document writes and reconstruction use public APIs.
                if "documentId" not in state:
                    model = library / "app-data" / "canvas" / "models" / f"{model_id}.glb"
                    model.parent.mkdir(parents=True, exist_ok=True)
                    model.write_bytes(triangle_glb())
                    # The transaction context commits but does not close SQLite.
                    # Release the file handle before Windows removes the fixture.
                    with closing(sqlite3.connect(library / "library.db")) as db, db:
                        db.execute("INSERT OR IGNORE INTO promo_model_assets(id,file_path) VALUES(?,?)",
                                   (model_id, str(model.resolve())))
                self.reply("application/json", json.dumps(state).encode())
            else:
                self.send_error(404)

        def do_POST(self):
            if self.path != "/report" or self.headers.get("Origin") != f"http://localhost:{port}":
                self.send_error(403)
                return
            report = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            self.reply("application/json", b"{}")
            reports.put(report)

    return ThreadingHTTPServer(("127.0.0.1", port), Handler), state


def launch(binary, env, reports):
    with subprocess.Popen([str(binary)], cwd=ROOT, env=env) as app:
        try:
            deadline = time.monotonic() + 120
            while time.monotonic() < deadline:
                try:
                    report = reports.get(timeout=1)
                    print(json.dumps(report, ensure_ascii=True), flush=True)
                    if "error" in report:
                        raise RuntimeError(report["error"])
                    if report.get("done"):
                        if app.wait(timeout=15) != 0:
                            raise RuntimeError("Desktop app exited with an error")
                        return report
                except queue.Empty:
                    if app.poll() is not None:
                        raise RuntimeError(f"Desktop app exited before reporting ({app.returncode})")
            raise TimeoutError("Native WebView did not finish in 120 seconds")
        finally:
            if app.poll() is None:
                app.terminate()
                try:
                    app.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    app.kill()


def main():
    if sys.platform not in ("darwin", "win32"):
        raise SystemExit("This smoke test needs a graphical Windows or macOS session.")
    os.chdir(ROOT)
    config = json.loads((ROOT / "src-tauri/tauri.conf.json").read_text(encoding="utf-8"))
    url = urlparse(config["build"]["devUrl"])
    if url.scheme != "http" or url.hostname != "localhost" or not url.port:
        raise ValueError("The smoke runner expects the project's localhost development URL.")
    # Bind the normal dev URL before starting anything. An occupied port means a
    # developer's frontend is running; leave it alone.
    with tempfile.TemporaryDirectory(prefix="astro-promo-smoke-") as temp:
        folder = Path(temp).resolve()
        reports = queue.Queue()
        server, state = fixture_server(folder, url.port, config["app"]["security"]["csp"], reports)
        with server:
            env = dict(os.environ, ASTRO_STUDIO_TEST_LIBRARY=str(folder / "library"))
            env.pop("TAURI_CONFIG", None)
            if sys.platform == "win32":
                env["WEBVIEW2_USER_DATA_FOLDER"] = str(folder / "webview")
            # The live UI loads its locales with Vite's import.meta.glob transform.
            options = {
                "configFile": False,
                "worker": {"format": "es"},
                "logLevel": "warn",
                "define": {"process.env.NODE_ENV": '"production"'},
                "build": {
                    "outDir": str(folder), "emptyOutDir": False, "target": "es2022",
                    "lib": {"entry": "scripts/promo-smoke/webview.tsx",
                            "name": "AstroSmoke", "formats": ["iife"],
                            "cssFileName": "smoke"},
                },
            }
            subprocess.run(["node", "--input-type=module", "-e",
                            "import {build} from 'vite'; const config=JSON.parse(process.argv[1]); "
                            "config.build.lib.fileName=()=>'smoke.js'; await build(config);",
                            json.dumps(options)], check=True)
            subprocess.run(["cargo", "build", "--manifest-path", str(MANIFEST), "--bin", "astro-studio"],
                           check=True, env=env)
            meta = subprocess.check_output(["cargo", "metadata", "--manifest-path", str(MANIFEST),
                                            "--no-deps", "--format-version", "1"], env=env)
            binary = Path(json.loads(meta)["target_directory"]) / "debug" / (
                "astro-studio.exe" if sys.platform == "win32" else "astro-studio")
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                first = launch(binary, env, reports)
                assert first["done"] == "saved"
                state["documentId"] = first["documentId"]
                second = launch(binary, env, reports)
                assert second["done"] == "reopened" and second["documentId"] == first["documentId"]
            finally:
                server.shutdown()


if __name__ == "__main__":
    main()
