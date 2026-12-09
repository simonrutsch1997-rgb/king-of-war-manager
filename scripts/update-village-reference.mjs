/** Refresh the compact building/trap reference from the same upstream build
 * as the offense reference. Game IDs are carried forward from the verified
 * export mapping; new names must be mapped before they enter the prior-TH score.
 * Run node scripts/update-village-reference.mjs to generate a reviewable diff.
 */
import { readFile,writeFile } from 'node:fs/promises';
const repo='GoblinsFarm/clash-of-clans-data';
const file=new URL('../worker/village-reference.json',import.meta.url);
const existing=JSON.parse(await readFile(file,'utf8'));
async function get(url){
    const res=await fetch(url,{headers:{Accept:'application/json','User-Agent':'king-of-war-manager-reference'},signal:AbortSignal.timeout(30000)});
    if(!res.ok)throw Error('Upstream '+res.status+' for '+url);
    return res.json();
}
const {sha}=await get('https://api.github.com/repos/'+repo+'/commits/main');
if(!/^[a-f0-9]{40}$/.test(sha||''))throw Error('Invalid upstream commit');
const data=Object.fromEntries(await Promise.all(['buildings','traps','townhalls'].map(async name=>[name,await get('https://raw.githubusercontent.com/'+repo+'/'+sha+'/data/'+name+'.json')])));
const build=data.townhalls.game_build;
if(!build||Object.values(data).some(d=>d.game_build!==build))throw Error('Inconsistent game build');
const maxTH=data.townhalls.entries.length;
if(maxTH<existing.maxTH||maxTH>40)throw Error('Invalid Town Hall coverage');
const oldByName=new Map(Object.entries(existing.items).map(([id,item])=>[item.name,{id,item}]));
const items={};
for(const section of ['buildings','traps']){
    for(const entry of data[section].entries){
        if(['Town Hall','Crafting Station'].includes(entry.name))continue;
        const mapped=oldByName.get(entry.name);
        if(!mapped){
            if(entry.tables?.[0]?.records?.some(r=>r.town_hall<maxTH))
                throw Error('New scoreable village item requires a verified export ID: '+entry.name);
            continue;
        }
        const records=entry.tables?.[0]?.records,counts=entry.tables?.[1]?.records;
        if(!records?.length||!counts?.length)throw Error('Missing reference: '+entry.name);
        const capsByTH=Array.from({length:maxTH},(_,i)=>Math.max(0,...records.filter(r=>Number.isInteger(r.level)&&Number.isInteger(r.town_hall)&&r.town_hall<=i+1).map(r=>r.level)));
        const countByTH=Array.from({length:maxTH},(_,i)=>counts.find(r=>r.town_hall==='TH'+(i+1))?.available??0);
        if(!capsByTH.some(c=>c>0)||!countByTH.some(c=>c>0)||countByTH.some(c=>!Number.isInteger(c)||c<0))throw Error('Invalid reference: '+entry.name);
        items[mapped.id]={...mapped.item,caps:capsByTH,counts:countByTH};
    }
}
if(Object.keys(existing.items).some(id=>!items[id]))throw Error('Existing reference item missing');
const next={...existing,build,sourceCommit:sha,maxTH,items};
await writeFile(file,JSON.stringify(next)+'\n');
console.log('Village reference:',build);
