/** Generate the compact TH-specific level reference from public, CC BY 4.0 data.
 * Fetch the six datasets and Town Hall list at ONE upstream commit. Don't publish
 * if the schema/version is inconsistent or previous category coverage collapses.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const repo = 'GoblinsFarm/clash-of-clans-data';
const categories = ['troops','spells','heroes','pets','equipment'];
const filenames = [...categories,'buildings','townhalls'];

export function makeReference(data, previous) {
    const build = data.townhalls?.game_build;
    if (typeof build !== 'string' || !/^\d+(?:\.\d+)+$/.test(build)) throw Error('Missing game build');
    for (const name of filenames) {
        if (data[name]?.game_build !== build || !Array.isArray(data[name]?.entries) || !data[name].entries.length) throw Error('Missing/inconsistent '+name);
    }
    const thLevels = data.townhalls.entries.map(e => Number(/^Town Hall (\d+)$/.exec(e.name)?.[1])).sort((a,b)=>a-b);
    const maxTH = thLevels.length;
    if (maxTH < 15 || maxTH > 40 || thLevels.some((n,i)=>n!==i+1)) throw Error('Invalid Town Hall coverage');
    const smith = data.buildings.entries.find(e=>e.name==='Blacksmith')?.tables?.[0]?.records;
    if(!Array.isArray(smith) || !smith.length) throw Error('Missing Blacksmith requirements');
    const smithTH = new Map(smith.map(r=>[r.level,r.town_hall]));
    const out = { build, source:'https://github.com/'+repo, categories:{} };
    for(const category of categories) {
        const items={};
        for(const e of data[category].entries) {
            if(typeof e.name!=='string' || !Array.isArray(e.tables?.[0]?.records)) throw Error('Invalid '+category+' item');
            const records=e.tables[0].records.map(r=>({level:r.level,th:category==='equipment'?smithTH.get(r.blacksmith):r.town_hall}))
                .filter(r=>Number.isInteger(r.level)&&r.level>0&&Number.isInteger(r.th)&&r.th>0&&r.th<=maxTH);
            // Super troops and other non-TH-gated/special items have no TH record.
            if(!records.length)continue;
            const caps=Array.from({length:maxTH},(_,i)=>Math.max(0,...records.filter(r=>r.th<=i+1).map(r=>r.level)));
            items[e.name]={caps,...(category==='equipment'?{hero:e.facts?.Hero}:{}),...(e.facts?.['Trained in']==='Workshop'?{siege:true}:{})};
        }
        const old=previous?.categories?.[category]||{};
        const oldNames=Object.keys(old);
        if(!Object.keys(items).length || oldNames.filter(n=>Object.hasOwn(items,n)).length<oldNames.length*.9) throw Error('Reference coverage decreased: '+category);
        out.categories[category]=items;
    }
    return out;
}

async function getJSON(url){
    const res=await fetch(url,{headers:{Accept:'application/json','User-Agent':'king-of-war-manager-reference'},signal:AbortSignal.timeout(30000)});
    if(!res.ok)throw Error('Upstream '+res.status+' for '+url);
    return res.json();
}

async function main(){
    const target=new URL('../worker/offense-reference.json',import.meta.url);
    const previous=JSON.parse(await readFile(target,'utf8'));
    const {sha}=await getJSON('https://api.github.com/repos/'+repo+'/commits/main');
    if(!/^[a-f0-9]{40}$/.test(sha||'')) throw Error('Invalid upstream commit');
    const data=Object.fromEntries(await Promise.all(filenames.map(async f=>[f,await getJSON('https://raw.githubusercontent.com/'+repo+'/'+sha+'/data/'+f+'.json')])));
    const next=makeReference(data,previous);
    // Keep an identical reference byte-for-byte unchanged.
    if(JSON.stringify(previous)===JSON.stringify(next)){
        console.log('Reference unchanged:',next.build);return;
    }
    await writeFile(target,JSON.stringify(next)+'\n');
    console.log('Reference updated:',previous.build,'->',next.build,'from',sha);
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) await main();
