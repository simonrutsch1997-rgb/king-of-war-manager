import {analysisMetrics} from './analysisDetails.js';
import {compactKpi} from '../ui.js';
import {uiText} from '../i18n.js';
import {cwlLeagueIcon} from '../cwl-league-assets.js';
import {esc,num,leagueName,fmtSeason} from '../util.js';
import {store,members} from '../store.js';
import {benchmarkComparison,latestCwlLineup,recordedCombat} from '../clan-benchmark.js';
import {normalizedDate} from '../combat-evidence.js';

const crest=name=>{const src=cwlLeagueIcon(name);return src?'<img class="benchmark-league-icon" src="'+esc(src)+'" width="24" height="24" alt="" loading="lazy">':'';};
const leagueLabel=name=>'<span class="benchmark-league-label">'+crest(name)+'<span>'+esc(leagueName(name))+'</span></span>';
const leagueNames=['Bronze','Silver','Gold','Crystal','Master','Champion','Titan'].flatMap(n=>['III','II','I'].map(r=>n+' League '+r)).concat('Legend League');
const canonical=s=>String(s??'').trim().toLowerCase().replace(/\s+league\s+/,' ').replace(/\b3\b/g,'iii').replace(/\b2\b/g,'ii').replace(/\b1\b/g,'i');
const fmt=(v,d,s='')=>Number.isFinite(v)?num(v,d)+s:'—';
const month=w=>String(w?.season||normalizedDate(w?.startTime)||'').slice(0,7);
const signed=(v,d,s)=>Number.isFinite(v)?(v>0?'+':v<0?'−':'')+num(Math.abs(v),d)+s:'—';
const tone=v=>v==null?'':v>0?'up':v<0?'down':'';
// Shared horizontal comparison row: both dashboard league charts use the
// same icon, typography and track geometry. Values/labels are escaped by callers.
export function benchmarkBarRow({labelHtml,valueHtml,value,max,kind='reference',attrs=''}){
    const fill=Number.isFinite(value)&&Number.isFinite(max)&&max>0?'<i style="width:'+Math.min(100,Math.max(0,100*value/max))+'%"></i>':'';
    return '<div class="benchmark-bar-row '+kind+'"'+(attrs?' '+attrs:'')+'><span class="benchmark-bar-label">'+labelHtml+'</span><div class="benchmark-bar-track">'+fill+'</div><strong>'+valueHtml+'</strong></div>';
}
const bar=({label,value,kind,league},max,d,s='')=>benchmarkBarRow({labelHtml:league?leagueLabel(league):esc(label),valueHtml:fmt(value,d,s),value,max,kind});
const delta=(label,own,ref,d,s)=>{const v=Number.isFinite(own)&&Number.isFinite(ref)?own-ref:null;return compactKpi(esc(label),signed(v,d,s),'','',{className:'benchmark-delta',valueClass:tone(v)});};
const deltas=(own,current,next,d,s)=>'<div class="benchmark-deltas">'+delta(uiText("Zur aktuellen Liga"),own,current,d,s)+delta(uiText("Zur nächsten Liga"),own,next,d,s)+'</div>';
const assessment=(label,own,ref,d)=>{if(!Number.isFinite(own)||!Number.isFinite(ref))return '<div class="benchmark-insight"><span class="badge draw">—</span><strong>'+label+(" "+uiText("nicht vergleichbar")+"</strong></div>");const diff=Number((own-ref).toFixed(d));return '<div class="benchmark-insight"><span class="badge '+(diff>0?'win':diff<0?'warn':'draw')+'">'+(diff>0?'↑':diff<0?'↓':'=')+'</span><strong>'+label+' '+(diff>0?uiText("über"):diff<0?'unter':uiText("auf"))+(" "+uiText("Ligadurchschnitt")+"</strong></div>");};

export function benchmarkHtml(reference,clan,roster,lineup,scope,wars,archiveWars=[]){
    const league=clan.warLeague?.name,order=leagueNames.findIndex(name=>canonical(name)===canonical(league)),nextName=order>=0?leagueNames[order+1]:null;
    const season=reference?.season||month(lineup),format=reference?.format||lineup?.teamSize;
    const matched=!!lineup&&month(lineup)===season&&lineup.teamSize===format;
    const selected=matched?lineup.clan.members:[],{mean,actual}=benchmarkComparison(reference,league,selected);
    const next=reference?.leagues?.find(r=>canonical(r.name)===canonical(nextName));
    // Archive appearances alone do not identify CWL team size. Only confirmed
    // local wars of the imported season and format can support this comparison.
    const eligible=wars.filter(w=>w.kind==='cwl'&&month(w)===season&&w.teamSize===format&&w.state==='warEnded'&&w.clan?.tag===clan.tag);
    const combat=recordedCombat(eligible,clan.tag,'cwl',[]);
    const details=combat.attacks?analysisMetrics(clan.name||clan.tag,[
        [uiText("Ø Zerstörung"),num(combat.dest,1)+'%'],
        [uiText("Dreisternequote"),num(combat.triples,1)+'%']
    ]):'';
    const rows=(reference?.leagues||[]).filter(r=>{const idx=leagueNames.findIndex(n=>canonical(n)===canonical(r.name));return order>=0&&idx>=Math.max(0,order-2)&&idx<=order+3;}).map(r=>({label:r.name,league:r.name,value:r.meanTH,kind:canonical(r.name)===canonical(league)?'current':canonical(r.name)===canonical(nextName)?'next':'reference',order:r.order}));
    rows.push({label:uiText("Unser CWL-Kader"),value:mean,kind:'own',order:-1});
    rows.sort((a,b)=>a.value==null?1:b.value==null?-1:b.value-a.value||b.order-a.order);
    const scale=Math.max(19,...rows.map(r=>r.value||0));
    const starRows=[{label:uiText("Unser Clan"),value:combat.stars,kind:'own'},{label:league||uiText("Aktuelle Liga"),league,value:actual?.stars,kind:'current'},{label:nextName||uiText("Nächste Liga"),league:nextName,value:next?.stars,kind:'next'}];
    const thDiff=mean!=null&&actual?.meanTH!=null?mean-actual.meanTH:null,starDiff=combat.stars!=null&&actual?.stars!=null?combat.stars-actual.stars:null;
    const conclusion=thDiff!=null&&starDiff!=null?(thDiff<0&&starDiff>0?uiText("Die Angriffsleistung gleicht einen Teil des TH-Nachteils aus."):thDiff>0&&starDiff<0?uiText("Die höhere TH-Stufe schlägt sich noch nicht in entsprechend guten Angriffsergebnissen nieder."):uiText("Kaderstärke und Angriffsleistung getrennt beurteilen; beide Werte sind keine Aufstiegsgarantie.")):uiText("Für eine gemeinsame Einordnung fehlen vergleichbare Kader- oder Angriffsdaten.");
    return ("<div class=\"benchmark-head\"><div><h2 class=\"card-title\">Clanbenchmark</h2><p class=\"card-sub\">"+uiText("Wettbewerbsfähigkeit innerhalb der Kriegsliga"))+(format?' · '+format+' vs. '+format:'')+(season?' · '+esc(fmtSeason(season)):'')+'</p></div></div>'+
    '<div class="benchmark-league-pair">'+compactKpi(uiText("Aktuelle Liga"),league?leagueLabel(league):'—',uiText("Eigene Referenzliga"))+compactKpi(uiText("Nächste Liga"),nextName?leagueLabel(nextName):'—',nextName?uiText("Aufstiegsziel"):order===leagueNames.length-1?uiText("Höchste Liga erreicht"):uiText("Nicht verfügbar"))+'</div>'+
    ("<section class=\"benchmark-section\"><h3 class=\"card-title\">"+uiText("Kaderstärke")+"</h3><p class=\"card-sub\">"+uiText("Ø TH im Ligavergleich")+"</p><div class=\"benchmark-bars\">")+rows.map(r=>bar(r,scale,1)).join('')+'</div>'+deltas(mean,actual?.meanTH,next?.meanTH,1,' TH')+'<p class="note">'+(matched?(uiText("Eigener Wert: letzter vollständig erfasster Spielkader ·")+" ")+selected.length+(" "+uiText("Spieler.")):uiText("Kein bestätigter CWL-Kader im Vergleichsmonat und Format."))+'</p></section>'+
    ('<div class="benchmark-combat">'+"<section class=\"benchmark-section\"><h3 class=\"card-title\">"+uiText("Kampfleistung")+"</h3><p class=\"card-sub\">"+uiText("Durchschnittliche Sterne pro CWL-Angriff")+"</p><div class=\"benchmark-bars benchmark-stars\">")+starRows.map(r=>bar(r,3,2,' ★')).join('')+'<div class="benchmark-axis"><span></span><div><span>0 ★</span><span>1 ★</span><span>2 ★</span><span>3 ★</span></div><span></span></div></div>'+deltas(combat.stars,actual?.stars,next?.stars,2,' ★')+'<p class="note">'+combat.attacks+(" "+uiText("bestätigte Angriffe aus")+" ")+eligible.length+(" "+uiText("abgeschlossenen CWL-Kriegen im Vergleichsmonat. Archivdaten ohne bestätigte Kriegsgröße werden nicht zugerechnet.")+"</p>"+details+"</section></div>")+
    ("<section class=\"benchmark-section\"><h3 class=\"card-title\">"+uiText("Einordnung des Clans")+"</h3><div class=\"benchmark-insights\">")+assessment(uiText("Kaderstärke"),mean,actual?.meanTH,1)+assessment(uiText("Angriffsleistung"),combat.stars,actual?.stars,2)+'<p class="note">'+esc(conclusion)+'</p></div></section><p class="note benchmark-gauge-source">'+(reference?(uiText("Importierte Ligareferenz ·")+" ")+esc(fmtSeason(reference.season)):uiText("Keine Ligareferenz importiert."))+(" "+uiText("· Fehlende Referenzen werden nicht geschätzt.")+"</p>");
}
export function mountClanBenchmark(root,onReference=()=>{}){
    let alive=true,reference=null;
    const draw=()=>{if(!alive)return;const wars=[...new Map([...store.cwl.flatMap(s=>s.wars||[]),...store.wars].map(w=>[w.id,w])).values()];const lineup=latestCwlLineup(wars.filter(w=>!reference||month(w)===reference.season&&w.teamSize===reference.format),store.clan.tag);root.innerHTML=benchmarkHtml(reference,store.clan,members(),lineup,'lineup',wars,store.archiveWars);};
    draw();
    fetch('api/clan-benchmark',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{if(alive){reference=data?.reference||null;draw();onReference(reference);}}).catch(()=>{});
    return ()=>{alive=false;};
}
