import {esc,thImg,num,chance,assetUrl} from '../util.js';
export function memberCwlHtml(season,clan,session,published,forecast){
    const tag=session.tag, roster=new Map([...(clan.memberList||[]),...(season.group?.clans?.find(c=>c.tag===clan.tag)?.members||[])].map(m=>[m.tag,m]));
    const wars=season.wars.filter(w=>w.ours);
    return '<section class="card"><div class="card-head"><div><h2 class="card-title">Meine CWL-Aufstellung</h2><p class="card-sub">Bestätigte Spielaufstellungen haben Vorrang vor freigegebenen Plänen.</p></div></div><div class="member-live-tasks">'+Array.from({length:season.group?.rounds?.length||7},(_,i)=>{
        const round=i+1,w=wars.find(x=>x.round===round),actual=w?.clan?.members,confirmed=Array.isArray(actual)&&actual.length===w.teamSize&&w.state!=='notInWar';
        const scheduled=season.group?.schedule?.find(m=>m.round===round&&[m.clanTag,m.opponentTag].includes(clan.tag));
        const f=forecast?.rounds?.find(r=>r.round===round);
        const opponentTag=scheduled?(scheduled.clanTag===clan.tag?scheduled.opponentTag:scheduled.clanTag):f?.opponents?.length===1?f.opponents[0].tag:null;
        const opponent=w?.opponent?.tag?w.opponent:season.group?.clans?.find(c=>c.tag===opponentTag);
        const ended=w?.state==='warEnded'||season.state==='ended';
        const prediction=ended?(w?.state==='warEnded'?'<span class="note">Ergebnis: '+num(w.clan.stars)+' – '+num(w.opponent.stars)+' ★</span>':''):(f?.available&&!f.observed?'<span class="note">Prognose: <b>'+num(f.us.mean,1)+' – '+num(f.them.mean,1)+' ★</b> · '+esc(chance(f.pWin))+' Siegchance</span>':'<span class="note">'+(forecast===undefined?'Prognose wird berechnet …':'Prognose nicht verfügbar')+'</span>');
        const lineup=confirmed?actual.map(m=>m.tag):published?.lineups?.[round];
        const selected=lineup?.includes(tag),own=confirmed?actual.find(m=>m.tag===tag):null;
        const status=!lineup?.length?'Keine Aufstellung bestätigt':selected?(confirmed?(own?.attacks?.length?'Angriff erledigt':w.state==='warEnded'?'Kein Angriff erfasst':'Aufgestellt'):'Eingeplant'):'Nicht aufgestellt';
        return '<article class="card member-cwl-round"><div class="member-cwl-round-head"><div class="row">'+(opponent?.badgeUrls?.small?'<img class="th-sm" src="'+esc(assetUrl(opponent.badgeUrls.small))+'" alt="">':'')+'<div><strong>Runde '+round+' · '+esc(opponent?.name||'Gegner noch nicht bekannt')+'</strong></div></div><span class="badge '+(selected?'win':'')+'">'+status+'</span></div><div class="member-cwl-forecast">'+prediction+'</div><details><summary>Aufstellung ansehen</summary><p class="note">'+(confirmed?'Spielaufstellung':'Freigegebene Planung')+'</p><div class="list">'+(lineup||[]).map(t=>{const m=actual?.find(x=>x.tag===t)||roster.get(t);return '<div class="list-item"><img class="th-sm" src="'+thImg(m?.townHallLevel||m?.townhallLevel||m?.th)+'" alt=""><span>'+esc(m?.name||t)+(t===tag?' · Du':'')+'</span></div>';}).join('')+'</div>'+(w?'<a class="btn" href="#/wars/'+encodeURIComponent(w.id)+'">Krieg ansehen</a>':'')+'</details></article>';
    }).join('')+'</div></section>';
}
export function mountMemberCwl(root,season,clan,session){
    let published=null,forecast;
    const draw=()=>{
        if(!root.isConnected)return;
        const open=[...root.querySelectorAll('details')].map(e=>e.open);
        root.innerHTML=memberCwlHtml(season,clan,session,published,forecast);
        root.querySelectorAll('details').forEach((e,i)=>{e.open=!!open[i];});
    };
    draw();
    fetch('api/cwl-published/'+encodeURIComponent(season.season),{cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>{if(d){published=d.published;draw();}}).catch(()=>{});
    return sim=>{forecast=sim;draw();};
}
