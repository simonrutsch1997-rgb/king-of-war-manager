/**
 * Clan-level war stats for a clan we don't track (our war opponents):
 * profile counters plus a summary of its public war log.
 */
import { encodeTag } from './coc.js';

export async function clanWarProfile(api, tag, { roster = false } = {}) {
    const clan = await api.get(`/clans/${encodeTag(tag)}`);
    if (!clan) return null;
    const profile = {
        tag,
        ...(roster ? {name:clan.name, badgeUrls:clan.badgeUrls, description:clan.description, memberList:clan.memberList || []} : {}),
        fetchedAt: new Date().toISOString(),
        clanLevel: clan.clanLevel,
        members: clan.members,
        warWins: clan.warWins ?? null,
        warLosses: clan.warLosses ?? null,
        warTies: clan.warTies ?? null,
        warWinStreak: clan.warWinStreak ?? null,
        warLeague: clan.warLeague?.name || null,
        ...(roster?{capitalLeague:clan.capitalLeague?.name||null}:{}),
        isWarLogPublic: !!clan.isWarLogPublic,
        recent: null
    };
    if (clan.isWarLogPublic) {
        try {
            const log = await api.get(`/clans/${encodeTag(tag)}/warlog?limit=30`);
            profile.recent = summarizeWarLog(log?.items || []);
            if (roster) {
                const wars=(log?.items || []).filter(i=>i.result && (i.attacksPerMember || 2) === 2 && i.teamSize);
                profile.results=wars.map(i=>i.result);

            }
        } catch (e) { if (!roster) throw e; profile.logUnavailable = true; }
    }
    return profile;
}

/** Regular wars only (CWL entries have one attack each and no result). */
export function summarizeWarLog(items) {
    const wars = items.filter(i => ['win','lose','tie'].includes(i.result) && (i.attacksPerMember || 2) === 2 && Number.isInteger(i.teamSize) && i.teamSize>0);
    if (wars.length === 0) return null;
    const sum = (fn) => wars.reduce((s, w) => s + fn(w), 0);
    const known=wars.filter(w=>Number.isInteger(w.clan?.attacks)&&w.clan.attacks>=0&&w.clan.attacks<=w.teamSize*2);
    const destructionKnown=wars.filter(w=>Number.isFinite(w.clan?.destructionPercentage)&&w.clan.destructionPercentage>=0&&w.clan.destructionPercentage<=100);
    const dates=wars.map(w=>w.endTime).filter(Boolean).sort();
    return {
        wars: wars.length,
        wins: wars.filter(w => w.result === 'win').length,
        losses: wars.filter(w => w.result === 'lose').length,
        ties: wars.filter(w => w.result === 'tie').length,
        // Share of available stars won, attack usage and destruction, averaged per war.
        starRate: sum(w => w.clan.stars / (w.teamSize * 3)) / wars.length,
        concededRate: sum(w => (w.opponent?.stars ?? 0) / (w.teamSize * 3)) / wars.length,
        attackUsage: known.length?known.reduce((s,w)=>s+w.clan.attacks/(w.teamSize*2),0)/known.length:null,
        attackUsageWars:known.length,
        from:dates[0]??null,to:dates.at(-1)??null,
        // Usage counting only needed attacks: a war with every star won used all it needed.
        neededUsage: sum(w => w.clan.stars >= w.teamSize * 3 ? 1 : Math.min(1, (w.clan.attacks ?? w.teamSize * 2) / (w.teamSize * 2))) / wars.length,
        destruction: destructionKnown.length?destructionKnown.reduce((s,w)=>s+w.clan.destructionPercentage,0)/destructionKnown.length:null,
        destructionWars:destructionKnown.length,
        // Per-war star rates, so the predictor can sample good and bad days.
        starRates: wars.map(w => Math.round(w.clan.stars / (w.teamSize * 3) * 1000) / 1000),
        avgTeamSize: Math.round(sum(w => w.teamSize) / wars.length)
    };
}
