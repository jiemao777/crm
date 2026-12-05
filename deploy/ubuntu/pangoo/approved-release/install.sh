#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
cd -- "$(dirname -- "$0")"
test "$(id -u)" = 0
test "$(stat -c '%u:%a' .)" = 0:700
sha256sum --strict --quiet -c SHA256SUMS
test "$(systemctl show aicrm-pangoo-api.service -p User --value)" = cs
test "$(systemctl show aicrm-pangoo-api.service -p WorkingDirectory --value)" = /opt/aicrm-pangoo/current/apps/api
getent passwd baixin >/dev/null
unit=pangoo-approved-release.service
install -d -o root -g root -m 0755 /etc/pangoo-release /etc/pangoo-release/jobs
exec 8>/etc/pangoo-release/install.lock
flock -n 8
case "$(systemctl show "$unit" -p ActiveState --value)" in active|activating|deactivating) exit 1 ;; esac
dst=$(mktemp -d /etc/pangoo-release/jobs/job-XXXXXXXX)
install -o root -g root -m 0700 run.sh "$dst/run.sh"
if test -d assets; then
    for file in assets/*; do
        test -f "$file" && ! test -L "$file"
        install -o root -g root -m 0644 "$file" "$dst/"
    done
fi
chmod 0755 "$dst"
install -o root -g root -m 0644 "$unit" "/etc/systemd/system/$unit"
printf '%s\n' 'baixin ALL=(root) NOPASSWD: NOSETENV: /usr/bin/systemctl --no-block start pangoo-approved-release.service' > release.sudoers
/usr/sbin/visudo -cf release.sudoers
systemctl daemon-reload
ln -s "$dst" "$dst.link"
mv -Tf -- "$dst.link" /etc/pangoo-release/approved
install -o root -g root -m 0440 release.sudoers /etc/sudoers.d/pangoo-approved-release
/usr/sbin/visudo -c >/dev/null
/usr/bin/systemctl --no-block start "$unit"
echo "Approved office release submitted."
