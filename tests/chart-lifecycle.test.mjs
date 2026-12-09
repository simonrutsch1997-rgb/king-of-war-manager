import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {chart,clearChart,destroyCharts} from '../public/js/charts.js';

function setup() {
    destroyCharts();
    let next=0, attempted=[], destroyed=[], observers=[], nodes=[], scripts=[], frames=new Map(), instances=new Map();
    const make=()=>({
        children:[], setAttribute(){}, addEventListener(type, cb){this[type]=cb;},
        append(...items){this.children.push(...items); for(const item of items)item.parent=this;},
        remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);this.removed=true;}
    });
    globalThis.requestAnimationFrame=fn=>{frames.set(++next,fn);return next;};
    globalThis.cancelAnimationFrame=id=>frames.delete(id);
    globalThis.ResizeObserver=class {constructor(fn){this.fn=fn;observers.push(this);} observe(el){this.el=el;} disconnect(){this.disconnected=true;}};
    globalThis.document={documentElement:{},createElement:()=>{const el=make();nodes.push(el);return el;},head:{appendChild(s){scripts.push(s);}}};
    globalThis.getComputedStyle=()=>({getPropertyValue:()=> '#112233'});
    class FakeChart {
        static defaults={font:{},plugins:{legend:{},tooltip:{}}};
        static getChart(c){return instances.get(c);}
        constructor(c,cfg){attempted.push(cfg);if(cfg.fail)throw new Error('test failure');this.c=c;instances.set(c,this);}
        resize(){}
        destroy(){instances.delete(this.c);destroyed.push(this.c);}
    }
    globalThis.window={Chart:FakeChart};
    const canvas=()=>({isConnected:true,parentElement:Object.assign(make(),{clientWidth:300,clientHeight:180})});
    const flush=()=>{const queue=[...frames.values()];frames.clear();queue.forEach(fn=>fn());};
    return {canvas,flush,frames,attempted,destroyed,instances,observers,scripts,FakeChart};
}
test('local pinned Chart.js matches the verified existing SRI and license',()=>{
    const file=readFileSync(new URL('../public/vendor/chart-4.4.1.umd.min.js',import.meta.url));
    const sri='sha384-'+createHash('sha384').update(file).digest('base64');
    const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
    assert.ok(html.includes('vendor/chart-4.4.1.umd.min.js'));
    assert.ok(html.includes(sri));
    assert.ok(!html.includes('cdnjs.cloudflare.com/ajax/libs/Chart.js'));
    assert.match(readFileSync(new URL('../public/vendor/chart-4.4.1.LICENSE.md',import.meta.url),'utf8'),/MIT License/);
});
test('rapid updates render only the latest data once per frame',()=>{
    const s=setup(), c=s.canvas();
    chart(c,{data:1});chart(c,{data:2});chart(c,{data:3});
    assert.equal(s.frames.size,1);s.flush();assert.deepEqual(s.attempted,[{data:3}]);
    chart(c,{data:4});s.flush();assert.equal(s.destroyed.length,1);assert.equal(s.instances.size,1);
    destroyCharts();assert.equal(s.instances.size,0);
});
test('route navigation and no-data filters invalidate pending draws',()=>{
    const s=setup(), old=s.canvas(), next=s.canvas();
    chart(old,{data:'old'});destroyCharts();chart(next,{data:'new'});s.flush();
    assert.deepEqual(s.attempted,[{data:'new'}]);clearChart(next);assert.equal(s.instances.size,0);
    chart(next,{data:'filter'});clearChart(next);s.flush();assert.equal(s.attempted.length,1);
});
test('hidden charts wait for visible dimensions and disconnected ones are removed',()=>{
    const s=setup(), c=s.canvas();c.parentElement.clientWidth=0;
    chart(c,{data:1});s.flush();assert.equal(s.attempted.length,0);
    c.parentElement.clientWidth=300;s.observers[0].fn();s.flush();assert.equal(s.attempted.length,1);
    chart(c,{data:2});c.isConnected=false;s.flush();assert.equal(s.attempted.length,1);assert.equal(s.instances.size,0);
});
test('chart errors preserve the canvas and allow retry without breaking other charts',()=>{
    const s=setup(), c=s.canvas(), other=s.canvas();
    const err=console.error;console.error=()=>{};
    try{chart(c,{fail:true});chart(other,{data:1});s.flush();assert.equal(s.instances.size,1);assert.equal(c.parentElement.children.length,1);
        chart(c,{data:2});s.flush();assert.equal(c.parentElement.children.length,0);assert.equal(s.instances.size,2);
    }finally{console.error=err;destroyCharts();}
});
test('late library callbacks cannot draw obsolete route or filter',async()=>{
    const s=setup(), old=s.canvas(), next=s.canvas();
    window.Chart=undefined;chart(old,{data:'old'});s.flush();
    assert.equal(s.scripts.length,1);destroyCharts();chart(next,{data:1});s.flush();chart(next,{data:2});s.flush();window.Chart=s.FakeChart;s.scripts[0].onload();
    await new Promise(resolve=>setImmediate(resolve));s.flush();assert.deepEqual(s.attempted,[{data:2}]);destroyCharts();
});
