import {t as tr} from '../i18n.js';
import {esc,thImg} from '../util.js';
import {memberTh} from '../cwl-planner.js';

const validTh=n=>Number.isInteger(n)&&n>0;
const validPosition=n=>Number.isInteger(n)&&n>0;
const normalize=m=>({...m,th:memberTh(m)??m.th});
const ranked=members=>members.slice().sort((a,b)=>(b.th||0)-(a.th||0)||(a.name||a.tag||'').localeCompare(b.name||b.tag||''));
const byPosition=members=>members.slice().sort((a,b)=>(a.mapPosition??Infinity)-(b.mapPosition??Infinity)||(b.th||0)-(a.th||0));

// Compare map positions when known, otherwise estimated TH order. A candidate
// is a concrete possible roster, never a mixture of players from several clans.
export function roundComparison(round,planned,teamSize,selectedTag){
    const actualOur=(round.war?.clan?.members||[]).map(normalize);
    const actualEnemy=(round.war?.opponent?.members||[]).map(normalize);
    const candidates=round.fixed&&!round.war||round.war?.state==='warEnded'?[]:round.scenarios||[];
    const scenario=candidates.find(c=>c.tag===selectedTag)||candidates[0];
    const ours=round.fixed?byPosition(actualOur):ranked(planned);
    const theirs=actualEnemy.length?byPosition(actualEnemy):ranked((scenario?.players||[]).map(normalize));
    const actual=actualEnemy.length>0;
    const mode=actual?'actual':scenario?'forecast':'unknown';
    const opponent=actual?round.war.opponent:scenario||round.war?.opponent||null;
    const toSlots=(members,isActual)=>{
        if(isActual&&members.every(m=>validPosition(m.mapPosition)))return new Map(members.map(m=>[m.mapPosition,m]));
        return new Map(members.map((m,i)=>[i+1,m]));
    };
    const left=toSlots(ours,round.fixed),right=toSlots(theirs,actual);
    const count=Math.max(teamSize,...left.keys(),...right.keys());
    return {mode,opponent,scenario,candidates:actual?[]:candidates,ourCount:ours.length,enemyCount:theirs.length,
        rows:Array.from({length:count},(_,i)=>({position:i+1,ours:left.get(i+1),enemy:right.get(i+1)}))};
}

export function lineupPlayerHtml(m,{own=false,core=false}={}){
    if(!m)return '<span class="muted">—</span>';
    const name=esc(m.name||m.tag||tr('Unknown'));
    const label=own&&m.tag?'<a class="player-link" href="#/members/'+encodeURIComponent(m.tag.replace(/^#/,''))+'">'+name+'</a>':name;
    return '<div class="cwl-lineup-player">'+(validTh(m.th)?'<img src="'+thImg(m.th)+'" alt="">':'')+
        '<div class="min-w-0"><span class="cwl-lineup-name">'+label+'</span><span class="li-sub">'+(validTh(m.th)?'TH'+m.th:tr('Unknown'))+
        '</span>'+(core?'<span class="badge win">'+tr('Protected core')+'</span>':'')+'</div></div>';
}
