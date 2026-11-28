#!/usr/bin/env bash
# Wrap an authorized BB10 BAR installer. Installer arguments must target the
# same device as BB10_SSH_TARGET. The BAR path is appended as the final arg.
set -euo pipefail
bar=$(realpath "${1:?usage: BB10_SSH_TARGET=passport install-guarded.sh FILE.bar INSTALLER [OPTIONS...]}")
shift
: "${BB10_SSH_TARGET:?set BB10_SSH_TARGET to a pinned SSH host alias for your device}"
(( $# )) || { echo 'Supply your authenticated BAR installation command.' >&2; exit 2; }
manifest=$(unzip -p "$bar" META-INF/MANIFEST.MF)
grep -Fxq 'Package-Name: com.guyii.tripitaka.bb10' <<<"$manifest"
unzip -tq "$bar"
entries=$(unzip -Z1 "$bar")
if grep -Eiq '\.(db|sqlite|sqlite3)$' <<<"$entries"; then
    echo 'Refusing a BAR containing a scripture database.' >&2; exit 1
fi
ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=5 -- "$BB10_SSH_TARGET" '
    card=/accounts/1000/removable/sdcard
    df -P "$card" | grep -qE "^/dev/emmc/sd[0-9]+t[0-9]+[[:space:]]" &&
    test -s "$card/tripitaka-bb10/tripitaka.db"
' || { echo 'Refusing installation: mounted SD card or scripture database not available.' >&2; exit 1; }
exec "$@" "$bar"
