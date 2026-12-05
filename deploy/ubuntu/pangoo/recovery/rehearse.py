import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess as sp
import sys
import time
import tempfile

os.umask(0o077)
if os.getuid() != 0: raise SystemExit("Run as root")
archive = Path(sys.argv[1]).resolve(strict=True)
parent = archive.parent
key = sys.stdin.buffer.readline().strip()
tag = "pangoo-dr-"+secrets.token_hex(5)
report = {"isolation":"dedicated PostgreSQL container, no network or published ports"}
def run(args, **kw): return sp.run(args,check=True,**kw)
def digest(p):
    with p.open("rb") as f: return hashlib.file_digest(f,"sha256").hexdigest()
def extract(encrypted, root):
    with sp.Popen(["gpg","--batch","--pinentry-mode","loopback","--passphrase-fd","0","--decrypt",encrypted],stdin=sp.PIPE,stdout=sp.PIPE) as decrypt:
        decrypt.stdin.write(key+b"\n")
        decrypt.stdin.close()
        try:
            run(["tar","--zstd","--acls","--xattrs","--numeric-owner","--same-permissions","-xf","-","-C",root],stdin=decrypt.stdout)
        finally:
            decrypt.stdout.close()
        if decrypt.wait()!=0: raise RuntimeError("Archive decryption failed")
with tempfile.TemporaryDirectory(prefix=tag+"-",dir=parent) as temp:
    root = Path(temp)
    print("Decrypting and restoring into isolated staging",flush=True)
    extract(archive,root)
    meta = json.loads((root/"manifest.json").read_text())
    if "agent_source_releases" not in meta:
        supplement=parent/"agent-source.gpg"
        if digest(supplement)!=(parent/"agent-source-SHA256.txt").read_text().split()[0]:
            raise ValueError("Agent release supplement checksum mismatch")
        extract(supplement,root)
    platform=parent/"platform.gpg"
    if digest(platform)!=(parent/"platform-SHA256.txt").read_text().split()[0]:
        raise ValueError("Platform supplement checksum mismatch")
    platform_dir=root/"platform"
    platform_dir.mkdir()
    extract(platform,platform_dir)
    for name,expected in meta["data_sha256"].items():
        if digest(root/name)!=expected: raise ValueError("Restored file digest mismatch")
    assert digest(root/"crm_pangoo.dump")==meta["dump_sha256"]
    report["filesVerified"] = len(meta["data_sha256"])
    print("Verified",report["filesVerified"],"files and the database dump",flush=True)
    pgdir=root/"test-postgres"
    pgdir.mkdir()
    run(["docker","image","load","-i",root/"postgres-image.tar"],stdout=sp.DEVNULL)
    assert sp.check_output(["docker","image","inspect","--format","{{.Id}}",meta["postgres_image"]],text=True).strip()==meta["image_id"]
    run(["docker","run","-d","--name",tag,"--network","none","-e","POSTGRES_USER=restore_initializer","-e","POSTGRES_PASSWORD="+secrets.token_urlsafe(30),"-v",str(pgdir)+":/var/lib/postgresql/data","-v",str(root/"crm_pangoo.dump")+":/restore.dump:ro",meta["image_id"],"postgres","-p","55460"],stdout=sp.DEVNULL)
    try:
        for _ in range(90):
            if sp.run(["docker","exec",tag,"pg_isready","-h","127.0.0.1","-p","55460"],stdout=sp.DEVNULL).returncode==0: break
            time.sleep(1)
        def admin_args(program, db):
            return ["docker","exec","-i",tag,program,"-p","55460","-U","restore_initializer","-d",db]
        with (root/"roles.sql").open("rb") as f:
            run(admin_args("psql","postgres")+["-Xq","-v","ON_ERROR_STOP=1"],stdin=f,stdout=sp.DEVNULL)
        print("Restoring PostgreSQL data and ACLs",flush=True)
        run(["bash",Path(__file__).with_name("restore-db.sh"),tag,"55460","restore_initializer","/restore.dump"])
        def query(sql):
            return sp.check_output(admin_args("psql","crm_pangoo")+["-XqAt","-c",sql],text=True).strip()
        report["counts"] = {t:int(query('select count(*) from "'+t+'"')) for t in ["member","company","supplier","paymentRequest","emailMessage","salesOrder","receipt"]}
        report["allowed"] = query('select string_agg(email,\',\' order by email) from "externalAccessMember"')
        assert report["allowed"] == query('''select string_agg(lower(u.email),',' order by lower(u.email)) from member m join "user" u on u.id=m."userId" where m."organizationId"='workspace' and m."externalAccessAllowed" and u."emailVerified" and u."disabledAt" is null''')
        assert query("""select has_table_privilege('pangoo_gate_reader','"externalAccessMember"','select') and not has_table_privilege('pangoo_gate_reader','member','update')""")=="t"
        pid=sp.check_output(["docker","inspect","--format","{{.State.Pid}}",tag],text=True).strip()
        smoke=Path(__file__).with_name("restore-smoke.py")
        invocation=["nsenter","-t",pid,"-n","unshare","--mount","--propagation","private",sys.executable,smoke,root]
        print("PostgreSQL restored, starting isolated services",flush=True)
        original=digest(smoke)
        if sp.run(invocation).returncode:
            print("Smoke check failed; diagnostic logs available. Waiting up to five minutes for a corrected smoke script.",flush=True)
            for _ in range(60):
                if digest(smoke)!=original: break
                time.sleep(5)
            run(invocation)
        report["applicationSmoke"]="passed"
    finally:
        run(["docker","rm","-f",tag],stdout=sp.DEVNULL)
    (parent/"restore-report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
    print(json.dumps(report,ensure_ascii=False),flush=True)
