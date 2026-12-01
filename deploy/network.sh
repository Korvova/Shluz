#!/bin/bash
# shluz-network — сетевой адрес шлюза на объекте: автоматически (DHCP) или постоянный.
#
#   shluz-network            — по шагам: выбрать порт (виден ли в нём кабель), режим, адрес
#   shluz-network --dry-run  — только показать, что будет изменено
#
# Меняет только выбранный порт (netplan set), остальные не трогает.
# В консоли применяется через «netplan try»: если за 120 с не нажать ENTER — настройки откатятся сами
# (защита на случай, если после смены адреса связь со шлюзом потеряна).
# Тексты латиницей: консоль шлюза может не уметь кириллицу.

set -euo pipefail

DRY=0
[ "${1:-}" = "--dry-run" ] && DRY=1

if [ "$(id -u)" -ne 0 ]; then
    echo "Run as administrator: sudo shluz-network"
    exit 1
fi

ORIGIN="00-installer-config"
mapfile -t PORTS < <(ls /sys/class/net | grep -E '^(en|eth)')

echo "RMS gateway — network address setup"
echo
echo "Network ports (plug the customer's LAN cable in first):"
for i in "${!PORTS[@]}"; do
    p=${PORTS[$i]}
    cable=$( [ "$(cat /sys/class/net/$p/carrier 2>/dev/null)" = "1" ] && echo "YES" || echo "no " )
    ips=$(ip -4 -o addr show "$p" | awk '{print $4}' | paste -sd' ' -)
    printf "  %d) %-8s cable: %s  MAC: %s  address: %s\n" $((i + 1)) "$p" "$cable" "$(cat /sys/class/net/$p/address)" "${ips:-none}"
done
echo

read -rp "Port number to configure [1-${#PORTS[@]}]: " n
if ! [[ "$n" =~ ^[0-9]+$ ]] || [ "$n" -lt 1 ] || [ "$n" -gt "${#PORTS[@]}" ]; then
    echo "Wrong number"; exit 1
fi
PORT=${PORTS[$((n - 1))]}

echo
echo "  1) Automatic (DHCP) — the customer's router gives the address."
echo "     Ask the network admin to RESERVE an address for MAC $(cat /sys/class/net/$PORT/address),"
echo "     otherwise the address may change and the tablets will lose the gateway."
echo "  2) Static address — you type it (recommended for the gateway)."
read -rp "Mode [1/2]: " mode

CMDS=()
set_key() { CMDS+=("$1"); }

case "$mode" in
    1)
        set_key "ethernets.$PORT.dhcp4=true"
        set_key "ethernets.$PORT.addresses=NULL"
        set_key "ethernets.$PORT.routes=NULL"
        set_key "ethernets.$PORT.nameservers=NULL"
        SUMMARY="$PORT: automatic address (DHCP)"
        ;;
    2)
        read -rp "Gateway address with mask, e.g. 192.168.1.50/24 : " ADDR
        [[ "$ADDR" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] && ADDR="$ADDR/24"
        if ! [[ "$ADDR" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}/[0-9]{1,2}$ ]]; then
            echo "Wrong address format"; exit 1
        fi
        read -rp "Router (default gateway), e.g. 192.168.1.1, empty = none : " GW
        if [ -n "$GW" ] && ! [[ "$GW" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
            echo "Wrong router address"; exit 1
        fi
        read -rp "DNS server(s) separated by comma, empty = ${GW:-none} : " DNS
        [ -z "$DNS" ] && DNS="$GW"
        set_key "ethernets.$PORT.dhcp4=false"
        set_key "ethernets.$PORT.addresses=[$ADDR]"
        if [ -n "$GW" ]; then set_key "ethernets.$PORT.routes=[{to: default, via: $GW}]"; else set_key "ethernets.$PORT.routes=NULL"; fi
        if [ -n "$DNS" ]; then set_key "ethernets.$PORT.nameservers.addresses=[${DNS// /}]"; else set_key "ethernets.$PORT.nameservers=NULL"; fi
        SUMMARY="$PORT: static $ADDR, router ${GW:-none}, DNS ${DNS:-none}"
        ;;
    *)
        echo "Wrong choice"; exit 1
        ;;
esac
set_key "ethernets.$PORT.optional=true"

echo
echo "Will set: $SUMMARY"
if [ "$DRY" = 1 ]; then
    for c in "${CMDS[@]}"; do printf '  netplan set --origin-hint %s "%s"\n' "$ORIGIN" "$c"; done
    echo "(dry run — nothing changed)"
    exit 0
fi
read -rp "Apply? [y/N]: " ok
[[ "$ok" =~ ^[yY] ]] || { echo "Cancelled"; exit 0; }

BACKUP=/root/netplan-backup-$(date +%Y%m%d-%H%M%S)
cp -a /etc/netplan "$BACKUP"
for c in "${CMDS[@]}"; do
    netplan set --origin-hint "$ORIGIN" "$c"
done
chmod 600 /etc/netplan/*.yaml
if ! netplan generate; then
    echo "Configuration error — restoring the previous one"
    rm -rf /etc/netplan && cp -a "$BACKUP" /etc/netplan
    exit 1
fi

if [ -t 0 ]; then
    echo
    echo "Applying. If everything works, press ENTER within 120 seconds to KEEP the new settings."
    echo "If you do nothing, the old settings come back automatically."
    netplan try --timeout 120 || true
else
    netplan apply
fi

sleep 3
echo
echo "Now:"
ip -4 -o addr show "$PORT" | awk -v p="$PORT" '{print "  " p "  " $4 "   admin: http://" substr($4, 1, index($4, "/") - 1) "/admin"}'
echo "Backup of the old settings: $BACKUP"
