import {esc,thImg,icons} from '../util.js';
import {uiText} from '../i18n.js';

// Presentation only: callers supply the observed TH and their own metrics.
// Unknown TH must not become TH1 or be inferred from unrelated player data.
export const validPlayerHall=n=>Number.isInteger(n)&&n>0;
export const playerProfileHref=tag=>'#/members/'+encodeURIComponent(String(tag||'').replace(/^#/,''));
export function playerIdentityHtml({name,tag,th,meta=null,metaHtml=null,nameHtml=null,contentHtml=null,size='normal',className='',contentClass='',inline=false}={}){
    const hall=validPlayerHall(th),label=name||tag||uiText('Unbekannt');
    const el=inline?'span':'div';
    const icon=hall?'<img class="th-img player-identity-icon" src="'+esc(thImg(th))+'" alt="" decoding="async">':
        '<span class="player-identity-icon player-identity-placeholder" aria-hidden="true">'+icons.members+'</span>';
    const details=metaHtml??esc(meta??(hall?'TH '+th:''));
    const content=contentHtml??('<strong class="player-identity-name" title="'+esc(label)+'">'+(nameHtml??esc(label))+'</strong>'+(details?'<small class="player-identity-meta">'+details+'</small>':''));
    return '<'+el+' class="player-identity player-identity-'+esc(size)+(className?' '+esc(className):'')+'">'+icon+'<'+el+' class="player-identity-content'+(contentClass?' '+esc(contentClass):'')+'">'+content+'</'+el+'></'+el+'>';
}

/** Compact linked player tile or passive status card. Result and optional
 * footer are structurally identical across events and operational tasks. */
export function playerCardHtml({href=null,className='',name,tag,th,meta,metaHtml,metric='',metricLabel='',resultHtml=null,footerHtml='',tone=null}={}){
    const el=href?'a':'article';
    const status=tone==='loss'?' player-card-loss':tone==='warn'?' player-card-warn':'';
    const result=resultHtml??(metric!==''?'<strong>'+esc(metric)+'</strong>'+(metricLabel?'<small>'+esc(metricLabel)+'</small>':''):'');
    return '<'+el+' class="player-card-compact'+status+(className?' '+esc(className):'')+'"'+(href?' href="'+esc(href)+'"':'')+'>'+
        playerIdentityHtml({name,tag,th,meta,metaHtml,inline:true})+
        (result?'<span class="player-card-result">'+result+'</span>':'')+
        (footerHtml?'<span class="player-card-footer">'+footerHtml+'</span>':'')+'</'+el+'>';
}

/** The matrix is the reference for compact analytical cards, distinct from
 * single-metric task rows. Two KPI slots, then a separated evidence footer. */
/** Shared analytical card shell for player and clan evidence. Optional
 * disclosure remains outside any linking element (no nested interactive UI). */
export function analyticalStatCardHtml({href=null,className='',identityHtml='',metrics=[],footerHtml='',detailHtml='',tone=null}={}){
    const el=href&&!detailHtml?'a':'article',status=tone==='loss'?' player-card-loss':tone==='warn'?' player-card-warn':'';
    return '<'+el+' class="player-card-stat'+status+(className?' '+esc(className):'')+'"'+(el==='a'?' href="'+esc(href)+'"':'')+'>'+
        (href&&detailHtml?'<a class="analysis-profile" href="'+esc(href)+'">'+identityHtml+'</a>':identityHtml)+
        '<span class="player-stat-values">'+metrics.map(({value,valueHtml,label})=>'<span><b>'+(valueHtml??esc(value??'—'))+'</b><span>'+esc(label)+'</span></span>').join('')+'</span>'+
        '<span class="player-stat-footer">'+footerHtml+'</span>'+detailHtml+'</'+el+'>';
}
export function playerStatCardHtml({href=null,className='',name,tag,th,meta,metaHtml,nameHtml,metrics=[],footerHtml='',detailHtml='',tone=null}={}){
    return analyticalStatCardHtml({href,className,metrics,footerHtml,detailHtml,tone,identityHtml:playerIdentityHtml({name,tag,th,meta,metaHtml,nameHtml,size:'small',inline:true})});
}
