import {assetUrl,BLANK_IMG,esc,icons} from '../util.js';

/** Clan identity shared by roster comparison and report cards. Use only
 * observed badges; do not infer an emblem from a different clan. */
export function clanIdentityHtml(clan,{href=null,fallback='—',prefix='',className=''}={}){
    const name=prefix+(clan?.name||clan?.tag||fallback);
    const badge=[clan?.badgeUrls?.small,clan?.badgeUrls?.medium,clan?.badgeUrls?.large].map(assetUrl).find(url=>url!==BLANK_IMG);
    const el=href?'a':'div';
    return '<'+el+' class="th-summary-clan row clan-card-identity '+esc(className)+'"'+(href?' href="'+esc(href)+'"':'')+'>'+
        (badge?'<img class="th-summary-badge" src="'+esc(badge)+'" alt="" loading="lazy">':'<span class="th-summary-badge clan-card-placeholder" aria-hidden="true">'+icons.shield+'</span>')+
        '<span class="card-title" title="'+esc(name)+'">'+esc(name)+'</span></'+el+'>';
}
