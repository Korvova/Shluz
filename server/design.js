// Оформление табличек — одно на весь зал (требование 459).
// Хранится в data/settings.json → design. Таблички получают его вместе с ФИО
// (/plate/<номер>/data) и применяют на лету, без перезагрузки страницы.

const fs = require('fs');
const path = require('path');
const multer = require('multer');
const store = require('./store');

const UPLOADS = path.join(__dirname, 'public', 'uploads');

// Шрифты лежат на шлюзе (public/fonts, @font-face в fonts.css) — интернет на объекте не нужен
const FONTS = {
    'raleway': 'Raleway',
    'roboto': 'Roboto',
    'montserrat': 'Montserrat',
    'open-sans': 'Open Sans',
    'pt-sans': 'PT Sans',
    'pt-serif': 'PT Serif'
};

const DEFAULTS = {
    bgType: 'gradient',      // color | gradient | image
    bgColor: '#1a1a2e',
    bgColor2: '#0f3460',
    bgImage: null,           // /uploads/bg_<время>.<расширение>
    overlay: 30,             // затемнение картинки фона, %
    font: 'raleway',
    fioColor: '#ffffff',
    posColor: '#c9d3e6',
    fioBold: true,
    showPosition: true,      // «тип информации»: показывать ли должность
    align: 'center',         // выравнивание строк: left | center | right
    valign: 'center',        // top | center | bottom (только для раскладки auto)
    scale: 100,              // размер текста, % от наибольшего, что влезает
    // Раскладка: auto — должность под ФИО, блок ставится по сетке 3×3;
    // free — ФИО и должность перетащены мышью каждая в своё место.
    // Координаты — точка привязки строки в долях экрана 0..1
    // (по горизонтали — левый край/середина/правый край по выравниванию, по вертикали — середина строки).
    layout: 'auto',
    fioX: 0.5, fioY: 0.42,
    posX: 0.5, posY: 0.64
};

const HEX = /^#[0-9a-f]{6}$/i;

function current() {
    const saved = store.load('settings').design || {};
    return { ...DEFAULTS, ...saved };
}

// Проверяем каждое поле; чужие поля и неверные значения не пропускаем
function clean(input) {
    const d = {};
    const errors = [];
    const pick = (key, ok) => {
        if (input[key] === undefined) return;
        if (ok(input[key])) d[key] = input[key];
        else errors.push(key);
    };
    pick('bgType', v => ['color', 'gradient', 'image'].includes(v));
    pick('bgColor', v => HEX.test(v));
    pick('bgColor2', v => HEX.test(v));
    pick('overlay', v => Number.isInteger(v) && v >= 0 && v <= 80);
    pick('font', v => Object.hasOwn(FONTS, v));
    pick('fioColor', v => HEX.test(v));
    pick('posColor', v => HEX.test(v));
    pick('fioBold', v => typeof v === 'boolean');
    pick('showPosition', v => typeof v === 'boolean');
    pick('align', v => ['left', 'center', 'right'].includes(v));
    pick('valign', v => ['top', 'center', 'bottom'].includes(v));
    pick('scale', v => Number.isInteger(v) && v >= 40 && v <= 100);
    pick('layout', v => ['auto', 'free'].includes(v));
    for (const key of ['fioX', 'fioY', 'posX', 'posY']) {
        pick(key, v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1);
        if (d[key] !== undefined) d[key] = Math.round(d[key] * 10000) / 10000;
    }
    return { d, errors };
}

function saveDesign(design) {
    const settings = store.load('settings');
    settings.design = design;
    store.save('settings', settings);
}

function removeUpload(webPath) {
    if (!webPath || !webPath.startsWith('/uploads/')) return;
    fs.promises.unlink(path.join(UPLOADS, path.basename(webPath))).catch(() => {});
}

const bgUpload = multer({
    storage: multer.diskStorage({
        destination: (req, file, cb) => {
            fs.mkdirSync(UPLOADS, { recursive: true });
            cb(null, UPLOADS);
        },
        filename: (req, file, cb) => cb(null, `bg_${Date.now()}${path.extname(file.originalname).toLowerCase()}`)
    }),
    limits: { fileSize: 15 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const ok = /\.(jpe?g|png|webp|gif)$/i.test(file.originalname) && /^image\//.test(file.mimetype);
        cb(ok ? null : new Error('Фон — картинка: jpg, png, webp или gif'), ok);
    }
});

// То, что уходит на табличку: оформление + имя CSS-шрифта
function forPlate() {
    const d = current();
    return { ...d, fontFamily: FONTS[d.font] || FONTS.raleway };
}

function mount(app) {
    app.get('/api/design', (req, res) => {
        res.json({ design: current(), defaults: DEFAULTS, fonts: FONTS });
    });

    app.put('/api/design', (req, res) => {
        const { d, errors } = clean(req.body || {});
        if (errors.length) return res.status(400).json({ error: 'Неверные значения: ' + errors.join(', ') });
        const design = { ...current(), ...d };
        if (design.bgType === 'image' && !design.bgImage) {
            return res.status(400).json({ error: 'Сначала загрузите картинку фона' });
        }
        saveDesign(design);
        res.json({ design });
    });

    // Сбросить к стандартному виду (картинку фона удаляем)
    app.delete('/api/design', (req, res) => {
        removeUpload(current().bgImage);
        saveDesign({ ...DEFAULTS });
        res.json({ design: { ...DEFAULTS } });
    });

    app.post('/api/design/background', (req, res) => {
        bgUpload.single('background')(req, res, err => {
            if (err) return res.status(400).json({ error: err.message });
            if (!req.file) return res.status(400).json({ error: 'Файл не выбран' });
            const design = current();
            removeUpload(design.bgImage);
            design.bgImage = `/uploads/${req.file.filename}`;
            design.bgType = 'image';
            saveDesign(design);
            res.json({ design });
        });
    });

    app.delete('/api/design/background', (req, res) => {
        const design = current();
        removeUpload(design.bgImage);
        design.bgImage = null;
        if (design.bgType === 'image') design.bgType = 'gradient';
        saveDesign(design);
        res.json({ design });
    });
}

module.exports = { mount, forPlate, FONTS };
