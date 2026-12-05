import argparse
import base64
from contextlib import contextmanager
import getpass
import http.cookiejar
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid


HERE = Path(__file__).resolve().parent


@contextmanager
def install_lock(directory):
    with (directory / "install.lock").open("a+b") as lock:
        try:
            if os.name == "nt":
                import msvcrt
                lock.seek(0)
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            raise ValueError("这个实例已有安装进程") from error
        yield


def save(path, state):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def wait_for(url, client, timeout=180):
    deadline = time.monotonic() + timeout
    while True:
        try:
            with client.open(url, timeout=5) as response:
                if response.status == 200:
                    return
        except (OSError, urllib.error.URLError):
            pass
        if time.monotonic() >= deadline:
            raise RuntimeError(f"启动检查超时：{url}")
        time.sleep(2)


def verify_login(client, origin, state, password):
    def post(path, body):
        return urllib.request.Request(origin + path, data=json.dumps(body).encode(), headers={
            "Content-Type": "application/json", "Origin": origin,
        })
    with client.open(post("/api/auth/sign-in/email", {"email": state["email"], "password": password}), timeout=20) as response:
        if json.load(response)["user"]["id"] != state["owner_id"]:
            raise ValueError("登录身份不匹配")
    try:
        with client.open(origin + "/api/trpc/workspace.get", timeout=15) as response:
            workspace = json.load(response)["result"]["data"]
            if workspace["slug"] != state["slug"] or workspace["name"] != state["company"] or workspace["viewerRole"] != "owner":
                raise ValueError("登录后的工作区不匹配")
        page = origin + "/" + state["slug"]
        with client.open(page, timeout=30) as response:
            address = response.geturl()
            if response.status != 200 or not (address == page or address.startswith(page + "/")):
                raise ValueError("工作台未打开，请核对工作区或引导配置")
    finally:
        with client.open(post("/api/auth/sign-out", {}), timeout=10):
            pass


def install(args, directory):
    path = directory / "instance.json"
    settings = {"company": args.company, "email": args.email.lower(), "ip": args.ip, "port": args.port}
    if path.exists():
        state = json.loads(path.read_text(encoding="utf-8"))
        if any(state[key] != value for key, value in settings.items()):
            raise ValueError("实例代号已存在，重试请使用原参数，新公司请使用新代号")
    else:
        state = dict(settings, project="crmblank-" + uuid.uuid4().hex[:16], owner_id=str(uuid.uuid4()),
                     database_secret=secrets.token_hex(32), auth_secret=secrets.token_hex(32),
                     encryption_key=base64.b64encode(secrets.token_bytes(32)).decode(),
                     bridge_secret=secrets.token_hex(32))
        save(path, state)
    origin = f"https://{state['ip']}:{state['port']}"
    env = {k: v for k, v in os.environ.items() if not k.startswith(("COMPOSE_", "CRM_", "DOCKER_CONTEXT", "DOCKER_HOST", "DOCKER_TLS"))}
    if sys.platform == "linux":
        env["DOCKER_HOST"] = "unix:///var/run/docker.sock"
    env.update(CRM_PROJECT=state["project"], CRM_IP=state["ip"], CRM_PORT=str(state["port"]),
               CRM_ORIGIN=origin, CRM_TITLE=state["company"], CRM_EMAIL=state["email"],
               CRM_DB_SECRET=state["database_secret"], CRM_AUTH_SECRET=state["auth_secret"],
               CRM_ENCRYPTION_KEY=state["encryption_key"], CRM_BRIDGE_SECRET=state["bridge_secret"])
    empty = directory / "compose-empty"
    empty.touch(exist_ok=True)
    compose = ["docker", "compose", "--env-file", str(empty), "-f", str(HERE / "compose.yaml"), "-p", state["project"]]
    use_assistant = args.assistant or state.get("assistant", False)
    def run(*command, **options):
        return subprocess.run([*compose, *command], check=True, env=env, **options)

    run("config", "--quiet")
    first = not state.get("complete", False)
    if state.get("slug"):
        subprocess.run(["docker", "volume", "inspect", state["project"] + "_database"], check=True, env=env, stdout=subprocess.DEVNULL)
    if first:
        password = getpass.getpass("新公司管理员密码（12 到 128 个字符）：") if sys.stdin.isatty() else sys.stdin.readline().rstrip("\r\n")
        if not 12 <= len(password) <= 128:
            raise ValueError("管理员密码长度应为 12 到 128 个字符")
        run("build", "api")
        run("up", "-d", "--wait", "db")
        run("run", "--rm", "--no-deps", "-T", "-w", "/srv/crm/packages/db", "api", "node", "node_modules/prisma/build/index.js", "migrate", "deploy")
        payload = dict(ownerId=state["owner_id"], name=state["company"], email=state["email"], password=password)
        result = run("run", "--rm", "--no-deps", "-T", "api", "bun", "scripts/init-company.ts",
                     input=json.dumps(payload).encode(), stdout=subprocess.PIPE)
        state["slug"] = json.loads(result.stdout.splitlines()[-1])["slug"]
        save(path, state)
    services = ["db", "api", "web", "gateway"]
    if use_assistant:
        run("build", "assistant")
        services.append("assistant")
    run("up", "-d", *services)
    if use_assistant:
        run("exec", "-T", "assistant", "node", "-e",
            "for(let i=0;i<90;i++){try{if((await fetch('http://127.0.0.1:2000/eve/v1/health')).ok)process.exit(0)}catch{}await new Promise(r=>setTimeout(r,2000))}process.exit(1)")
    ca = directory / "office-ca.crt"
    for attempt in range(30):
        result = subprocess.run([*compose, "exec", "-T", "gateway", "cat", "/data/caddy/pki/authorities/local/root.crt"],
                                env=env, capture_output=True)
        if result.returncode == 0 and result.stdout.startswith(b"-----BEGIN CERTIFICATE-----"):
            ca.write_bytes(result.stdout)
            break
        if attempt == 29:
            raise RuntimeError("HTTPS 网关未生成 CA，请查看 gateway 日志")
        time.sleep(2)
    client = urllib.request.build_opener(urllib.request.ProxyHandler({}),
        urllib.request.HTTPSHandler(context=ssl.create_default_context(cafile=str(ca))),
        urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    wait_for(origin + "/sign-in", client)
    wait_for(origin + "/api/auth/ok", client)
    if first:
        verify_login(client, origin, state, password)
    state.update(complete=True, assistant=use_assistant)
    save(path, state)
    print(f"工作区：{origin}/{state['slug']}\n管理员：{state['email']}\n浏览器信任证书：{ca}\n实例配置：{path}")


def main():
    parser = argparse.ArgumentParser(description="创建独立的空白公司 CRM 工作区")
    parser.add_argument("--id", required=True, help="实例代号，例如 acme")
    parser.add_argument("--company", required=True, help="公司显示名称")
    parser.add_argument("--email", required=True, help="首位管理员邮箱")
    parser.add_argument("--ip", required=True, help="本机办公室局域网 IPv4 地址")
    parser.add_argument("--port", type=int, default=3443)
    parser.add_argument("--assistant", action="store_true", help="在该公司专用主机启动带 Docker 沙箱的 AI 助手")
    args = parser.parse_args()
    if not re.fullmatch("[a-z][a-z0-9-]{0,31}", args.id) or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", args.email):
        parser.error("请填写有效实例代号和邮箱")
    args.company = args.company.strip()
    if not args.company or len(args.company) > 100 or any(ord(c) < 32 for c in args.company):
        parser.error("公司名称须为 1 到 100 个可显示字符")
    ip = ipaddress.IPv4Address(args.ip)
    networks = ("127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
    if not any(ip in ipaddress.ip_network(network) for network in networks) or not 1 <= args.port <= 65535:
        parser.error("请填写局域网或回环 IPv4 地址和有效端口")
    os.umask(0o077)
    directory = Path.home() / ".local/share/aicrm/companies" / args.id
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with install_lock(directory):
        install(args, directory)


if __name__ == "__main__":
    try:
        main()
    except (KeyError, OSError, RuntimeError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit(f"安装未完成，请修正后使用同一条命令重试。{error}")
