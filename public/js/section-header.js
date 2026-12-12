/** Shared page chrome for specialist areas. Existing controls and route links
 * retain their DOM identity, values, listeners, access checks and export hooks.
 * A view may call this again after replacing its asynchronous markup. */
export function frameSectionHeader(root){
    if(!root||root.querySelector(':scope > .section-page-header'))return;
    let head=root.querySelector(':scope > .page-head');
    if(!head){
        const title=root.querySelector(':scope > h1.page-title');
        if(!title)return;
        head=root.ownerDocument.createElement('div');
        head.className='page-head';title.before(head);head.append(title);
    }
    const next=head.nextElementSibling;
    const menus=[];
    if(next?.matches('[data-ui-subnav]')){
        for(let n=next;n?.matches('[data-ui-subnav]');n=n.nextElementSibling)menus.push(n);
    }else if(next?.classList.contains('stack')){
        for(let n=next.firstElementChild;n?.matches('[data-ui-subnav]');n=n.nextElementSibling)menus.push(n);
    }
    const back=head.previousElementSibling?.matches('.back-link')?head.previousElementSibling:null;
    const title=head.querySelector('h1');
    const wrapper=root.ownerDocument.createElement('header');
    wrapper.className='card section-page-header';
    const scope=head.classList.contains('player-profile-head')?'profile':root.dataset.headerScope||'';
    wrapper.dataset.headerScope=scope;
    head.before(wrapper);
    // Keep the back link within the reserved identity slot rather than
    // adding a variable-height row above the main navigation.
    const heading=head.querySelector('h1');
    let copy=heading?.closest('.player-profile-copy')||heading?.parentElement;
    if(copy===head&&heading){
        copy=root.ownerDocument.createElement('div');
        heading.before(copy);copy.append(heading);
    }
    if(back&&copy)copy.prepend(back);
    wrapper.append(head,...menus);
    head.classList.add('section-page-head');
    // Top-level period/season filters and exports always stay in the same
    // action slot. Keep their wrapping node intact for the export contract.
    for(const el of head.children){
        if(el.matches('.controls,.row.no-print')&&!el.contains(title))el.classList.add('section-header-actions');
    }
    for(const menu of menus)menu.classList.add('section-page-nav');
    // Two-tier sections reserve the same secondary row across their pages.
    // No disabled buttons or placeholder labels are exposed to users.
    const primaryCount=menus[0]?.children.length||0;
    const secondaryCount=scope==='wars'?(primaryCount===4?5:3):scope==='members'&&primaryCount>2?3:0;
    if(secondaryCount){
        wrapper.style.setProperty('--secondary-mobile-rows',String(Math.ceil(secondaryCount/2)));
        if(menus.length===1){
            const reserved=root.ownerDocument.createElement('div');
            reserved.className='section-nav-reserve';
            reserved.setAttribute('aria-hidden','true');
            wrapper.append(reserved);
        }
    }
    root.dataset.framedPage='';
}
