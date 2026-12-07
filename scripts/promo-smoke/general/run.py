"""Run a WebKit/Tauri benchmark from the repository root. Provider requests require --live."""
import argparse
import base64
import hashlib
import json
import mimetypes
import os
from pathlib import Path
import queue
import re
import sqlite3
import subprocess
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = Path(__file__).resolve().parent

read_json = lambda p: json.loads(p.read_text())
dump = lambda value: json.dumps(value, ensure_ascii=False, indent=2) + '\n'
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
args = argparse.ArgumentParser(description=__doc__)
args.add_argument("--native", type=Path, required=True)
args.add_argument("--out", required=True, type=Path, help="A directory with no previous run results")
args.add_argument("--live", action="store_true", help="Use the configured native provider")


args.add_argument("--only", nargs="+", choices=[case["id"] for case in read_json(HERE/"cases.json")])
args.add_argument("--resume-initial",type=Path, help="Replay the exact initial reports from a prior model run, then exercise the edit")
args.add_argument("--baseline-draft", type=Path, help="Edit a saved single-reference program draft instead of starting fresh")
args.add_argument("--instruction", help="Run the single-reference workflow with this brief and --photo")
args.add_argument("--photo", type=Path, help="Reference image for the single-reference workflow or car case")
args.add_argument("--bundle", required=True, type=Path, help="Frozen benchmark JavaScript built by build.mjs")
args.add_argument("--port", type=int, default=15368)
opts = args.parse_args()
PORT = opts.port

out = opts.out.resolve()
out.mkdir(parents=True, exist_ok=True)
if any(out.iterdir()):
    raise SystemExit("Choose a new output directory. Prior runs are preserved.")
if opts.live and not opts.native.is_file():
    raise SystemExit("Provide the isolated Tauri debug runner (--native).")
if not opts.live:
    raise SystemExit("Pass --live to use the configured modeling provider.")
settings = {}
done = queue.Queue()
production = Path.home()/"Library/Application Support/astro-studio"

def configured_sandbox(library):
    with sqlite3.connect((production/"astro_studio.db").as_uri()+"?mode=ro", uri=True) as db:
        sel = db.execute("SELECT value FROM settings WHERE key='design_modeling_llm_config_id'").fetchone()[0]
        configs = json.loads(db.execute("SELECT value FROM settings WHERE key='llm_configs'").fetchone()[0])
        conf = next(c for c in configs if c["id"] == sel)
        effort_key = 'modeling_effort::' + json.dumps([sel, conf["model"]], separators=(',',':'))
        effort_row = db.execute("SELECT value FROM settings WHERE key=?", (effort_key,)).fetchone()
        effort_value = effort_row[0] if effort_row else None
        settings.update({"model":conf["model"],"effort":json.loads(effort_value) if effort_value else "default"})
    private = library/"private"
    private.mkdir(mode=0o700, exist_ok=True)
    vault_path = private/"credentials.sqlite3"
    with sqlite3.connect((production/"private/credentials.sqlite3").as_uri()+"?mode=ro",uri=True) as live, sqlite3.connect(vault_path) as test:
        test.execute("CREATE TABLE IF NOT EXISTS credentials(reference TEXT PRIMARY KEY NOT NULL, secret TEXT NOT NULL) WITHOUT ROWID")
        test.execute("INSERT OR REPLACE INTO credentials VALUES (?,?)", live.execute("SELECT reference,secret FROM credentials WHERE reference=?", (conf["credential_ref"],)).fetchone())
    os.chmod(vault_path,0o600)
    with sqlite3.connect(library/"library.db") as db:
        db.executemany("INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)", [
            ("llm_configs", json.dumps([conf])), ("design_modeling_llm_config_id",sel), ] + ([(effort_key,effort_value)] if effort_value else []))
    (out/"run-settings.json").write_text(dump({**settings,"nativeSha256":sha(opts.native)}))

with tempfile.TemporaryDirectory(prefix="astro-model-benchmark-") as tmp:
    scratch = Path(tmp)
    library = scratch/"library"
    library.mkdir(mode=0o700)
    bundle = opts.bundle.resolve()
    (out/"bundle-sha256.txt").write_text(sha(bundle) + "\n")
    if (opts.instruction or not opts.only or "car" in opts.only) and not opts.photo:
        raise SystemExit("--photo is required for this reference test")
    inputs = ([] if opts.instruction else [HERE/"cases.json", HERE/"rubric.md"]) + ([opts.photo] if opts.photo else [])
    if opts.baseline_draft:
        if not opts.instruction:
            raise SystemExit("--baseline-draft requires a single-reference instruction")
        inputs.append(opts.baseline_draft)
    archives = {case["id"]: opts.resume_initial/(case["id"]+"-initial-report.json") for case in read_json(HERE/"cases.json") if opts.resume_initial and (not opts.only or case["id"] in opts.only)}
    inputs.extend(archives.values())
    (out/"input-sha256.json").write_text(dump({p.name:sha(p) for p in inputs}))

    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):
            pass
        def reply(self,data,kind="application/json"):
            self.send_response(200)
            self.send_header("Content-Type",kind)
            if kind == "text/html" and opts.instruction:
                config = read_json(HERE.parents[2]/"src-tauri/tauri.conf.json")
                self.send_header("Content-Security-Policy", config["app"]["security"]["csp"])
            self.send_header("Content-Length",str(len(data)))
            self.send_header("Cache-Control","no-store")
            self.end_headers()
            self.wfile.write(data)
        def do_GET(self):
            if self.path == "/":
                self.reply(b'<meta charset="utf-8"><title>General modeling benchmark</title><script src="/bench.js" defer></script>',"text/html")
            elif self.path.startswith("/assets/") and re.fullmatch(r"/assets/[A-Za-z0-9_.-]+", self.path):
                asset = bundle.parent/self.path[1:]
                if not asset.is_file():
                    return self.send_error(404)
                self.reply(asset.read_bytes(), mimetypes.guess_type(asset.name)[0] or "application/octet-stream")
            elif self.path == "/bench.js":
                self.reply(bundle.read_bytes(),"application/javascript")
            elif self.path == "/baseline" and opts.baseline_draft:
                self.reply(opts.baseline_draft.read_bytes())
            elif self.path == "/reference" and opts.photo:
                self.reply(opts.photo.read_bytes(), mimetypes.guess_type(opts.photo.name)[0] or "application/octet-stream")
            elif self.path == "/inputs/car-reference.png" and opts.photo:
                self.reply(opts.photo.read_bytes(), "image/png")
            elif self.path.startswith("/archive/") and self.path[9:] in archives:
                self.reply(archives[self.path[9:]].read_bytes())
            elif self.path == "/state":
                try:
                    configured_sandbox(library)
                    self.reply(dump({"only":opts.only,"resume":bool(archives),"instruction":opts.instruction,"baseline":bool(opts.baseline_draft)}).encode())
                except Exception as e:
                    done.put(("error",f"Could not prepare isolated library ({type(e).__name__})"))
                    self.send_error(500)
            else:
                self.send_error(404)
        def do_POST(self):
            if self.path != "/report" or self.headers.get("Origin") != f"http://localhost:{PORT}":
                return self.send_error(403)
            try:
                record = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                name, value = record["name"],record["value"]
                if not re.fullmatch(r"[a-z][a-z0-9-]{0,70}",name):
                    return self.send_error(400)
                if isinstance(value,str) and value.startswith("data:"):
                    mime, data = value.split(",",1)
                    if mime == "data:image/png;base64":
                        (out/(name+".png")).write_bytes(base64.b64decode(data,validate=True))
                    elif mime == "data:model/gltf-binary;base64" and name.endswith("-glb"):
                        (out/(name[:-4]+".glb")).write_bytes(base64.b64decode(data,validate=True))
                    else:
                        raise ValueError("Unsupported media type")
                else:
                    (out/(name+".json")).write_text(dump(value))
                if name == "result" and isinstance(value, dict) and isinstance(value.get("draft", {}).get("program"), str):
                    (out/"model.js").write_text("export function buildModel(THREE) {\n" + value["draft"]["program"] + "\n}\n")
                print(name,flush=True)
                self.reply(b'{}')
                if name in ("complete","error"):
                    done.put((name,value))
            except Exception as e:
                done.put(("error","Cannot write capture: "+type(e).__name__))
                self.send_error(500)

    with ThreadingHTTPServer(("127.0.0.1",PORT),Handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with (scratch/"native.log").open("w") as log:
            command = [opts.native.resolve()]
            app = subprocess.Popen(command, env=dict(os.environ,ASTRO_STUDIO_TEST_LIBRARY=str(library)), stdout=log,stderr=log)
            try:
                deadline = time.monotonic()+2400
                while time.monotonic()<deadline and app.poll() is None:
                    try:
                        name, result = done.get(timeout=1)
                        if name=="error":
                            raise SystemExit(f"Benchmark stopped: {result}")
                        break
                    except queue.Empty:
                        continue
                else:
                    raise SystemExit("Native benchmark closed or exceeded its deadline.")
            finally:
                if app.poll() is None:
                    app.terminate()
                    try:
                        app.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        app.kill()
                        app.wait()
                server.shutdown()
