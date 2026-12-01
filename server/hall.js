// План зала и рабочие места — таблички (требования 461–464), страница таблички (458).
//
// Один зал на шлюз: картинка плана в public/uploads, путь к ней в data/settings.json.
// Место (табличка) — data/places.json: { id, name, x, y, personId }.
//   x, y — положение метки на плане в долях 0..1 (null — метка ещё не поставлена).
//   personId — кто здесь сидит (null — свободно). Один человек — одно место:
//   при посадке на новое место прежнее освобождается (это и есть пересадка, 464).
// Страница таблички /plate/<id> открывается без входа: её адрес прописывают в планшет.

const fs = require('fs');
const path = require('path');
const multer = require('multer');
const store = require('./store');
const design = require('./design');

const UPLOADS = path.join(__dirname, 'public', 'uploads');
const collator = new Intl.Collator('ru', { sensitivity: 'base', numeric: true });

const planUpload = multer({
    storage: multer.diskStorage({
        destination: (req, file, cb) => {
            fs.mkdirSync(UPLOADS, { recursive: true });
            cb(null, UPLOADS);
        },
        filename: (req, file, cb) => {
            cb(null, `plan_${Date.now()}${path.extname(file.originalname).toLowerCase()}`);
        }
    }),
    limits: { fileSize: 15 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const ok = /\.(jpe?g|png|webp|gif)$/i.test(file.originalname) && /^image\//.test(file.mimetype);
        cb(ok ? null : new Error('План — картинка: jpg, png, webp или gif'), ok);
    }
});

function text(value, max) {
    return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function coord(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    if (!Number.isFinite(n)) return undefined;
    return Math.min(1, Math.max(0, Math.round(n * 10000) / 10000));
}

function removeUpload(webPath) {
    if (!webPath || !webPath.startsWith('/uploads/')) return;
    const file = path.join(UPLOADS, path.basename(webPath));
    fs.promises.unlink(file).catch(() => {});
}

// Место + данные человека; если человека удалили — место считается свободным
function view(place, people) {
    const person = place.personId ? people[place.personId] : null;
    return {
        id: place.id,
        name: place.name,
        x: place.x ?? null,
        y: place.y ?? null,
        personId: person ? person.id : null,
        fio: person ? person.fio : '',
        position: person ? person.position : '',
        groupId: person ? person.groupId : null
    };
}

function listPlaces() {
    const people = store.load('people');
    return Object.values(store.load('places'))
        .map(p => view(p, people))
        .sort((a, b) => collator.compare(a.name, b.name));
}

function nextPlaceName(places) {
    const used = new Set(Object.values(places).map(p => p.name));
    let n = Object.keys(places).length + 1;
    while (used.has(`Место ${n}`)) n++;
    return `Место ${n}`;
}

function mount(app) {
    // ---------- план зала ----------

    app.get('/api/plan', (req, res) => {
        res.json({ plan: store.load('settings').plan || null });
    });

    app.post('/api/plan', (req, res) => {
        planUpload.single('plan')(req, res, err => {
            if (err) return res.status(400).json({ error: err.message });
            if (!req.file) return res.status(400).json({ error: 'Файл не выбран' });
            const settings = store.load('settings');
            removeUpload(settings.plan);
            settings.plan = `/uploads/${req.file.filename}`;
            store.save('settings', settings);
            res.json({ plan: settings.plan });
        });
    });

    app.delete('/api/plan', (req, res) => {
        const settings = store.load('settings');
        removeUpload(settings.plan);
        delete settings.plan;
        store.save('settings', settings);
        res.json({ success: true });
    });

    // ---------- места (таблички) ----------

    app.get('/api/places', (req, res) => {
        res.json({ places: listPlaces() });
    });

    app.post('/api/places', (req, res) => {
        const places = store.load('places');
        const name = text(req.body?.name, 60) || nextPlaceName(places);
        const x = coord(req.body?.x), y = coord(req.body?.y);
        if (x === undefined || y === undefined) return res.status(400).json({ error: 'Неверные координаты' });
        const id = store.nextId('places', places);
        places[id] = { id, name, x, y, personId: null, createdAt: new Date().toISOString() };
        store.save('places', places);
        res.json({ place: view(places[id], store.load('people')) });
    });

    app.put('/api/places/:id', (req, res) => {
        const places = store.load('places');
        const place = places[req.params.id];
        if (!place) return res.status(404).json({ error: 'Табличка не найдена' });
        const body = req.body || {};
        let moved = null;

        if (body.name !== undefined) {
            const name = text(body.name, 60);
            if (!name) return res.status(400).json({ error: 'Укажите название таблички' });
            place.name = name;
        }
        if (body.x !== undefined || body.y !== undefined) {
            const x = coord(body.x), y = coord(body.y);
            if (x === undefined || y === undefined) return res.status(400).json({ error: 'Неверные координаты' });
            place.x = x;
            place.y = y;
        }
        if (body.personId !== undefined) {
            if (body.personId === null || body.personId === '') {
                place.personId = null;
            } else {
                const personId = String(body.personId);
                if (!store.load('people')[personId]) return res.status(400).json({ error: 'Участник не найден' });
                // пересадка: человек может сидеть только на одном месте
                for (const other of Object.values(places)) {
                    if (other.id !== place.id && other.personId === personId) {
                        other.personId = null;
                        moved = { from: other.name };
                    }
                }
                place.personId = personId;
            }
        }
        place.updatedAt = new Date().toISOString();
        store.save('places', places);
        res.json({ place: view(place, store.load('people')), moved });
    });

    app.delete('/api/places/:id', (req, res) => {
        const places = store.load('places');
        if (!places[req.params.id]) return res.status(404).json({ error: 'Табличка не найдена' });
        delete places[req.params.id];
        store.save('places', places);
        res.json({ success: true });
    });

    // ---------- страница таблички (без входа) ----------

    app.get('/plate/:id', (req, res) => {
        res.sendFile(path.join(__dirname, 'views', 'plate.html'));
    });

    // Данные для таблички: только то, что и так видно на экране, + оформление зала (459)
    app.get('/plate/:id/data', (req, res) => {
        res.set('Cache-Control', 'no-store');
        // /plate/preview — образец для предпросмотра оформления в админке
        if (req.params.id === 'preview') {
            return res.json({ name: 'Предпросмотр', fio: 'Иванов Иван Иванович', position: 'Председатель комитета', design: design.forPlate() });
        }
        const place = store.load('places')[req.params.id];
        if (!place) return res.status(404).json({ error: 'Табличка не найдена', design: design.forPlate() });
        const { name, fio, position } = view(place, store.load('people'));
        res.json({ name, fio, position, design: design.forPlate() });
    });
}

module.exports = { mount };
