import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

HOST = "baixin@192.168.0.222"
SSH_OPTS = ["-T", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", "-o", "ServerAliveInterval=15"]


def call_remote(payload: dict) -> None:
    cmd = ["ssh", *SSH_OPTS, HOST, "sudo -kn /usr/local/sbin/pangoo-release"]
    res = subprocess.run(cmd, input=json.dumps(payload).encode("utf-8"))
    sys.exit(res.returncode)


def main() -> None:
    parser = argparse.ArgumentParser(description="Publish full Pangoo releases to office Ubuntu over SSH")
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("status")
    pub = sub.add_parser("publish")
    pub.add_argument("--release", required=True, help="Release name, e.g. pangoo-mail-20261209-r1")
    pub.add_argument("--ref", default="HEAD", help="Git ref to archive (default: HEAD)")
    pub.add_argument("--restart-agent", action="store_true", help="Also restart aicrm-pangoo-agent (agent is always built)")
    rb = sub.add_parser("rollback")
    rb.add_argument("--release", required=True)
    args = parser.parse_args()

    if args.action == "status":
        call_remote({"action": "status"})
    elif args.action == "rollback":
        call_remote({"action": "rollback", "release": args.release})
    elif args.action == "publish":
        repo_root = Path(__file__).resolve().parents[4]
        tarball_name = f"{args.release}.tar.gz"
        with tempfile.TemporaryDirectory() as td:
            tar_path = Path(td) / tarball_name
            subprocess.run(
                ["git", "-C", str(repo_root), "archive", "--format=tar.gz", f"--output={tar_path}", args.ref],
                check=True,
            )
            sha = hashlib.sha256(tar_path.read_bytes()).hexdigest()
            subprocess.run(
                ["scp", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", str(tar_path), f"{HOST}:~/pangoo-releases/{tarball_name}"],
                check=True,
            )
        call_remote(
            {
                "action": "publish",
                "release": args.release,
                "tarball": tarball_name,
                "sha256": sha,
                "restartAgent": bool(args.restart_agent),
            }
        )


if __name__ == "__main__":
    main()
