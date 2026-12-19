/* =========================================================
app.js — Финансовая модель розничной сети (РФ) Glass Edition
========================================================= */
const STORAGE_KEY = 'retail_finmodel_ru_v1';
const BUY_CURRENCIES = {
    USD: { code: 'USD', symbol: '$', defaultRate: 92.0 },
    EUR: { code: 'EUR', symbol: '€', defaultRate: 100.0 },
    CNY: { code: 'CNY', symbol: '¥', defaultRate: 12.7 }
};

// Налоговые режимы РФ
const TAX_REGIMES_RU = {
    usn6: { id: 'usn6', name: 'ИП / ООО УСН Доходы (6%)', businessTaxPct: 6, base: 'revenue', vatPct: 0, label: 'УСН 6% от выручки' },
    usn6_vat5: { id: 'usn6_vat5', name: 'УСН Доходы (6% + НДС 5%)', businessTaxPct: 6, base: 'revenue', vatPct: 5, label: 'УСН 6% + НДС 5%' },
    usn6_vat7: { id: 'usn6_vat7', name: 'УСН Доходы (6% + НДС 7%)', businessTaxPct: 6, base: 'revenue', vatPct: 7, label: 'УСН 6% + НДС 7%' },
    usn15: { id: 'usn15', name: 'УСН Доходы − Расходы (15%)', businessTaxPct: 15, base: 'profit', vatPct: 0, label: 'УСН 15% от прибыли' },
    osno25: { id: 'osno25', name: 'ООО ОСНО (Прибыль 25% + НДС 20%)', businessTaxPct: 25, base: 'profit', vatPct: 20, label: 'Налог на прибыль 25%' },
    custom: { id: 'custom', name: 'Настраиваемый режим', custom: true }
};

const RAMP_PROFILES = {
    0: [],
    2: [0.6, 0.85],
    3: [0.5, 0.75, 0.9],
    6: [0.4, 0.55, 0.7, 0.8, 0.9, 0.95]
};

const state = {
    activeScenario: 'A',
    buyCurrency: 'USD',
    taxRegime: 'usn6',
    ratesSource: 'base',
    rates: { USD: 92.0, EUR: 100.0, CNY: 12.7 },
    scenarios: { A: {}, B: {} }
};

function getBaseDemoScenario() {
    return {
        areaTotal: 160, areaSales: 130, unitsPerSqm: 13, stockWarehousePct: 20,
        unitCostBuy: 31, markupPct: 110, discountPct: 10, monthlyRevenue: 3690000,
        capexSmr: 40000, capexLight: 400000, capexSign: 100000, capexFurniture: 1000000,
        capexCompensation: 0, capexMannequins: 120000, capexAntitheft: 50000,
        capexHangers: 120000, capexOther: 200000,
        itPc: 45000, itFr: 35000, itScanner: 8000, itPrinter: 22000,
        itMfu: 12000, itSoft: 12000, itConsumables: 6000,
        vatPct: 0, businessTaxPct: 6, customTaxBase: 'profit',
        salaryType: 'net', staffCount: 4, staffSalary: 75000, staffBonusPct: 2,
        ndflPct: 13, socialTaxPct: 30.2,
        rentMonthly: 450000, logisticsMonthly: 15000, acquiringPct: 1.5, otherOpexMonthly: 36000,
        amortizationMonths: 24,
        wholesaleRevenue: 1500000, wholesaleMarkupPct: 25,
        officeExpenses: 1200000, targetStoresCount: 5, rampUpMonths: 3
    };
}

/* ---------- Управление состоянием ---------- */
function initDefaultScenarios() {
    state.buyCurrency = 'USD';
    state.taxRegime = 'usn6';
    state.ratesSource = 'base';
    state.scenarios.A = getBaseDemoScenario();
    
    const planB = Object.assign({}, state.scenarios.A);
    planB.monthlyRevenue = Math.round(planB.monthlyRevenue * 1.15);
    planB.rentMonthly = Math.round(planB.rentMonthly * 0.9);
    planB.rampUpMonths = 2;
    state.scenarios.B = planB;
}

function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
}

function loadState() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        if (parsed && parsed.scenarios && parsed.scenarios.A && parsed.scenarios.B) {
            const base = getBaseDemoScenario();
            state.activeScenario = parsed.activeScenario || 'A';
            state.buyCurrency = parsed.buyCurrency || 'USD';
            state.taxRegime = parsed.taxRegime || 'usn6';
            state.ratesSource = parsed.ratesSource || 'base';
            state.rates = Object.assign({}, state.rates, parsed.rates || {});
            state.scenarios.A = Object.assign({}, base, parsed.scenarios.A);
            state.scenarios.B = Object.assign({}, base, parsed.scenarios.B);
            return true;
        }
    } catch (e) { return false; }
    return false;
}

async function fetchCbrRates() {
    const statusEl = document.getElementById('ratesStatus');
    if (statusEl) { statusEl.textContent = 'Загрузка...'; statusEl.style.opacity = '0.7'; }
    
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    
    try {
        const response = await fetch('https://www.cbr-xml-daily.ru/daily_json.js', { signal: controller.signal });
        clearTimeout(timeoutId);
        if (!response.ok) throw new Error('Ошибка сети');
        
        const json = await response.json();
        if (json && json.Valute) {
            if (json.Valute.USD) state.rates.USD = Number((json.Valute.USD.Value / json.Valute.USD.Nominal).toFixed(2));
            if (json.Valute.EUR) state.rates.EUR = Number((json.Valute.EUR.Value / json.Valute.EUR.Nominal).toFixed(2));
            if (json.Valute.CNY) state.rates.CNY = Number((json.Valute.CNY.Value / json.Valute.CNY.Nominal).toFixed(2));
            
            state.ratesSource = 'cbr';
            document.getElementById('rateUSD').value = state.rates.USD;
            document.getElementById('rateEUR').value = state.rates.EUR;
            document.getElementById('rateCNY').value = state.rates.CNY;
            
            if (statusEl) {
                const dateStr = json.Date ? json.Date.slice(0, 10).split('-').reverse().join('.') : '';
                statusEl.textContent = 'ЦБ РФ (' + dateStr + ')';
                statusEl.style.opacity = '1';
            }
            saveState();
            renderAll();
        }
    } catch (err) {
        clearTimeout(timeoutId);
        if (statusEl) { statusEl.textContent = 'Базовые'; statusEl.style.opacity = '0.7'; }
    }
}

/* ---------- Расчетный движок (вызов formulas.js) ---------- */
// Примечание: Функция calculateScenario определена в formulas.js
// Здесь мы используем её для рендеринга

function fmtRub(val) {
    if (!isFinite(val)) return '∞';
    return Math.round(val).toLocaleString('ru-RU') + ' ₽';
}

function fmtCurr(val, code) {
    if (!isFinite(val)) return '∞';
    return Math.round(val).toLocaleString('ru-RU') + ' ' + code;
}

function fmtShortMoney(val) {
    if (!isFinite(val)) return '0';
    const abs = Math.abs(val);
    const sign = val < 0 ? '−' : '';
    if (abs >= 1000000) return sign + (abs / 1000000).toFixed(1).replace('.', ',') + 'M';
    if (abs >= 1000) return sign + Math.round(abs / 1000) + 'K';
    return sign + Math.round(abs);
}

function fmtPct(ratio, digits) {
    const d = digits !== undefined ? digits : 1;
    if (!isFinite(ratio)) return '0,0 %';
    return (ratio * 100).toFixed(d).replace('.', ',') + ' %';
}

function fmtMonths(val) {
    if (!isFinite(val) || val < 0) return 'Не окупается';
    return val.toFixed(1).replace('.', ',') + ' мес.';
}

function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
}

function syncInputsFromState() {
    const data = state.scenarios[state.activeScenario];
    document.getElementById('buyCurrencySelect').value = state.buyCurrency;
    document.getElementById('taxRegimeSelect').value = state.taxRegime;
    document.getElementById('rateUSD').value = state.rates.USD;
    document.getElementById('rateEUR').value = state.rates.EUR;
    document.getElementById('rateCNY').value = state.rates.CNY;
    
    document.querySelectorAll('.buy-curr-code').forEach(el => el.textContent = state.buyCurrency);
    
    document.querySelectorAll('[data-field]').forEach(el => {
        const key = el.getAttribute('data-field');
        if (data[key] !== undefined) el.value = data[key];
    });

    document.querySelectorAll('.tab-btn').forEach(btn => {
        const isActive = btn.dataset.scenario === state.activeScenario;
        btn.classList.toggle('active', isActive);
    });

    const customCard = document.getElementById('customTaxBaseCard');
    if (customCard) customCard.classList.toggle('hidden', state.taxRegime !== 'custom');
}

function renderAll() {
    const resA = calculateScenario(state.scenarios.A, state.buyCurrency, state.taxRegime, state.rates);
    const resB = calculateScenario(state.scenarios.B, state.buyCurrency, state.taxRegime, state.rates);
    const res = state.activeScenario === 'A' ? resA : resB;

    // KPI
    const netProfitEl = document.getElementById('kpiNetProfit');
    if (netProfitEl) {
        netProfitEl.textContent = fmtRub(res.netProfit);
        netProfitEl.style.color = res.netProfit < 0 ? 'var(--red)' : 'var(--green)';
    }
    
    const netProfitBuy = res.buyRate > 0 ? res.netProfit / res.buyRate : 0;
    setText('kpiNetProfitBuyCurr', fmtCurr(netProfitBuy, res.buyCurrencyCode) + ' / мес.');
    setText('kpiNpm', fmtPct(res.npm, 2));
    setText('kpiGmr', fmtPct(res.gmr, 1));
    setText('kpiTotalInvest', fmtRub(res.totalInvestment));
    setText('kpiPaybackReal', fmtMonths(res.paybackReal));
    setText('kpiStoresNeeded', isFinite(res.breakevenStores) ? res.breakevenStores + ' маг.' : 'Не окупается');
    setText('kpiStoresLabel', res.targetStoresCount);
    setText('kpiNetworkProfit', fmtRub(res.totalNetworkProfit));

    // Структура выручки
    const revBase = Math.max(1, res.netRevenue);
    const cogsPct = Math.max(0, Math.min(100, (res.cogs / revBase) * 100));
    const opexAmortPct = Math.max(0, Math.min(100, ((res.opexTotal + res.amortization) / revBase) * 100));
    const taxAllPct = Math.max(0, Math.min(100, (res.businessTax / revBase) * 100));
    const profitPct = Math.max(0, Math.min(100, (res.netProfit / revBase) * 100));

    setText('legCogs', cogsPct.toFixed(1) + '%');
    setText('legOpex', opexAmortPct.toFixed(1) + '%');
    setText('legTax', taxAllPct.toFixed(1) + '%');
    setText('legProfit', profitPct.toFixed(1) + '%');

    const setBar = (id, pct) => {
        const el = document.getElementById(id);
        if (el) {
            el.style.width = pct + '%';
            el.textContent = pct >= 7 ? Math.round(pct) + '%' : '';
        }
    };
    setBar('barCogs', cogsPct);
    setBar('barOpex', opexAmortPct);
    setBar('barTax', taxAllPct);
    setBar('barProfit', profitPct);

    // Блок 1
    setText('outStockUnits', `${res.unitsHall.toLocaleString('ru-RU')} / ${res.unitsWarehouse.toLocaleString('ru-RU')} (${res.unitsTotal.toLocaleString('ru-RU')} шт.)`);
    setText('outEffectiveMarkup', fmtPct(res.effectiveMarkup, 1));
    setText('outAvgRetailPrice', fmtRub(res.avgRetailPrice));

    // Блок 2
    setText('outItSubtotal', fmtRub(res.itSubtotal));
    setText('outCapexTotal', fmtRub(res.capexTotal));
    setText('outCapexPerSqm', fmtRub(res.capexPerSqm));
    setText('outStockBuyCurr', fmtCurr(res.stockTotalBuyCurr, res.buyCurrencyCode));
    setText('outStockTotal', fmtRub(res.stockTotalRub));
    setText('outTotalInvestment', fmtRub(res.totalInvestment));

    // Блок 3 P&L
    setText('pnlRevenue', fmtRub(res.monthlyRevenue));
    setText('pnlVatModeLabel', res.vatModeLabel);
    setText('pnlVatPayable', fmtRub(res.vatPayable));
    setText('pnlNetRevenue', fmtRub(res.netRevenue));
    setText('pnlCogs', fmtRub(res.cogs));
    setText('pnlGrossProfit', fmtRub(res.grossProfit));
    setText('pnlGmr', fmtPct(res.gmr, 2));
    setText('pnlFotNet', fmtRub(res.fotNet));
    setText('pnlNdflAmount', fmtRub(res.ndflAmount));
    setText('pnlFotGross', fmtRub(res.fotGross));
    setText('pnlSocialTax', fmtRub(res.socialTax));
    setText('pnlAcquiring', fmtRub(res.acquiring));
    setText('pnlOpexShare', fmtPct(res.opexShare, 1));
    setText('pnlOpexTotal', fmtRub(res.opexTotal));
    setText('pnlEbitda', fmtRub(res.ebitda));
    setText('pnlOpm', fmtPct(res.opm, 2));
    setText('pnlAmortization', fmtRub(res.amortization));
    setText('pnlTaxBaseLabel', res.taxBaseLabel);
    setText('pnlBusinessTax', fmtRub(res.businessTax));
    setText('pnlNetProfit', fmtRub(res.netProfit));
    setText('pnlNpm', fmtPct(res.npm, 2));

    // Custom режим
    setText('customTaxBaseLabel', state.scenarios[state.activeScenario].customTaxBase === 'revenue' ? 'От выручки (без НДС)' : 'От прибыли');

    // Блок 4 Опт и Офис
    const warnEl = document.getElementById('wholesaleWarning');
    if (warnEl) warnEl.style.display = res.wholesaleMarkupPct < 0 ? 'block' : 'none';
    
    setText('outWholesaleCogs', fmtRub(res.wholesaleCogs));
    setText('outWholesaleNetProfit', fmtRub(res.wholesaleNetProfit));
    setText('outRequiredRetailProfit', fmtRub(res.requiredRetailProfit));
    setText('outBreakevenStores', isFinite(res.breakevenStores) ? res.breakevenStores + ' шт.' : 'Не окупается');
    setText('outTotalNetworkProfit', fmtRub(res.totalNetworkProfit));

    // Блок 5 Эффективность
    setText('outBepRevenue', fmtRub(res.bepRevenue));
    setText('outSafetyMargin', fmtPct(res.safetyMargin, 1));
    setText('outRevPerSqm', fmtRub(res.revPerSqm));
    setText('outProfitPerSqm', fmtRub(res.profitPerSqm));
    setText('outRentPerSqm', fmtRub(res.rentPerSqm));
    setText('outStockTurnover', res.stockTurnover.toFixed(2).replace('.', ',') + ' мес.');
    setText('outPaybackIdeal', fmtMonths(res.paybackIdeal));
    setText('outPaybackReal', fmtMonths(res.paybackReal));

    renderComparisonTable(resA, resB);
    renderPaybackChart(resA, resB);
    renderCashflowTable(res.cashflow12);
}

/* ---------- Графики и Таблицы ---------- */
function renderPaybackChart(resA, resB) {
    const container = document.getElementById('paybackChartContainer');
    if (!container) return;
    setText('chartPaybackA', fmtMonths(resA.paybackReal));
    setText('chartPaybackB', fmtMonths(resB.paybackReal));

    const ptsA = [{ month: 0, cumulative: -resA.totalInvestment }].concat(resA.cashflow24);
    const ptsB = [{ month: 0, cumulative: -resB.totalInvestment }].concat(resB.cashflow24);
    
    const allVals = ptsA.map(p => p.cumulative).concat(ptsB.map(p => p.cumulative), [0]);
    let minVal = Math.min(...allVals);
    let maxVal = Math.max(...allVals);
    if (minVal === maxVal) { minVal -= 100000; maxVal += 100000; }
    const pad = (maxVal - minVal) * 0.1;
    minVal -= pad; maxVal += pad;

    const W = 860, H = 270, padL = 68, padR = 20, padT = 18, padB = 32;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    
    const getX = m => padL + (m / 24) * plotW;
    const getY = val => padT + ((maxVal - val) / (maxVal - minVal)) * plotH;
    const zeroY = getY(0);

    let svgContent = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">`;
    
    // Сетка
    for (let i = 0; i <= 4; i++) {
        const val = minVal + ((maxVal - minVal) * i) / 4;
        const y = getY(val);
        svgContent += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(255,255,255,0.1)" />`;
        svgContent += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="rgba(255,255,255,0.6)">${fmtShortMoney(val)}</text>`;
    }
    
    // Ось X
    for (let m = 0; m <= 24; m += 3) {
        const x = getX(m);
        svgContent += `<text x="${x}" y="${H - 10}" text-anchor="middle" font-size="10" fill="rgba(255,255,255,0.6)">${m}</text>`;
    }

    // Линии
    const pathA = ptsA.map((p, i) => (i === 0 ? 'M' : 'L') + ` ${getX(p.month).toFixed(1)} ${getY(p.cumulative).toFixed(1)}`).join(' ');
    const pathB = ptsB.map((p, i) => (i === 0 ? 'M' : 'L') + ` ${getX(p.month).toFixed(1)} ${getY(p.cumulative).toFixed(1)}`).join(' ');

    svgContent += `<path d="${pathA}" fill="none" stroke="#46d6ff" stroke-width="2.5" />`;
    svgContent += `<path d="${pathB}" fill="none" stroke="#ff6ec7" stroke-width="2.5" />`;
    svgContent += `<line x1="${padL}" y1="${zeroY}" x2="${W - padR}" y2="${zeroY}" stroke="rgba(255,255,255,0.3)" stroke-dasharray="5,5" />`;
    svgContent += `</svg>`;

    container.innerHTML = svgContent;
}

function renderComparisonTable(a, b) {
    const tbody = document.getElementById('comparisonTableBody');
    if (!tbody) return;
    
    const rows = [
        { l: 'Выручка с чеков', va: a.monthlyRevenue, vb: b.monthlyRevenue, t: 'money' },
        { l: 'Чистая прибыль магазина', va: a.netProfit, vb: b.netProfit, t: 'money', accent: true },
        { l: 'Рентабельность (NPM)', va: a.npm, vb: b.npm, t: 'pct' },
        { l: 'Общие инвестиции', va: a.totalInvestment, vb: b.totalInvestment, t: 'money' },
        { l: 'Окупаемость (реальная)', va: a.paybackReal, vb: b.paybackReal, t: 'months' },
        { l: 'Прибыль всей сети', va: a.totalNetworkProfit, vb: b.totalNetworkProfit, t: 'money', accent: true }
    ];

    tbody.innerHTML = rows.map(r => {
        const diff = r.vb - r.va;
        let fmtDiff = '';
        if (r.t === 'money') fmtDiff = (diff > 0 ? '+' : '') + fmtRub(diff);
        else if (r.t === 'pct') fmtDiff = (diff > 0 ? '+' : '') + (diff * 100).toFixed(2).replace('.', ',') + ' п.п.';
        else fmtDiff = (diff > 0 ? '+' : '') + diff.toFixed(1).replace('.', ',') + ' мес.';
        
        const cls = diff > 0 ? 'positive-text' : (diff < 0 ? 'negative-text' : '');
        return `<tr class="${r.accent ? 'highlight' : ''}">
            <td>${r.l}</td>
            <td>${r.t === 'money' ? fmtRub(r.va) : (r.t === 'pct' ? fmtPct(r.va, 2) : fmtMonths(r.va))}</td>
            <td>${r.t === 'money' ? fmtRub(r.vb) : (r.t === 'pct' ? fmtPct(r.vb, 2) : fmtMonths(r.vb))}</td>
            <td class="${cls}">${fmtDiff}</td>
        </tr>`;
    }).join('');
}

function renderCashflowTable(cfList) {
    const tbody = document.getElementById('cashflowTableBody');
    if (!tbody) return;
    tbody.innerHTML = cfList.map(item => `
        <tr>
            <td>${item.month}</td>
            <td>${item.loadPct}%</td>
            <td>${fmtRub(item.revenue)}</td>
            <td>${fmtRub(item.vat)}</td>
            <td>${fmtRub(item.cogs)}</td>
            <td>${fmtRub(item.opex)}</td>
            <td>${fmtRub(item.tax)}</td>
            <td class="${item.cf >= 0 ? 'positive-text' : 'negative-text'}">${fmtRub(item.cf)}</td>
            <td class="${item.cumulative >= 0 ? 'positive-text' : 'negative-text'}">${fmtRub(item.cumulative)}</td>
        </tr>
    `).join('');
}

/* ---------- Экспорт в Excel ---------- */
function exportToExcel() {
    if (typeof XLSX === 'undefined') { alert('Библиотека SheetJS не загружена'); return; }
    
    const resA = calculateScenario(state.scenarios.A, state.buyCurrency, state.taxRegime, state.rates);
    const resB = calculateScenario(state.scenarios.B, state.buyCurrency, state.taxRegime, state.rates);
    const wb = XLSX.utils.book_new();
    
    // Лист Сравнение
    const cmpData = [
        ['Показатель', 'План А', 'План Б', 'Разница'],
        ['Выручка', resA.monthlyRevenue, resB.monthlyRevenue, resB.monthlyRevenue - resA.monthlyRevenue],
        ['Чистая прибыль', resA.netProfit, resB.netProfit, resB.netProfit - resA.netProfit],
        ['Окупаемость (мес)', resA.paybackReal, resB.paybackReal, resB.paybackReal - resA.paybackReal]
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cmpData), 'Сравнение');
    
    // Лист P&L План А
    const pnlData = [
        ['Отчет P&L (План А)', 'Значение'],
        ['Выручка', resA.monthlyRevenue],
        ['Себестоимость', resA.cogs],
        ['EBITDA', resA.ebitda],
        ['Чистая прибыль', resA.netProfit]
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(pnlData), 'P&L План А');

    XLSX.writeFile(wb, 'FinModel_Glass.xlsx');
}

/* ---------- Инициализация событий ---------- */
function bindEvents() {
    document.querySelectorAll('[data-field]').forEach(el => {
        const eventName = el.tagName === 'SELECT' ? 'change' : 'input';
        el.addEventListener(eventName, () => {
            const key = el.getAttribute('data-field');
            const val = el.type === 'number' ? Number(el.value) : el.value;
            state.scenarios[state.activeScenario][key] = val;
            saveState();
            renderAll();
        });
    });

    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            state.activeScenario = btn.dataset.scenario;
            syncInputsFromState();
            saveState();
            renderAll();
        });
    });

    document.getElementById('btn-copy-ab').addEventListener('click', () => {
        state.scenarios.B = JSON.parse(JSON.stringify(state.scenarios.A));
        state.activeScenario = 'B';
        syncInputsFromState();
        saveState();
        renderAll();
    });

    document.getElementById('fetchRatesBtn').addEventListener('click', fetchCbrRates);
    
    ['USD', 'EUR', 'CNY'].forEach(curr => {
        document.getElementById('rate' + curr).addEventListener('input', (e) => {
            const val = Number(e.target.value);
            if (isFinite(val) && val > 0) {
                state.rates[curr] = val;
                state.ratesSource = 'manual';
                saveState();
                renderAll();
            }
        });
    });

    document.getElementById('buyCurrencySelect').addEventListener('change', (e) => {
        state.buyCurrency = e.target.value;
        syncInputsFromState();
        saveState();
        renderAll();
    });

    document.getElementById('taxRegimeSelect').addEventListener('change', (e) => {
        state.taxRegime = e.target.value;
        const cfg = TAX_REGIMES_RU[state.taxRegime];
        if (cfg && !cfg.custom) {
            ['A', 'B'].forEach(sc => {
                state.scenarios[sc].businessTaxPct = cfg.businessTaxPct;
                state.scenarios[sc].vatPct = cfg.vatPct;
            });
        }
        syncInputsFromState();
        saveState();
        renderAll();
    });

    document.getElementById('exportExcelBtn').addEventListener('click', exportToExcel);
    document.getElementById('printBtn').addEventListener('click', () => window.print());
}

document.addEventListener('DOMContentLoaded', () => {
    const restored = loadState();
    if (!restored) initDefaultScenarios();
    
    const statusEl = document.getElementById('ratesStatus');
    if (statusEl) {
        if (state.ratesSource === 'cbr') statusEl.textContent = 'ЦБ РФ';
        else if (state.ratesSource === 'manual') statusEl.textContent = 'Вручную';
        else statusEl.textContent = 'Базовые';
    }

    syncInputsFromState();
    bindEvents();
    renderAll();
});
