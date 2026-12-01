// Админка шлюза: вкладки и раздел «Участники» (требования 457, 460).
// Слева — группы (создать, переименовать, удалить), справа — люди выбранной группы
// (добавить ФИО и должность, изменить, перенести в другую группу, удалить).

(function () {
    'use strict';

    // ---------- вкладки ----------

    const TABS = ['plates', 'people'];

    function showTab() {
        const name = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'plates';
        for (const t of TABS) {
            document.getElementById('tab-' + t).hidden = t !== name;
        }
        for (const a of document.querySelectorAll('#tabs a')) {
            a.classList.toggle('active', a.dataset.tab === name);
        }
        if (name === 'people' && !state.loaded) loadGroups();
    }

    window.addEventListener('hashchange', showTab);

    // ---------- состояние ----------

    const state = {
        loaded: false,
        groups: [],
        people: [],
        groupId: null,       // выбранная группа
        editGroupId: null,   // группа в режиме переименования
        editPersonId: null   // участник в режиме редактирования
    };

    const root = document.getElementById('tab-people');

    // ---------- помощники ----------

    function esc(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    let toastTimer = null;
    function toast(message, isError) {
        let el = document.querySelector('.toast');
        if (!el) {
            el = document.createElement('div');
            el.className = 'toast';
            document.body.appendChild(el);
        }
        el.textContent = message;
        el.classList.toggle('error', !!isError);
        el.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
    }

    async function api(method, url, body) {
        const res = await fetch(url, {
            method,
            headers: body ? { 'Content-Type': 'application/json' } : {},
            body: body ? JSON.stringify(body) : undefined
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Ошибка ' + res.status);
        return data;
    }

    function currentGroup() {
        return state.groups.find(g => g.id === state.groupId) || null;
    }

    // ---------- загрузка ----------

    async function loadGroups(selectId) {
        try {
            const { groups } = await api('GET', '/api/groups');
            state.groups = groups;
            state.loaded = true;
            if (selectId) state.groupId = selectId;
            if (!groups.some(g => g.id === state.groupId)) state.groupId = groups[0]?.id || null;
            await loadPeople();
        } catch (e) {
            toast(e.message, true);
        }
    }

    async function loadPeople() {
        state.people = [];
        if (state.groupId) {
            const { people } = await api('GET', '/api/people?groupId=' + encodeURIComponent(state.groupId));
            state.people = people;
        }
        render();
    }

    // ---------- отрисовка ----------

    function render() {
        root.innerHTML = `
            <div class="people-layout">
                <div class="panel">
                    <h2>Группы</h2>
                    <form class="inline-form" data-action="add-group">
                        <input name="name" placeholder="Новая группа, например «Заседание 12.12»" maxlength="100" required>
                        <button class="btn btn-primary btn-sm" type="submit">Создать</button>
                    </form>
                    ${state.groups.length ? `<ul class="group-list">${state.groups.map(groupItem).join('')}</ul>`
                                         : '<div class="hint">Групп пока нет — создайте первую.</div>'}
                </div>
                <div class="panel">${peoplePanel()}</div>
            </div>`;
        // Сначала — поле в строке, которую сейчас правят; иначе — поле «ФИО» для быстрого ввода
        const focus = root.querySelector('.editing [data-autofocus], .group-item [data-autofocus]')
                   || root.querySelector('[data-autofocus]');
        if (focus) focus.focus();
    }

    function groupItem(g) {
        if (g.id === state.editGroupId) {
            return `<li class="group-item active">
                <form class="inline-form" data-action="rename-group" data-id="${esc(g.id)}" style="margin:0; flex:1">
                    <input name="name" value="${esc(g.name)}" maxlength="100" required data-autofocus>
                    <button class="btn btn-primary btn-sm" type="submit">OK</button>
                    <button class="btn btn-secondary btn-sm" type="button" data-action="cancel-group">✕</button>
                </form>
            </li>`;
        }
        return `<li class="group-item ${g.id === state.groupId ? 'active' : ''}" data-action="select-group" data-id="${esc(g.id)}">
            <span class="name" title="${esc(g.name)}">${esc(g.name)}</span>
            <span class="count" title="Участников">${g.count}</span>
            <button class="icon-btn" title="Переименовать" data-action="edit-group" data-id="${esc(g.id)}">✎</button>
            <button class="icon-btn danger" title="Удалить группу" data-action="delete-group" data-id="${esc(g.id)}">🗑</button>
        </li>`;
    }

    function peoplePanel() {
        const group = currentGroup();
        if (!group) {
            return '<h2>Участники</h2><div class="hint">Выберите или создайте группу слева — в неё добавляются участники.</div>';
        }
        const rows = state.people.map(personRow).join('');
        return `
            <div class="people-head">
                <h2>${esc(group.name)}</h2>
                <span class="count">${state.people.length} ${plural(state.people.length, 'участник', 'участника', 'участников')}</span>
            </div>
            <form class="inline-form" data-action="add-person">
                <input name="fio" placeholder="ФИО" maxlength="200" required data-autofocus>
                <input name="position" placeholder="Должность" maxlength="200">
                <button class="btn btn-primary btn-sm" type="submit">Добавить</button>
            </form>
            ${state.people.length ? `
                <table class="people-table">
                    <thead><tr><th>ФИО</th><th>Должность</th><th></th></tr></thead>
                    <tbody>${rows}</tbody>
                </table>` : '<div class="hint">В группе пока нет участников.</div>'}`;
    }

    function personRow(p) {
        if (p.id === state.editPersonId) {
            const options = state.groups.map(g =>
                `<option value="${esc(g.id)}" ${g.id === p.groupId ? 'selected' : ''}>${esc(g.name)}</option>`).join('');
            return `<tr class="editing">
                <td><input form="edit-${esc(p.id)}" name="fio" value="${esc(p.fio)}" maxlength="200" required data-autofocus></td>
                <td><input form="edit-${esc(p.id)}" name="position" value="${esc(p.position)}" maxlength="200">
                    <div style="margin-top:6px"><select form="edit-${esc(p.id)}" name="groupId" title="Группа">${options}</select></div></td>
                <td class="actions">
                    <form id="edit-${esc(p.id)}" data-action="save-person" data-id="${esc(p.id)}" style="display:inline">
                        <button class="btn btn-primary btn-sm" type="submit">Сохранить</button>
                    </form>
                    <button class="btn btn-secondary btn-sm" type="button" data-action="cancel-person">Отмена</button>
                </td>
            </tr>`;
        }
        return `<tr>
            <td>${esc(p.fio)}</td>
            <td class="position">${esc(p.position) || '<span style="opacity:.4">—</span>'}</td>
            <td class="actions">
                <button class="icon-btn" title="Изменить" data-action="edit-person" data-id="${esc(p.id)}">✎</button>
                <button class="icon-btn danger" title="Удалить" data-action="delete-person" data-id="${esc(p.id)}">🗑</button>
            </td>
        </tr>`;
    }

    function plural(n, one, few, many) {
        const m10 = n % 10, m100 = n % 100;
        if (m10 === 1 && m100 !== 11) return one;
        if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
        return many;
    }

    // ---------- действия ----------

    root.addEventListener('submit', async event => {
        event.preventDefault();
        const form = event.target;
        const data = Object.fromEntries(new FormData(form));
        const id = form.dataset.id;
        try {
            switch (form.dataset.action) {
                case 'add-group': {
                    const { group } = await api('POST', '/api/groups', { name: data.name });
                    toast('Группа создана');
                    await loadGroups(group.id);
                    break;
                }
                case 'rename-group':
                    await api('PUT', '/api/groups/' + id, { name: data.name });
                    state.editGroupId = null;
                    await loadGroups();
                    break;
                case 'add-person':
                    await api('POST', '/api/people', { groupId: state.groupId, fio: data.fio, position: data.position });
                    await loadGroups(); // обновить счётчик и список
                    break;
                case 'save-person': {
                    const values = Object.fromEntries(
                        [...root.querySelectorAll(`[form="edit-${CSS.escape(id)}"]`)].map(el => [el.name, el.value]));
                    await api('PUT', '/api/people/' + id, values);
                    state.editPersonId = null;
                    if (values.groupId && values.groupId !== state.groupId) toast('Участник перенесён в другую группу');
                    await loadGroups();
                    break;
                }
            }
        } catch (e) {
            toast(e.message, true);
        }
    });

    root.addEventListener('click', async event => {
        const el = event.target.closest('[data-action]');
        if (!el || el.tagName === 'FORM') return;
        const id = el.dataset.id;
        try {
            switch (el.dataset.action) {
                case 'select-group':
                    if (id !== state.groupId) {
                        state.groupId = id;
                        state.editPersonId = null;
                        await loadPeople();
                    }
                    break;
                case 'edit-group':
                    event.stopPropagation();
                    state.editGroupId = id;
                    render();
                    break;
                case 'cancel-group':
                    state.editGroupId = null;
                    render();
                    break;
                case 'delete-group': {
                    event.stopPropagation();
                    const g = state.groups.find(x => x.id === id);
                    const extra = g && g.count ? ` и ${g.count} ${plural(g.count, 'участника', 'участников', 'участников')} в ней` : '';
                    if (!confirm(`Удалить группу «${g ? g.name : ''}»${extra}?`)) return;
                    await api('DELETE', '/api/groups/' + id);
                    toast('Группа удалена');
                    await loadGroups();
                    break;
                }
                case 'edit-person':
                    state.editPersonId = id;
                    render();
                    break;
                case 'cancel-person':
                    state.editPersonId = null;
                    render();
                    break;
                case 'delete-person': {
                    const p = state.people.find(x => x.id === id);
                    if (!confirm(`Удалить участника «${p ? p.fio : ''}»?`)) return;
                    await api('DELETE', '/api/people/' + id);
                    await loadGroups();
                    break;
                }
            }
        } catch (e) {
            toast(e.message, true);
        }
    });

    // Esc — выйти из редактирования
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && (state.editGroupId || state.editPersonId)) {
            state.editGroupId = null;
            state.editPersonId = null;
            render();
        }
    });

    showTab();
})();
