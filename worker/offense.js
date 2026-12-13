import reference from './offense-reference.json' with { type: 'json' };

// Reference: Goblins Farm, game build 19.32.5 (2026-11-27), CC BY 4.0.
// https://github.com/GoblinsFarm/clash-of-clans-data — game values by Supercell.
// Compare against the PREVIOUS town hall; a fresh upgrade is not a rush.
export const EXCLUDED_PETS = new Set(['lassi', 'mightyyak', 'poisonlizard']);
const key = name => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const pets = new Set(Object.keys(reference.categories.pets).map(key));
export const isPet = name => pets.has(key(name));
const weights = { heroes: 40, troops: 35, spells: 15, pets: 10 };
export const REFERENCE_BUILD = reference.build;
export const MAX_REFERENCE_TH = Object.values(reference.categories.heroes)[0].caps.length;
export const PROFILE_TTL = 6 * 3600_000;

export function compactPlayer(p) {
    const list = a => Array.isArray(a) ? a.filter(x => x.village !== 'builderBase').map(({name, level, maxLevel}) => ({name, level, maxLevel})) : null;
    return { tag: p.tag, name: p.name, clan: p.clan ? {tag:p.clan.tag,name:p.clan.name} : null, townHallLevel: p.townHallLevel, heroes: list(p.heroes), troops: list(p.troops), spells: list(p.spells), heroEquipment: list(p.heroEquipment) };
}

export function offenseScore(p) {
    const th = Number(p?.townHallLevel);
    if (!Number.isInteger(th) || th < 2 || th > MAX_REFERENCE_TH) return null;
    const target = th - 1;
    const categories = {};
    let sum = 0, total = 0, complete = true;
    for (const [cat, items] of Object.entries(reference.categories)) {
        const list = p[cat === 'pets' ? 'troops' : cat === 'equipment' ? 'heroEquipment' : cat];
        const levels = new Map((list || []).map(x => [key(x.name), x]));
        const rows = [];
        for (const [name, item] of Object.entries(items)) {
            const id = key(name), cap = item.caps[target - 1], currentCap = item.caps[th - 1];
            if (cat === 'pets' && EXCLUDED_PETS.has(id)) continue;
            if (!currentCap) continue;
            const actual = levels.get(id);
            // Equipment is optional and cannot fairly measure rush. Show owned items only.
            if (cat === 'equipment' && !actual) continue;
            const level = Array.isArray(list) ? (actual?.level ?? 0) : null;
            rows.push({ name, level, cap, currentCap, ...(item.hero ? {hero:item.hero} : {}) });
        }
        const eligible = rows.filter(r => r.cap > 0);
        const score = eligible.length && Array.isArray(list)
            ? Math.round(100 * eligible.reduce((s,r)=>s+Math.min(1,Math.max(0,r.level)/r.cap),0)/eligible.length) : null;
        categories[cat] = { score };
        if (weights[cat] && eligible.length) {
            if (score === null) complete = false;
            else { sum += score * weights[cat]; total += weights[cat]; }
        }
    }
    const score = complete && total ? Math.round(sum/total) : null;
    return { th, target, score, categories, build: reference.build, status: score === null ? 'unknown' : score >= 95 ? 'healthy' : score >= 80 ? 'light' : score >= 60 ? 'rushed' : 'severe' };
}

export function historyStatement(db,p,at) {
    const score=offenseScore(compactPlayer(p));
    return db.prepare(`INSERT INTO offense_history (tag,date,data,fetched_at) VALUES (?,?,?,?)
        ON CONFLICT(tag,date) DO UPDATE SET data=excluded.data,fetched_at=excluded.fetched_at
        WHERE excluded.fetched_at >= offense_history.fetched_at`)
        .bind(p.tag,at.slice(0,10),JSON.stringify(score),at);
}

export function profileStatement(db, p, at) {
    return db.prepare(`INSERT INTO offense_profiles (tag, data, fetched_at) VALUES (?, ?, ?)
        ON CONFLICT(tag) DO UPDATE SET data=excluded.data, fetched_at=excluded.fetched_at
        WHERE excluded.fetched_at >= offense_profiles.fetched_at`).bind(p.tag, JSON.stringify(compactPlayer(p)), at);
}

// Preview is entirely synthetic, using deterministic levels for its existing tags.
export function demoPlayer(tag, th) {
    if (!Number.isInteger(th) || th < 2 || th > MAX_REFERENCE_TH) return null;
    const n = [...tag].reduce((s,c)=>s+c.charCodeAt(0),0);
    const ratio = tag==='#VVVVVVP9'?.18:[1,.98,.89,.73,.46][n%5];
    const p = {tag,townHallLevel:th,heroes:[],troops:[],spells:[],heroEquipment:[]};
    for (const [cat, items] of Object.entries(reference.categories)) {
        const list = p[cat === 'pets'?'troops':cat === 'equipment'?'heroEquipment':cat];
        for (const [name,item] of Object.entries(items)) {
            const max = item.caps[th-1];
            if (max) list.push({ name, level: Math.max(1,Math.floor(max*ratio)), maxLevel: max });
        }
    }
    return p;
}
