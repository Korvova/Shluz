#!/bin/bash
# Обновление шлюза из GitHub. На сервере для этого есть короткая команда (ставит install.sh):
#
#   shluz-update              — обновить до последней версии
#   shluz-update <коммит>     — откатить на указанную версию (например, shluz-update db89e63)
#
# Код на сервере приводится точно к версии из GitHub; данные (server/data) и загруженные
# картинки (server/public/uploads) не трогаются — они вне git.
# Нужен выход в интернет к github.com. Нет связи — шлюз остаётся на текущей версии.

set -euo pipefail

# Всё в функции: bash прочитает её целиком до запуска, и обновление самого
# этого файла во время git reset не сломает выполнение.
main() {
    local DIR="/opt/shluz"
    local TARGET="${1:-origin/main}"
    local as_shluz=(sudo -u shluz)

    if [ "$(id -u)" -ne 0 ]; then
        echo "Запускайте с правами администратора: sudo shluz-update"
        exit 1
    fi

    local OLD NEW
    OLD=$("${as_shluz[@]}" git -C "$DIR" rev-parse --short HEAD)
    echo "Сейчас: $("${as_shluz[@]}" git -C "$DIR" log --oneline -1)"

    echo "Скачиваю обновления с GitHub..."
    if ! "${as_shluz[@]}" git -C "$DIR" fetch --quiet origin; then
        echo "ОШИБКА: нет связи с github.com. Шлюз остаётся на текущей версии и продолжает работать."
        exit 1
    fi

    if ! "${as_shluz[@]}" git -C "$DIR" rev-parse --quiet --verify "$TARGET^{commit}" >/dev/null; then
        echo "ОШИБКА: версия «$TARGET» не найдена."
        exit 1
    fi

    "${as_shluz[@]}" git -C "$DIR" reset --quiet --hard "$TARGET"
    NEW=$("${as_shluz[@]}" git -C "$DIR" rev-parse --short HEAD)

    if [ "$OLD" = "$NEW" ]; then
        echo "Обновлений нет — уже последняя версия."
    else
        echo "Изменения $OLD → $NEW:"
        "${as_shluz[@]}" git -C "$DIR" log --oneline "$OLD..$NEW" 2>/dev/null | sed 's/^/  + /' || true
        "${as_shluz[@]}" git -C "$DIR" log --oneline "$NEW..$OLD" 2>/dev/null | sed 's/^/  − откатано: /' || true
    fi

    echo "Зависимости..."
    (cd "$DIR/server" && "${as_shluz[@]}" HOME="$DIR" npm ci --omit=dev --no-audit --no-fund --loglevel=error)

    # команды и экран входа — из новой версии
    bash "$DIR/deploy/system-setup.sh" >/dev/null || true

    echo "Перезапуск шлюза..."
    systemctl restart shluz
    sleep 2

    local code
    code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8086/login || true)
    if systemctl is-active --quiet shluz && [[ "$code" =~ ^(200|302)$ ]]; then
        echo "ГОТОВО. Работает версия: $("${as_shluz[@]}" git -C "$DIR" log --oneline -1)"
    else
        echo "ВНИМАНИЕ: шлюз не отвечает после обновления. Последние строки журнала:"
        journalctl -u shluz -n 20 --no-pager || true
        echo "Откат на прошлую версию: sudo shluz-update $OLD"
        exit 1
    fi
}

main "$@"
