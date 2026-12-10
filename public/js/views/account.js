import { t as tr } from '../i18n.js';
import { icons, esc } from '../util.js';
import { store, apiPost, isPrimaryAdmin } from '../store.js';
import {renderClashSpotImport} from './clashspotImport.js';

export async function signOut(all=false) {
    const res=await apiPost(all?'api/auth/logout-all':'api/auth/logout');
    if(!res.ok){alert(tr(res.data.error||'Could not sign out.'));return;}
    location.replace(location.pathname+location.search+'#/account');
    location.reload();
}

export function render(root) {
    if(store.session){
        const isGuest=store.session.tag==='shared-guest';
        root.innerHTML=`<h1 class="page-title">${tr("Your account")}</h1>
            <section class="card shared-login-card"><h2 class="card-title">${tr(store.session.shared ? "Administrator access" : isGuest ? "Guest access" : "Member access")}</h2>
            <p class="note">${tr(store.session.shared ? "You are signed in with full management access." : "You have read-only access to the shared dashboard.")}</p>
            ${store.session.tag!=='shared-admin'&&!isGuest?`<p class="note">${esc(store.session.name)} · ${esc(store.session.tag)} · ${tr("Session expires {0}",new Date(store.session.expiresAt).toLocaleString())}</p><p><a class="btn" href="#/members/${encodeURIComponent(store.session.tag.slice(1))}">${tr("My player profile")}</a></p>`:''}
            <div class="row"><button id="sharedLogout" type="button" class="btn">${tr("Sign out")}</button>
            ${store.session.tag==='shared-admin' ? `<button id="sharedLogoutAll" type="button" class="btn">${tr("Sign out everyone")}</button>` : ""}</div></section>${isPrimaryAdmin()?'<section class="card" id="clashspotImport"></section>':''}`;
        if(isPrimaryAdmin())renderClashSpotImport(root.querySelector('#clashspotImport'));
        root.querySelector('#sharedLogout').addEventListener('click',()=>signOut());
        root.querySelector('#sharedLogoutAll')?.addEventListener('click',()=>{if(confirm(tr("End all sessions?")))signOut(true);});
        return;
    }
    const configured=store.auth.signIn;
    root.innerHTML=`<section class="card shared-login-card">
        <h1 class="page-title">${tr("King of War Manager")}</h1>
        <p class="note">${tr("Member sign-in requires a fresh village export and your personal player API token. Access lasts seven days.")}</p>
        <form id="memberLogin" class="stack">
            <label class="field"><span>${tr("Village JSON")}</span><textarea id="villageJson" class="input village-json-input" placeholder="${tr('Paste your village export here')}" maxlength="240000" required ${configured?'':'disabled'}></textarea></label>
            <p class="note">${tr("In-game: Settings → More Settings → Data Export → Copy. Your player tag is read from the export.")}</p>
            <label class="field"><span>${tr("Player API token")}</span><input id="playerToken" class="input" type="password" maxlength="128" autocomplete="off" required ${configured?'':'disabled'}></label>
            <p class="note">${tr("Find the token in More Settings. We verify it once and never store it. Your village levels are saved for progress tracking and visible to signed-in users.")}</p>
            ${store.auth.demoTag?`<button id="demoVillage" type="button" class="btn">${tr('Fill demo village')}</button>`:''}
            <button type="submit" class="btn btn-primary" ${configured?'':'disabled'}>${icons.logIn}${tr("Sign in as member")}</button>
            <p class="note" role="status" id="memberLoginMessage">${configured?'':tr("Sign-in is not configured.")}</p>
        </form>
        <details class="admin-login"><summary>${tr("Administrator access")}</summary>
        <form id="sharedLogin" class="stack">
            <p class="note">${tr("Use the administrator or guest password. Guest access is read-only.")}</p>
            <label class="field"><span>${tr("Password")}</span><input id="sharedPassword" class="input" type="password" maxlength="512" autocomplete="current-password" required ${configured?'':'disabled'}></label>
            <button type="submit" class="btn btn-primary" ${configured?'':'disabled'}>${icons.logIn}${tr("Sign in")}</button>
            <p class="note" role="status" id="loginMessage">${configured?'':tr("Sign-in is not configured.")}</p>
        </form></details><p class="note"><a href="/privacy">${tr('Privacy Policy')}</a></p></section>`;
    const memberForm=root.querySelector('#memberLogin');
    if(memberForm){
        const village=root.querySelector('#villageJson'),token=root.querySelector('#playerToken'),message=root.querySelector('#memberLoginMessage'),button=memberForm.querySelector('button[type="submit"]');
        root.querySelector('#demoVillage')?.addEventListener('click',()=>{
            village.value=JSON.stringify({...store.auth.demoVillage,tag:store.auth.demoTag,timestamp:Math.floor(Date.now()/1000)});
            token.value='KOW-Preview-Member';
        });
        memberForm.addEventListener('submit',async e=>{
            e.preventDefault();if(button.disabled)return;
            let data;
            try{data=JSON.parse(village.value);}catch{message.textContent=tr('Paste a valid village export.');return;}
            button.disabled=true;message.textContent=tr('Signing in…');
            const playerToken=token.value;token.value='';
            const res=await apiPost('api/auth/member-login',{village:data,playerToken});
            if(res.ok){village.value='';location.hash='#/';location.reload();}
            else{message.textContent=tr(res.data.error||'Could not sign in.');button.disabled=!configured;token.focus();}
        });
    }
    const form=root.querySelector('#sharedLogin'),input=root.querySelector('#sharedPassword'),message=root.querySelector('#loginMessage'),button=form.querySelector('button');
    form.addEventListener('submit',async e=>{
        e.preventDefault();if(button.disabled)return;
        button.disabled=true;message.textContent=tr("Signing in…");
        const password=input.value;input.value='';
        const res=await apiPost('api/auth/login',{password});
        if(res.ok){
            if(location.hash.startsWith('#/account'))location.hash='#/';
            location.reload();
        }else{
            message.textContent=tr(res.data.error||'Could not sign in.');
            button.disabled=!configured;input.focus();
        }
    });
}
