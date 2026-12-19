/* =========================================================
formulas_v2.js — Расчетный движок финансовой модели
========================================================= */

/**
 * Основная функция расчета сценария.
 * @param {Object} data - Объект с данными из формы (state.scenarios.A или B)
 * @param {String} buyCurrencyCode - Код валюты закупки (USD/EUR/CNY)
 * @param {String} taxRegimeId - ID налогового режима (usn6, osno25 и т.д.)
 * @param {Object} rates - Объект с текущими курсами валют
 * @returns {Object} Результат расчетов
 */
function calculateScenario(data, buyCurrencyCode, taxRegimeId, rates) {
    // 1. Инициализация констант и курсов
    const BUY_CURRENCIES = {
        USD: { code: 'USD', symbol: '$', defaultRate: 92.0 },
        EUR: { code: 'EUR', symbol: '€', defaultRate: 100.0 },
        CNY: { code: 'CNY', symbol: '¥', defaultRate: 12.7 }
    };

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

    const buyCurrInfo = BUY_CURRENCIES[buyCurrencyCode] || BUY_CURRENCIES.USD;
    const buyRate = Number(rates[buyCurrInfo.code]) || buyCurrInfo.defaultRate;
    const regimeCfg = TAX_REGIMES_RU[taxRegimeId] || TAX_REGIMES_RU.usn6;

    // 2. Помещение, товарный запас и ценообразование
    const areaTotal = Math.max(0, Number(data.areaTotal) || 0);
    const areaSales = Math.max(0, Number(data.areaSales) || 0);
    const unitsPerSqm = Math.max(0, Number(data.unitsPerSqm) || 0);
    const stockWarehousePct = Math.max(0, Number(data.stockWarehousePct) || 0) / 100;
    
    const unitCostBuy = Math.max(0, Number(data.unitCostBuy) || 0);
    const markupPct = Math.max(0, Number(data.markupPct) || 0) / 100;
    const discountPct = Math.min(0.99, Math.max(0, Number(data.discountPct) || 0) / 100);
    const monthlyRevenue = Math.max(0, Number(data.monthlyRevenue) || 0);

    const unitsHall = Math.round(areaSales * unitsPerSqm);
    const unitsWarehouse = Math.round(unitsHall * stockWarehousePct);
    const unitsTotal = unitsHall + unitsWarehouse;
    
    const stockTotalBuyCurr = unitsTotal * unitCostBuy;
    const stockTotalRub = stockTotalBuyCurr * buyRate;
    
    // Эффективная наценка с учетом скидок
    const effectiveMarkup = (1 + markupPct) * (1 - discountPct) - 1;
    const effectiveMarkupSafe = Math.max(-0.95, effectiveMarkup);
    const avgRetailPrice = unitCostBuy * buyRate * (1 + effectiveMarkupSafe);

    // 3. Инвестиции (CAPEX)
    const itSubtotal = 
        (Number(data.itPc) || 0) + 
        (Number(data.itFr) || 0) + 
        (Number(data.itScanner) || 0) + 
        (Number(data.itPrinter) || 0) + 
        (Number(data.itMfu) || 0) + 
        (Number(data.itSoft) || 0) + 
        (Number(data.itConsumables) || 0);

    const capexGross = 
        (Number(data.capexSmr) || 0) + 
        (Number(data.capexLight) || 0) + 
        (Number(data.capexSign) || 0) + 
        (Number(data.capexFurniture) || 0) + 
        (Number(data.capexMannequins) || 0) + 
        (Number(data.capexAntitheft) || 0) + 
        (Number(data.capexHangers) || 0) + 
        (Number(data.capexOther) || 0) + 
        itSubtotal;

    const capexCompensation = Math.max(0, Number(data.capexCompensation) || 0);
    const capexTotal = Math.max(0, capexGross - capexCompensation);
    const capexPerSqm = areaTotal > 0 ? capexTotal / areaTotal : 0;
    const totalInvestment = capexTotal + stockTotalRub;

    // 4. НДС, выручка без НДС и себестоимость
    const vatPct = Math.max(0, Number(data.vatPct) || 0) / 100;
    
    // Определение режима НДС
    let vatMode = 'none';
    if (vatPct > 0) {
        if (regimeCfg && regimeCfg.vatMode && regimeCfg.vatMode !== 'none') {
            vatMode = regimeCfg.vatMode; // deducible (ОСНО) или turnover (УСН+НДС)
        } else {
            vatMode = vatPct <= 0.08 ? 'turnover' : 'deductible';
        }
    }

    const outputVat = vatPct > 0 ? monthlyRevenue * (vatPct / (1 + vatPct)) : 0;
    const netRevenue = monthlyRevenue - outputVat;
    
    // Себестоимость считается от выручки без НДС
    const cogs = effectiveMarkupSafe > -0.95 ? netRevenue / (1 + effectiveMarkupSafe) : netRevenue;
    
    // Входной НДС (только для ОСНО/вычета)
    const inputVat = vatMode === 'deductible' ? cogs * vatPct : 0;
    const vatPayable = Math.max(0, outputVat - inputVat);
    
    const vatModeLabel = vatPct === 0 ? 'без НДС' : 
                         vatMode === 'turnover' ? 'с оборота ' + Math.round(vatPct * 100) + '%' : 
                         'с вычетом ' + Math.round(vatPct * 100) + '%';

    const grossProfit = netRevenue - cogs;
    const gmr = netRevenue > 0 ? grossProfit / netRevenue : 0;

    // 5. ФОТ (Net/Gross), бонус от продаж, НДФЛ и страховые взносы
    const salaryType = data.salaryType || 'net';
    const staffCount = Math.max(0, Number(data.staffCount) || 0);
    const staffSalary = Math.max(0, Number(data.staffSalary) || 0);
    const staffBonusPct = Math.max(0, Number(data.staffBonusPct) || 0) / 100;
    const ndflPct = Math.min(0.8, Math.max(0, Number(data.ndflPct) || 0) / 100);
    const socialTaxPct = Math.max(0, Number(data.socialTaxPct) || 0) / 100;

    const fixedBaseSalary = staffCount * staffSalary;
    const variableBonus = monthlyRevenue * staffBonusPct;
    const basePayrollInput = fixedBaseSalary + variableBonus;

    let fotNet = 0;
    let fotGross = 0;
    let ndflAmount = 0;

    if (salaryType === 'net') {
        fotNet = basePayrollInput;
        fotGross = ndflPct < 1 ? fotNet / (1 - ndflPct) : fotNet;
        ndflAmount = fotGross - fotNet;
    } else {
        fotGross = basePayrollInput;
        ndflAmount = fotGross * ndflPct;
        fotNet = fotGross - ndflAmount;
    }

    const socialTax = fotGross * socialTaxPct;
    const totalPayrollExpense = fotGross + socialTax;
    
    // Для расчета BEP нам нужны постоянные и переменные части ФОТ
    const fixedPayrollGross = salaryType === 'net' ? fixedBaseSalary / (1 - ndflPct) : fixedBaseSalary;
    const fixedPayrollExpense = fixedPayrollGross * (1 + socialTaxPct);
    
    const varBonusExpenseRate = salaryType === 'net' 
        ? (staffBonusPct / (1 - ndflPct)) * (1 + socialTaxPct) 
        : staffBonusPct * (1 + socialTaxPct);

    // 6. Прочий OPEX, EBITDA, Амортизация и Налоги бизнеса
    const rentMonthly = Math.max(0, Number(data.rentMonthly) || 0);
    const logisticsMonthly = Math.max(0, Number(data.logisticsMonthly) || 0);
    const acquiringPct = Math.max(0, Number(data.acquiringPct) || 0) / 100;
    const acquiring = monthlyRevenue * acquiringPct;
    const otherOpexMonthly = Math.max(0, Number(data.otherOpexMonthly) || 0);

    const fixedOpex = fixedPayrollExpense + rentMonthly + logisticsMonthly + otherOpexMonthly;
    const opexTotal = totalPayrollExpense + rentMonthly + logisticsMonthly + acquiring + otherOpexMonthly;
    const opexShare = monthlyRevenue > 0 ? opexTotal / monthlyRevenue : 0;
    
    const ebitda = grossProfit - opexTotal;
    const opm = netRevenue > 0 ? ebitda / netRevenue : 0;

    const amortizationMonths = Math.max(1, Number(data.amortizationMonths) || 24);
    const amortization = capexTotal / amortizationMonths;

    // Налог бизнеса (УСН/ОСНО/Custom)
    const businessTaxPct = Math.max(0, Number(data.businessTaxPct) || 0) / 100;
    const isRevenueTax = regimeCfg && !regimeCfg.custom 
        ? regimeCfg.base === 'revenue' 
        : data.customTaxBase === 'revenue';
        
    const taxBaseLabel = regimeCfg && !regimeCfg.custom 
        ? regimeCfg.label 
        : isRevenueTax ? 'от выручки без НДС (custom)' : 'от прибыли (custom)';

    const ebt = ebitda - amortization;
    const businessTax = isRevenueTax 
        ? netRevenue * businessTaxPct 
        : Math.max(0, ebt) * businessTaxPct;

    const netProfit = ebt - businessTax;
    const npm = netRevenue > 0 ? netProfit / netRevenue : 0;
    
    // Денежный поток для окупаемости (Cash Flow = Чистая прибыль + Амортизация)
    const monthlyCashFlow = netProfit + amortization;

    // 7. Оптовый блок и управляющий офис
    const wholesaleRevenue = Math.max(0, Number(data.wholesaleRevenue) || 0);
    const wholesaleMarkupPct = (Number(data.wholesaleMarkupPct) || 0) / 100;
    
    // Расчет опта аналогичен рознице, но упрощенно
    const wholesaleOutputVat = vatPct > 0 ? wholesaleRevenue * (vatPct / (1 + vatPct)) : 0;
    const wholesaleNetRev = wholesaleRevenue - wholesaleOutputVat;
    const wholesaleCogs = wholesaleMarkupPct > -0.95 ? wholesaleNetRev / (1 + wholesaleMarkupPct) : wholesaleNetRev;
    const wholesaleGross = wholesaleNetRev - wholesaleCogs;
    
    const wholesaleTax = isRevenueTax 
        ? wholesaleNetRev * businessTaxPct 
        : Math.max(0, wholesaleGross) * businessTaxPct;
        
    const wholesaleNetProfit = wholesaleGross - wholesaleTax;

    const officeExpenses = Math.max(0, Number(data.officeExpenses) || 0);
    const targetStoresCount = Math.max(1, Number(data.targetStoresCount) || 1);
    
    // Сколько нужно заработать рознице, чтобы покрыть офис за вычетом опта
    const requiredRetailProfit = Math.max(0, officeExpenses - wholesaleNetProfit);
    
    let breakevenStores = 0;
    if (requiredRetailProfit === 0) {
        breakevenStores = 0;
    } else if (netProfit > 0) {
        breakevenStores = Math.ceil(requiredRetailProfit / netProfit);
    } else {
        breakevenStores = Infinity;
    }

    const totalNetworkProfit = netProfit * targetStoresCount + wholesaleNetProfit - officeExpenses;

    // 8. Точка безубыточности (BEP) и показатели эффективности
    // Маржинальная доля в выручке (Contributions Margin Ratio)
    const netRevRatio = monthlyRevenue > 0 ? netRevenue / monthlyRevenue : 1 / (1 + vatPct);
    
    // Коэффициент покрытия постоянных расходов
    // ИСПРАВЛЕНО: Теперь учитываем переменные расходы (бонус, эквайринг, налог с выручки) в знаменателе
    const contribRateOnGross = gmr * netRevRatio - acquiringPct - varBonusExpenseRate - (isRevenueTax ? businessTaxPct * netRevRatio : 0);
    
    const bepRevenue = contribRateOnGross > 0 ? (fixedOpex + amortization) / contribRateOnGross : Infinity;
    const safetyMargin = monthlyRevenue > 0 && isFinite(bepRevenue) ? (monthlyRevenue - bepRevenue) / monthlyRevenue : 0;

    const revPerSqm = areaSales > 0 ? monthlyRevenue / areaSales : 0;
    const profitPerSqm = areaSales > 0 ? netProfit / areaSales : 0;
    const rentPerSqm = areaTotal > 0 ? rentMonthly / areaTotal : 0;
    const stockTurnover = cogs > 0 ? stockTotalRub / cogs : 0;

    // Окупаемость идеальная (без разгона)
    const paybackIdeal = monthlyCashFlow > 0 ? totalInvestment / monthlyCashFlow : Infinity;

    // 9. Помесячный Cash Flow на 24 месяца (для графика и таблицы)
    const rampUpMonths = Number(data.rampUpMonths) || 0;
    const rampProfile = RAMP_PROFILES[rampUpMonths] || [];
    
    const cashflow12 = [];
    const cashflow24 = [];
    let cumulativeCf = -totalInvestment;
    let paybackReal = Infinity;

    for (let m = 1; m <= 60; m++) {
        // Коэффициент загрузки в зависимости от месяца разгона
        const loadFactor = m <= rampProfile.length ? rampProfile[m - 1] : 1.0;
        
        const mGrossRev = monthlyRevenue * loadFactor;
        const mNetRev = netRevenue * loadFactor;
        const mVat = vatPayable * loadFactor;
        const mCogs = cogs * loadFactor;
        const mGrossProfit = mNetRev - mCogs;
        
        // Переменные расходы зависят от загрузки
        const mVarOpex = mGrossRev * (acquiringPct + varBonusExpenseRate);
        // Постоянные расходы фиксированы (аренда, оклады)
        const mOpex = fixedOpex + mVarOpex;
        
        const mEbitda = mGrossProfit - mOpex;
        const mEbt = mEbitda - amortization;
        
        const mTax = isRevenueTax 
            ? mNetRev * businessTaxPct 
            : Math.max(0, mEbt) * businessTaxPct;
            
        const mNetProfit = mEbt - mTax;
        const mCashFlow = mNetProfit + amortization;

        const prevCum = cumulativeCf;
        cumulativeCf += mCashFlow;

        // Точный расчет месяца окупаемости (интерполяция)
        if (paybackReal === Infinity && cumulativeCf >= 0 && mCashFlow > 0) {
            const fraction = Math.abs(prevCum) / mCashFlow;
            paybackReal = m - 1 + fraction;
        }

        if (m <= 24) {
            const point = {
                month: m,
                loadPct: Math.round(loadFactor * 100),
                revenue: mGrossRev,
                vat: mVat,
                cogs: mCogs,
                opex: mOpex,
                tax: mTax,
                cf: mCashFlow,
                cumulative: cumulativeCf
            };
            cashflow24.push(point);
            if (m <= 12) cashflow12.push(point);
        }
    }

    return {
        buyRate,
        buyCurrencyCode: buyCurrInfo.code,
        buySymbol: buyCurrInfo.symbol,
        unitsHall,
        unitsWarehouse,
        unitsTotal,
        stockTotalBuyCurr,
        stockTotalRub,
        effectiveMarkup: effectiveMarkupSafe,
        avgRetailPrice,
        itSubtotal,
        capexTotal,
        capexPerSqm,
        totalInvestment,
        monthlyRevenue,
        vatPayable,
        vatModeLabel,
        netRevenue,
        cogs,
        grossProfit,
        gmr,
        fotNet,
        ndflAmount,
        fotGross,
        socialTax,
        acquiring,
        opexTotal,
        opexShare,
        ebitda,
        opm,
        amortization,
        businessTax,
        taxBaseLabel,
        netProfit,
        npm,
        wholesaleRevenue,
        wholesaleMarkupPct,
        wholesaleCogs,
        wholesaleNetProfit,
        officeExpenses,
        targetStoresCount,
        requiredRetailProfit,
        breakevenStores,
        totalNetworkProfit,
        bepRevenue,
        safetyMargin,
        revPerSqm,
        profitPerSqm,
        rentPerSqm,
        stockTurnover,
        paybackIdeal,
        paybackReal,
        cashflow12,
        cashflow24
    };
}
