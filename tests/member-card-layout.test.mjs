import {test} from 'node:test';
import assert from 'node:assert/strict';
import {card} from '../public/js/views/members.js';
import {store} from '../public/js/store.js';
import {memberNav} from '../public/js/views/member-nav.js';
store.session={shared:true};

const m={tag:'#ABCD',name:'A very long member name',role:'leader',townHallLevel:17,expLevel:201,trophies:1000,leagueTier:{name:'Dragon 30'}};
const profile={th:17,score:95,status:'healthy',categories:{heroes:{score:100},troops:{score:99},spells:{score:70},pets:{score:83}}};
test('current member cards reserve matching metric slots before and after profile loading',()=>{
    const loaded=card(m,'active',profile,true,{score:86,provisional:true});
    const pending=card(m,'review',null,true,null);
    for(const html of [loaded,pending]){
        assert.match(html,/member-card-head[\s\S]*member-identity[\s\S]*class="league"[\s\S]*member-card-metrics[\s\S]*member-card-badges/);
        assert.equal((html.match(/class="member-offense-stat"/g)||[]).length,4);
        assert.match(html,/href="#\/members\/ABCD"/);
    }
    assert.match(loaded,/activity-status-active/);
    assert.match(loaded,/Score 86\/100 ~/);
    assert.match(loaded,/Rush 95 %/);
    assert.match(pending,/Score —/);
    assert.match(pending,/Rush —/);
});
test('historical snapshots have no current value, rush badges or status colors',()=>{
    const html=card(m,null,profile,false,{score:86,provisional:false});
    assert.doesNotMatch(html,/member-card-metrics|activity-status-|Score|Rush/);
    assert.match(html,/member-card-head/);
});

test('all four individual offense scores use the Rush bands, and unknown or outdated TH stays neutral',()=>{
    const mixed={...profile,categories:{heroes:{score:95},troops:{score:60},spells:{score:59},pets:{score:null}}};
    const html=card(m,'active',mixed,true,null);
    assert.match(html,/Helden<\/span><strong style="color:var\(--good\)">95%/);
    assert.match(html,/Truppen<\/span><strong style="color:var\(--warn\)">60%/);
    assert.match(html,/Zauber<\/span><strong style="color:var\(--bad\)">59%/);
    assert.match(html,/Begleiter<\/span><strong style="color:var\(--muted\)">—/);
    const outdated=card(m,'active',{...mixed,th:16},true,null);
    assert.equal((outdated.match(/color:var\(--muted\)/g)||[]).length,4);
});

test('external guests and ordinary members cannot read management scores or sign-in status',()=>{
    const previous=store.session;
    try{
        store.session={shared:false,role:'guest',tag:'shared-guest'};
        const html=card(m,'active',profile,true,{score:86,provisional:true});
        assert.doesNotMatch(html,/Score 86\/100/);
        assert.match(html,/Rush 95 %/);
        assert.equal((html.match(/class="member-offense-stat"/g)||[]).length,4);
        assert.doesNotMatch(memberNav('roster'),/#\/members\/value/);
        store.session={shared:false,role:'member',tag:'#ABCD'};
        assert.doesNotMatch(card(m,'active',profile,true,{score:86}),/member-signin-badge/);
        assert.doesNotMatch(memberNav('roster'),/#\/members\/assessment/);
    }finally{store.session=previous;}
});

test('login indicator distinguishes confirmed, pending and unknown without revealing scores to guests',()=>{
    for(const showValue of [true,false]){
        const render=(signedIn,current=true)=>card(m,'active',profile,current,null,null,Date.now(),showValue,signedIn);
        assert.match(render(true),/class="badge member-signin-badge win"[^>]*>Tool: angemeldet</);
        assert.match(render(false),/class="badge member-signin-badge"[^>]*>Tool: ausstehend</);
        assert.match(render(null),/class="badge member-signin-badge"[^>]*>Tool: —</);
        assert.doesNotMatch(render(true,false),/member-signin-badge/);
    }
});
test('sporting cards expose only recorded combat metrics, not predicted reliability or assessment',async()=>{
    const {sportingCard}=await import('../public/js/views/members.js');
    const html=sportingCard(m,{attacks:7,avgStars:2.5,destruction:90,triples:.5,combat:1.999,reliability:.01},'combat');
    assert.match(html,/public-member-metrics/);
    assert.equal((html.match(/<div><span>/g)||[]).length,4);
    assert.doesNotMatch(html,/1\.999|Rush|Score|activity-status|member-signin|recruitment/);
});

test('KPI roster cards retain new players and prioritize confirmed management alerts',()=>{
    const joined={date:'2026-12-10',beforeTracking:false},now=Date.parse('2026-12-11');
    const render=(status,activity,assessment,mode='overall')=>card(m,status,profile,true,{score:86},joined,now,true,true,true,activity,assessment,mode,{combat:2.5,reliability:.9,avgStars:2.4,triples:.6,observedUsage:.5,observedUsed:1,observedAvailable:2});
    const kick=render('violation',{state:'flagged',days:9},{recommendation:'recruitKick'});
    assert.match(kick,/member-alert-kick/);assert.match(kick,/Direkt entfernen|Remove new recruit/);assert.match(kick,/member-new-badge/);
    assert.match(render('violation',null,null),/member-alert-violation/);
    assert.match(render('review',{state:'flagged',days:8},null),/member-alert-inactive/);
    assert.doesNotMatch(kick,/Prognostizierte Zuverlässigkeit<\/span>/);
    assert.match(render('active',null,null,'activity'),/50%/);
    assert.match(render('active',null,null,'development'),/member-progress/);
});
