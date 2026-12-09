import reference from './village-reference.json' with {type:'json'};

export const villageCategories=['defenses','buildings','walls','traps'];
const items=reference.items;
const ids=Object.keys(items);
// The upstream count tables describe the placements before merging. Merged
// structures consume these original defenses; missing originals are not a rush.
// Amounts come from the in-game merge requirements, not from observed levels.
const merges={
    1000084:{1000009:2}, // Multi-Archer Tower
    1000085:{1000008:2}, // Ricochet Cannon
    1000079:{1000008:1,1000009:1}, // Multi-Gear Tower
    1000102:{1000011:2}, // Super Wizard Tower
    1000108:{1000009:1,1000067:1} // Firecracker Tower
};
const countAt=(id,th)=>items[id]?.counts[th-1]??0;

/** Scores completed levels relative to the previous TH, like offense.
 * Each required building/wall/trap has equal weight within its category.
 * Extra new structures/levels can't compensate for underleveled others. */
export function villageScore(data,th){
    if(!Number.isInteger(th)||th<2||th>reference.maxTH)return null;
    const target=th-1, levels=new Map();
    for(const key of ['buildings','traps']){
        if(!Array.isArray(data?.[key]))continue;
        for(const row of data[key]){
            if(!items[row.data]||!Number.isInteger(row.lvl)||!Number.isInteger(row.cnt)||row.cnt<1)continue;
            const key=String(row.data),arr=levels.get(key)||[];
            arr.push(row);
            levels.set(key,arr);
        }
    }
    const required=Object.fromEntries(ids.map(id=>[id,countAt(id,target)]));
    for(const [merged,consumes] of Object.entries(merges)){
        const actual=(levels.get(merged)||[]).reduce((sum,r)=>sum+r.cnt,0);
        const count=Math.max(required[merged]||0,Math.min(actual,countAt(merged,th)));
        for(const [base,n] of Object.entries(consumes))required[base]=Math.max(0,(required[base]||0)-count*n);
    }
    // TH17 consumes the Eagle Artillery in the Town Hall itself.
    if(th>=17)required[1000031]=0;
    const totals=Object.fromEntries(villageCategories.map(key=>[key,{earned:0,expected:0}]));
    for(const id of ids){
        const {category,caps}=items[id];
        const cap=caps[target-1];
        const count=required[id];
        if(!cap||!count)continue;
        const entry=totals[category];
        entry.expected+=count;
        // New TH can unlock additional instances: use the best required count,
        // capped individually, instead of penalizing a brand-new building.
        let remaining=count;
        for(const row of [...(levels.get(id)||[])].sort((a,b)=>b.lvl-a.lvl)){
            const used=Math.min(remaining,row.cnt);
            entry.earned+=used*Math.min(1,Math.max(0,row.lvl)/cap);
            remaining-=used;
            if(remaining<=0)break;
        }
    }
    const categories={};
    for(const [category,{earned,expected}] of Object.entries(totals)){
        const section=category==='traps'?'traps':'buildings';
        categories[category]={score:expected&&Array.isArray(data?.[section])?Math.round(100*earned/expected):null,expected};
    }
    const eligible=Object.values(categories).filter(c=>c.expected);
    const score=eligible.length&&eligible.every(c=>c.score!==null)?Math.round(eligible.reduce((s,c)=>s+c.score,0)/eligible.length):null;
    return {th,target,score,categories,build:reference.build,status:score===null?'unknown':score>=95?'healthy':score>=80?'light':score>=60?'rushed':'severe'};
}

// Synthetic preview data only. It follows the very same reference so that
// the demo displays realistic categories instead of a handful of sample rows.
export function demoVillageData(tag,th){
    const target=Math.min(reference.maxTH,Math.max(1,(th||15)-1));
    const required=Object.fromEntries(ids.map(id=>[id,countAt(id,target)]));
    for(const [merged,consumes] of Object.entries(merges)){
        for(const [base,n] of Object.entries(consumes))required[base]=Math.max(0,(required[base]||0)-required[merged]*n);
    }
    if(th>=17)required[1000031]=0;
    const data={tag,buildings:[{data:1000001,lvl:th||15}],traps:[]};
    for(const id of ids){
        const {category,caps}=items[id],count=required[id],cap=caps[target-1];
        if(!count||!cap)continue;
        const level=Math.max(1,Math.floor(cap*(0.78+(Number(id)%5)*0.05)));
        data[category==='traps'?'traps':'buildings'].push({data:Number(id),lvl:level,cnt:count});
    }
    return data;
}
