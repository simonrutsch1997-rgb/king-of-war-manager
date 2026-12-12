// Shared visual primitives for a war matchup. Tactical decisions belong to the
// format-specific model, not the renderer.
import {t as tr} from '../i18n.js';
import {esc,num,thImg} from '../util.js';
import {memberTh} from '../cwl-planner.js';

export function warPlayerCell(m,position,{enemy=false,ownTag=null,link='',detail='',empty=tr('Not recorded'),personal=false}={}){
    const cls=personal?'dashboard-matchup-player'+(enemy?' is-opponent':''):'dashboard-detail-player';
    if(!m)return '<div class="'+cls+' note">'+esc(empty)+'</div>';
    const hall=memberTh(m),name=esc((m.name||m.tag||'—')+(m.tag===ownTag?' · '+tr('You'):''));
    const title=link||'<strong>'+name+'</strong>',meta='<small>#'+esc(position??m.mapPosition??'—')+' · TH '+esc(hall??'—')+'</small>';
    const body=(Number.isInteger(hall)&&hall>0?'<img src="'+thImg(hall)+'" alt="">':'')+'<div>'+(personal?title+meta:meta+title)+'</div>';
    return '<div class="'+cls+'">'+(personal?body:'<div class="dashboard-detail-identity">'+body+'</div>')+detail+'</div>';
}
export function warMatchupQuality(fit){
    return Number.isFinite(fit?.pct)?fit.pct>=60?'good':fit.pct>=30?'fair':'critical':'unknown';
}
export function warMatchupMetric({fit,attack,label='',empty=tr('No forecast'),historical=false,reverse=null}={}){
    if(attack)return '<strong>'+esc(attack.stars)+' ★ <small>'+num(attack.destructionPercentage,1)+'%</small></strong><small class="note">'+esc(label||tr('Actual target'))+'</small>'+(Number.isFinite(fit?.pct)?'<small class="note">'+tr('Reconstructed {0}% · {1} ★',fit.pct,num(fit.mu,2))+'</small>':'');
    if(historical||!Number.isFinite(fit?.pct))return '<span class="note">'+esc(empty)+'</span>';
    return '<strong>'+fit.pct+'% 3★</strong><div class="overview-meter"><i style="width:'+Math.max(0,Math.min(100,fit.pct))+'%"></i></div><small class="note">'+tr('{0} ★ exp.',num(fit.mu,2))+'</small>'+(label?'<small class="note">'+esc(label)+'</small>':'')+(Number.isFinite(reverse?.pct)?'<small class="note">'+tr('Opponent {0}% 3★',reverse.pct)+'</small>':'');
}
export function warMatchupRow({own,enemy,center,quality='unknown',open=false,done=false,ownMatchup=false,extra='',attributes=''}) {
    return '<article class="dashboard-detail-matchup" data-matchup-quality="'+quality+'" data-cwl-open="'+open+'" data-cwl-done="'+done+'" data-matchup-done="'+done+'"'+(ownMatchup?' data-own-matchup':'')+(attributes?' '+attributes:'')+'>'+own+'<div class="dashboard-lineup-center '+quality+'">'+center+'</div>'+enemy+(extra?'<div class="war-matchup-extra">'+extra+'</div>':'')+'</article>';
}
