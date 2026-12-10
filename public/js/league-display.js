import {assetUrl,BLANK_IMG,esc,leagueName} from './util.js';
import {leagueAssets} from './league-assets.js';
import {cwlLeagueIcon} from './cwl-league-assets.js';

/** Prefer actual API art; never substitute a ranked-player icon for a capital league. */
export function leagueIconUrl(league,kind='player'){
    const live=assetUrl(league?.iconUrls?.small||league?.iconUrls?.medium||league?.iconUrls?.tiny);
    if(live!==BLANK_IMG)return live;
    if(kind==='capital')return capitalLeagueIcon(league?.name);
    if(kind==='player'){
        const icon=leagueAssets.get(league?.id)?.icon;
        if(icon)return icon;
        if(league?.id>=105000000)return '';
    }
    return cwlLeagueIcon(league?.name||'');
}
/** Official family crests extracted from the Supercell Support image. */
export function capitalLeagueIcon(name){
    const match=String(name||'').match(/^(Bronze|Silver|Gold|Crystal|Master|Champion|Titan|Legend)(?: League)?(?:\s+(III|II|I|3|2|1))?$/i);
    return match?'assets/capital-leagues/'+match[1].toLowerCase()+'.webp':'';
}
export function leagueIconHtml(league,kind='player',size=26){
    const url=leagueIconUrl(league,kind);
    return url?`<img class="league-display-icon" src="${esc(url)}" width="${size}" height="${size}" alt="" loading="lazy">`:'';
}
export function leagueDisplay(league,kind='player',size=26){
    if(!league?.name&&!league?.id)return '—';
    const name=league?.name||leagueAssets.get(league.id)?.name;
    return `<span class="league-display">${leagueIconHtml(league,kind,size)}<span>${esc(leagueName(name))}</span></span>`;
}
