// Вход оператора в админку шлюза (требование 460.1).
//
// Учётки и ключ подписи cookie лежат в data/auth.json (папка data в .gitignore).
// Пароль хранится как scrypt-хеш с солью. Сессия — подписанная HMAC cookie,
// без хранилища на сервере: перезапуск службы её не сбрасывает.
// Первый запуск: оператора ещё нет → любая страница админки ведёт на /setup.
// Забыли пароль: на сервере `cd /opt/shluz/server && sudo -u shluz node tools/passwd.js <логин>`.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const AUTH_FILE = path.join(__dirname, 'data', 'auth.json');
const COOKIE = 'shluz_sid';
const SESSION_DAYS = 7;
const MAX_FAILS = 5;
const LOCK_MS = 60 * 1000;

function load() {
    try {
        if (fs.existsSync(AUTH_FILE)) {
            const data = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
            if (data.secret && Array.isArray(data.users)) return data;
        }
    } catch (e) {
        console.error('Ошибка чтения auth.json:', e.message);
    }
    return { secret: crypto.randomBytes(32).toString('hex'), users: [] };
}

function save(data) {
    fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });
    fs.writeFileSync(AUTH_FILE, JSON.stringify(data, null, 2), { mode: 0o600 });
}

function hash(password, salt) {
    return crypto.scryptSync(String(password), salt, 64).toString('hex');
}

function hasUsers() {
    return load().users.length > 0;
}

function setPassword(login, password) {
    const data = load();
    const salt = crypto.randomBytes(16).toString('hex');
    const user = data.users.find(u => u.login === login);
    if (user) {
        user.salt = salt;
        user.hash = hash(password, salt);
    } else {
        data.users.push({ login, salt, hash: hash(password, salt) });
    }
    save(data);
}

function checkPassword(login, password) {
    const user = load().users.find(u => u.login === login);
    if (!user) {
        hash(password, 'no-such-user'); // одинаковое время ответа
        return false;
    }
    const a = Buffer.from(hash(password, user.salt), 'hex');
    const b = Buffer.from(user.hash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- сессия в cookie ----------

function sign(payload, secret) {
    return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

function makeToken(login) {
    const { secret } = load();
    const payload = Buffer.from(JSON.stringify({ l: login, e: Date.now() + SESSION_DAYS * 864e5 })).toString('base64url');
    return payload + '.' + sign(payload, secret);
}

function readCookie(req, name) {
    const header = req.headers.cookie || '';
    for (const part of header.split(';')) {
        const i = part.indexOf('=');
        if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
    }
    return null;
}

function currentUser(req) {
    const token = readCookie(req, COOKIE);
    if (!token || !token.includes('.')) return null;
    const [payload, sig] = token.split('.');
    const data = load();
    const expected = sign(payload, data.secret);
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    try {
        const { l, e } = JSON.parse(Buffer.from(payload, 'base64url').toString());
        if (Date.now() > e) return null;
        return data.users.some(u => u.login === l) ? l : null;
    } catch {
        return null;
    }
}

function setSession(res, login) {
    res.setHeader('Set-Cookie',
        `${COOKIE}=${makeToken(login)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`);
}

function clearSession(res) {
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

// ---------- защита от подбора ----------

const fails = new Map(); // ip -> { count, until }

function lockedFor(ip) {
    const f = fails.get(ip);
    if (f && f.until > Date.now()) return Math.ceil((f.until - Date.now()) / 1000);
    return 0;
}

function registerFail(ip) {
    const f = fails.get(ip) || { count: 0, until: 0 };
    f.count += 1;
    if (f.count >= MAX_FAILS) {
        f.until = Date.now() + LOCK_MS;
        f.count = 0;
    }
    fails.set(ip, f);
}

// ---------- middleware ----------

function requireAuth(req, res, next) {
    if (currentUser(req)) return next();
    // originalUrl, а не path: внутри app.use('/api', …) path приходит уже без префикса /api
    if ((req.originalUrl || '').startsWith('/api/')) {
        return res.status(401).json({ error: 'Нужен вход оператора' });
    }
    return res.redirect(hasUsers() ? '/login' : '/setup');
}

// ---------- страницы входа ----------

function page(title, body) {
    return `<!DOCTYPE html>
<html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title} — Шлюз табличек</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, 'Segoe UI', Roboto, sans-serif; min-height: 100vh; display: flex;
         align-items: center; justify-content: center; color: #fff;
         background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%); }
  form { width: 340px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12);
         border-radius: 16px; padding: 32px; }
  h1 { font-size: 22px; font-weight: 600; margin-bottom: 6px; }
  p.sub { color: rgba(255,255,255,0.6); font-size: 14px; margin-bottom: 22px; }
  label { display: block; font-size: 13px; color: rgba(255,255,255,0.7); margin: 14px 0 6px; }
  input { width: 100%; padding: 11px 12px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.2);
          background: rgba(0,0,0,0.25); color: #fff; font-size: 15px; }
  input:focus { outline: none; border-color: #4facfe; }
  button { width: 100%; margin-top: 22px; padding: 12px; border: 0; border-radius: 8px; font-size: 15px;
           font-weight: 600; color: #fff; cursor: pointer; background: linear-gradient(135deg, #4facfe, #00a8e8); }
  .err { margin-top: 14px; padding: 10px 12px; border-radius: 8px; font-size: 14px;
         background: rgba(255,80,80,0.15); border: 1px solid rgba(255,80,80,0.4); }
  .ok { margin-top: 14px; padding: 10px 12px; border-radius: 8px; font-size: 14px;
        background: rgba(80,200,120,0.15); border: 1px solid rgba(80,200,120,0.4); }
  a { color: #4facfe; font-size: 14px; display: inline-block; margin-top: 16px; }
</style></head><body>${body}</body></html>`;
}

function esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function loginPage(error, login) {
    return page('Вход', `<form method="post" action="/login">
  <h1>Шлюз табличек</h1><p class="sub">Вход оператора</p>
  <label>Логин</label><input name="login" value="${esc(login)}" autocomplete="username" required autofocus>
  <label>Пароль</label><input name="password" type="password" autocomplete="current-password" required>
  <button type="submit">Войти</button>
  ${error ? `<div class="err">${esc(error)}</div>` : ''}
</form>`);
}

function setupPage(error, login) {
    return page('Первый запуск', `<form method="post" action="/setup">
  <h1>Шлюз табличек</h1><p class="sub">Первый запуск: создайте учётную запись оператора</p>
  <label>Логин</label><input name="login" value="${esc(login || 'admin')}" autocomplete="username" required>
  <label>Пароль (не короче 6 символов)</label><input name="password" type="password" autocomplete="new-password" required>
  <label>Пароль ещё раз</label><input name="password2" type="password" autocomplete="new-password" required>
  <button type="submit">Создать и войти</button>
  ${error ? `<div class="err">${esc(error)}</div>` : ''}
</form>`);
}

function passwordPage(error, ok) {
    return page('Смена пароля', `<form method="post" action="/password">
  <h1>Смена пароля</h1><p class="sub">Учётная запись оператора</p>
  <label>Текущий пароль</label><input name="old" type="password" autocomplete="current-password" required autofocus>
  <label>Новый пароль (не короче 6 символов)</label><input name="password" type="password" autocomplete="new-password" required>
  <label>Новый пароль ещё раз</label><input name="password2" type="password" autocomplete="new-password" required>
  <button type="submit">Сменить</button>
  ${error ? `<div class="err">${esc(error)}</div>` : ''}${ok ? `<div class="ok">${esc(ok)}</div>` : ''}
  <a href="/admin">← В админку</a>
</form>`);
}

function validNew(password, password2) {
    if (!password || String(password).length < 6) return 'Пароль должен быть не короче 6 символов';
    if (password !== password2) return 'Пароли не совпадают';
    return null;
}

// ---------- маршруты ----------

function mount(app, express) {
    const form = express.urlencoded({ extended: false });

    app.get('/setup', (req, res) => {
        if (hasUsers()) return res.redirect('/login');
        res.send(setupPage());
    });

    app.post('/setup', form, (req, res) => {
        if (hasUsers()) return res.redirect('/login');
        const login = String(req.body.login || '').trim();
        if (!/^[A-Za-z0-9._-]{2,32}$/.test(login)) {
            return res.status(400).send(setupPage('Логин: 2–32 символа, латиница, цифры, точка, дефис', login));
        }
        const bad = validNew(req.body.password, req.body.password2);
        if (bad) return res.status(400).send(setupPage(bad, login));
        setPassword(login, req.body.password);
        setSession(res, login);
        res.redirect('/admin');
    });

    app.get('/login', (req, res) => {
        if (!hasUsers()) return res.redirect('/setup');
        if (currentUser(req)) return res.redirect('/admin');
        res.send(loginPage());
    });

    app.post('/login', form, (req, res) => {
        const ip = req.ip;
        const wait = lockedFor(ip);
        const login = String(req.body.login || '').trim();
        if (wait) return res.status(429).send(loginPage(`Слишком много попыток. Подождите ${wait} с.`, login));
        if (!checkPassword(login, req.body.password || '')) {
            registerFail(ip);
            return res.status(401).send(loginPage('Неверный логин или пароль', login));
        }
        fails.delete(ip);
        setSession(res, login);
        res.redirect('/admin');
    });

    app.post('/logout', (req, res) => {
        clearSession(res);
        res.redirect('/login');
    });

    app.get('/password', requireAuth, (req, res) => res.send(passwordPage()));

    app.post('/password', requireAuth, form, (req, res) => {
        const login = currentUser(req);
        if (!checkPassword(login, req.body.old || '')) {
            return res.status(400).send(passwordPage('Текущий пароль неверный'));
        }
        const bad = validNew(req.body.password, req.body.password2);
        if (bad) return res.status(400).send(passwordPage(bad));
        setPassword(login, req.body.password);
        setSession(res, login);
        res.send(passwordPage(null, 'Пароль изменён'));
    });
}

module.exports = { mount, requireAuth, currentUser, setPassword, hasUsers };
