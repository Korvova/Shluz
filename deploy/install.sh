#!/bin/bash
# Установка шлюза для именных табличек на чистый Ubuntu Server.
# Запуск на сервере:            sudo bash install.sh
# или с ПК разработки:          ssh shluz 'sudo bash -s' < deploy/install.sh
#
# Что делает: ставит Node.js, nginx, git → клонирует репозиторий в /opt/shluz
# (системный пользователь shluz) → служба systemd «shluz» (порт 8086) → nginx :80 → 8086.
# Повторный запуск безопасен: код подтягивается, данные (server/data) не трогаются.
# После установки откройте http://<адрес>/admin — шлюз попросит создать оператора.

set -euo pipefail

REPO="https://github.com/Korvova/Shluz.git"
DIR="/opt/shluz"
PORT=8086

echo "=== Пакеты: Node.js, npm, nginx, git ==="
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q nodejs npm nginx git curl

echo "=== Пользователь shluz ==="
if ! id shluz >/dev/null 2>&1; then
    useradd --system --home "$DIR" --shell /usr/sbin/nologin shluz
fi

echo "=== Код шлюза ==="
if [ -d "$DIR/.git" ]; then
    sudo -u shluz git -C "$DIR" pull --ff-only
else
    mkdir -p "$DIR"
    chown shluz:shluz "$DIR"
    sudo -u shluz git clone "$REPO" "$DIR"
fi

echo "=== Зависимости Node.js ==="
cd "$DIR/server"
sudo -u shluz HOME="$DIR" npm ci --omit=dev --no-audit --no-fund

echo "=== Служба systemd ==="
tee /etc/systemd/system/shluz.service >/dev/null <<EOF
[Unit]
Description=Шлюз для именных табличек (RMS NC-LCDSRV-WALL-NP)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=shluz
Group=shluz
WorkingDirectory=$DIR/server
ExecStart=/usr/bin/node $DIR/server/server.js
Environment=NODE_ENV=production
Environment=PORT=$PORT
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true

[Install]
WantedBy=multi-user.target
EOF

echo "=== nginx: порт 80 → шлюз ==="
tee /etc/nginx/sites-available/shluz >/dev/null <<EOF
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;

    client_max_body_size 12M;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
# default_server может быть только один: убираем стандартный сайт и сайт панели бронирования, если он был
rm -f /etc/nginx/sites-enabled/default /etc/nginx/sites-enabled/rms-panel
ln -sf /etc/nginx/sites-available/shluz /etc/nginx/sites-enabled/shluz
nginx -t

echo "=== Команда обновления shluz-update ==="
tee /usr/local/bin/shluz-update >/dev/null <<'EOF'
#!/bin/bash
# Обновить шлюз до последней версии из GitHub:   shluz-update
# Откатить на версию:                            shluz-update <коммит>
if [ "$(id -u)" -ne 0 ]; then exec sudo bash /opt/shluz/deploy/update.sh "$@"; fi
exec bash /opt/shluz/deploy/update.sh "$@"
EOF
chmod 755 /usr/local/bin/shluz-update

echo "=== Запуск ==="
systemctl daemon-reload
systemctl enable --now shluz
systemctl restart shluz
systemctl enable nginx
systemctl reload nginx || systemctl restart nginx

sleep 2
systemctl --no-pager --lines=0 status shluz | head -n 3
echo
echo "Шлюз установлен. Админка:"
for ip in $(hostname -I); do echo "  http://$ip/admin"; done
echo "Обновление в будущем: shluz-update"
