#!/bin/bash
# Обновление шлюза до последней версии из GitHub (данные в server/data сохраняются).
# Запуск на сервере:    sudo bash /opt/shluz/deploy/update.sh
# или с ПК разработки:  ssh shluz 'sudo bash /opt/shluz/deploy/update.sh'

set -euo pipefail
DIR="/opt/shluz"

sudo -u shluz git -C "$DIR" pull --ff-only
cd "$DIR/server"
sudo -u shluz HOME="$DIR" npm ci --omit=dev --no-audit --no-fund
systemctl restart shluz
sleep 2
echo "Версия: $(sudo -u shluz git -C "$DIR" log --oneline -1)"
systemctl is-active shluz
