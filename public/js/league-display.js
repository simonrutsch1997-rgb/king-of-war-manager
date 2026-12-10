import {assetUrl,BLANK_IMG,esc,leagueName} from './util.js';
import {leagueAssets} from './league-assets.js';
import {cwlLeagueIcon} from './cwl-league-assets.js';

/** Prefer actual API art; never substitute a ranked-player icon for a capital league. */
export function leagueIconUrl(league,kind='player'){
    const live=assetUrl(league?.iconUrls?.small||league?.iconUrls?.medium||league?.iconUrls?.tiny);
    if(live!==BLANK_IMG)return live;
    if(kind==='capital')return '';
    if(kind==='player'){
        const icon=leagueAssets.get(league?.id)?.icon;
        if(icon)return icon;
        if(league?.id>=105000000)return '';
    }
    return cwlLeagueIcon(league?.name||'');
}
const capitalColors={Bronze:'#ad7655',Silver:'#b6c4d2',Gold:'#e3b655',Crystal:'#ab8ee2',Master:'#7798eb',Champion:'#e98b67',Titan:'#84c2d5',Legend:'#c59bea'};
/** Original capital-specific fallback: rank colour, battlements and tier numeral. */
export function capitalRankMark(name,size=26){
    const match=String(name||'').match(/^(Bronze|Silver|Gold|Crystal|Master|Champion|Titan|Legend)(?: League)?(?:\s+(III|II|I|3|2|1))?$/i);
    if(!match)return '';
    const tier=match[1][0].toUpperCase()+match[1].slice(1).toLowerCase(),color=capitalColors[tier],rank=({'1':'I','2':'II','3':'III'}[match[2]]||match[2]||'★').toUpperCase();
    return `<svg class="league-display-icon capital-rank-mark" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true"><path d="M4 5h24v14l-12 10L4 19Z" fill="${color}" fill-opacity=".2" stroke="${color}" stroke-width="1.7"/><path d="M9 17V9h3v3h3V9h3v3h3V9h2v8Z" fill="${color}"/><text x="16" y="23" text-anchor="middle" fill="${color}" font-size="7" font-weight="800">${rank}</text></svg>`;
}
export function leagueIconHtml(league,kind='player',size=26){
    const url=leagueIconUrl(league,kind);
    return url?`<img class="league-display-icon" src="${esc(url)}" width="${size}" height="${size}" alt="" loading="lazy">`:kind==='capital'?capitalRankMark(league?.name,size):'';
}
export function leagueDisplay(league,kind='player',size=26){
    if(!league?.name&&!league?.id)return '—';
    const name=league?.name||leagueAssets.get(league.id)?.name;
    return `<span class="league-display">${leagueIconHtml(league,kind,size)}<span>${esc(leagueName(name))}</span></span>`;
}
