// Админка шлюза: раздел «Оформление» (требование 459) — одно оформление на весь зал.
// Слева настройки (фон, шрифт, цвета, показывать ли должность, размер, расположение),
// справа живой предпросмотр таблички (/plate/preview в iframe): изменения видны сразу,
// на настоящие таблички уходят после «Сохранить» (подхватываются за 5 с).
// ФИО и должность можно перетаскивать мышью прямо в предпросмотре — каждую строку отдельно;
// предпросмотр присылает новое положение сообщением 'shluz-layout'.

(function () {
    'use strict';

    const { esc, toast, api } = Admin;
    const root = document.getElementById('tab-design');

    const state = {
        loaded: false,
        design: null,       // то, что сейчас в форме
        saved: null,        // JSON сохранённого — чтобы понять, есть ли несохранённое
        fonts: {},
        orientation: 'landscape'
    };

    const SIZES = { landscape: [1280, 800], portrait: [800, 1280] };

    async function load() {
        try {
            const data = await api('GET', '/api/design');
            state.design = data.design;
            state.saved = JSON.stringify(data.design);
            state.fonts = data.fonts;
            state.loaded = true;
            render();
        } catch (e) {
            toast(e.message, true);
        }
    }

    const dirty = () => JSON.stringify(state.design) !== state.saved;
    const frame = () => document.getElementById('preview');

    // ---------- отрисовка ----------

    // Каркас рисуется один раз: iframe предпросмотра не перезагружается при каждом изменении
    function render() {
        root.innerHTML = `
            <div class="design-layout">
                <div class="panel design-form" id="design-form"></div>
                <div class="panel">
                    <div class="preview-head">
                        <h2>Предпросмотр</h2>
                        <div class="segmented" id="orient">
                            <button type="button" data-orient="landscape">Горизонтально</button>
                            <button type="button" data-orient="portrait">Вертикально</button>
                        </div>
                    </div>
                    <div class="preview-stage"><div class="preview-frame" id="preview-frame">
                        <iframe id="preview" src="/plate/preview" title="Предпросмотр таблички"></iframe>
                    </div></div>
                    <div class="preview-note" id="preview-note"></div>
                </div>
            </div>`;
        frame().addEventListener('load', sendPreview);
        renderForm();
        renderOrientation();
    }

    function renderOrientation() {
        for (const b of root.querySelectorAll('[data-orient]')) b.classList.toggle('on', b.dataset.orient === state.orientation);
        document.getElementById('preview-note').textContent =
            `ФИО и должность можно перетаскивать мышью. Образец: «Иванов Иван Иванович, Председатель комитета». Экран ${SIZES[state.orientation].join('×')}.`;
        sizePreview();
    }

    function renderForm() {
        const d = state.design;
        const isFree = d.layout === 'free';
        document.getElementById('design-form').innerHTML = `
            <h2>Оформление табличек</h2>
            <div class="hint" style="padding:0 0 6px">Одно оформление на весь зал.</div>

            <h3>Фон</h3>
            <div class="segmented">
                ${seg('bgType', 'color', 'Цвет')}${seg('bgType', 'gradient', 'Градиент')}${seg('bgType', 'image', 'Картинка')}
            </div>
            ${d.bgType === 'image' ? `
                <div class="bg-thumb" style="${d.bgImage ? `background-image:url('${esc(d.bgImage)}')` : ''}">${d.bgImage ? '' : 'Картинка не загружена'}</div>
                <div class="bg-actions">
                    <label class="btn btn-secondary btn-sm">${d.bgImage ? 'Заменить' : 'Загрузить картинку'}
                        <input type="file" accept="image/*" data-upload="background"></label>
                    ${d.bgImage ? '<button class="btn btn-secondary btn-sm" data-action="remove-bg">Убрать</button>' : ''}
                </div>
                ${range('overlay', 'Затемнение', 0, 80, '%')}
                ${color('bgColor', 'Цвет под картинкой')}` : ''}
            ${d.bgType === 'color' ? color('bgColor', 'Цвет фона') : ''}
            ${d.bgType === 'gradient' ? color('bgColor', 'Цвет 1') + color('bgColor2', 'Цвет 2') : ''}

            <h3>Текст</h3>
            <div class="d-row"><label for="d-font">Шрифт</label>
                <select class="field" id="d-font" data-key="font">
                    ${Object.entries(state.fonts).map(([k, name]) => `<option value="${esc(k)}" ${k === d.font ? 'selected' : ''}>${esc(name)}</option>`).join('')}
                </select></div>
            ${color('fioColor', 'Цвет ФИО')}
            ${check('fioBold', 'ФИО жирным')}
            ${check('showPosition', 'Показывать должность')}
            ${d.showPosition ? color('posColor', 'Цвет должности') : ''}
            ${range('scale', 'Размер текста', 40, 100, '%')}

            <h3>Расположение текста</h3>
            <div class="hint" style="padding:0 0 10px">
                ${isFree ? 'Своё расположение: ФИО и должность стоят там, куда их перетащили в предпросмотре. Готовое расположение — кнопками ниже.'
                         : 'Перетащите ФИО или должность мышью прямо в предпросмотре — каждую строку отдельно. Или выберите готовое расположение:'}
            </div>
            ${isFree ? `<div class="d-row"><label>Выравнивание строк</label></div>
                <div class="segmented">${seg('align', 'left', 'Слева')}${seg('align', 'center', 'По центру')}${seg('align', 'right', 'Справа')}</div>` : ''}
            <div class="pos-grid">
                ${['top', 'center', 'bottom'].map(v => ['left', 'center', 'right'].map(h =>
                    `<button type="button" title="${title(v, h)}" data-pos="${v}|${h}" class="${!isFree && d.valign === v && d.align === h ? 'on' : ''}"></button>`).join('')).join('')}
            </div>

            <div class="design-actions">
                <button class="btn btn-primary btn-sm" data-action="save">Сохранить</button>
                <button class="btn btn-secondary btn-sm" data-action="revert">Отменить изменения</button>
                <button class="btn btn-secondary btn-sm" data-action="reset">Стандартное</button>
            </div>`;
        refreshActions();
    }

    function seg(key, value, label) {
        return `<button type="button" data-key="${key}" data-value="${value}" class="${state.design[key] === value ? 'on' : ''}">${label}</button>`;
    }

    function color(key, label) {
        return `<div class="d-row"><label for="d-${key}">${label}</label>
            <input type="color" id="d-${key}" data-key="${key}" value="${esc(state.design[key])}"></div>`;
    }

    function check(key, label) {
        return `<div class="d-row"><label for="d-${key}">${label}</label>
            <input type="checkbox" id="d-${key}" data-key="${key}" ${state.design[key] ? 'checked' : ''}></div>`;
    }

    function range(key, label, min, max, unit) {
        return `<div class="d-row"><label for="d-${key}">${label}</label>
            <input type="range" id="d-${key}" data-key="${key}" min="${min}" max="${max}" step="5" value="${state.design[key]}">
            <span class="val" id="v-${key}">${state.design[key]}${unit}</span></div>`;
    }

    function title(v, h) {
        return ({ top: 'Сверху', center: 'По центру', bottom: 'Снизу' })[v] + ', ' +
               ({ left: 'слева', center: 'по центру', right: 'справа' })[h];
    }

    // iframe рисуется в размере настоящего планшета и уменьшается под панель
    function sizePreview() {
        const box = document.getElementById('preview-frame');
        const f = frame();
        if (!box || !f) return;
        const [w, h] = SIZES[state.orientation];
        const avail = box.parentElement.clientWidth - 20;
        const k = Math.min(avail / w, 560 / h, 1);
        f.style.width = w + 'px';
        f.style.height = h + 'px';
        f.style.transform = `scale(${k})`;
        box.style.width = Math.round(w * k) + 20 + 'px';
        box.style.height = Math.round(h * k) + 20 + 'px';
    }

    function sendPreview() {
        const f = frame();
        if (!f || !f.contentWindow) return;
        const design = { ...state.design, fontFamily: state.fonts[state.design.font] };
        f.contentWindow.postMessage({ type: 'shluz-design', design }, location.origin);
    }

    // Поменяли поле: форму перерисовываем, только если меняется её состав
    function set(key, value, reform) {
        state.design[key] = value;
        if (reform) renderForm();
        else {
            const v = document.getElementById('v-' + key);
            if (v) v.textContent = value + '%';
            refreshActions();
        }
        sendPreview();
    }

    function refreshActions() {
        const box = root.querySelector('.design-actions');
        if (!box) return;
        const isDirty = dirty();
        box.querySelector('[data-action=save]').disabled = !isDirty;
        box.querySelector('[data-action=revert]').disabled = !isDirty;
        const note = box.querySelector('.dirty-note');
        if (isDirty && !note) box.insertAdjacentHTML('afterbegin', '<div class="dirty-note">Есть несохранённые изменения — таблички их ещё не видят.</div>');
        if (!isDirty && note) note.remove();
    }

    // ---------- события ----------

    // Предпросмотр сообщает новое положение строк после перетаскивания
    window.addEventListener('message', event => {
        const f = frame();
        if (event.origin !== location.origin || !f || event.source !== f.contentWindow) return;
        if (!event.data || event.data.type !== 'shluz-layout') return;
        const wasFree = state.design.layout === 'free';
        Object.assign(state.design, event.data.patch);
        if (!wasFree) renderForm(); else refreshActions();
    });

    root.addEventListener('input', event => {
        const el = event.target;
        const key = el.dataset.key;
        if (!key) return;
        if (el.type === 'range') set(key, Number(el.value));
        else if (el.type === 'color') set(key, el.value);
    });

    root.addEventListener('change', async event => {
        const el = event.target;
        if (el.dataset.key === 'font') return set('font', el.value);
        if (el.type === 'checkbox') return set(el.dataset.key, el.checked, el.dataset.key === 'showPosition');
        if (el.dataset.upload === 'background' && el.files[0]) {
            const form = new FormData();
            form.append('background', el.files[0]);
            try {
                toast('Загружаю картинку…');
                const { design } = await api('POST', '/api/design/background', form);
                // картинка и тип фона уже сохранены на сервере
                state.design.bgImage = design.bgImage;
                state.design.bgType = 'image';
                const saved = JSON.parse(state.saved);
                saved.bgImage = design.bgImage;
                saved.bgType = 'image';
                state.saved = JSON.stringify(saved);
                toast('Картинка фона загружена');
                renderForm();
                sendPreview();
            } catch (e) {
                toast(e.message, true);
            }
        }
    });

    root.addEventListener('click', async event => {
        const segBtn = event.target.closest('[data-value]');
        if (segBtn) return set(segBtn.dataset.key, segBtn.dataset.value, true);

        const pos = event.target.closest('[data-pos]');
        if (pos) {
            const [v, h] = pos.dataset.pos.split('|');
            state.design.valign = v;
            state.design.align = h;
            state.design.layout = 'auto';   // готовое расположение: должность снова под ФИО
            renderForm();
            return sendPreview();
        }

        const orient = event.target.closest('[data-orient]');
        if (orient) {
            state.orientation = orient.dataset.orient;
            return renderOrientation();
        }

        const action = event.target.closest('[data-action]');
        if (!action) return;
        try {
            switch (action.dataset.action) {
                case 'save': {
                    const { bgImage, ...body } = state.design;
                    const { design } = await api('PUT', '/api/design', body);
                    state.design = design;
                    state.saved = JSON.stringify(design);
                    toast('Сохранено — таблички обновятся в течение 5 секунд');
                    renderForm();
                    break;
                }
                case 'revert':
                    state.design = JSON.parse(state.saved);
                    renderForm();
                    sendPreview();
                    break;
                case 'reset': {
                    if (!confirm('Вернуть стандартное оформление? Картинка фона будет удалена, таблички обновятся.')) return;
                    const { design } = await api('DELETE', '/api/design');
                    state.design = design;
                    state.saved = JSON.stringify(design);
                    toast('Стандартное оформление');
                    renderForm();
                    sendPreview();
                    break;
                }
                case 'remove-bg': {
                    const { design } = await api('DELETE', '/api/design/background');
                    state.design.bgImage = null;
                    state.design.bgType = design.bgType;
                    const saved = JSON.parse(state.saved);
                    saved.bgImage = null;
                    saved.bgType = design.bgType;
                    state.saved = JSON.stringify(saved);
                    renderForm();
                    sendPreview();
                    break;
                }
            }
        } catch (e) {
            toast(e.message, true);
        }
    });

    window.addEventListener('resize', sizePreview);

    Admin.section('design', {
        show() { if (!state.loaded) load(); else sizePreview(); }
    });
})();
