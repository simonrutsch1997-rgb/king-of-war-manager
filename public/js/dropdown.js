/** Shared open list for native form selects and multi-selection. Native selects
 * remain the source of truth for forms, values, disabled state and change events.
 * The rendered list is independent of OS-native option painting. */
import {esc} from './util.js';
import {t as tr} from './i18n.js';
import {choiceRowContent} from './select-options.js';

let sequence=0, current=null;
const optionProviders=new WeakMap();
export function setDropdownOptionsProvider(select,provider){optionProviders.set(select,provider);}

export const dropdownRowsHtml=(options,selected,id,active)=>options.length
    ?options.map((o,i)=>`<div id="${id}-opt-${i}" class="choice-row${i===active?' active':''}" role="option" data-choice-index="${i}" data-value="${esc(o.value)}" aria-selected="${selected.includes(String(o.value))}"${o.disabled?' aria-disabled="true"':''}>${choiceRowContent(o)}<span class="choice-selection" aria-hidden="true">✓</span></div>`).join('')
    :`<div class="choice-empty">${esc(tr('No matches'))}</div>`;

export function closeDropdown(){current?.close();}
export function toggleDropdown(trigger,options,{selected=[],multi=false,label='',onChoose}={}){
    if(current?.trigger===trigger){current.close();return null;}
    closeDropdown();
    const id='choice-popup-'+(++sequence),popup=document.createElement('div');
    popup.id=id;popup.className='choice-popup';
    popup.setAttribute('role','listbox');
    if(label)popup.setAttribute('aria-label',label);
    if(multi)popup.setAttribute('aria-multiselectable','true');
    if(typeof popup.showPopover==='function')popup.setAttribute('popover','manual');
    document.body.append(popup);
    if(popup.hasAttribute('popover')){try{popup.showPopover();}catch{popup.removeAttribute('popover');}}
    let values=selected.map(String),active=options.findIndex(o=>!o.disabled&&values.includes(String(o.value)));
    if(active<0)active=options.findIndex(o=>!o.disabled);
    let search='',lastType=0;
    const position=()=>{
        if(!trigger.isConnected||!trigger.getClientRects().length){close();return;}
        const r=trigger.getBoundingClientRect(),vw=document.documentElement.clientWidth,vh=window.innerHeight;
        if(r.bottom<0||r.top>vh){close();return;}
        const width=Math.min(Math.max(r.width,240),vw-16);
        const below=vh-r.bottom-8,above=r.top-8,flip=below<220&&above>below;
        popup.style.width=width+'px';
        popup.style.left=Math.max(8,Math.min(r.left,vw-width-8))+'px';
        const max=Math.max(36,Math.min(320,flip?above:below));
        popup.style.maxHeight=max+'px';
        popup.style.top=Math.max(8,Math.min(flip?r.top-4-popup.offsetHeight:r.bottom+4,vh-popup.offsetHeight-8))+'px';
    };
    const draw=()=>{
        popup.innerHTML=dropdownRowsHtml(options,values,id,active);
        trigger.setAttribute('aria-activedescendant',active>=0?id+'-opt-'+active:'');
        position();
        const item=popup.children[active];
        if(item){const r=item.getBoundingClientRect(),p=popup.getBoundingClientRect();
            if(r.bottom>p.bottom)popup.scrollTop+=r.bottom-p.bottom;
            else if(r.top<p.top)popup.scrollTop-=p.top-r.top;}
    };
    const choose=i=>{
        const option=options[i];if(!option||option.disabled)return;
        const value=String(option.value);
        if(!multi){close();onChoose(value);return;}
        values=values.includes(value)?values.filter(v=>v!==value):[...values,value];
        active=i;draw();onChoose(value);
    };
    const outside=e=>{if(!popup.contains(e.target)&&e.target!==trigger&&!trigger.contains(e.target))close();};
    const focus=e=>{if(e.target!==trigger&&!popup.contains(e.target))close();};
    const scroll=e=>{if(!popup.contains(e.target))position();};
    function close(){
        if(current?.popup!==popup)return;
        current=null;
        trigger.setAttribute('aria-expanded','false');
        trigger.removeAttribute('aria-controls');trigger.removeAttribute('aria-activedescendant');
        document.removeEventListener('pointerdown',outside,true);
        document.removeEventListener('focusin',focus,true);
        document.removeEventListener('scroll',scroll,true);
        window.removeEventListener('resize',position);
        if(popup.hasAttribute('popover'))try{popup.hidePopover();}catch{}
        popup.remove();
    }
    function key(e){
        if(e.key==='Tab'){close();return false;}
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return true;}
        if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(active);return true;}
        if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
            e.preventDefault();
            const step=e.key==='ArrowUp'||e.key==='End'?-1:1;
            let i=e.key==='Home'?0:e.key==='End'?options.length-1:active+step;
            while(i>=0&&i<options.length&&options[i].disabled)i+=step;
            if(i>=0&&i<options.length){active=i;draw();}
            return true;
        }
        if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
            e.preventDefault();
            if(Date.now()-lastType>650)search='';
            search+=e.key.toLocaleLowerCase();lastType=Date.now();
            const start=(active+1)%Math.max(1,options.length);
            const hit=Array.from({length:options.length},(_,i)=>(start+i)%options.length).find(i=>!options[i].disabled&&String(options[i].label).toLocaleLowerCase().startsWith(search));
            if(hit!==undefined){active=hit;draw();}return true;
        }
        return false;
    }
    current={trigger,popup,close,key,update(next){values=next.map(String);draw();}};
    trigger.setAttribute('aria-expanded','true');trigger.setAttribute('aria-controls',id);
    popup.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')e.preventDefault();});
    popup.addEventListener('click',e=>{const row=e.target.closest('[data-choice-index]');if(row)choose(Number(row.dataset.choiceIndex));});
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',focus,true);
    document.addEventListener('scroll',scroll,true);
    window.addEventListener('resize',position);
    draw();return current;
}
export function dropdownKey(trigger,e){return current?.trigger===trigger?current.key(e):false;}

/** Enhance every single native select, including asynchronously rendered controls.
 * No wrapper or shadow form field: existing selectors, programmatic updates and
 * submission semantics stay intact. */
export function installDropdowns(root=document){
    const target=e=>e.target.closest?.('select.select:not([multiple])');
    const enabled=el=>el&&!el.matches(':disabled');
    function open(el){
        const options=optionProviders.get(el)?.()??[...el.options].map(o=>({
            value:o.value,label:o.dataset.choiceLabel??o.textContent,
            status:o.dataset.choiceStatus,tone:o.dataset.choiceTone,disabled:o.disabled||o.parentElement?.disabled
        }));
        const label=el.getAttribute('aria-label')||[...el.labels||[]].map(l=>l.querySelector('span')?.textContent||l.textContent).join(' ').trim();
        el.focus({preventScroll:true});
        toggleDropdown(el,options,{label,selected:[el.value],onChoose:v=>{
            if(el.value===v)return;
            el.value=v;
            el.dispatchEvent(new Event('input',{bubbles:true}));
            el.dispatchEvent(new Event('change',{bubbles:true}));
        }});
    }
    root.addEventListener('pointerdown',e=>{
        const el=target(e);if(!enabled(el)||e.button!==0)return;
        e.preventDefault();open(el);
    },true);
    root.addEventListener('mousedown',e=>{if(enabled(target(e)))e.preventDefault();},true);
    root.addEventListener('click',e=>{
        const el=target(e);if(!enabled(el))return;
        e.preventDefault();if(e.detail===0&&current?.trigger!==el)open(el);
    },true);
    root.addEventListener('keydown',e=>{
        const el=target(e);if(!enabled(el))return;
        if(dropdownKey(el,e))return;
        if(e.key==='Tab'||e.key==='Escape')return;
        if(['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(e.key)||e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
            e.preventDefault();open(el);
            if(e.key.length===1&&e.key!==' ')dropdownKey(el,e);
        }
    },true);
    // A route redraw can remove the active select without firing focusout.
    const main=root.getElementById?.('main');
    if(main)new MutationObserver(()=>{if(current&&(!current.trigger.isConnected||!current.trigger.getClientRects().length||current.trigger.matches(':disabled')))closeDropdown();}).observe(main,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','disabled']});
}
