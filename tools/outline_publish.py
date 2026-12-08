# -*- coding: utf-8 -*-
"""Публикация вики проекта в Outline (https://wiki.rms-group.ru) — по той же культуре, что и в Яндекс Вики.

Проект «Шлюз для именных табличек». Структура: коллекция «Проекты RMS» → документ эпика (index.md) → дочерние:
хроника, требования, приложение для планшета, доступы. Заголовки — TITLES (эмодзи-статус в начале).
Страница «Доступы» (dostupy.md) в git не попадает (репо публичный), но публикуется отсюда в закрытую вики.
Раскраску Яндекс Вики `{green}(текст)` Outline не понимает — оставляем только текст.
Картинки `![подпись](files/x.png =420x0)` загружаются вложениями (один раз на файл, по размеру и имени),
ссылки на свои страницы `/homepage/.../jepik-shljuz-tablichka/<страница>` заменяются на адреса документов в Outline,
остальные ссылки Яндекс Вики — на полные https://wiki.yandex.ru/....
id документов и вложений хранятся в wiki/.outline.json — повторный запуск обновляет те же страницы.

Запуск:  OUTLINE_KEY=<ключ> python tools/outline_publish.py [страница ...]
Ключ — Outline → Настройки → API → «Новый ключ»; в репозиторий не кладём.
"""
import json
import mimetypes
import os
import re
import sys
import urllib.error
import urllib.request
import uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
URL = os.environ.get("OUTLINE_URL", "https://wiki.rms-group.ru")
KEY = os.environ.get("OUTLINE_KEY", "")
COLLECTION = "Проекты RMS"
YANDEX_ROOT = "/homepage/iniciativa.-proekty-rms/jepik-shljuz-tablichka"
# порядок = порядок в дереве; index — сам эпик
PAGES = ["index", "hronika", "t-funkcii-shljuza", "prilozhenie-plansheta", "dostupy"]
TITLES = {
    "index": "⌛Эпик. Шлюз табличка",
    "hronika": "📜Хроника 1",
    "t-funkcii-shljuza": "⌛Т. Функции шлюза",
    "prilozhenie-plansheta": "✅Приложение для планшета",
    "dostupy": "🔒Доступы",
}

HERE = os.path.dirname(os.path.abspath(__file__))
WIKI_DIR = os.path.join(os.path.dirname(HERE), "wiki")
STATE_FILE = os.path.join(WIKI_DIR, ".outline.json")


def api(method, payload):
    req = urllib.request.Request(f"{URL}/api/{method}", data=json.dumps(payload).encode(), method="POST",
                                 headers={"Authorization": f"Bearer {KEY}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        body = e.read().decode(errors="replace")
        if e.code == 404:
            return None
        raise SystemExit(f"Outline {method}: {e.code} {body[:300]}")


def upload(path, state):
    """Вложение: attachments.create → загрузка файла по форме → постоянный адрес."""
    name = os.path.basename(path)
    size = os.path.getsize(path)
    key = f"{name}:{size}"
    if key in state["files"]:
        return state["files"][key]
    ctype = mimetypes.guess_type(name)[0] or "application/octet-stream"
    r = api("attachments.create", {"name": name, "contentType": ctype, "size": size, "preset": "documentAttachment"})["data"]
    upload_url = r["uploadUrl"] if r["uploadUrl"].startswith("http") else URL + r["uploadUrl"]
    boundary = uuid.uuid4().hex
    parts = []
    for k, v in (r.get("form") or {}).items():
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    with open(path, "rb") as f:
        data = f.read()
    parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{name}"\r\n'
                 f'Content-Type: {ctype}\r\n\r\n'.encode() + data + b"\r\n")
    parts.append(f"--{boundary}--\r\n".encode())
    req = urllib.request.Request(upload_url, data=b"".join(parts), method="POST",
                                 headers={"Content-Type": f"multipart/form-data; boundary={boundary}",
                                          "Authorization": f"Bearer {KEY}"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        resp.read()
    url = r["attachment"]["url"]
    state["files"][key] = url
    return url


def strip_colors(text):
    """{green}(текст) → текст; скобки внутри текста учитываются."""
    out, i = [], 0
    pat = re.compile(r"\{(?:green|red|yellow|blue|gray|grey|orange|violet|cyan)\}\(")
    while True:
        m = pat.search(text, i)
        if not m:
            out.append(text[i:])
            return "".join(out)
        out.append(text[i:m.start()])
        depth, j = 1, m.end()
        while j < len(text) and depth:
            depth += {"(": 1, ")": -1}.get(text[j], 0)
            j += 1
        out.append(text[m.end():j - 1] if depth == 0 else text[m.end():j])
        i = j


def convert(text, page_dir, state):
    text = strip_colors(text)
    def img(m):
        alt, src = m.group(1), m.group(2)
        path = os.path.join(page_dir, src) if not os.path.isabs(src) else src
        if not os.path.exists(path):
            path = os.path.join(WIKI_DIR, src)
        return f"![{alt}]({upload(path, state)})" if os.path.exists(path) else m.group(0)
    # картинки: размер Яндекс Вики « =420x0» Outline не понимает — убираем
    text = re.sub(r"!\[([^\]]*)\]\(([^)\s]+)(?:\s+=\d*x\d*)?\)", img, text)

    def attach(m):
        """[подпись](../docs/x.pdf) — локальный файл (PDF, видео) уходит вложением; нет файла — ссылка как есть"""
        label, src = m.group(1), m.group(2)
        if re.match(r"^(https?:|/|#|mailto:)", src):
            return m.group(0)
        path = os.path.normpath(os.path.join(page_dir, src))
        return f"[{label}]({upload(path, state)})" if os.path.isfile(path) else m.group(0)
    text = re.sub(r"(?<!!)\[([^\]]*)\]\(([^)\s]+)\)", attach, text)

    def link(m):
        label, href = m.group(1), m.group(2)
        if href.rstrip("/") == YANDEX_ROOT:
            target = "index"
        elif href.startswith(YANDEX_ROOT + "/"):
            target = href[len(YANDEX_ROOT) + 1:].strip("/")
        else:
            return f"[{label}](https://wiki.yandex.ru{href})"
        doc = state["docs"].get(target)
        return f"[{label}]({URL}{doc['url']})" if doc else f"[{label}](https://wiki.yandex.ru{href})"
    return re.sub(r"(?<!!)\[([^\]]*)\]\((/homepage[^)\s]*)\)", link, text)


def page_file(name):
    for d in (WIKI_DIR, os.path.join(WIKI_DIR, "private")):
        p = os.path.join(d, name + ".md")
        if os.path.exists(p):
            return p
    raise SystemExit(f"нет файла {name}.md")


def main():
    if not KEY:
        raise SystemExit("Не задана переменная окружения OUTLINE_KEY")
    state = {"collection": None, "docs": {}, "files": {}}
    if os.path.exists(STATE_FILE):
        state.update(json.load(open(STATE_FILE, encoding="utf-8")))
    if not state["collection"]:
        cols = api("collections.list", {"limit": 100})["data"]
        col = next((c for c in cols if c["name"] == COLLECTION), None) or api(
            "collections.create", {"name": COLLECTION, "description": "Эпики, хроники и требования проектов RMS",
                                   "permission": "read_write"})["data"]
        state["collection"] = col["id"]
    only = sys.argv[1:] or PAGES
    # два прохода: сначала все документы должны существовать (для ссылок между страницами)
    for name in PAGES:
        if name not in state["docs"]:
            parent = None if name == "index" else state["docs"]["index"]["id"]
            d = api("documents.create", {"title": TITLES[name], "text": "", "collectionId": state["collection"],
                                         **({"parentDocumentId": parent} if parent else {}), "publish": True})["data"]
            state["docs"][name] = {"id": d["id"], "url": d["url"]}
            json.dump(state, open(STATE_FILE, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for name in PAGES:
        if name not in only:
            continue
        path = page_file(name)
        text = open(path, encoding="utf-8").read().replace("\r\n", "\n")
        text = convert(text, os.path.dirname(path), state)
        d = api("documents.update", {"id": state["docs"][name]["id"], "title": TITLES[name], "text": text, "publish": True})
        if d is None:  # документ удалили в Outline — создадим заново при следующем запуске
            state["docs"].pop(name)
            print(f"{name}: документ пропал, перезапустите")
            continue
        state["docs"][name]["url"] = d["data"]["url"]
        json.dump(state, open(STATE_FILE, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(f"{name}: {URL}{d['data']['url']}")


if __name__ == "__main__":
    main()
