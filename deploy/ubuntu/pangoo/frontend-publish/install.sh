#!/usr/bin/env bash
set -Eeuo pipefail
umask 022
cd -- "$(dirname -- "$0")"
test "$(id -u)" = 0
test "$(systemctl show -p User --value aicrm-pangoo-app.service)" = cs
test "$(systemctl show -p WorkingDirectory --value aicrm-pangoo-app.service)" = /opt/aicrm-pangoo/current/apps/app
test "$(stat -c '%u:%a' .)" = 0:700
sha256sum --strict --quiet -c SHA256SUMS
install -d -o root -g root -m 0755 /usr/local/lib/pangoo-frontend /var/lib/pangoo-frontend /etc/systemd/system/aicrm-pangoo-app.service.d
install -o root -g root -m 0755 frontend.py /usr/local/lib/pangoo-frontend/frontend.py
install -o root -g root -m 0755 publish /usr/local/sbin/pangoo-frontend-publish
printf '%s\n' '[Service]' 'ExecStart=' 'ExecStart=/usr/local/lib/pangoo-frontend/frontend.py serve' > frontend.conf
install -o root -g root -m 0644 frontend.conf /etc/systemd/system/aicrm-pangoo-app.service.d/70-frontend-publish.conf
systemctl daemon-reload
systemctl show aicrm-pangoo-app.service -p ExecStart --value | grep -Fq '/usr/local/lib/pangoo-frontend/frontend.py serve'
printf '%s\n' 'baixin ALL=(root) NOPASSWD: NOSETENV: /usr/local/sbin/pangoo-frontend-publish ""' > sudoers
/usr/sbin/visudo -cf sudoers
install -o root -g root -m 0440 sudoers /etc/sudoers.d/pangoo-frontend-publish
/usr/sbin/visudo -c >/dev/null
printf '%s\n' 'Office Pangoo frontend publisher installed.'
