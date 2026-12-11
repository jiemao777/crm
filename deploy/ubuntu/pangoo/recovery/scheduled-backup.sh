#!/bin/bash
set -Eeuo pipefail
umask 077
export LC_ALL=C TZ=Asia/Shanghai

mode=${1:?Specify daily or weekly}
case "$mode" in
  daily) minimum_free=$((45 * 1024**3));;
  weekly) minimum_free=$((90 * 1024**3));;
  *) exit 2;;
esac

target=/srv/backups
project=/srv/project-data
base=/opt/aicrm-pangoo
key=/etc/pangoo-backup/recovery.key
tools=/usr/local/lib/pangoo-backup
target_uuid=$(findmnt -nro UUID -M "$target" || true)
test "$target_uuid" = 03b111fb-ba7a-4966-a5eb-70c773c1ed90 || {
  echo "Unexpected backup mount UUID at $target: ${target_uuid:-<unmounted>}" >&2
  exit 1
}
project_uuid=$(findmnt -nro UUID -M "$project" || true)
test "$project_uuid" = a380f119-360d-4a9f-8aa9-5199b0664b8b || {
  echo "Unexpected project mount UUID at $project: ${project_uuid:-<unmounted>}" >&2
  exit 1
}
cd "$target"
exec 9>"$target/.pangoo-backup.lock"
flock -w 7200 9
free=$(df -B1 --output=avail . | tail -1)
if (( free < minimum_free )); then
  echo "Insufficient free space on the backup filesystem: $free bytes" >&2
  exit 1
fi

store=$target/pangoo
install -d -m 0700 "$store"/{work,weekly,restic-cache,gnupg}
export TMPDIR=$store/work GNUPGHOME=$store/gnupg
export RESTIC_REPOSITORY=$store/restic RESTIC_PASSWORD_FILE=$key RESTIC_CACHE_DIR=$store/restic-cache
gpg_args=(--batch --pinentry-mode loopback --passphrase-file "$key")
release=$(readlink -e "$base/current") || {
  echo "Failed to resolve current release symlink: $base/current" >&2
  exit 1
}
test "$(dirname "$release")" = "$base/releases" || {
  echo "Unexpected current release path: $release" >&2
  exit 1
}
workflow_path="$release/apps/agent/.eve/.workflow-data"
workflow=$(readlink -e "$workflow_path") || {
  echo "Missing agent workflow data directory: $workflow_path" >&2
  exit 1
}
test -d "$workflow" || {
  echo "Agent workflow data path is not a directory: $workflow" >&2
  exit 1
}

pg() {
  docker exec aicrm-pangoo-postgres sh -ec 'p=$1; shift; exec nice -n 15 "$p" -U "$POSTGRES_USER" "$@"' sh "$@"
}

if [[ "$mode" == daily ]]; then
  if [[ ! -f "$RESTIC_REPOSITORY/config" ]]; then
    restic init --repository-version 2
  fi
  staging=$store/work/daily
  install -d -m 0700 "$staging"
  trap 'rm -f -- "$staging/crm_pangoo.dump" "$staging/roles.sql"' EXIT
  pg pg_dumpall --roles-only > "$staging/roles.sql"
  pg pg_dump -d crm_pangoo -Fc -Z0 --create > "$staging/crm_pangoo.dump"
  test -s "$staging/roles.sql"
  docker exec -i aicrm-pangoo-postgres pg_restore -l < "$staging/crm_pangoo.dump" > /dev/null
  test "$(readlink -e "$base/current")" = "$release"
  units=(/etc/systemd/system/aicrm-pangoo-*.service /etc/systemd/system/pangoo-pilot-*.service)
  restic backup --tag pangoo-daily --compression auto --one-file-system -- \
    "$staging/roles.sql" "$staging/crm_pangoo.dump" "$base/data" "$base/runtime" \
    "$workflow" "$release/.env" "$project" /etc/pangoo-pilot /usr/local/lib/pangoo-pilot "${units[@]}"
  restic check
  restic forget --tag pangoo-daily --group-by host,tags --keep-daily 7
  exit 0
fi

stamp=$(date +%Y%m%dT%H%M%S)
work=$(mktemp -d "$store/weekly/.partial.XXXXXX")
trap 'rm -rf --one-file-system -- "$work"' EXIT
python3 "$tools/backup.py" "$work/snapshot.gpg" < "$key"
python3 "$tools/platform.py" "$work/platform.gpg" --archive-only < "$key"
tar --acls --xattrs --numeric-owner --one-file-system --zstd -cf - -C "$project" . |
  gpg "${gpg_args[@]}" --symmetric --cipher-algo AES256 --compress-algo none -o "$work/project-data.gpg"
for archive in snapshot project-data; do
  gpg "${gpg_args[@]}" --decrypt "$work/$archive.gpg" | tar --zstd -tf - > /dev/null
done
(
  cd "$work"
  sha256sum snapshot.gpg > SHA256.txt
  sha256sum platform.gpg > platform-SHA256.txt
  sha256sum project-data.gpg > project-data-SHA256.txt
)
install -m 0600 -t "$work" "$tools"/{prepare.py,restore-db.sh,换机恢复.md}
touch "$work/.complete"
sync -f "$work"
mv -T -- "$work" "$store/weekly/$stamp"
sync -f "$store/weekly"
echo "Verified independent backup: $store/weekly/$stamp"
mapfile -t weeks < <(
  find "$store/weekly" -regextype posix-extended -maxdepth 1 -type d \
    -regex '.*/[0-9]{8}T[0-9]{6}' -exec test -f '{}/.complete' ';' -print | sort -r
)
for expired in "${weeks[@]:4}"; do
  rm -rf --one-file-system -- "$expired"
done
if [[ -f "$RESTIC_REPOSITORY/config" ]]; then
  restic prune
fi
