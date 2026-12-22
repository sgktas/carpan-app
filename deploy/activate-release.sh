#!/usr/bin/env bash
# Installs one checked release on the server. scripts/release.ts uploads and starts it; do not run it by hand.
# Usage: activate-release.sh RELEASE COMMIT SHA256
# Exit codes: 0 released, 10 refused with nothing live changed, 20 rolled back, 30 rollback failed.
set -euo pipefail
umask 022

readonly ROOT=/opt/carpan
readonly UPLOADS=/var/tmp
readonly BUN=/usr/local/bin/bun
readonly HEALTH_URL=http://127.0.0.1:4301/health
readonly SERVICES=(carpan-api carpan-indexer)
readonly BACKUP_UNIT=carpan-backup.service
# Dependencies need about 1.2 GB; the rest covers the npm cache, the site and a margin.
readonly INSTALL_KB=2097152
readonly MIN_FREE_PERCENT=15
readonly MIN_NODE_MINOR=23

phase=check
release='' commit='' target='' previous='' previous_commit='' upload='' log_file=/dev/null created=0

# Output errors are ignored: a lost ssh connection must not stop the switch or the rollback halfway.
say() {
  printf '%s\n' "$*" >>"$log_file" 2>/dev/null || true
  printf '%s\n' "$*" 2>/dev/null || true
}
refuse() {
  say "REFUSED: $*"
  exit 10
}

list_releases() {
  say "Releases on this server (none is deleted automatically):"
  local folder
  for folder in "$ROOT"/releases/*/; do
    [[ -d $folder ]] || continue
    say "  $(du -sh "$folder" 2>/dev/null | cut -f1)  $(basename "$folder")$([[ $(readlink -f "$folder") == "$previous" ]] && printf '  (live before this release)')"
  done
}

# Same measure as deploy/monitor.ts: space available to the service, as a share of the whole disk.
require_disk() {
  local needed=$1 total='' available='' after
  read -r total available < <(df -Pk "$ROOT/releases" | awk 'NR==2{print $2, $4}') || true
  [[ $total =~ ^[1-9][0-9]*$ && $available =~ ^[0-9]+$ ]] || refuse "the free disk space could not be read"
  after=$((available - needed))
  if ((after * 100 < total * MIN_FREE_PERCENT)); then
    list_releases
    refuse "disk: $((available / 1024)) MB free, about $((needed / 1024)) MB needed; less than ${MIN_FREE_PERCENT}% would stay free"
  fi
}

release_commit() {
  node -e 'try{const c=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).commit;if(/^[0-9a-f]{40}$/.test(c))process.stdout.write(c)}catch{}' "$1/release.json"
}
# Exit codes: 0 usable, 3 a part has another format, 4 no listed account is active, others: not checked. Prints nothing.
# Reads the file as systemd does (last assignment wins, one pair of quotes) and splits as server/adminAccess.ts does.
# Accounts get their IDs only from newId('user'): user_<milliseconds>_<8 hex>. SQLite gives any -wal or -shm file it
# creates as root to the owner of the database, so the services keep their access.
check_admins() {
  (cd / && ENV_FILE=$ROOT/shared/production.env LIVE=$ROOT/current timeout 30 "$BUN" -e '
    try {
      const { readFileSync } = require("node:fs"), { resolve } = require("node:path"), { Database } = require("bun:sqlite");
      const values = {};
      for (const line of readFileSync(process.env.ENV_FILE, "utf8").split(/[\r\n]+/)) {
        const match = /^[ \t]*(ADMIN_USER_IDS|REFBRIDGE_DB_PATH)=(.*)$/.exec(line);
        if (match) values[match[1]] = match[2].trim().replace(/^(["\x27])(.*)\1$/, "$2").trim();
      }
      const ids = (values.ADMIN_USER_IDS ?? "").split(",").map(id => id.trim()).filter(Boolean);
      if (!ids.length || !ids.every(id => /^user_[0-9]+_[0-9a-f]{8}$/.test(id))) process.exit(3);
      if (!values.REFBRIDGE_DB_PATH) process.exit(5);
      const database = new Database(resolve(process.env.LIVE, values.REFBRIDGE_DB_PATH), { readonly: true });
      database.exec("PRAGMA busy_timeout=5000");
      const active = database.query("SELECT 1 FROM users WHERE id=? AND is_demo=0 AND merged_into IS NULL");
      process.exit(ids.some(id => active.get(id)) ? 0 : 4);
    } catch { process.exit(5); }
  ') >/dev/null 2>&1
}
newest_backup() {
  find "$ROOT/shared/backups" -maxdepth 1 -type f -name 'refbridge-*.db' -printf '%f\n' 2>/dev/null | sort | tail -n 1
}

# rename(2) replaces the link in one step, so a request sees the old or the new release and never neither.
point_current_to() {
  local next="$ROOT/.current-$release"
  rm -f -- "$next" && ln -s -- "$1" "$next" && mv -Tf -- "$next" "$ROOT/current" && [[ $(readlink -f "$ROOT/current") == "$1" ]]
}
services_active() {
  local service
  for service in "${SERVICES[@]}"; do systemctl is-active --quiet "$service" || return 1; done
}
# $1 is the commit the API must report; empty for an old release that has none.
healthy() {
  local body attempt
  for ((attempt = 0; attempt < 30; attempt++)); do
    if body=$(curl -fsS --max-time 3 "$HEALTH_URL" 2>/dev/null) &&
      node -e 'try{const h=JSON.parse(process.argv[1]),c=process.argv[2];process.exit(h.ok===true&&h.demoMode===false&&(!c||h.version===c)?0:1)}catch{process.exit(1)}' "$body" "$1"; then
      # A crashing worker is "active" for a moment after each automatic restart, so look twice.
      services_active && sleep 8 && services_active && return 0
    fi
    sleep 2
  done
  return 1
}

rollback() {
  point_current_to "$previous" || return 1
  systemctl restart "${SERVICES[@]}" || return 1
  healthy "$previous_commit"
}

on_exit() {
  local status=$?
  trap - EXIT
  trap '' HUP INT TERM PIPE
  set +e
  if [[ $phase == switched ]]; then
    say "FAILED after the switch (status $status). Returning to $(basename "$previous")."
    if rollback; then
      say "ROLLED BACK: $(basename "$previous") is live and healthy. The new folder stays for inspection: $target"
      status=20
    else
      say "ROLLBACK FAILED: the site may be down. Check now:"
      say "  readlink -f $ROOT/current   (expected $previous)"
      say "  systemctl status ${SERVICES[*]}   and   journalctl -u carpan-api -n 100"
      status=30
    fi
  elif [[ $phase != done ]]; then
    # Only the folder made by this run, which was never live.
    if ((created)) && [[ -n $target && $target == "$ROOT/releases/$release" ]]; then rm -rf -- "$target"; fi
    say "Nothing live was changed."
    status=10
  fi
  if [[ -n $upload ]]; then
    rm -f -- "$upload/package.tar.gz" "$upload/activate-release.sh"
    rmdir -- "$upload" 2>/dev/null
  fi
  exit "$status"
}

main() {
  trap on_exit EXIT
  trap 'exit 130' INT TERM
  trap '' HUP PIPE

  [[ $# -eq 3 && $1 =~ ^[0-9]{8}-[0-9]{6}-[0-9a-f]{7}$ && $2 =~ ^[0-9a-f]{40}$ && $3 =~ ^[0-9a-f]{64}$ && ${1: -7} == "${2:0:7}" ]] || refuse "invalid arguments"
  release=$1 commit=$2
  local sha=$3 here package tool names estimate database_kb before after installed_bun admins=0
  here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
  [[ $here == "$(readlink -f "$UPLOADS")/carpan-release-$release-"* ]] || refuse "the script is not in its upload folder"
  upload=$here
  package=$upload/package.tar.gz

  [[ $(id -u) -eq 0 ]] || refuse "root is required to switch the release and restart the services"
  for tool in awk chown curl df du find flock mv node npm readlink sha256sum systemctl tar timeout "$BUN"; do
    command -v "$tool" >/dev/null || refuse "missing command: $tool$([[ $tool == node || $tool == npm ]] && printf ' (install Node 22 first)')"
  done
  [[ $(node -v 2>/dev/null) =~ ^v22\.([0-9]+)\. && ${BASH_REMATCH[1]} -ge $MIN_NODE_MINOR ]] || refuse "Node 22.$MIN_NODE_MINOR or a later 22.x is required to install the packages; found: $(node -v 2>/dev/null || echo none)"

  exec 9>"$ROOT/.release.lock"
  flock -n 9 || refuse "another release is running"
  [[ -L $ROOT/current ]] || refuse "$ROOT/current is not a symbolic link"
  previous=$(readlink -f "$ROOT/current")
  [[ $previous == "$(readlink -f "$ROOT")/releases/"* && -d $previous ]] || refuse "the live link does not point into the releases folder"
  target=$(readlink -f "$ROOT")/releases/$release
  [[ ! -e $target && ! -L $target ]] || refuse "this release folder already exists: $target"
  (umask 077 && mkdir -p "$ROOT/release-logs" && : >>"$ROOT/release-logs/$release.log")
  log_file=$ROOT/release-logs/$release.log
  previous_commit=$(release_commit "$previous")

  say "Release $release, currently live: $(basename "$previous")"
  systemctl cat "${SERVICES[@]}" "$BACKUP_UNIT" >/dev/null 2>&1 || refuse "a required systemd unit is not installed: ${SERVICES[*]} $BACKUP_UNIT"
  [[ -r $ROOT/shared/production.env ]] || refuse "the shared environment file cannot be read"
  check_admins || admins=$?
  case $admins in
    0) ;;
    3) refuse "ADMIN_USER_IDS is empty or holds a part in another format; it needs account IDs (user_<number>_<8 hex>) separated by commas" ;;
    4) refuse "no ID in ADMIN_USER_IDS is an active account; without one nobody can open the admin pages" ;;
    *) refuse "ADMIN_USER_IDS could not be checked; the accounts in the live database could not be read" ;;
  esac
  [[ $(sha256sum "$package" | cut -d' ' -f1) == "$sha" ]] || refuse "SHA-256 of the uploaded package does not match"

  estimate=$(($(du -sk "$previous" | cut -f1) * 5 / 4))
  ((estimate >= INSTALL_KB)) || estimate=$INSTALL_KB
  database_kb=$(find "$ROOT/shared" -maxdepth 1 -type f -name '*.db*' -printf '%k\n' | awk '{s+=$1}END{print s+0}')
  require_disk $((estimate + database_kb))

  phase=install
  names=$(tar -tzf "$package")
  if grep -Eq '^/|(^|/)\.\.(/|$)' <<<"$names"; then refuse "the package holds an unsafe path"; fi
  mkdir -- "$target"
  created=1
  tar -xzf "$package" -C "$target" --no-same-owner --no-same-permissions
  [[ $(release_commit "$target") == "$commit" && -f $target/dist/index.html && -f $target/package-lock.json ]] || refuse "the package does not hold this commit"
  installed_bun=$("$BUN" --version)
  [[ ! -f $target/.bun-version || $installed_bun == "$(tr -d '[:space:]' <"$target/.bun-version")" ]] || say "WARNING: Bun $installed_bun is installed; this release was tested with $(tr -d '[:space:]' <"$target/.bun-version")."
  say "Installing packages; this takes a few minutes."
  (cd "$target" && timeout 1200 npm ci --omit=dev --ignore-scripts --no-audit --no-fund) >>"$log_file" 2>&1 </dev/null || refuse "npm ci failed; see $log_file"
  chown -R -h carpan:carpan "$target"
  require_disk "$database_kb"

  say "Backing up the database."
  before=$(newest_backup)
  systemctl start "$BACKUP_UNIT" || refuse "the database backup failed; see journalctl -u $BACKUP_UNIT"
  after=$(newest_backup)
  [[ -n $after && $after != "$before" ]] || refuse "the backup service made no new snapshot"
  say "Backup: $after"

  # Set first: an interruption during the switch must also lead to the rollback.
  phase=switched
  point_current_to "$target"
  systemctl restart "${SERVICES[@]}"
  healthy "$commit" || { say "The API did not report healthy with version $commit, or a service stopped."; exit 1; }
  phase=done
  say "RELEASED: $release is live, healthy and reports $commit."
  list_releases
}

main "$@"
exit
