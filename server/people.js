// Группы и участники (требования 457 и 460).
// Группы создаются отдельно, в группу добавляют людей: ФИО и должность.
// Человек состоит в одной группе; при удалении группы удаляются и её участники.
// Все маршруты — под /api, то есть только после входа оператора (см. server.js).

const store = require('./store');

const collator = new Intl.Collator('ru', { sensitivity: 'base', numeric: true });

function text(value, max) {
    return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function groupsWithCounts() {
    const groups = store.load('groups');
    const people = Object.values(store.load('people'));
    return Object.values(groups)
        .map(g => ({ ...g, count: people.filter(p => p.groupId === g.id).length }))
        .sort((a, b) => collator.compare(a.name, b.name));
}

function sortPeople(list) {
    return list.sort((a, b) => collator.compare(a.fio, b.fio));
}

function nameTaken(groups, name, exceptId) {
    return Object.values(groups).some(g => g.id !== exceptId && collator.compare(g.name, name) === 0);
}

// Удалённые участники освобождают свои места на табличках
function freePlaces(personIds) {
    if (!personIds.length) return;
    const places = store.load('places');
    let changed = false;
    for (const place of Object.values(places)) {
        if (place.personId && personIds.includes(place.personId)) {
            place.personId = null;
            changed = true;
        }
    }
    if (changed) store.save('places', places);
}

function mount(app) {
    // ---------- группы ----------

    app.get('/api/groups', (req, res) => {
        res.json({ groups: groupsWithCounts() });
    });

    app.post('/api/groups', (req, res) => {
        const name = text(req.body?.name, 100);
        if (!name) return res.status(400).json({ error: 'Укажите название группы' });
        const groups = store.load('groups');
        if (nameTaken(groups, name)) return res.status(409).json({ error: 'Группа с таким названием уже есть' });
        const id = store.nextId('groups', groups);
        groups[id] = { id, name, createdAt: new Date().toISOString() };
        store.save('groups', groups);
        res.json({ group: { ...groups[id], count: 0 } });
    });

    app.put('/api/groups/:id', (req, res) => {
        const groups = store.load('groups');
        const group = groups[req.params.id];
        if (!group) return res.status(404).json({ error: 'Группа не найдена' });
        const name = text(req.body?.name, 100);
        if (!name) return res.status(400).json({ error: 'Укажите название группы' });
        if (nameTaken(groups, name, group.id)) return res.status(409).json({ error: 'Группа с таким названием уже есть' });
        group.name = name;
        store.save('groups', groups);
        res.json({ group });
    });

    app.delete('/api/groups/:id', (req, res) => {
        const groups = store.load('groups');
        if (!groups[req.params.id]) return res.status(404).json({ error: 'Группа не найдена' });
        const people = store.load('people');
        const removed = [];
        for (const [id, p] of Object.entries(people)) {
            if (p.groupId === req.params.id) {
                delete people[id];
                removed.push(id);
            }
        }
        delete groups[req.params.id];
        store.save('people', people);
        store.save('groups', groups);
        freePlaces(removed);
        res.json({ success: true, deletedPeople: removed.length });
    });

    // ---------- участники ----------

    // Все участники или участники одной группы: /api/people?groupId=1
    app.get('/api/people', (req, res) => {
        let list = Object.values(store.load('people'));
        if (req.query.groupId) list = list.filter(p => p.groupId === String(req.query.groupId));
        res.json({ people: sortPeople(list) });
    });

    app.post('/api/people', (req, res) => {
        const groupId = String(req.body?.groupId ?? '');
        if (!store.load('groups')[groupId]) return res.status(400).json({ error: 'Выберите группу' });
        const fio = text(req.body?.fio, 200);
        if (!fio) return res.status(400).json({ error: 'Укажите ФИО' });
        const position = text(req.body?.position, 200);
        const people = store.load('people');
        const id = store.nextId('people', people);
        const now = new Date().toISOString();
        people[id] = { id, groupId, fio, position, createdAt: now, updatedAt: now };
        store.save('people', people);
        res.json({ person: people[id] });
    });

    app.put('/api/people/:id', (req, res) => {
        const people = store.load('people');
        const person = people[req.params.id];
        if (!person) return res.status(404).json({ error: 'Участник не найден' });
        if (req.body?.fio !== undefined) {
            const fio = text(req.body.fio, 200);
            if (!fio) return res.status(400).json({ error: 'Укажите ФИО' });
            person.fio = fio;
        }
        if (req.body?.position !== undefined) person.position = text(req.body.position, 200);
        if (req.body?.groupId !== undefined) {
            const groupId = String(req.body.groupId);
            if (!store.load('groups')[groupId]) return res.status(400).json({ error: 'Такой группы нет' });
            person.groupId = groupId;
        }
        person.updatedAt = new Date().toISOString();
        store.save('people', people);
        res.json({ person });
    });

    app.delete('/api/people/:id', (req, res) => {
        const people = store.load('people');
        if (!people[req.params.id]) return res.status(404).json({ error: 'Участник не найден' });
        delete people[req.params.id];
        store.save('people', people);
        freePlaces([req.params.id]);
        res.json({ success: true });
    });
}

module.exports = { mount };
