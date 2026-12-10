import {esc,thImg} from '../util.js';
export function memberCwlHtml(season,clan,session,published){
    const tag=session.tag, roster=new Map([...(clan.memberList||[]),...(season.group?.clans?.find(c=>c.tag===clan.tag)?.members||[])].map(m=>[m.tag,m]));
    const wars=season.wars.filter(w=>w.ours);
    return '<section class="card"><div class="card-head"><div><h2 class="card-title">Meine CWL-Aufstellung</h2><p class="card-sub">Bestätigte Spielaufstellungen haben Vorrang vor freigegebenen Plänen.</p></div></div><div class="member-live-tasks">'+Array.from({length:7},(_,i)=>{
        const round=i+1,w=wars.find(x=>x.round===round),actual=w?.clan?.members,confirmed=Array.isArray(actual)&&actual.length===w.teamSize&&w.state!=='notInWar';
        const lineup=confirmed?actual.map(m=>m.tag):published?.lineups?.[round];
        const selected=lineup?.includes(tag),own=confirmed?actual.find(m=>m.tag===tag):null;
        const status=!lineup?.length?'Keine Aufstellung bestätigt':selected?(confirmed?(own?.attacks?.length?'Angriff erledigt':w.state==='warEnded'?'Kein Angriff erfasst':'Aufgestellt'):'Eingeplant'):'Nicht aufgestellt';
        return '<details class="card"><summary><strong>Runde '+round+'</strong> · <span class="badge '+(selected?'win':'')+'">'+status+'</span></summary><p class="note">'+(confirmed?'Spielaufstellung':'Freigegebene Planung')+'</p><div class="list">'+(lineup||[]).map(t=>{const m=actual?.find(x=>x.tag===t)||roster.get(t);return '<div class="list-item"><img class="th-sm" src="'+thImg(m?.townHallLevel||m?.townhallLevel||m?.th)+'" alt=""><span>'+esc(m?.name||t)+(t===tag?' · Du':'')+'</span></div>';}).join('')+'</div>'+(w?'<a class="btn" href="#/wars/'+encodeURIComponent(w.id)+'">Krieg ansehen</a>':'')+'</details>';
    }).join('')+'</div></section>';
}
export function mountMemberCwl(root,season,clan,session){
    root.innerHTML=memberCwlHtml(season,clan,session,null);
    fetch('api/cwl-published/'+encodeURIComponent(season.season),{cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>{if(root.isConnected&&d)root.innerHTML=memberCwlHtml(season,clan,session,d.published);}).catch(()=>{});
}
