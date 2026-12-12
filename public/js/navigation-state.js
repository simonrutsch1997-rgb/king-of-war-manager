/** In-memory state for individual browser-history entries. No private filters,
 * editor inputs or drafts are serialized into URLs, storage or history.state. */
export function createNavigationState(){
    let entries=new Map(),current=null,sequence=0,identity=null;
    const key='kowNavigation',epoch=globalThis.crypto?.randomUUID?.()||Math.random().toString(36).slice(2);
    function enter(hash,historyState,session){
        const scope=session?JSON.stringify([session.tag,!!session.shared]):'signed-out';
        if(scope!==identity){entries=new Map();current=null;identity=scope;}
        const route=hash||'#/';
        const marker=historyState?.[key];
        const previous=current;
        let entry=marker?.epoch===epoch&&marker.hash===route?entries.get(marker.id):null;
        if(entry?.hash!==route)entry=null;
        const returning=!!entry&&entry!==previous;
        if(!entry){
            entry={id:++sequence,hash:route,from:previous?.id??null,scroll:0,views:new Map()};
            entries.set(entry.id,entry);
            if(entries.size>80)entries.delete(entries.keys().next().value);
        }
        current=entry;
        return {entry,returning,historyState:{...historyState,[key]:{id:entry.id,hash:route,epoch}}};
    }
    return {enter,replaceRoute(hash,historyState){
        if(!current)return historyState;
        current.hash=hash;
        return {...historyState,[key]:{id:current.id,hash,epoch}};
    },get current(){return current;},origin(){return entries.get(current?.from)||null;},
        rememberScroll(y){if(current&&Number.isFinite(y))current.scroll=Math.max(0,y);},
        view(key,defaults){if(!current)return defaults();if(!current.views.has(key))current.views.set(key,defaults());return current.views.get(key);}};
}
export const navigation=createNavigationState();
export const viewState=(key,defaults)=>navigation.view(key,defaults);
export function backLabel(fallback,back){return navigation.origin()?back:fallback;}
export function backHref(fallback){
    return navigation.origin()?.hash||fallback;
}

/** Restore only after the route's async content has had a chance to mount.
 * An intentional user scroll cancels the pending restoration. */
export function restoreRouteScroll(win,root,y){
    if(!y){win.scrollTo(0,0);return ()=>{};}
    let alive=true,observer,timer,frame;
    const events=['wheel','touchstart','pointerdown','keydown'];
    const stop=()=>{
        if(!alive)return;alive=false;
        observer?.disconnect();win.clearTimeout(timer);win.cancelAnimationFrame(frame);
        for(const type of events)win.removeEventListener(type,stop);
    };
    const apply=()=>{
        if(!alive)return;
        win.scrollTo(0,y);
        if(Math.abs(win.scrollY-y)<=2)stop();
    };
    for(const type of events)win.addEventListener(type,stop,{passive:true});
    if(win.MutationObserver){observer=new win.MutationObserver(()=>{win.cancelAnimationFrame(frame);frame=win.requestAnimationFrame(apply);});observer.observe(root,{childList:true,subtree:true});}
    timer=win.setTimeout(stop,5000);
    frame=win.requestAnimationFrame(apply);
    return stop;
}
