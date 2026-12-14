import {scoreSettings} from '../member-value-settings.js';
import {uiText} from '../i18n.js';
import {t as tr} from '../i18n.js';
import {esc,num} from '../util.js';
import {store,canViewMemberValue,canViewMemberSettings} from '../store.js';
import {memberNav,memberSettingsNav} from './member-nav.js';
import {VALUE_KEYS,VALUE_PERIODS,defaultValueSettings,validateValueSettings} from '../member-value-settings.js';
import {valueLabels} from '../member-value-data.js';
import {mountTable,noDataMessage,kpi} from '../ui.js';
import {readManagementAssessment} from '../management-data.js';

const metricNotes={historical:'Historical data',mixed:'Historical and tracked data',model:'Model estimate', 'war-inactivity':'No war participation for 21 days','raid-no-data':'No raid data for 14 days','raid-inactivity':uiText("14 Tage ohne bestätigte Überfallteilnahme"),'cg-inactivity':'No CG participation for 30 days','missing-after-grace':'No data after 30 days'};
const metricNote=m=>m===null?'Missing data':metricNotes[m.reason]||metricNotes[m.source]||(m.estimated?'Provisional rating':null);
export const scoreText=v=>v?.score==null?'—':num(v.score,0)+'/100';
export function valueDetailsHtml(v){
    if(!v)return '<p class="note">'+tr('No data')+'</p>';
    return `<div class="row-wrap"><strong>${scoreText(v)}</strong><span class="badge">${tr('Data coverage: {0}%',num(v.coverage,0))}</span>${v.provisional?`<span class="badge warn">${tr('Provisional rating')}</span>`:''}</div>
        <div class="activity-rule-list">${v.details.filter(d=>d.weight>0).map(d=>{
            const note=d.notApplicable?uiText("Noch nicht relevant"):metricNote(d.metric);
            const usage=d.metric?.available!=null?' · '+d.metric.used+'/'+d.metric.available:'';
            const share=d.effectiveWeight??d.weight;
            return `<div class="activity-rule-row"><span>${tr(valueLabels[d.key])} · ${d.weight}%${usage}${note?` <span class="note">(${tr(note)})</span>`:''}</span><div class="atk-bar"><span style="width:${share?100*d.points/share:0}%;background:var(--accent-solid)"></span></div><b class="score-contribution">${d.metric?num(d.points,1)+' / '+num(share,1):'—'}</b></div>`;
        }).join('')}</div>
        <p class="note">${uiText("Nur bewertbare Kriterien teilen sich die 100 Punkte. Eine bestätigte Nichtteilnahme zählt mit 0. Die Abdeckung bezieht sich auf die ursprünglichen Gewichte.")}</p>`;
}

export function render(root){
    if(!canViewMemberValue()){root.innerHTML=`<a class="btn" href="#/members">${tr("Members")}</a>`;return;}
    root.innerHTML=`<div class="page-head"><div><h1 class="page-title">${uiText("Score-Gewichtung")}</h1><p class="page-sub">${uiText("Gewichte und Bewertungsgrundlagen")}</p></div></div><div class="stack">${memberNav('value')}${memberSettingsNav('value')}<div id="memberValueContent" class="stack">${store.clan?`<p class="note">${tr('Loading…')}</p>`:noDataMessage()}</div></div>`;
    if(!store.clan)return;
    const content=root.querySelector('#memberValueContent');
    let alive=true,doc=null,saving=false,loading=false,assessment=null,table=null;
    const drawRanking=()=>{
        if(!alive||!assessment||!table)return;
        table.setRows(assessment.rows.filter(r=>r.value).map(r=>({...r,...r.value})));
    };
    function show(){
        if(!alive)return;
        const {canEdit}=doc, policy=assessment.doc.settings,settings=scoreSettings(doc.settings,policy);
        const linked=key=>policy.rules[key]?.enabled&&policy.rules[key].value>0;
        const showSettings=canViewMemberSettings();
        content.innerHTML=`<section class="card summary-frame"><div class="card-head"><div><h2 class="card-title">${tr('Clan value weighting')}</h2><p class="card-sub">${tr('Shared settings for the clan')}</p></div>${showSettings?`<span class="badge ${canEdit?'win':'draw'}">${tr(canEdit?'Editable':'Read only')}</span>`:''}</div>
<div class="kpis matrix-kpis summary-frame-kpis">${kpi(uiText("Gesamtgewicht"),'<span id="scoreWeightTotal">100%</span>')}${kpi(uiText("Zeitraum"),'<span id="scoreWeightPeriod">'+settings.periodDays+(" "+uiText("Tage")+"</span>"))}${kpi(uiText("Aktive Kriterien"),'<span id="scoreWeightActive">'+VALUE_KEYS.filter(k=>settings.weights[k]>0).length+' / '+VALUE_KEYS.length+'</span>')}${kpi(uiText("Score-Skala"),"0–100")}</div>
        ${showSettings?`<div class="summary-frame-detail">        <form class="stack" id="valueForm"><fieldset class="activity-fieldset" ${canEdit?'':'disabled'}>
            <div class="controls"><label class="field"><span>${tr('Evaluation period')}</span><select disabled name="period" class="select">${VALUE_PERIODS.map(p=>`<option value="${p}" ${settings.periodDays===p?'selected':''}>${tr('{0} days',p)}</option>`).join('')}</select></label>
            <label class="field"><span>${tr('CW/CWL participation target per 30 days')}</span><input ${linked('cw')?'readonly':''} name="cw"  class="input input-num" type="number" min="1" max="30" value="${settings.cwTarget}" required></label>
            <label class="field"><span>${tr('CG points target')}</span><input ${linked('games')?'readonly':''} name="cg"  class="input input-num" type="number" min="1" max="10000" value="${settings.cgTarget}" required></label></div>
            <div class="score-weight-bar" id="scoreWeightBar" aria-label="${uiText("Gewichtsverteilung")}"></div><div class="activity-rule-list score-weight-list">${VALUE_KEYS.map(k=>`<div class="activity-rule-row"><label for="weight-${k}">${tr(valueLabels[k])}</label><div class="atk-bar"><span id="bar-${k}" style="width:${settings.weights[k]}%;background:var(--accent-solid)"></span></div><label class="row"><input id="weight-${k}" name="${k}" type="number" class="input input-num" min="0" max="100" step="1" required value="${settings.weights[k]}"> %</label></div>`).join('')}</div>
            <p class="note" id="valueTotal" role="status">${tr('Total weight: {0} / 100%',100)}</p>
            <p class="note">${uiText("Zeitraum und aktive Ziele kommen aus den Clanregeln. Die Gewichte müssen zusammen 100 % ergeben. Bei 0 % entfällt das Kriterium.")}</p>
            <div class="row activity-rule-actions"><button type="submit" class="btn btn-primary" ${canEdit?'':'disabled'}>${tr('Save changes')}</button><button type="button" class="btn" id="valueReset" ${canEdit?'':'disabled'}>${tr('Restore defaults')}</button></div>
        </fieldset><p id="valueMessage" class="note" role="status"></p></form></div>`:''}</section>
        <details class="card"><summary class="card-title">${uiText("Score-Rangliste")}</summary><p class="card-sub">${uiText("Gespeicherte Gewichtung · aktuelle Daten")}</p><div id="valueTable"></div></details>
        <details class="card"><summary class="card-title">${tr('How clan value is calculated')}</summary><p class="note">${tr('Combat strength uses 85% offensive expectation (stars, destruction, TH matchups) and 15% defensive development. CW and CWL have equal weight. Missing village data is replaced by reliable observed defense; otherwise neutral and provisional.')}</p><p class="note">${uiText("Eigene Kampfdaten ersetzen die Historie schrittweise. Eine Kriegspause setzt die Kampfstärke nicht auf null.")}</p><p class="note">${uiText("Nur bewertbare Kriterien teilen sich die 100 Punkte. Eine bestätigte Nichtteilnahme zählt mit 0. Die Abdeckung bezieht sich auf die ursprünglichen Gewichte.")}</p></details>`;
        if(showSettings){
        const form=content.querySelector('#valueForm'), message=content.querySelector('#valueMessage'), submit=form.querySelector('[type=submit]');
        const getSettings=()=>({periodDays:+form.querySelector('[name=period]').value,cwTarget:+form.querySelector('[name=cw]').value,cgTarget:+form.querySelector('[name=cg]').value,
            weights:Object.fromEntries(VALUE_KEYS.map(k=>[k,+form.querySelector('[name='+k+']').value]))});
        const update=()=>{
            const draft=getSettings(),total=Object.values(draft.weights).reduce((a,b)=>a+b,0);
            content.querySelector('#valueTotal').textContent=tr('Total weight: {0} / 100%',total);
            content.querySelector('#scoreWeightTotal').textContent=total+'%';
            content.querySelector('#scoreWeightTotal').className=total===100?'up':'down';
            content.querySelector('#scoreWeightPeriod').textContent=draft.periodDays+(" "+uiText("Tage"));
            content.querySelector('#scoreWeightActive').textContent=VALUE_KEYS.filter(k=>draft.weights[k]>0).length+' / '+VALUE_KEYS.length;
            content.querySelector('#scoreWeightBar').innerHTML=VALUE_KEYS.map((k,i)=>`<i style="width:${Math.max(0,draft.weights[k]||0)/Math.max(100,total)*100}%;background:var(${['--accent-solid','--info','--good','--series-2','--muted'][i]})" title="${esc(tr(valueLabels[k]))}: ${draft.weights[k]}%"></i>`).join('');
            for(const k of VALUE_KEYS)content.querySelector('#bar-'+k).style.width=Math.max(0,Math.min(100,draft.weights[k]||0))+'%';
            submit.disabled=!doc.canEdit||saving||!validateValueSettings(draft);
        };
        form.addEventListener('input',update);update();
        content.querySelector('#valueReset').addEventListener('click',()=>{
            if(!doc.canEdit)return;
            const d=scoreSettings(defaultValueSettings(),policy);
            for(const k of VALUE_KEYS)form.querySelector('[name='+k+']').value=d.weights[k];
            form.querySelector('[name=period]').value=d.periodDays;form.querySelector('[name=cw]').value=d.cwTarget;form.querySelector('[name=cg]').value=d.cgTarget;
            update();
        });
        form.addEventListener('submit',async e=>{
            e.preventDefault();if(!doc.canEdit||saving)return;
            const settings=validateValueSettings(getSettings());
            if(!settings){message.textContent=tr('Invalid member value settings.');return;}
            saving=true;update();message.textContent=tr('Saving…');
            try{
                const r=await fetch('api/member-value',{method:'PUT',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({settings,expectedRevision:doc.revision})});
                const body=await r.json();if(!alive)return;
                if(!r.ok){message.textContent=tr(body.error||'Could not save member value settings.');return;}
                assessment=await readManagementAssessment();if(!alive)return;doc=assessment.valueDoc;if(!doc)throw Error();drawRanking();message.textContent=tr('Member value settings saved for everyone.');
            }catch{if(alive)message.textContent=tr('Could not save member value settings.');}
            finally{saving=false;if(alive)update();}
        });
        }
        table=mountTable(content.querySelector('#valueTable'),{columns:[
            {key:'name',label:tr('Player'),sticky:true,value:r=>r.name,render:r=>`<a class="player-link" href="#/members/${encodeURIComponent(r.tag.slice(1))}">${esc(r.name)}</a>`},
            {key:'score',label:tr('Clan value'),num:true,value:r=>r.score,render:r=>scoreText(r)+(r.provisional?' <span class="badge warn">~</span>':'')},
            {key:'coverage',label:tr('Data coverage'),num:true,value:r=>r.coverage,render:r=>num(r.coverage,0)+'%'},
            ...VALUE_KEYS.map(k=>({key:k,label:tr(valueLabels[k]),num:true,value:r=>r.details.find(d=>d.key===k)?.points,render:r=>{const d=r.details.find(d=>d.key===k);return d.weight===0||!d.metric?'—':num(d.points,1)+' / '+num(d.effectiveWeight,1);}}))
        ],rows:[],sort:{key:'score',dir:'desc'},caption:tr('Clan value ranking'),limit:15,noun:'members'});
        drawRanking();
    }
    const load=async()=>{if(loading)return;loading=true;try{assessment=await readManagementAssessment();doc=assessment.valueDoc;if(!doc)throw Error();if(alive)show();}catch{if(alive)content.innerHTML='<p class="note">'+tr('Could not load member value settings.')+'</p>';}finally{loading=false;}};
    load();return ()=>{alive=false;};
}
