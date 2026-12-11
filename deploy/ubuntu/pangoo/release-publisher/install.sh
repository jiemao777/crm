#!/usr/bin/env bash
set -Eeuo pipefail
umask 022

test "$(id -u)" = 0 || { echo "Run as root (sudo bash install.sh)" >&2; exit 1; }
cd -- "$(dirname -- "$0")"

install -o root -g root -m 0755 pangoo-release /usr/local/sbin/pangoo-release
install -d -o baixin -g baixin -m 0750 /home/baixin/pangoo-releases

tmp_sudoers="$(mktemp)"
trap 'rm -f "$tmp_sudoers"' EXIT
printf '%s\n' 'baixin ALL=(root) NOPASSWD: NOSETENV: /usr/local/sbin/pangoo-release ""' > "$tmp_sudoers"
/usr/sbin/visudo -cf "$tmp_sudoers"
install -o root -g root -m 0440 "$tmp_sudoers" /etc/sudoers.d/pangoo-release
/usr/sbin/visudo -c >/dev/null

echo "Installed /usr/local/sbin/pangoo-release and /etc/sudoers.d/pangoo-release."
