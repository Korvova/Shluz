#!/bin/bash
# shluz-info — что за шлюз, работает ли, по каким адресам открыть админку.

DIR="/opt/shluz"

echo "RMS name-plate gateway"
echo "  Version : $(sudo -u shluz git -C "$DIR" log -1 --format='%h  %cd' --date=format:'%Y-%m-%d %H:%M' 2>/dev/null || echo '?')"
echo "  Service : $(systemctl is-active shluz)"
echo "  Time    : $(date '+%Y-%m-%d %H:%M %Z')"
echo "  Disk    : $(df -h / | awk 'NR==2 {print $4 " free of " $2}')"
echo
echo "Network ports:"
first_ip=""
for p in $(ls /sys/class/net | grep -E '^(en|eth)'); do
    cable=$( [ "$(cat /sys/class/net/$p/carrier 2>/dev/null)" = "1" ] && echo "YES" || echo "no " )
    mode=$(grep -q "dhcp4: true" /run/systemd/network/*"$p"*.network 2>/dev/null && echo "DHCP" || echo "static")
    ips=$(ip -4 -o addr show "$p" | awk '{print $4}' | paste -sd' ' -)
    printf "  %-8s cable: %s  mode: %-6s  MAC: %s  address: %s\n" "$p" "$cable" "$mode" "$(cat /sys/class/net/$p/address)" "${ips:-none}"
    for a in $ips; do
        ip=${a%/*}
        echo "           admin: http://$ip/admin"
        [ -z "$first_ip" ] && first_ip=$ip
    done
done
echo
if [ -n "$first_ip" ]; then
    echo "Tablet app (APK): http://$first_ip/apk/shluz-plate.apk"
    echo "Plate page      : http://$first_ip/plate/<number>"
fi
echo "Change address  : shluz-network     Update: shluz-update"
