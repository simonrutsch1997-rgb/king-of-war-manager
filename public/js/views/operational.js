import {playerCardHtml,playerProfileHref} from './playerCard.js';
import {t as tr} from '../i18n.js';
import {esc,num} from '../util.js';
import {kpi} from '../ui.js';

export function operationalPlayer(m,{metric='',secondary='',hallLabel='',status=''}={}) {
    const th=m.townHallLevel??m.townhallLevel??m.town_hall??m.th;
    const meta=[Number.isInteger(th)&&th>0?(hallLabel||'TH '+th):status,secondary].filter(Boolean).join(' · ');
    return playerCardHtml({name:m.name,tag:m.tag,th,meta,href:playerProfileHref(m.tag),metric,className:'operational-person'});
}

export function taskCard(tasks,{title,metric,unit,link,label,admin=false,unobserved=false,description="Current recorded progress"}){
    if(!tasks)return '';
    const list=rows=>rows.map(m=>operationalPlayer(m,{
        metric:m.remaining!=null?(m.minimum?'≥ ':'')+num(m.remaining)+' '+tr(unit):''
    })).join('');
    return '<section class="card operational-card"><div class="card-head"><div><h2 class="card-title">'+tr(title)+'</h2><p class="card-sub">'+tr(description)+'</p></div>'+(link?'<a class="btn btn-primary" href="'+esc(link)+'">'+tr(label)+'</a>':'')+'</div><div class="kpis">'+kpi(tr(metric),(tasks.minimum&&tasks.remaining!=null?'≥ ':'')+num(tasks.remaining))+(admin?kpi(tr('Players with open tasks'),num(tasks.players?.length)):'')+'</div>'+
    (admin?'<details '+(tasks.players?.length?'open':'')+'><summary>'+tr('Players with open tasks')+'</summary><div class="operational-list">'+(tasks.players===null?'<p class="note">'+tr('Data unavailable')+'</p>':list(tasks.players)||'<p class="note">'+tr('No recorded open tasks')+'</p>')+'</div></details>':'')+
    (admin&&unobserved?'<details><summary>'+tr('No recorded participation')+' · '+num(tasks.unobserved?.length)+'</summary><p class="note">'+tr('Missing evidence is not a confirmed violation.')+'</p><div class="operational-list">'+(tasks.unobserved===null?tr('Data unavailable'):list(tasks.unobserved))+'</div></details>':'')+'</section>';
}
