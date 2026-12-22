(function () {
    'use strict';

    const pills = document.querySelectorAll('.filter-pill');
    const cards = document.querySelectorAll('.home-grant-card');
    const countLabel = document.getElementById('filter-count');
    const emptyMessage = document.getElementById('grant-empty');

    if (!pills.length || !cards.length || document.getElementById('region-trigger')) return;

    function setActive(pill, active) {
        pill.classList.toggle('is-active', active);
        pill.setAttribute('aria-checked', active ? 'true' : 'false');
    }

    function selectInGroup(group, clickedPill) {
        const groupPills = document.querySelectorAll('.filter-pill[data-group="' + group + '"]');
        groupPills.forEach(p => setActive(p, p === clickedPill));
    }

    function getActiveValue(group) {
        const active = document.querySelector('.filter-pill[data-group="' + group + '"].is-active');
        if (!active || active.dataset.action === 'reset') return '';
        return active.dataset.value || '';
    }

    function applyFilters() {
        const activeRegion = getActiveValue('region');
        const activeBenef = getActiveValue('beneficiario');

        let visible = 0;

        cards.forEach(card => {
            const cardRegion = card.dataset.region || '';
            const cardBenef = card.dataset.beneficiario || '';

            const regionMatch = !activeRegion || cardRegion === activeRegion;
            const benefMatch = !activeBenef || cardBenef === activeBenef;

            const show = regionMatch && benefMatch;
            card.hidden = !show;
            if (show) visible++;
        });

        if (countLabel) {
            const anyFilter = activeRegion || activeBenef;
            if (anyFilter) {
                countLabel.textContent = visible + ' resultado' + (visible === 1 ? '' : 's');
            } else {
                countLabel.textContent = '';
            }
        }

        if (emptyMessage) {
            emptyMessage.hidden = visible > 0;
        }
    }

    pills.forEach(pill => {
        pill.addEventListener('click', () => {
            const group = pill.dataset.group;
            if (!group) return;

            const wasActive = pill.classList.contains('is-active');

            if (pill.dataset.action === 'reset') {
                const resetPill = pill;
                selectInGroup(group, resetPill);
            } else if (wasActive) {
                const resetPill = document.querySelector('.filter-pill[data-group="' + group + '"][data-action="reset"]');
                if (resetPill) selectInGroup(group, resetPill);
            } else {
                selectInGroup(group, pill);
            }

            applyFilters();
        });
    });
})();

(function () {
    'use strict';

    const cards = document.querySelectorAll('.home-grant-card');
    const trigger = document.getElementById('region-trigger');
    const panel = document.getElementById('region-panel');
    if (!cards.length || !trigger || !panel) return;

    const summary = document.getElementById('region-summary');
    const search = document.getElementById('region-search');
    const allBox = document.getElementById('region-all');
    const applyBtn = document.getElementById('region-apply');
    const selectedCount = document.getElementById('region-selected-count');
    const noResults = document.getElementById('region-noresults');
    const resetBtn = document.getElementById('filter-reset');
    const benefRadios = document.querySelectorAll('input[name="beneficiario"]');
    const benefActive = document.getElementById('benef-active');
    const benefClear = document.getElementById('benef-clear');
    const countLabel = document.getElementById('filter-count');
    const emptyMessage = document.getElementById('grant-empty');

    const comBoxes = Array.from(panel.querySelectorAll('.region-com-input'));
    const optBoxes = Array.from(panel.querySelectorAll('.region-opt-input'));
    const groups = Array.from(panel.querySelectorAll('.region-group'));

    let applied = { coms: new Set(), regs: new Set() };

    function normalize(text) {
        return (text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    }

    function optsOf(com) {
        return optBoxes.filter(b => b.dataset.com === com);
    }

    function readPending() {
        return {
            coms: new Set(comBoxes.filter(b => b.checked).map(b => b.dataset.com)),
            regs: new Set(optBoxes.filter(b => b.checked).map(b => b.value))
        };
    }

    function syncCom(com) {
        const box = comBoxes.find(b => b.dataset.com === com);
        if (!box) return;
        const opts = optsOf(com);
        if (!opts.length) {
            box.indeterminate = false;
            return;
        }
        const checked = opts.filter(o => o.checked).length;
        box.checked = checked === opts.length;
        box.indeterminate = checked > 0 && checked < opts.length;
    }

    function selectionLabel(state) {
        const parts = [];
        state.coms.forEach(com => {
            const box = comBoxes.find(b => b.dataset.com === com);
            if (box) parts.push(box.dataset.label);
        });
        optBoxes.forEach(o => {
            if (o.checked && !state.coms.has(o.dataset.com)) parts.push(o.dataset.label);
        });
        return parts;
    }

    function updatePanelState() {
        const pending = readPending();
        const parts = selectionLabel(pending);
        allBox.checked = parts.length === 0;
        if (!parts.length) {
            selectedCount.textContent = 'Ninguna región seleccionada (Toda España)';
        } else {
            selectedCount.textContent = parts.length + (parts.length === 1 ? ' región seleccionada' : ' regiones seleccionadas');
        }
    }

    function writeState(state) {
        comBoxes.forEach(b => {
            b.checked = state.coms.has(b.dataset.com);
            b.indeterminate = false;
        });
        optBoxes.forEach(o => {
            o.checked = state.regs.has(o.value) || state.coms.has(o.dataset.com);
        });
        comBoxes.forEach(b => syncCom(b.dataset.com));
        updatePanelState();
    }

    function updateSummary() {
        const coms = Array.from(applied.coms);
        const loose = optBoxes.filter(o => applied.regs.has(o.value) && !applied.coms.has(o.dataset.com));
        const total = coms.length + loose.length;
        let text = 'Toda España';
        if (total === 1 && coms.length === 1) {
            text = comBoxes.find(b => b.dataset.com === coms[0]).dataset.label;
        } else if (total > 0 && !coms.length) {
            const comSet = new Set(loose.map(o => o.dataset.com));
            const comBox = comSet.size === 1 ? comBoxes.find(b => b.dataset.com === loose[0].dataset.com) : null;
            if (comBox) {
                const detail = loose.length === 1 ? loose[0].dataset.label + ' seleccionada' : loose.length + ' seleccionadas';
                summary.innerHTML = '';
                summary.append(comBox.dataset.label + ' ');
                const small = document.createElement('span');
                small.className = 'region-summary-detail';
                small.textContent = '(' + detail + ')';
                summary.append(small);
                return;
            }
            text = total === 1 ? loose[0].dataset.label : total + ' regiones seleccionadas';
        } else if (total > 1) {
            text = total + ' regiones seleccionadas';
        }
        summary.textContent = text;
    }

    function currentBenef() {
        const r = Array.from(benefRadios).find(x => x.checked);
        return r ? r.value : '';
    }

    function applyFilters() {
        const benef = currentBenef();
        const anyRegion = applied.coms.size > 0 || applied.regs.size > 0;
        let visible = 0;

        cards.forEach(card => {
            const region = card.dataset.region || '';
            const com = card.dataset.comunidad || '';
            const regionMatch = !anyRegion || applied.regs.has(region) || (com && applied.coms.has(com));
            const benefMatch = !benef || (card.dataset.beneficiario || '') === benef;
            const show = regionMatch && benefMatch;
            card.hidden = !show;
            if (show) visible++;
        });

        if (countLabel) {
            countLabel.textContent = (anyRegion || benef) ? visible + ' resultado' + (visible === 1 ? '' : 's') : '';
        }
        if (emptyMessage) emptyMessage.hidden = visible > 0;
    }

    function filterSearch() {
        const q = normalize(search.value);
        let anyVisible = false;
        groups.forEach(group => {
            const comName = normalize((group.querySelector('.region-com-name') || {}).textContent);
            const comMatch = !q || comName.includes(q);
            let optVisible = false;
            group.querySelectorAll('.region-opt').forEach(label => {
                const match = comMatch || normalize(label.textContent).includes(q);
                label.hidden = !match;
                if (match) optVisible = true;
            });
            const show = comMatch || optVisible;
            group.hidden = !show;
            if (show) anyVisible = true;
        });
        if (noResults) noResults.hidden = anyVisible;
    }

    function isOpen() {
        return !panel.hidden;
    }

    function openPanel() {
        writeState(applied);
        panel.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
        trigger.classList.add('is-open');
        search.focus();
    }

    function closePanel(restoreFocus) {
        if (!isOpen()) return;
        panel.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        trigger.classList.remove('is-open');
        search.value = '';
        filterSearch();
        writeState(applied);
        if (restoreFocus) trigger.focus();
    }

    trigger.addEventListener('click', () => {
        if (isOpen()) closePanel(false);
        else openPanel();
    });

    comBoxes.forEach(box => {
        box.addEventListener('change', () => {
            optsOf(box.dataset.com).forEach(o => { o.checked = box.checked; });
            box.indeterminate = false;
            updatePanelState();
        });
    });

    optBoxes.forEach(box => {
        box.addEventListener('change', () => {
            syncCom(box.dataset.com);
            updatePanelState();
        });
    });

    allBox.addEventListener('change', () => {
        if (allBox.checked) {
            writeState({ coms: new Set(), regs: new Set() });
        } else {
            allBox.checked = !readPending().coms.size && !readPending().regs.size;
        }
    });

    search.addEventListener('input', filterSearch);

    applyBtn.addEventListener('click', () => {
        const pending = readPending();
        pending.coms.forEach(com => optsOf(com).forEach(o => pending.regs.delete(o.value)));
        applied = pending;
        updateSummary();
        applyFilters();
        closePanel(true);
    });

    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && isOpen()) {
            e.preventDefault();
            closePanel(true);
        }
    });

    document.addEventListener('click', e => {
        if (isOpen() && !panel.contains(e.target) && !trigger.contains(e.target)) closePanel(false);
    });

    function updateBenef() {
        const r = Array.from(benefRadios).find(x => x.checked);
        if (benefActive) benefActive.textContent = r ? r.dataset.label : 'Todos los perfiles';
        benefRadios.forEach(x => x.closest('.benef-opt').classList.toggle('is-active', x.checked));
        applyFilters();
    }

    benefRadios.forEach(r => r.addEventListener('change', updateBenef));

    function clearBenef() {
        const all = Array.from(benefRadios).find(x => x.value === '');
        if (all) all.checked = true;
        updateBenef();
    }

    if (benefClear) benefClear.addEventListener('click', clearBenef);

    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            applied = { coms: new Set(), regs: new Set() };
            closePanel(false);
            writeState(applied);
            updateSummary();
            clearBenef();
        });
    }

    writeState(applied);
    updateBenef();
})();
