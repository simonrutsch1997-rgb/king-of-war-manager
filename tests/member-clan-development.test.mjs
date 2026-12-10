import test from 'node:test';
import assert from 'node:assert/strict';
import {memberClanComparison,memberClanDevelopmentHtml} from '../public/js/views/memberClanDevelopment.js';
test('public clan comparison keeps historical observations within their own periods',()=>{
    const result=memberClanComparison({clan:{tag:'#OTHER'},history:{clanDaily:[{date:'2026-12-09',member_count:40,avg_th:15,score:99},{date:'2026-11-09',member_count:35,avg_th:14}]},wars:[],now:Date.parse('2026-12-10'),days:30});
    assert.equal(result.current.members.value,40);
    assert.equal(result.previous.members.value,35);
    assert.equal(result.current.cw.value,null);
    assert.equal(result.current.score.value,null);
    const html=memberClanDevelopmentHtml(result,30);
    assert.match(html,/40/);
    assert.match(html,/35/);
    assert.doesNotMatch(html,/management|rush|Clan score|99/);
});
