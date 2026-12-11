// Confirmed by the administrator of King of War on 2026-12-10.
// Season league is the league played in, not the league after promotion.
const history=Object.freeze({
    '2026-09':['Silver League I','Gold League III'],
    '2026-10':['Gold League III','Gold League II'],
    '2026-11':['Gold League II','Gold League I'],
    '2026-12':['Gold League I','Crystal League III']
});
export function confirmedCwlHistory(clanTag){
    if(clanTag!=='#280RQCV22')return [];
    return Object.entries(history).map(([season,[from,to]])=>({season,warLeague:{name:from},resultLeague:{name:to},source:'admin-confirmed'})).reverse();
}
export function confirmedCwlSeason(clanTag,season){
    return confirmedCwlHistory(clanTag).find(r=>r.season===String(season).slice(0,7))||null;
}

export function recordedCwlHistory(clanTag,seasons=[]){
    const rows=new Map(confirmedCwlHistory(clanTag).map(r=>[r.season,r]));
    for(const s of seasons){
        if(!s.group?.resultLeague?.name)continue;
        rows.set(s.season,{season:s.season,warLeague:s.group.warLeague,resultLeague:s.group.resultLeague,source:s.group.leagueSource||'recorded'});
    }
    return [...rows.values()];
}
