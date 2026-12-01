// Админка шлюза: раздел «Зал» (требования 461–464).
// План зала — картинка с метками табличек. Метку перетаскивают мышью (или пальцем),
// клик по метке открывает карточку таблички: адрес для планшета, кто сидит,
// выбор человека из группы («Посадить»), «Освободить», переименовать, удалить.
// Ниже — список всех табличек (рабочих мест) с названиями и адресами (462).

(function () {
    'use strict';

    const { esc, toast, api, plural, copy } = Admin;
    const root = document.getElementById('tab-hall');

    const state = {
        plan: null,
        places: [],
        groups: [],
        people: [],
        selectedId: null,
        pickGroupId: null   // какая группа выбрана в карточке для посадки
    };

    // ---------- данные ----------

    async function load() {
        try {
            const [plan, places, groups, people] = await Promise.all([
                api('GET', '/api/plan'), api('GET', '/api/places'),
                api('GET', '/api/groups'), api('GET', '/api/people')
            ]);
            state.plan = plan.plan;
            state.places = places.places;
            state.groups = groups.groups;
            state.people = people.people;
            if (!state.places.some(p => p.id === state.selectedId)) state.selectedId = null;
            render();
        } catch (e) {
            toast(e.message, true);
        }
    }

    async function reloadPlaces() {
        state.places = (await api('GET', '/api/places')).places;
        render();
    }

    const selected = () => state.places.find(p => p.id === state.selectedId) || null;
    const plateUrl = id => `${location.origin}/plate/${id}`;

    function shortFio(fio) {
        const parts = String(fio || '').split(' ').filter(Boolean);
        if (parts.length < 2) return fio || '';
        return parts[0] + ' ' + parts.slice(1).map(p => p[0] + '.').join(' ');
    }

    // Куда рисовать метку, ещё не поставленную на план: рядком по верху
    function spot(place, index) {
        if (place.x !== null && place.y !== null) return { x: place.x, y: place.y, unplaced: false };
        return { x: 0.08 + (index % 10) * 0.09, y: 0.08 + Math.floor(index / 10) * 0.1, unplaced: true };
    }

    // ---------- отрисовка ----------

    function render() {
        root.innerHTML = `
            <div class="hall-layout">
                <div class="panel">
                    <div class="plan-toolbar">
                        <h2>План зала</h2>
                        <div class="tools">
                            <label class="btn btn-secondary btn-sm">${state.plan ? 'Заменить план' : 'Загрузить план'}
                                <input type="file" accept="image/*" data-action="upload-plan">
                            </label>
                            ${state.plan ? '<button class="btn btn-secondary btn-sm" data-action="remove-plan">Убрать план</button>' : ''}
                            <button class="btn btn-primary btn-sm" data-action="add-place">+ Табличка</button>
                        </div>
                    </div>
                    ${state.plan ? planView() : `<div class="plan-empty">
                        Загрузите фото или схему зала — на ней можно расставить метки табличек.<br>
                        Без плана таблички работают списком ниже.</div>`}
                </div>
                <div class="panel card">${cardView()}</div>
            </div>
            <div class="panel">${listView()}</div>`;
    }

    function planView() {
        let unplacedIndex = 0;
        const markers = state.places.map(p => {
            const s = spot(p, p.x === null ? unplacedIndex++ : 0);
            const cls = ['marker', p.personId ? 'taken' : '', s.unplaced ? 'unplaced' : '', p.id === state.selectedId ? 'selected' : '']
                .filter(Boolean).join(' ');
            return `<div class="${cls}" data-marker="${esc(p.id)}" style="left:${s.x * 100}%; top:${s.y * 100}%"
                         title="${esc(p.name)}${p.fio ? ' — ' + esc(p.fio) : ' — свободно'}">
                <div class="m-name">${esc(p.name)}</div>
                <div class="m-who">${p.fio ? esc(shortFio(p.fio)) : 'свободно'}</div>
            </div>`;
        }).join('');
        return `<div class="plan-wrap"><div class="plan" id="plan"><img src="${esc(state.plan)}" alt="План зала">${markers}</div></div>
            <div class="plan-hint">Перетащите метку на место таблички в зале. Клик по метке — выбрать табличку и посадить участника.
            ${state.places.some(p => p.x === null) ? 'Пунктирные метки ещё не расставлены.' : ''}</div>`;
    }

    function cardView() {
        const p = selected();
        if (!p) {
            return `<h2>Табличка</h2><div class="hint">Выберите табличку на плане или в списке.
                ${state.places.length ? '' : '<br><br>Табличек пока нет — нажмите «+ Табличка».'}</div>`;
        }
        // группа для выбора: уже выбранная → группа того, кто сидит → первая непустая → первая
        const groupId = state.pickGroupId && state.groups.some(g => g.id === state.pickGroupId)
            ? state.pickGroupId
            : (p.groupId || state.groups.find(g => g.count > 0)?.id || state.groups[0]?.id || null);
        state.pickGroupId = groupId;
        const seatedAt = {};
        for (const pl of state.places) if (pl.personId) seatedAt[pl.personId] = pl;
        const options = state.people.filter(x => x.groupId === groupId).map(x => {
            const at = seatedAt[x.id];
            const note = at ? (at.id === p.id ? ' — здесь' : ` — сейчас: ${at.name}`) : '';
            return `<option value="${esc(x.id)}" ${x.id === p.personId ? 'selected' : ''}>${esc(x.fio + note)}</option>`;
        }).join('');

        return `
            <h2>Табличка</h2>
            <form class="inline-form" data-action="rename" style="margin-bottom:6px">
                <input name="name" value="${esc(p.name)}" maxlength="60" required title="Название таблички (рабочего места)">
                <button class="btn btn-secondary btn-sm" type="submit">Сохранить</button>
            </form>

            <h3>Адрес для планшета</h3>
            <div class="url-box">${esc(plateUrl(p.id))}
                <div class="row">
                    <button class="btn btn-secondary btn-sm" data-action="copy-url" data-id="${esc(p.id)}">Копировать</button>
                    <a class="btn btn-secondary btn-sm" href="/plate/${esc(p.id)}" target="_blank">Открыть табличку</a>
                </div>
            </div>

            <h3>Сейчас на табличке</h3>
            ${p.personId ? `<div class="who"><div class="fio">${esc(p.fio)}</div>${p.position ? `<div class="pos">${esc(p.position)}</div>` : ''}</div>
                <div style="margin-top:8px"><button class="btn btn-secondary btn-sm" data-action="free">Освободить место</button></div>`
                         : '<div class="who empty">Свободно</div>'}

            <h3>Посадить участника</h3>
            ${state.groups.length ? `
                <div class="seat-form">
                    <select class="field" data-action="pick-group" title="Группа">
                        ${state.groups.map(g => `<option value="${esc(g.id)}" ${g.id === groupId ? 'selected' : ''}>${esc(g.name)} (${g.count})</option>`).join('')}
                    </select>
                    ${options ? `<select class="field" id="pick-person" title="Участник">${options}</select>
                        <button class="btn btn-primary btn-sm" data-action="seat">Посадить</button>`
                              : '<div class="hint" style="padding:4px">В этой группе пока нет участников.</div>'}
                </div>` : `<div class="hint tip" style="padding:4px">Сначала добавьте участников на вкладке <a href="#people">«Участники»</a>.</div>`}

            <div class="danger-zone">
                <button class="btn btn-danger btn-sm" data-action="delete-place">Удалить табличку</button>
            </div>`;
    }

    function listView() {
        if (!state.places.length) {
            return '<h2>Таблички</h2><div class="hint">Табличек пока нет. Нажмите «+ Табличка» — у каждой будет свой адрес для планшета.</div>';
        }
        const taken = state.places.filter(p => p.personId).length;
        const rows = state.places.map(p => `
            <tr data-select="${esc(p.id)}" class="${p.id === state.selectedId ? 'selected' : ''}">
                <td>${esc(p.name)}</td>
                <td>${p.fio ? `${esc(p.fio)}${p.position ? `<div style="opacity:.6;font-size:.85rem">${esc(p.position)}</div>` : ''}` : '<span class="free">свободно</span>'}</td>
                <td class="url">${esc(plateUrl(p.id))}</td>
                <td class="actions">
                    <button class="icon-btn" title="Копировать адрес" data-action="copy-url" data-id="${esc(p.id)}">⧉</button>
                    <a class="icon-btn" title="Открыть табличку" href="/plate/${esc(p.id)}" target="_blank">↗</a>
                </td>
            </tr>`).join('');
        return `<h2>Таблички — ${state.places.length} ${plural(state.places.length, 'место', 'места', 'мест')}, занято ${taken}</h2>
            <table class="places-table">
                <thead><tr><th>Название</th><th>Кто сидит</th><th>Адрес для планшета</th><th></th></tr></thead>
                <tbody>${rows}</tbody>
            </table>`;
    }

    // ---------- перетаскивание меток ----------

    let drag = null;

    root.addEventListener('pointerdown', event => {
        const marker = event.target.closest('[data-marker]');
        if (!marker || event.button > 0) return;
        const plan = document.getElementById('plan');
        drag = { marker, plan, id: marker.dataset.marker, startX: event.clientX, startY: event.clientY, moved: false };
        marker.setPointerCapture(event.pointerId);
        event.preventDefault();
    });

    root.addEventListener('pointermove', event => {
        if (!drag) return;
        if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4) return;
        drag.moved = true;
        const r = drag.plan.getBoundingClientRect();
        drag.x = Math.min(1, Math.max(0, (event.clientX - r.left) / r.width));
        drag.y = Math.min(1, Math.max(0, (event.clientY - r.top) / r.height));
        drag.marker.style.left = drag.x * 100 + '%';
        drag.marker.style.top = drag.y * 100 + '%';
        drag.marker.classList.add('dragging');
    });

    root.addEventListener('pointerup', async () => {
        if (!drag) return;
        const d = drag;
        drag = null;
        if (!d.moved) {
            select(d.id);
            return;
        }
        try {
            await api('PUT', '/api/places/' + d.id, { x: d.x, y: d.y });
            state.selectedId = d.id;
            await reloadPlaces();
        } catch (e) {
            toast(e.message, true);
            render();
        }
    });

    function select(id) {
        if (state.selectedId !== id) state.pickGroupId = null;
        state.selectedId = id;
        render();
    }

    // ---------- действия ----------

    root.addEventListener('click', async event => {
        const row = event.target.closest('[data-select]');
        const el = event.target.closest('[data-action]');
        if (el && el.tagName !== 'INPUT' && el.tagName !== 'FORM' && el.tagName !== 'SELECT') {
            const p = selected();
            try {
                switch (el.dataset.action) {
                    case 'add-place': {
                        const index = state.places.length;
                        const body = state.plan ? { x: 0.1 + (index % 9) * 0.1, y: 0.15 + Math.floor(index / 9) % 7 * 0.1 } : {};
                        const { place } = await api('POST', '/api/places', body);
                        state.selectedId = place.id;
                        state.pickGroupId = null;
                        toast(`Создана «${place.name}»` + (state.plan ? ' — перетащите метку на её место' : ''));
                        await reloadPlaces();
                        break;
                    }
                    case 'remove-plan':
                        if (!confirm('Убрать картинку плана? Таблички и рассадка останутся.')) return;
                        await api('DELETE', '/api/plan');
                        state.plan = null;
                        render();
                        break;
                    case 'copy-url':
                        event.stopPropagation();
                        copy(plateUrl(el.dataset.id));
                        break;
                    case 'free':
                        await api('PUT', '/api/places/' + p.id, { personId: null });
                        toast(`«${p.name}» свободна`);
                        await reloadPlaces();
                        break;
                    case 'seat': {
                        const personId = document.getElementById('pick-person').value;
                        const { place, moved } = await api('PUT', '/api/places/' + p.id, { personId });
                        toast(moved ? `${shortFio(place.fio)} пересажен(а) с «${moved.from}» на «${place.name}»`
                                    : `${shortFio(place.fio)} → «${place.name}»`);
                        await reloadPlaces();
                        break;
                    }
                    case 'delete-place':
                        if (!confirm(`Удалить «${p.name}»? Планшет с её адресом покажет «Табличка не найдена».`)) return;
                        await api('DELETE', '/api/places/' + p.id);
                        state.selectedId = null;
                        await reloadPlaces();
                        break;
                }
            } catch (e) {
                toast(e.message, true);
            }
            return;
        }
        if (row && !event.target.closest('a')) select(row.dataset.select);
    });

    root.addEventListener('change', async event => {
        const el = event.target;
        if (el.dataset.action === 'pick-group') {
            state.pickGroupId = el.value;
            render();
        }
        if (el.dataset.action === 'upload-plan' && el.files[0]) {
            const form = new FormData();
            form.append('plan', el.files[0]);
            try {
                toast('Загружаю план…');
                state.plan = (await api('POST', '/api/plan', form)).plan;
                toast('План загружен — расставьте метки табличек');
                render();
            } catch (e) {
                toast(e.message, true);
            }
        }
    });

    root.addEventListener('submit', async event => {
        event.preventDefault();
        if (event.target.dataset.action !== 'rename') return;
        const p = selected();
        const name = new FormData(event.target).get('name');
        try {
            await api('PUT', '/api/places/' + p.id, { name });
            toast('Название сохранено');
            await reloadPlaces();
        } catch (e) {
            toast(e.message, true);
        }
    });

    Admin.section('hall', { show: load });
})();
