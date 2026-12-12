import {assetUrl,BLANK_IMG,esc,icons} from '../util.js';

/** Resolve a real badge from the observed clan or a registered record with
 * exactly the same tag. Never use a different clan's badge as a placeholder. */
export function clanBadgeUrl(clan,{size='small',registered=[]}={}){
    const match=clan?.tag?registered.find(c=>c.tag===clan.tag):null;
    const sizes=[...new Set([size,'small','medium','large'])];
    return [clan,match].flatMap(c=>sizes.map(k=>assetUrl(c?.badgeUrls?.[k]))).find(url=>url!==BLANK_IMG)||null;
}

/** Shared badge slot. The round selector may request an empty result to keep
 * its explicit unknown-round marker; every other identity retains its slot. */
export function clanBadgeHtml(clan,{size='small',variant='standard',registered=[],className='',placeholder=true}={}){
    const url=clanBadgeUrl(clan,{size,registered});
    const cls=esc(['clan-badge','clan-badge-'+variant,className].filter(Boolean).join(' '));
    if(url)return '<img class="'+cls+'" src="'+esc(url)+'" alt="">';
    return placeholder?'<span class="'+cls+' clan-card-placeholder" aria-hidden="true">'+icons.shield+'</span>':'';
}

/** Shared clan identity, with named presentation variants instead of
 * independent badge/name markup. Text is escaped; outer links are optional. */
export function clanIdentityHtml(clan,{href=null,fallback='—',prefix='',className='',variant='standard',subtitle='',headingLevel=0,showBadge=true,registered=[],linkTitle='',emphasis=false}={}){
    const name=prefix+(clan?.name||clan?.tag||fallback);
    const el=href?'a':'div';
    const style={
        standard:{outer:'th-summary-clan row',badge:'standard',badgeClass:'th-summary-badge',name:'card-title',sub:'card-sub'},
        compact:{outer:'row',badge:'compact',name:'strong',sub:'note'},
        table:{outer:'cell-player',badge:'table',name:emphasis?'strong':'',sub:'note'},
        team:{outer:'team',badge:'team',name:'team-name',sub:'team-sub'}
    }[variant];
    if(!style)throw new Error('Invalid clan identity variant');
    const classes=esc([style.outer,'clan-card-identity',className].filter(Boolean).join(' '));
    const tag=[2,3].includes(headingLevel)?'h'+headingLevel:'span';
    const label='<'+tag+' class="'+esc(style.name)+'" title="'+esc(name)+'">'+esc(name)+'</'+tag+'>';
    const sub=subtitle?'<span class="'+style.sub+'">'+esc(subtitle)+'</span>':'';
    const copy=variant==='table'&&!subtitle?label:'<div class="clan-card-copy min-w-0">'+label+sub+'</div>';
    return '<'+el+' class="'+classes+'"'+(href?' href="'+esc(href)+'"':'')+(linkTitle?' title="'+esc(linkTitle)+'"':'')+'>'+
        (showBadge?clanBadgeHtml(clan,{variant:style.badge,className:style.badgeClass,registered}):'')+copy+'</'+el+'>';
}
