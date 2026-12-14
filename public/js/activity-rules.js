/** Shared wire format, validation and defaults for clan rules. */
export const RULE_SPECS = Object.freeze({
    games: { min: 0, max: 10000, step: 1, value: 4000 },
    raids: { min: 0, max: 100, step: 1, value: 80 },
    cw: { min: 0, max: 30, step: 1, value: 4 },
    missed: { min: 0, max: 180, step: 1, value: 2 },
    missedCwl: { min: 0, max: 21, step: 1, value: 0 },
    stars: { min: 0, max: 3, step: 0.1, value: 2 },
    donations: { min: 0, max: 1000, step: 1, value: 50 }
});
export const PERIODS = [30, 60, 90];

export function defaultRules({ demo = false, strictCwl = false } = {}) {
    return {
        periodDays: 30,
        graceDays: 7,
        rushReview: {enabled:true,offenseMin:60},
        rules: Object.fromEntries(Object.entries(RULE_SPECS).map(([k, spec]) =>
            [k, { enabled: k === 'missedCwl' ? strictCwl : demo && !['stars','donations'].includes(k), value: spec.value }]))
    };
}

/** Strict wire validation. No unknown fields are persisted. */
export function validateRules(input) {
    if (!input || !PERIODS.includes(input.periodDays) || !Number.isInteger(input.graceDays) ||
        input.graceDays < 0 || input.graceDays > 90 || !input.rules ||
        Object.keys(input.rules).some(k=>k!=='raidAttacks'&&!Object.hasOwn(RULE_SPECS,k))) return null;
    const rules = {};
    for (const [k, spec] of Object.entries(RULE_SPECS)) {
        const rule = input.rules[k] ?? (!Object.hasOwn(input.rules,k)?k==='missedCwl'?{enabled:true,value:0}:k==='donations'?{enabled:false,value:spec.value}:null:null);
        if (!rule || typeof rule.enabled !== 'boolean' || typeof rule.value !== 'number' ||
            !Number.isFinite(rule.value) || rule.value < spec.min || rule.value > spec.max ||
            Math.abs(rule.value / spec.step - Math.round(rule.value / spec.step)) > 1e-8) return null;
        rules[k] = { enabled: rule.enabled, value: rule.value };
    }
    // Older documents may have a separate attack rule. Prefer the active participation limit.
    if(Object.hasOwn(input.rules,'raidAttacks')){
        const legacy=input.rules.raidAttacks;
        if(typeof legacy?.enabled!=='boolean'||!Number.isInteger(legacy.value)||legacy.value<0||legacy.value>100)return null;
        if(!rules.raids.enabled&&legacy.enabled)rules.raids={enabled:true,value:legacy.value};
    }
    const rushReview=input.rushReview??{enabled:true,offenseMin:60};
    if(typeof rushReview.enabled!=="boolean"||!Number.isInteger(rushReview.offenseMin)||rushReview.offenseMin<0||rushReview.offenseMin>100)return null;
    return { periodDays: input.periodDays, graceDays: input.graceDays, rules, rushReview:{enabled:rushReview.enabled,offenseMin:rushReview.offenseMin} };
}
