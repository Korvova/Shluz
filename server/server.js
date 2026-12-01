// Шлюз для именных табличек RMS NC-LCDSRV-WALL-NP.
// Вырос из ядра панелей бронирования RMS Panel (Korvova/rms-panel); календарь (CalDAV) убран.
//
//   /admin            — админка оператора (только после входа)
//   /api/*            — данные для админки (только после входа)
//   /plate/<номер>    — страница таблички для планшета (без входа)
//   /fonts, /uploads  — шрифты, план зала и фон табличек (без входа, нужны планшетам)

const express = require('express');
const path = require('path');
const fs = require('fs');
const os = require('os');
const auth = require('./auth');

process.env.TZ = 'Europe/Moscow';

const app = express();
const PORT = parseInt(process.env.PORT, 10) || 8086;

// За nginx: настоящий IP клиента берём из X-Forwarded-For (нужно для защиты входа от подбора)
app.set('trust proxy', 'loopback');

fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });

app.use(express.json());
// В public — только то, что нужно планшетам без входа. Админка лежит в views/.
app.use(express.static(path.join(__dirname, 'public')));

// Вход оператора (460.1): /setup, /login, /logout, /password; всё /api/* — только после входа
auth.mount(app, express);
app.use('/api', auth.requireAuth);

// Группы и участники (457, 460)
require('./people').mount(app);

// План зала, места-таблички, рассадка (461–464) и страница таблички /plate/<номер> (458, 465)
require('./hall').mount(app);

// Оформление табличек на весь зал (459)
require('./design').mount(app);

// Админка — только после входа оператора
app.get('/admin', auth.requireAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'admin.html'));
});

// Скрипты и стили админки — тоже только после входа
app.get('/admin/assets/:file', auth.requireAuth, (req, res) => {
    const name = path.basename(req.params.file);
    if (!/^[\w.-]+\.(js|css)$/.test(name)) return res.status(404).end();
    res.sendFile(path.join(__dirname, 'views', 'assets', name), err => {
        if (err) res.status(404).end();
    });
});

app.get('/', (req, res) => res.redirect('/admin'));

function serverIPs() {
    const ips = [];
    for (const list of Object.values(os.networkInterfaces())) {
        for (const iface of list) {
            if (iface.family === 'IPv4' && !iface.internal) ips.push(iface.address);
        }
    }
    return ips;
}

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Шлюз табличек запущен: порт ${PORT}`);
    for (const ip of serverIPs()) console.log(`  админка: http://${ip}:${PORT}/admin`);
});
