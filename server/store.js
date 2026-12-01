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

function nextId(data) {
    const ids = Object.keys(data).map(Number).filter(n => Number.isInteger(n));
    return String(ids.length ? Math.max(...ids) + 1 : 1);
}

module.exports = { load, save, nextId };
