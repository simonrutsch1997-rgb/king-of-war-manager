import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preservePlannerViewport} from '../public/js/views/cwlPlanner.js';

function setup(){
    let nodes=[], scrolls=[], focused=[];
    globalThis.document={activeElement:null};
    globalThis.window={scrollX:0,scrollY:900,innerHeight:650,scrollTo(opts){scrolls.push(opts);this.scrollX=opts.left;this.scrollY=opts.top;}};
    const content={querySelectorAll(){return nodes;}};
    const node=(dataset,absoluteTop,id='')=>({tagName:'INPUT',dataset,id,disabled:false,
        getBoundingClientRect(){const top=absoluteTop-window.scrollY;return {top,bottom:top+20};},
        matches(){return true;},focus(opts){focused.push(opts);document.activeElement=this;}
    });
    return {content,node,setNodes(n){nodes=n;},scrolls,focused};
}
test('redraw keeps clicked roster checkbox at the same viewport offset and restores focus',()=>{
    const s=setup();
    const before=s.node({player:'#P1'},1150);
    s.setNodes([before]); document.activeElement=before;
    const after=s.node({player:'#P1'},650);
    preservePlannerViewport(s.content,()=>{s.setNodes([after]); document.activeElement=null; window.scrollY=0;});
    assert.equal(window.scrollY,400);
    assert.equal(after.getBoundingClientRect().top,250);
    assert.deepEqual(s.focused,[{preventScroll:true}]);
    assert.equal(document.activeElement,after);
});
test('async simulation expanding above roster preserves current visible player, not off-screen focus',()=>{
    const s=setup();
    const outside=s.node({player:'#P1'},600), before=s.node({player:'#P2'},1050);
    s.setNodes([outside,before]); document.activeElement=outside;
    const after=s.node({player:'#P2'},1500);
    preservePlannerViewport(s.content,()=>s.setNodes([outside,after]));
    assert.equal(window.scrollY,1350);
    assert.equal(after.getBoundingClientRect().top,150);
    assert.deepEqual(s.focused,[]);
});
test('availability focus is matched by player and round, and missing anchors fall back to scroll coordinates',()=>{
    const s=setup(),before=s.node({availability:'#P1',round:'1'},1200);
    s.setNodes([before]); document.activeElement=before;
    const differentRound=s.node({availability:'#P1',round:'2'},1400);
    preservePlannerViewport(s.content,()=>{s.setNodes([differentRound]); document.activeElement=null; window.scrollY=0;});
    assert.equal(window.scrollY,900);
    assert.deepEqual(s.focused,[]);
});
