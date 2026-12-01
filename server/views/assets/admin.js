// Общее для разделов админки: вкладки, запросы к API, сообщения, экранирование.
// Разделы регистрируются через Admin.section(имя, { show }) — show вызывается при открытии вкладки.

window.Admin = (function () {
    'use strict';

    // Сессия оператора истекла — любой запрос к API вернёт 401, уводим на вход
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (...args) => {
        const response = await nativeFetch(...args);
        if (response.status === 401) window.location.href = '/login';
        return response;
    };

    const sections = {};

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
        toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
    }

    // JSON-запрос; при ошибке бросает Error с текстом от сервера
    async function api(method, url, body) {
        const isForm = body instanceof FormData;
        const res = await fetch(url, {
            method,
            headers: body && !isForm ? { 'Content-Type': 'application/json' } : {},
            body: body ? (isForm ? body : JSON.stringify(body)) : undefined
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Ошибка ' + res.status);
        return data;
    }

    function plural(n, one, few, many) {
        const m10 = n % 10, m100 = n % 100;
        if (m10 === 1 && m100 !== 11) return one;
        if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
        return many;
    }

    async function copy(textValue) {
        try {
            await navigator.clipboard.writeText(textValue);
        } catch {
            // по http (не https) clipboard API может быть недоступен — старый способ
            const ta = document.createElement('textarea');
            ta.value = textValue;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
        }
        toast('Скопировано: ' + textValue);
    }

    function section(name, handlers) {
        sections[name] = handlers;
    }

    function showTab() {
        const names = Object.keys(sections);
        const wanted = location.hash.slice(1);
        const name = names.includes(wanted) ? wanted : names[0];
        for (const n of names) document.getElementById('tab-' + n).hidden = n !== name;
        for (const a of document.querySelectorAll('#tabs a')) a.classList.toggle('active', a.dataset.tab === name);
        sections[name].show && sections[name].show();
    }

    function start() {
        window.addEventListener('hashchange', showTab);
        showTab();
    }

    return { esc, toast, api, plural, copy, section, start };
})();
