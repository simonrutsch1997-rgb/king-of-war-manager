import test from 'node:test';
import assert from 'node:assert/strict';
import {reportDataCard} from '../public/js/views/reports.js';
test('report cards preserve primary and expanded metrics, hide export-only columns and escape text',()=>{
 const cols=[{key:'name',label:'Spieler',value:r=>r.name},{key:'usage',label:'Angriffsquote',value:r=>r.usage,render:r=>r.usage+'%'},{key:'def',label:'Verteidigung',value:r=>r.def},{key:'hidden',label:'Export',hidden:true,value:r=>r.hidden}];
 const html=reportDataCard({name:'<A>',usage:92,def:2,hidden:'secret'},cols);
 assert.match(html,/&lt;A&gt;/);
 assert.match(html,/92%/);
 assert.match(html,/Weitere Kennzahlen/);
 assert.match(html,/Verteidigung/);
 assert.doesNotMatch(html,/secret|<table/);
});
