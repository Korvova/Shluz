// Задать или сбросить пароль оператора из консоли сервера (если забыли пароль).
//   cd /opt/shluz/server && sudo -u shluz node tools/passwd.js <логин>
// Пароль спрашивается дважды и на экран не выводится. Логина нет — он будет создан.

const readline = require('readline');
const auth = require('../auth');

const login = (process.argv[2] || '').trim();
if (!/^[A-Za-z0-9._-]{2,32}$/.test(login)) {
    console.error('Использование: node tools/passwd.js <логин>   (2–32 символа: латиница, цифры, . _ -)');
    process.exit(1);
}

const tty = process.stdin.isTTY;
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: tty });
let muted = false;
if (tty) {
    // в терминале не показываем набираемые символы пароля
    rl._writeToOutput = s => { if (!muted) process.stdout.write(s); };
}

const answers = [];
const prompts = ['Новый пароль: ', 'Ещё раз: '];

function next() {
    muted = false;
    process.stdout.write(prompts[answers.length]);
    muted = true;
}

rl.on('line', line => {
    answers.push(line);
    process.stdout.write('\n');
    if (answers.length < prompts.length) return next();
    rl.close();
    const [p1, p2] = answers;
    if (p1.length < 6) { console.error('Пароль должен быть не короче 6 символов'); process.exit(1); }
    if (p1 !== p2) { console.error('Пароли не совпадают'); process.exit(1); }
    auth.setPassword(login, p1);
    console.log(`Пароль для «${login}» сохранён.`);
    process.exit(0);
});

rl.on('close', () => {
    if (answers.length < prompts.length) { console.error('Ввод прерван, пароль не изменён'); process.exit(1); }
});

next();
