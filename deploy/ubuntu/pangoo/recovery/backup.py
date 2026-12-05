import hashlib
import json
import os
import pathlib
import shutil
import subprocess as sp
import sys
import tempfile

P = pathlib.Path
os.umask(0o077)
base = P("/opt/aicrm-pangoo")
current = (base / "current").resolve(strict=True)
assert current.parent == base / "releases"
dest = P(sys.argv[1]).resolve()
if dest.exists() or os.getuid() != 0:
    raise SystemExit("New output path and root required")
key = sys.stdin.buffer.readline().strip()
if len(key) < 32:
    raise SystemExit("Recovery passphrase required on stdin")
def run(*cmd, **kw):
    return sp.run(cmd, check=True, **kw)
def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()
def pg(*args):
    return ["docker","exec","aicrm-pangoo-postgres","sh","-ec",'p="$1"; shift; exec "$p" -U "$POSTGRES_USER" "$@"',"sh",*args]
def data_manifest(roots):
    return {str(p.relative_to("/")):digest(p) for root in roots for p in root.rglob("*") if not p.is_symlink() and p.is_file()}
def agent_source_releases(current, releases):
    agent = current / "apps/agent"
    name = "compiled-agent-manifest.json"
    manifests = [agent / ".output/.eve/compile" / name]
    builds = agent / ".eve/builds"
    if builds.is_symlink() or not builds.resolve().is_relative_to(current):
        raise ValueError("Eve builds must be stored inside the current release")
    for directory, dirs, files in os.walk(builds):
        dirs[:] = [part for part in dirs if part != "node_modules"]
        if name in files:
            manifests.append(P(directory) / name)
    sources = set()
    for manifest in manifests:
        if not manifest.resolve(strict=True).is_relative_to(current):
            raise ValueError("Eve manifest must be stored inside the current release")
        compiled = json.loads(manifest.read_text(encoding="utf-8"))
        agents = [compiled, *(item["agent"] for item in compiled.get("subagents", []))]
        for authored in agents:
            source = P(authored["agentRoot"])
            if not source.is_relative_to(releases) or source == releases:
                raise ValueError(f"Eve authored source is outside the release directory: {source}")
            release = releases / source.relative_to(releases).parts[0]
            if not release.is_dir() or release.resolve(strict=True) != release:
                raise ValueError(f"Eve authored release is not a real release directory: {release}")
            if not source.is_dir() or not source.resolve(strict=True).is_relative_to(release):
                raise ValueError(f"Eve authored source does not resolve inside its release: {source}")
            sources.add(release)
    return sorted(sources)

workflow = (current / "apps/agent/.eve/.workflow-data").resolve(strict=True)
if not workflow.is_relative_to(base):
    raise SystemExit("Inspect external workflow storage")
source_releases = agent_source_releases(current, base / "releases")
paths = [base/"current",current,base/"data",base/"runtime",base/"imports",workflow,P("/etc/pangoo-pilot"),P("/usr/local/lib/pangoo-pilot")]
paths += source_releases
paths += [P("/opt/aicrm/runtime")/p for p in ["node-v24.21.0-linux-x64","bun-linux-x64","caddy"]]
for pattern in ["aicrm-pangoo-*","pangoo-pilot-*"]:
    paths += list(P("/etc/systemd/system").glob(pattern))
paths = list(dict.fromkeys(paths))
parents = sorted({parent for path in paths for parent in path.parents if parent != P("/")})
with tempfile.TemporaryDirectory(prefix="pangoo-backup-",dir=dest.parent) as temp:
    work = P(temp)
    roots = [base/"data",workflow]
    files = data_manifest(roots)
    with (work/"roles.sql").open("wb") as f:
        run(*pg("pg_dumpall","--roles-only"),stdout=f)
    with (work/"crm_pangoo.dump").open("wb") as f:
        run(*pg("pg_dump","-d","crm_pangoo","-Fc","-Z1","--create"),stdout=f)
    image = sp.check_output(["docker","inspect","-f","{{.Config.Image}}","aicrm-pangoo-postgres"],text=True).strip()
    run("docker","image","save","-o",work/"postgres-image.tar",image)
    info = {"release":str(current),"workflow":str(workflow),"agent_source_releases":[str(path) for path in source_releases],
            "postgres_image":image,"data_sha256":files,"parent_dirs_captured":True,
            "dump_sha256":digest(work/"crm_pangoo.dump"),"image_id":sp.check_output(["docker","inspect","-f","{{.Image}}","aicrm-pangoo-postgres"],text=True).strip()}
    (work/"manifest.json").write_text(json.dumps(info,ensure_ascii=False))
    archive = work/"snapshot.tar.zst"
    with archive.open("wb") as out:
        run("tar","--acls","--xattrs","--numeric-owner","--use-compress-program=zstd -T2 -3","-cf","-","-C","/",
            "--no-recursion",*[str(p.relative_to("/")) for p in parents],
            "--recursion",*[str(p.relative_to("/")) for p in paths],
            "-C",work,"roles.sql","crm_pangoo.dump","postgres-image.tar","manifest.json",stdout=out)
    if files != data_manifest(roots) or (base/"current").resolve()!=current:
        raise RuntimeError("Source files changed during capture; retry")
    run("gpg","--batch","--yes","--pinentry-mode","loopback","--passphrase-fd","0","--symmetric","--cipher-algo","AES256","--compress-algo","none","-o",work/"sealed.gpg",archive,input=key+b"\n")
    (work/"sealed.gpg").rename(dest)
    print("sealed",dest.stat().st_size,"bytes,",len(files),"runtime/data files",flush=True)
