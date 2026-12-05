import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser(description="Publish office Pangoo frontend updates over SSH")
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("status")
    source = commands.add_parser("source")
    source.add_argument("path")
    source.add_argument("output", type=Path)
    for action in ("publish", "rebuild", "rollback"):
        command = commands.add_parser(action)
        command.add_argument("--base-build", required=True)
        if action == "publish":
            command.add_argument("--file", nargs=3, action="append", required=True, metavar=("OFFICE_PATH", "ORIGINAL", "UPDATED"))
    args = parser.parse_args()
    request = {"action": args.action}
    if hasattr(args, "base_build"):
        request["base_build"] = args.base_build
    if args.action == "source":
        request["path"] = args.path
        if args.output.exists():
            parser.error("Choose a new file for the original source")
    if args.action == "publish":
        request["files"] = [{"path": name, "sha256": hashlib.sha256(Path(original).read_bytes()).hexdigest(),
                             "content": Path(updated).read_text(encoding="utf-8")} for name, original, updated in args.file]
    ssh = ["ssh", "-T", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", "-o", "ServerAliveInterval=15",
           "baixin@192.168.0.222", "sudo -kn /usr/local/sbin/pangoo-frontend-publish"]
    result = subprocess.run(ssh, input=json.dumps(request).encode(), stdout=subprocess.PIPE if args.action == "source" else None)
    if result.returncode:
        sys.exit(result.returncode)
    if args.action == "source":
        with args.output.open("xb") as output:
            output.write(result.stdout)


if __name__ == "__main__":
    main()
