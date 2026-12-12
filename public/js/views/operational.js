import {playerCardHtml,playerStatCardHtml,playerProfileHref} from './playerCard.js';
import {t as tr,uiText} from '../i18n.js';
import {esc,num,countdown} from '../util.js';
import {kpi} from '../ui.js';

export function operationalPlayer(m,{metric='',secondary='',hallLabel='',status='',limit=null}={}) {
    const th=m.townHallLevel??m.townhallLevel??m.town_hall??m.th;
    const meta=[Number.isInteger(th)&&th>0?(hallLabel||'TH '+th):status,secondary].filter(Boolean).join(' · ');
    if(Number.isInteger(limit)&&Number.isInteger(m.remaining))return playerStatCardHtml({name:m.name,tag:m.tag,th,meta,href:playerProfileHref(m.tag),className:'operational-person',metrics:[{label:uiText('Angriffe offen'),value:num(m.remaining)},{label:uiText('Angriffe genutzt'),value:num(m.used??limit-m.remaining)+'/'+num(limit)}],footerHtml:Number.isInteger(m.mapPosition)?uiText('Position')+' #'+num(m.mapPosition):uiText('Position unbekannt')});
    return playerCardHtml({name:m.name,tag:m.tag,th,meta,href:playerProfileHref(m.tag),metric,className:'operational-person'});
}

export function taskCard(tasks,{title,metric,unit,link,label,admin=false,unobserved=false,description="Current recorded progress"}){
    if(!tasks)return '';
    const list=rows=>rows.map(m=>operationalPlayer(m,{
        metric:m.remaining!=null?(m.minimum?'≥ ':'')+num(m.remaining)+' '+tr(unit):'',limit:tasks.limit
    })).join('');
    return '<section class="card operational-card"><div class="card-head"><div><h2 class="card-title">'+tr(title)+'</h2><p class="card-sub">'+tr(description)+'</p>'+(Number.isFinite(tasks.end)?'<p class="note">'+uiText('Noch')+' <span data-countdown="'+tasks.end+'">'+countdown(tasks.end)+'</span></p>':'')+'</div>'+(link?'<a class="btn btn-primary" href="'+esc(link)+'">'+tr(label)+'</a>':'')+'</div><div class="kpis">'+kpi(tr(metric),(tasks.minimum&&tasks.remaining!=null?'≥ ':'')+num(tasks.remaining))+(admin?kpi(tr('Players with open tasks'),num(tasks.players?.length)):'')+'</div>'+
    (admin?'<details '+(tasks.players?.length?'open':'')+'><summary>'+tr('Players with open tasks')+'</summary><div class="operational-list player-stat-grid">'+(tasks.players===null?'<p class="note">'+tr('Data unavailable')+'</p>':list(tasks.players)||'<p class="note">'+tr('No recorded open tasks')+'</p>')+'</div></details>':'')+
    (admin&&unobserved?'<details><summary>'+tr('No recorded participation')+' · '+num(tasks.unobserved?.length)+'</summary><p class="note">'+tr('Missing evidence is not a confirmed violation.')+'</p><div class="operational-list player-stat-grid">'+(tasks.unobserved===null?tr('Data unavailable'):list(tasks.unobserved))+'</div></details>':'')+'</section>';
}
