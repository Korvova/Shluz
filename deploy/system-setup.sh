#!/bin/bash
# Системные мелочи шлюза. Идемпотентно — запускают install.sh и update.sh.
#   /usr/local/bin/shluz-update   — обновить шлюз из GitHub (откат: shluz-update <версия>)
#   /usr/local/bin/shluz-network  — сетевой адрес шлюза: автоматически (DHCP) или постоянный
#   /usr/local/bin/shluz-info     — версия, состояние, адреса админки и приложения для планшетов
#   /etc/issue                    — адрес админки прямо на экране входа (если подключить монитор)
# Тексты на экране входа и в командах — латиницей: консоль шлюза может не уметь кириллицу.

set -euo pipefail
DIR="/opt/shluz"

make_cmd() {   # имя команды, скрипт в deploy/
    cat > "/usr/local/bin/$1" <<EOF
#!/bin/bash
if [ "\$(id -u)" -ne 0 ]; then exec sudo bash $DIR/deploy/$2 "\$@"; fi
exec bash $DIR/deploy/$2 "\$@"
EOF
    chmod 755 "/usr/local/bin/$1"
}

make_cmd shluz-update update.sh
make_cmd shluz-network network.sh
make_cmd shluz-info info.sh

ports=$(ls /sys/class/net | grep -E '^(en|eth)' || true)
{
    echo 'RMS name-plate gateway  (\n)'
    for p in $ports; do
        echo "  Admin page: http://\\4{$p}/admin    [port $p]"
    done
    echo '  Login: rms     Commands: shluz-info  shluz-network  shluz-update'
    echo
} > /etc/issue

echo "system-setup: OK (shluz-update, shluz-network, shluz-info, /etc/issue)"
