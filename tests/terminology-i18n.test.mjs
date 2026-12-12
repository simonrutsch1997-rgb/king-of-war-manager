import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync,readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

test('UI source uses TH, not RH or Rathaus; asset URLs excluded',()=>{
    const files=readdirSync(new URL('../public/js/views/',import.meta.url)).filter(f=>f.endsWith('.js')).map(f=>new URL('../public/js/views/'+f,import.meta.url));
    files.push(new URL('../public/js/i18n-de.js',import.meta.url));
    for(const file of files)assert.doesNotMatch(readFileSync(file,'utf8'),/\bRH(?=\b|\d|\$)|Rathaus/,file.pathname);
});

for(const lang of ['de','en'])test('shared TH and matchup UI: '+lang,()=>{
    const script=`
globalThis.localStorage={getItem:()=>${JSON.stringify(lang)}};
const {t}=await import('./public/js/i18n.js');
const {townHallSummaryHtml}=await import('./public/js/views/townHallSummary.js');
const {compactMatchupHtml,matchupMetricsHtml}=await import('./public/js/views/matchupMetrics.js');
const {warMatchupMetric}=await import('./public/js/views/warMatchupRow.js');
const assert=(await import('node:assert/strict')).default;
const de=${JSON.stringify(lang)}==='de';
assert.equal(t('Town Hall {0}',16),'TH 16');
assert.equal(t('Avg Town Hall'),de?'Ø TH':'Avg TH');
const own={name:'Du RH Rathaus',tag:'#AAA',townhallLevel:16};
const enemy={name:'Gegner',tag:'#BBB',townhallLevel:17};
const roster=townHallSummaryHtml({clan:{name:'Clan'},href:'#/',options:[],roster:[own],dashboard:true});
assert.match(roster,de?/TH-Verteilung/:/TH distribution/);
const html=compactMatchupHtml({own,enemy,fit:{pct:42,mu:2.1}});
assert.match(html,/TH 16/);assert.match(html,/TH 17/);assert.match(html,/Du RH Rathaus/);
assert.match(html,de?/Erwartete Sterne/:/Expected stars/);
assert.match(html,de?/Gegner Ø Sterne/:/Opponent avg stars/);
assert.match(matchupMetricsHtml({own,enemy}),de?/TH-Differenz/:/TH diff/);
assert.match(matchupMetricsHtml({own,enemy}),de?/Offensive/:/Offensive progress/);
assert.match(warMatchupMetric({fit:{pct:42,mu:2.1},reverse:{pct:23}}),de?/Gegner 23%/:/Opponent 23%/);
`;
    const result=spawnSync(process.execPath,['--input-type=module','-e',script],{cwd:new URL('../',import.meta.url),encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
