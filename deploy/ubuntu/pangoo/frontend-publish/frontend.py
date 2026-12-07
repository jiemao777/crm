#!/usr/bin/python3 -I
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

BASE = Path("/opt/aicrm-pangoo/current")
STATE = Path("/var/lib/pangoo-frontend")
NODE = "/opt/aicrm/runtime/node-v24.21.0-linux-x64/bin/node"
DIST = ".next-pangoo-20261015"
APP = Path("apps/app")
PREFIXES = ("apps/app/app/(app)/", "apps/app/components/", "packages/ui/src/components/", "packages/ui/src/styles/")
BUILD_ENV = ("API_URL", "NEXT_PUBLIC_API_URL", "APP_TITLE", "APP_BUILD_DIR", "AUTH_COOKIE_PREFIX", "APP_URL")


def require(value, message):
    if not value:
        raise ValueError(message)


def active():
    base = BASE.resolve(strict=True)
    record = STATE / "active.json"
    if record.exists():
        choice = json.loads(record.read_text())
        if choice["base"] == str(base):
            return STATE / choice["release"]
    return base


def build_id(root):
    result = (root / APP / DIST / "BUILD_ID").read_text().strip()
    require(re.fullmatch(r"[A-Za-z0-9_-]{1,100}", result), "Unexpected build ID")
    return result


def ui_file(root, name):
    require(isinstance(name, str) and name.startswith(PREFIXES), "Outside frontend paths")
    require(not set(name.split("/")) & {"", ".", "..", "api", "node_modules"}, "Invalid path")
    path = root / name
    require(path.suffix in (".css", ".tsx") and path.resolve(strict=True) == path and path.is_file(), "Expected an existing UI source file")
    return path


def cache_fonts(src, dst):
    assets = src / APP / DIST / "static"
    cache = dst / ".frontend-fonts"
    cache.mkdir(exist_ok=True)
    faces = {}
    stylesheets = [*assets.glob("css/*.css"), *assets.glob("chunks/*.css")]
    for css in sorted(stylesheets, key=lambda path: path.name):
        for face in re.findall(r"@font-face\s*\{[^}]+\}", css.read_text(encoding="utf-8")):
            if not re.search(r"""font-family:\s*(["']?)Geist Mono\1\s*[;}]""", face):
                continue
            match = re.search(r"""url\((["']?)(?:/_next/static/media/|\.\./media/)([A-Za-z0-9._-]+\.woff2)\1\)""", face)
            require(match, "Expected a locally served Geist Mono font")
            filename = match[2]
            require(".." not in filename, "Invalid Geist Mono font filename")
            font = cache / filename
            shutil.copyfile(assets / "media" / filename, font)
            subset = "latin" if ".p." in filename else "other"
            face = face.replace(match[0], f"url({font.as_posix()})").replace(")format(", ") format(")
            face = face.replace("src:url(", "\nsrc: url(")
            faces[filename] = f"/* {subset} */\n{face}"
    require(any(".p." in name for name in faces), "Preloaded Geist Mono font missing")
    url = "https://fonts.googleapis.com/css2?family=Geist+Mono:wght@100..900&display=swap"
    (cache / "responses.json").write_text(json.dumps({url: "\n".join(faces.values())}))


def prepare(dst, request):
    src = active()
    require(build_id(src) == request["base_build"], "Source build has changed")
    replacements = []
    for item in request["files"]:
        path = ui_file(src, item["path"])
        original = path.read_bytes()
        content = item["content"].encode("utf-8")
        require(hashlib.sha256(original).hexdigest() == item["sha256"], "Source digest mismatch: " + item["path"])
        if path.suffix == ".tsx":
            for data in (original, content):
                require(re.match(rb"""\s*["']use client["'];?\s""", data), "Expected a client component")
        replacements.append((item["path"], content))
    require(len(set(name for name, _ in replacements)) == len(replacements), "Duplicate UI source")
    subprocess.run(["/usr/bin/rsync", "-aH", "--no-owner", "--no-group", "--exclude=.env*", "--exclude=.git", "--exclude=.next*", "--exclude=/apps/agent", "--exclude=/.scratch", "--exclude=/.pi-runtime", "--exclude=/data", str(src) + "/", str(dst) + "/"], check=True)
    for name, data in replacements:
        ui_file(dst, name).write_bytes(data)
    cache_fonts(src, dst)
    public = subprocess.check_output([NODE, "-e", 'const e=require("node:util").parseEnv(require("node:fs").readFileSync(process.argv[1],"utf8"));console.log(JSON.stringify(Object.fromEntries(process.argv.slice(2).filter(k=>k in e).map(k=>[k,e[k]]))))', str(BASE / ".env"), *BUILD_ENV], text=True)
    config = json.loads(public)
    require(config.get("APP_BUILD_DIR") == DIST and (config.get("API_URL") or config.get("NEXT_PUBLIC_API_URL")), "Office build settings missing")
    (dst / ".frontend-build.json").write_text(json.dumps(config))


def probe(url, status=200):
    try:
        with urllib.request.urlopen(url, timeout=3) as response:
            return response.status == status
    except urllib.error.HTTPError as error:
        return error.code == status
    except OSError:
        return False


def build(dst):
    config = json.loads((dst / ".frontend-build.json").read_text())
    env = os.environ.copy()
    env.update(config, NODE_ENV="production", NEXT_TELEMETRY_DISABLED="1",
               NEXT_FONT_GOOGLE_MOCKED_RESPONSES=str(dst / ".frontend-fonts" / "responses.json"),
               DATABASE_URL="postgresql://build@127.0.0.1:1/build_only",
               MAIL_SENDING_ENABLED="false", MAIL_AUTO_SYNC_ENABLED="false",
               MAIL_SEND_QUEUE_ENABLED="false", AGENT_BACKGROUND_TASKS_ENABLED="false",
               NODE_OPTIONS="--max-old-space-size=4096", RAYON_NUM_THREADS="2", UV_THREADPOOL_SIZE="2")
    env["PATH"] = str(Path(NODE).parent) + ":/opt/aicrm/runtime/bun-linux-x64:/usr/bin:/bin"
    app = dst / APP
    cmd = [NODE, "node_modules/next/dist/bin/next"]
    subprocess.run([*cmd, "build", "--webpack"], cwd=app, env=env, check=True)
    version = build_id(dst)
    routes = json.loads((app / DIST / "server/app-paths-manifest.json").read_text())
    pending = (app / "app/api/mail-pending").is_dir()
    require("/api/pangoo-operations/route" in routes and (not pending or any(k.startswith("/api/mail-pending/") for k in routes)), "Office routes missing")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    host = f"http://127.0.0.1:{port}"
    server = subprocess.Popen([*cmd, "start", "--hostname", "127.0.0.1", "--port", str(port)], cwd=app, env=env)
    try:
        for _ in range(45):
            if server.poll() is not None:
                raise RuntimeError("Candidate exited")
            if probe(host + "/sign-in") and probe(f"{host}/_next/static/{version}/_buildManifest.js"):
                return
            time.sleep(1)
        raise RuntimeError("Candidate did not become healthy")
    finally:
        server.terminate()
        server.wait(timeout=15)


def live(version):
    require(re.fullmatch(r"[A-Za-z0-9_-]{1,100}", version), "Invalid build ID")
    office = "https://192.168.0.222:3300"
    os.environ["SSL_CERT_FILE"] = "/opt/aicrm-pangoo/data/caddy/pki/authorities/local/root.crt"
    checks = [(office + "/sign-in", 200), (office + f"/_next/static/{version}/_buildManifest.js", 200),
              (office + "/api/pangoo-operations", 401), ("http://127.0.0.1:3301/health", 200)]
    for _ in range(35):
        if all(probe(url, code) for url, code in checks):
            return
        time.sleep(1)
    raise RuntimeError("Office HTTPS or API health check failed")


def main():
    mode, *args = sys.argv[1:]
    if mode == "serve":
        os.chdir(active() / APP)
        os.execv(NODE, [NODE, "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3310"])
    elif mode == "id":
        print(build_id(Path(args[0]) if args else active()))
    elif mode == "source":
        sys.stdout.buffer.write(ui_file(active(), args[0]).read_bytes())
    elif mode == "prepare":
        prepare(Path(args[0]), json.load(sys.stdin))
    elif mode == "build":
        build(Path(args[0]))
    elif mode == "live":
        live(args[0])
    else:
        raise ValueError("Unknown operation")


if __name__ == "__main__":
    main()
