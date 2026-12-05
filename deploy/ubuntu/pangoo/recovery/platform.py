import json
import os
from pathlib import Path
import re
import subprocess as sp
import sys
import tempfile

os.umask(0o077)
dest=Path(sys.argv[1]).resolve()
archive_only=sys.argv[2:]==["--archive-only"]
assert not dest.exists()
secret=sys.stdin.buffer.readline()
assert len(secret.strip())>=32
cache=Path("/opt/aicrm-pangoo/current/apps/agent/.eve/sandbox-cache/docker")
images=["ghcr.io/vercel/eve:latest"]+["eve-sandbox-template:"+p.name for p in cache.rglob("*") if p.is_file() and re.fullmatch(r"eve-sbx-tpl-docker-[0-9a-f-]+",p.name)]
with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
    root=Path(tmp)
    (root/"os-release").write_bytes(Path("/etc/os-release").read_bytes())
    (root/"packages.tsv").write_bytes(sp.check_output(["dpkg-query","-W","-f","${binary:Package}\t${Version}\n"]))
    (root/"images.json").write_text(json.dumps({name:sp.check_output(["docker","image","inspect","--format","{{.Id}}",name],text=True).strip() for name in images}))
    sp.run(["docker","image","save","-o",root/"agent-images.tar",*images],check=True)
    sp.run(["tar","--zstd","-cf",root/"platform.zst","-C",root,"os-release","packages.tsv","images.json","agent-images.tar"],check=True)
    sp.run(["gpg","--batch","--pinentry-mode","loopback","--passphrase-fd","0","--symmetric","--cipher-algo","AES256","--compress-algo","none","-o",root/"platform.gpg",root/"platform.zst"],input=secret,check=True)
    (root/"platform.gpg").rename(dest)
    if archive_only:
        with sp.Popen(["gpg","--batch","--pinentry-mode","loopback","--passphrase-fd","0","--decrypt",dest], stdin=sp.PIPE, stdout=sp.PIPE) as decrypt:
            decrypt.stdin.write(secret)
            decrypt.stdin.close()
            sp.run(["tar","--zstd","-tf","-"],stdin=decrypt.stdout,stdout=sp.DEVNULL,check=True)
            decrypt.stdout.close()
            if decrypt.wait() != 0:
                raise RuntimeError("Platform archive verification failed")
        sys.exit(0)
    sp.run(["gpg","--batch","--pinentry-mode","loopback","--passphrase-fd","0","--decrypt","--output",root/"readback.zst",dest],input=secret,check=True)
    (root/"readback").mkdir()
    sp.run(["tar","--zstd","-xf",root/"readback.zst","-C",root/"readback"],check=True)
    sp.run(["docker","image","load","-i",root/"readback/agent-images.tar"],check=True,stdout=sp.DEVNULL)
    for name,expected in json.loads((root/"readback/images.json").read_text()).items():
        assert sp.check_output(["docker","image","inspect","--format","{{.Id}}",name],text=True).strip()==expected
    print("Platform recovered:",len(images),"images")
