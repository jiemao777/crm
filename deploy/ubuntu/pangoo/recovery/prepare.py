import argparse
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def checked_archive(backup, filename, checksum):
    fields = (backup / checksum).read_text(encoding="utf-8-sig").split()
    if len(fields) != 2 or fields[1].removeprefix("*") != filename:
        raise ValueError(f"校验清单未指定 {filename}")
    archive = backup / filename
    if not re.fullmatch("[a-fA-F0-9]{64}", fields[0]) or sha256(archive) != fields[0].lower():
        raise ValueError(f"{filename} SHA-256 不一致")
    return archive


def unpack(archive, directory, password):
    tar = ["tar", "--acls", "--xattrs", "--numeric-owner", "--same-permissions", "-C", directory]
    if password is None:
        subprocess.run([*tar, "--overwrite-dir", "-xf", archive], check=True)
        return
    command = ["gpg", "--batch", "--pinentry-mode", "loopback", "--passphrase-fd", "0", "--decrypt", archive]
    with subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE) as decrypt:
        try:
            decrypt.stdin.write(password + b"\n")
            decrypt.stdin.close()
            subprocess.run([*tar, "--zstd", "-xf", "-"], stdin=decrypt.stdout, check=True)
        finally:
            decrypt.stdout.close()
        if decrypt.wait() != 0:
            raise ValueError(f"{archive.name} 解密校验失败")


def prepare(backup, destination, password):
    main = checked_archive(backup, "snapshot.gpg", "SHA256.txt")
    platform = checked_archive(backup, "platform.gpg", "platform-SHA256.txt")
    destination.mkdir(mode=0o700)
    marker = destination / ".pangoo-incomplete"
    marker.touch(mode=0o600)
    unpack(main, destination, password)
    manifest = json.loads((destination / "manifest.json").read_text())
    if "agent_source_releases" not in manifest:
        unpack(checked_archive(backup, "agent-source.gpg", "agent-source-SHA256.txt"), destination, password)
    if not manifest.get("parent_dirs_captured"):
        unpack(checked_archive(backup, "parent-directories.tar", "parents-SHA256.txt"), destination, None)
    platform_dir = destination / "platform"
    platform_dir.mkdir(mode=0o700)
    unpack(platform, platform_dir, password)
    for relative, expected in manifest["data_sha256"].items():
        path = (destination / relative).resolve(strict=True)
        if not path.is_relative_to(destination) or sha256(path) != expected:
            raise ValueError(f"恢复文件校验失败：{relative}")
    if sha256(destination / "crm_pangoo.dump") != manifest["dump_sha256"]:
        raise ValueError("数据库备份校验失败")
    for path in ("roles.sql", "postgres-image.tar", "platform/agent-images.tar", "platform/images.json"):
        if not (destination / path).is_file():
            raise ValueError(f"缺少恢复材料：{path}")
    marker.rename(destination / ".pangoo-prepared")
    print(f"已备齐发布文件、数据库和平台镜像，核对 {len(manifest['data_sha256'])} 个数据文件。目录：{destination}")


def main():
    parser = argparse.ArgumentParser(description="从可信 Pangoo 备份解包到新目录，供换机安装使用")
    parser.add_argument("backup", type=Path, help="包含 snapshot.gpg 和校验文件的备份目录")
    parser.add_argument("destination", type=Path, help="新建的暂存目录，其父目录应已存在")
    args = parser.parse_args()
    if sys.platform != "linux" or os.geteuid() != 0:
        parser.error("请在目标 Ubuntu 上用 sudo 执行，以保留文件属主和权限")
    dest = args.destination.absolute()
    if dest.exists() or dest.is_symlink():
        parser.error(f"暂存目录已存在：{dest}。请指定新的目录")
    os.umask(0o077)
    key = getpass.getpass("恢复口令：").encode() if sys.stdin.isatty() else sys.stdin.buffer.readline().rstrip(b"\r\n")
    if not key:
        parser.error("恢复口令为空")
    prepare(args.backup.resolve(strict=True), dest.resolve(), key)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, subprocess.CalledProcessError) as error:
        sys.exit(f"准备失败：{error}")
