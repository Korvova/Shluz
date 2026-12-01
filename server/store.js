// Простое хранилище: одна коллекция = один JSON-файл в data/ вида { "<id>": {...} }.
// Запись атомарная (временный файл + rename), чтобы при пропаже питания файл не обрезался.

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');

function file(name) {
    return path.join(DATA_DIR, name + '.json');
}

function load(name) {
    try {
        const p = file(name);
        if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (e) {
        console.error(`Ошибка чтения ${name}.json:`, e.message);
    }
    return {};
}

function save(name, data) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const p = file(name);
    const tmp = p + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, p);
}

// Номера никогда не повторяются: счётчик хранится в data/_seq.json.
// Иначе после удаления №2 новая запись снова получит №2 — и старые ссылки
// (место → удалённый участник, планшет → удалённая табличка /plate/2) укажут на чужое.
function nextId(name, data) {
    const seq = load('_seq');
    const ids = Object.keys(data).map(Number).filter(n => Number.isInteger(n));
    const next = Math.max(seq[name] || 0, ids.length ? Math.max(...ids) : 0) + 1;
    seq[name] = next;
    save('_seq', seq);
    return String(next);
}

module.exports = { load, save, nextId };
