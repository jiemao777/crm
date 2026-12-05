import json
import hashlib
import ipaddress
import contextlib
import os
import pathlib
import pwd
import grp
import re
import runpy
import secrets
import subprocess as sp
import sys
import time
import urllib.error
import urllib.request
import urllib.parse
import ssl
P=pathlib.Path
root=P(sys.argv[1]).resolve(strict=True)
if os.readlink("/proc/self/ns/net") == os.readlink("/proc/1/ns/net") or os.readlink("/proc/self/ns/mnt") == os.readlink("/proc/1/ns/mnt"):
    raise SystemExit("An isolated network and mount namespace are required")
if not json.loads((root/"manifest.json").read_text()).get("parent_dirs_captured"):
    parents=root.parent/"parent-directories.tar"
    expected=(root.parent/"parents-SHA256.txt").read_text().split()[0]
    if hashlib.sha256(parents.read_bytes()).hexdigest()!=expected:
        raise ValueError("Parent directory metadata checksum mismatch")
    sp.run(["tar","--acls","--xattrs","--numeric-owner","--same-permissions","--overwrite-dir","-xf",parents,"-C",root],check=True)
mesh_unit=(root/"etc/systemd/system/pangoo-pilot-mesh.service").read_text()
isolated_docker=runpy.run_path(str(P(__file__).with_name("restore-docker.py")))["isolated_docker"]
platform_dir=root/"platform"
images=(platform_dir/"agent-images.tar").open("rb")
image_ids=json.loads((platform_dir/"images.json").read_text())
log_dir=root.parent/"restore-service-logs"
log_dir.mkdir(mode=0o700,exist_ok=True)
names=["mesh","api","app","office-https","access","gateway","agent"]
logs=[(log_dir/(n+".log")).open("w") for n in names]
docklog=(log_dir/"test-docker.log").open("w")
base=P("/opt/aicrm-pangoo")
def run(cmd,**kw): return sp.run(cmd,check=True,**kw)
for path in ["/opt/aicrm/runtime","/etc/pangoo-pilot","/usr/local/lib/pangoo-pilot","/opt/aicrm-pangoo"]:
    run(["mount","--bind",root/path.lstrip("/"),path])
if P("/run/docker.sock").exists(): run(["mount","--bind","/dev/null","/run/docker.sock"])
account=pwd.getpwnam("cs")
run(["mount","-t","tmpfs","-o",f"mode=0700,uid={account.pw_uid},gid={account.pw_gid}","tmpfs","/home/cs"])
run(["mount","-t","tmpfs","-o","mode=1777","tmpfs","/tmp"])
gateway_state=P("/tmp/pangoo-pilot-web")
gateway_state.mkdir(mode=0o700)
account=pwd.getpwnam("pangoo-pilot-web")
os.chown(gateway_state,account.pw_uid,account.pw_gid)
def config(path):
    from shlex import split
    out={}
    for line in P(path).read_text().splitlines():
        if not line.strip() or line.lstrip().startswith("#"): continue
        name,raw=line.split("=",1)
        values=split(raw,comments=True)
        out[name.strip()]=values[0] if values else ""
    return out
if sp.run(["ip","route","get","1.1.1.1"],stdout=sp.DEVNULL,stderr=sp.DEVNULL).returncode==0: raise ValueError("External connectivity during recovery")
release=base/"current"
office_config=release/"deploy/ubuntu/pangoo/Caddyfile"
office_site=re.search(r"(?m)^https://([0-9.]+):3300[ \t]+\{[ \t]*$",office_config.read_text())
if not office_site: raise ValueError("Restored office HTTPS address is missing")
office_address=ipaddress.IPv4Address(office_site[1])
run(["ip","addr","replace",f"{office_address}/32","dev","lo"])
binroot=P("/opt/aicrm/runtime")
bun=binroot/"bun-linux-x64/bun"
node=binroot/"node-v24.21.0-linux-x64/bin/node"
pilot=P("/usr/local/lib/pangoo-pilot")
etc=P("/etc/pangoo-pilot")
env={**os.environ,**config(release/".env"),"PATH":f"{node.parent}:{bun.parent}:"+os.environ["PATH"],"NODE_ENV":"production","NODE_EXTRA_CA_CERTS":str(etc/"office-ca.crt")}
for name in ["MAIL_SENDING_ENABLED","MAIL_SEND_QUEUE_ENABLED","MAIL_AUTO_SYNC_ENABLED","AGENT_BACKGROUND_TASKS_ENABLED","CUSTOMER_EXPORT_QUEUE_ENABLED","CUSTOMER_MONITOR_ENABLED"]:
    env[name]="false"
services=[]
runtime=contextlib.ExitStack()
def start(cmd,wd,values,user="cs",docker_access=False):
    if user:
        account=pwd.getpwnam(user)
        groups="--init-groups"
        if docker_access:
            gids=set(os.getgrouplist(user,account.pw_gid))
            gids.add(grp.getgrnam("docker").gr_gid)
            groups="--groups="+",".join(str(gid) for gid in sorted(gids))
        identity=["setpriv",f"--reuid={account.pw_uid}",f"--regid={account.pw_gid}",groups]
        values={**values,"HOME":account.pw_dir,"USER":user,"LOGNAME":user}
        if docker_access:
            run([*identity,"docker","version","--format","{{.Server.Version}}"],cwd=wd,env=values,stdout=logs[len(services)],stderr=sp.STDOUT)
        cmd=[*identity,*cmd]
    services.append(sp.Popen(cmd,cwd=wd,env=values,stdout=logs[len(services)],stderr=sp.STDOUT))
def wait(url,headers=None,ctx=None,expected=200):
    for i in range(480):
        for name,p in zip(names,services):
            if p.poll() is not None: raise RuntimeError(f"{name} exited with {p.returncode} before {url}")
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers=headers or {}),context=ctx,timeout=3) as r:
                if r.status==expected: return
        except urllib.error.HTTPError as e:
            if e.code==expected: return
        except OSError: pass
        time.sleep(1)
    raise RuntimeError("No expected response at "+url)
try:
    import shlex
    docker_root=base/"runtime"/("dr-docker-"+secrets.token_hex(4))
    docker_root.mkdir(mode=0o700)
    runtime.enter_context(isolated_docker(images,image_ids,docker_root,docklog))
    meshcmd=next(line.split("=",1)[1] for line in mesh_unit.splitlines() if line.startswith("ExecStart="))
    start(shlex.split(meshcmd),pilot,{**os.environ,**config(etc/"mesh.env")},False)
    for i in range(30):
        if "10.234.33.1/" in sp.check_output(["ip","-4","addr"],text=True): break
        time.sleep(1)
    else: raise RuntimeError("Restored EasyTier interface missing")
    run(["nft","-f",etc/"filter.nft"])
    start([bun,release/"deploy/ubuntu/pangoo/start-api.ts"],release/"apps/api",env)
    start([node,"node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port","3310"],release/"apps/app",env)
    start([binroot/"caddy/caddy","run","--config",office_config,"--adapter","caddyfile"],release,{**env,"XDG_DATA_HOME":str(base/"data"),"XDG_CONFIG_HOME":str(base/"runtime/settings")})
    start([pilot/"bun",pilot/"access.mjs"],pilot,{**os.environ,**config(etc/"identity.env")},"pangoo-pilot-access")
    start([pilot/"caddy","run","--config",etc/"Caddyfile","--adapter","caddyfile"],pilot,{**os.environ,"XDG_DATA_HOME":str(gateway_state/"data"),"XDG_CONFIG_HOME":str(gateway_state/"config")},"pangoo-pilot-web")
    start([node,"node_modules/eve/bin/eve.js","start","--host","127.0.0.1","--port","2020"],release/"apps/agent",env,docker_access=True)
    ctx=ssl.create_default_context(cafile=str(etc/"office-ca.crt"))
    wait("http://127.0.0.1:3301/health")
    wait("http://127.0.0.1:2020/eve/v1/health")
    wait(f"https://{office_address}:3300/sign-in",ctx=ctx)
    wait("http://10.234.33.1:3343/_pangoo/login",{"Host":"crm.pangoogroup.com"})
    wait("http://10.234.33.1:3343/api/trpc/workspace.members",{"Host":"crm.pangoogroup.com"},expected=401)
    run([pilot/"bun","-e",'''import {SQL} from "bun";const db=new SQL(process.env.PILOT_ACCESS_DATABASE_URL);await db`SELECT id,email from public."externalAccessMember"`;await db.close()'''],env={**os.environ,**config(etc/"identity.env")})
    print("RESTORED: API, agent, HTTPS web, CA, EasyTier interface, nft filter, gateway, gated API, restricted DB login",flush=True)
finally:
    for p in reversed(services): p.terminate()
    for p in services:
        try: p.wait(timeout=10)
        except sp.TimeoutExpired: p.kill();p.wait()
    runtime.close()
    images.close()
    docklog.close()
