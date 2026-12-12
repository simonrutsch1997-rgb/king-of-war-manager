import {uiText} from '../i18n.js';
import { t as tr } from '../i18n.js';
import { icons, esc } from '../util.js';
import { locale } from '../i18n.js';
import { store, apiPost, isPrimaryAdmin } from '../store.js';
import {mountClanBenchmarkImport} from './clanBenchmarkImport.js';
import {mountVillageImport} from './villageHistory.js';
import {renderClashSpotImport} from './clashspotImport.js';

export async function signOut(all=false) {
    const res=await apiPost(all?'api/auth/logout-all':'api/auth/logout');
    if(!res.ok){alert(tr(res.data.error||'Could not sign out.'));return;}
    location.replace(location.pathname+location.search+'#/account');
    location.reload();
}

export function accountOverviewHtml(session){
    const primary=isPrimaryAdmin(session),guest=session.tag==='shared-guest',player=typeof session.tag==='string'&&session.tag.startsWith('#');
    const role=tr(primary?'Primary administrator':session.shared?'Administrator':guest?'Guest access':'Member access');
    const name=player?(session.name||session.tag):role;
    const expiry=Number.isFinite(Date.parse(session.expiresAt))?new Date(session.expiresAt).toLocaleString(locale,{dateStyle:'medium',timeStyle:'short'}):null;
    const description=tr(primary?'Manage the dashboard, reference data and all sessions.':session.shared?'Manage clan settings and shared dashboard data.':guest?'You have read-only access to the shared dashboard.':'Your personal access to the clan dashboard.');
    return `<div class="account-page">
        <header class="page-head"><div><h1 class="page-title">${tr('Your account')}</h1><p class="page-sub">${tr('Access, data and session settings')}</p></div></header>
        <div class="account-layout${primary?' has-data':''}">
            <section class="card account-panel account-identity" aria-labelledby="accountIdentityTitle">
                <div class="account-section-head"><span class="account-section-icon">${icons.user}</span><div><h2 class="card-title" id="accountIdentityTitle">${tr('Account information')}</h2><p class="card-sub">${tr('Current access')}</p></div></div>
                <div class="account-identity-name"><strong>${esc(name)}</strong>${player?`<span class="note">${esc(session.tag)}</span>`:''}</div>
                <dl class="account-facts"><div><dt>${tr('Access role')}</dt><dd>${esc(role)}</dd></div>${expiry?`<div><dt>${tr('Session expires')}</dt><dd>${esc(expiry)}</dd></div>`:''}</dl>
                <p class="note">${esc(description)}</p>
                ${player?`<a class="btn account-profile-link" href="#/members/${encodeURIComponent(session.tag.slice(1))}">${icons.user}${tr('My player profile')}</a>`:''}
            </section>
            ${primary||player?("<section class=\"card account-panel\"><h2 class=\"card-title\">"+uiText("Dorf-Fortschritt")+"</h2><div id=\"accountVillageImport\"></div></section>"):''}
            ${primary?'<section class="card account-panel account-data" id="clashspotImport" aria-labelledby="clashspotTitle"></section>':''}
            ${primary?'<section class="card account-panel account-benchmark" id="clanBenchmarkImport"></section>':''}
            <section class="card account-panel account-security" aria-labelledby="accountSecurityTitle">
                <div class="account-section-head"><span class="account-section-icon">${icons.shield}</span><div><h2 class="card-title" id="accountSecurityTitle">${tr('Session management')}</h2><p class="card-sub">${tr('Manage sign-ins')}</p></div></div>
                <div class="account-action"><div><strong>${tr('Current session')}</strong><p class="note">${tr('Sign out of this browser only.')}</p></div><button id="sharedLogout" type="button" class="btn">${tr('Sign out')}</button></div>
                ${primary?`<div class="account-action account-danger"><div><strong>${tr('All sessions')}</strong><p class="note">${tr('End all dashboard sessions. Everyone must sign in again.')}</p></div><button id="sharedLogoutAll" type="button" class="btn btn-danger">${tr('Sign out everyone')}</button></div>`:''}
            </section>
        </div>
        ${session.shared?'<section class="card account-panel" id="loginHistory"></section>':''}
    </div>`;
}

export function loginHistoryHtml(events){
    const labels={'admin-password':'Admin password','guest-password':'Guest password','player-admin-token':'Player API token (administrator)','member-token':'Player API token (member)'};
    return events.length?events.map(e=>`<div class="account-action"><div><strong>${esc(e.name)}${e.tag.startsWith('#')?' · '+esc(e.tag):''}</strong><p class="note">${esc(tr(labels[e.access]||'Unknown'))}</p></div><time class="note" datetime="${new Date(e.at).toISOString()}">${esc(new Date(e.at).toLocaleString(locale,{dateStyle:'short',timeStyle:'short'}))}</time></div>`).join(''):`<p class="note">${tr('No sign-ins recorded yet.')}</p>`;
}
async function mountLoginHistory(root){
    root.innerHTML=`<h2 class="card-title">${tr('Login history')}</h2><p class="card-sub">${tr('Last 200 successful sign-ins within 90 days. Shared passwords cannot identify individual people.')}</p><div data-events role="status">${tr('Loading…')}</div>`;
    try{const res=await fetch('api/auth/login-history',{cache:'no-store'});if(!res.ok)throw Error();root.querySelector('[data-events]').innerHTML=loginHistoryHtml((await res.json()).events);}
    catch{root.querySelector('[data-events]').textContent=tr('Data unavailable');}
}
export function render(root) {
    if(store.session){
        root.innerHTML=accountOverviewHtml(store.session);
        const importBox=(isPrimaryAdmin()||store.session?.tag?.startsWith('#'))?root.querySelector('#accountVillageImport'):null;if(importBox)mountVillageImport(importBox,{tag:isPrimaryAdmin()?null:store.session.tag,alive:()=>root.isConnected});
        if(store.session.shared)mountLoginHistory(root.querySelector('#loginHistory'));
        if(isPrimaryAdmin()){renderClashSpotImport(root.querySelector('#clashspotImport'));mountClanBenchmarkImport(root.querySelector('#clanBenchmarkImport'));}
        root.querySelector('#sharedLogout').addEventListener('click',()=>signOut());
        root.querySelector('#sharedLogoutAll')?.addEventListener('click',()=>{if(confirm(tr("End all sessions?")))signOut(true);});
        return;
    }
    const configured=store.auth.signIn;
    root.innerHTML=`<section class="card shared-login-card">
        <h1 class="page-title">${tr("King of War Manager")}</h1>
        <p class="note">${tr("Sign in with your player tag and personal API token. Village export is optional. Access lasts seven days.")}</p>
        <form id="memberLogin" class="stack">
            <label class="field"><span>${tr("Player tag")}</span><input id="playerTag" class="input" placeholder="#..." maxlength="20" autocomplete="off" ${configured?'':'disabled'}></label>
            <label class="field"><span>${tr("Village JSON (optional)")}</span><textarea id="villageJson" class="input village-json-input" placeholder="${tr('Paste your village export here')}" maxlength="240000" ${configured?'':'disabled'}></textarea></label>
            <p class="note">${tr("In-game: Settings → More Settings → Data Export → Copy. You can also sign in using the tag in your export.")}</p>
            <label class="field"><span>${tr("Player API token")}</span><input id="playerToken" class="input" type="password" maxlength="128" autocomplete="off" required ${configured?'':'disabled'}></label>
            <p class="note">${tr("Find the token in More Settings. We verify it once and never store it. If you provide a village export, its levels are saved for progress tracking.")}</p>
            ${(store.auth.demoTag||store.auth.demoProtected)?`<button id="demoVillage" type="button" class="btn">${tr('Fill demo village')}</button>`:''}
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
        const tag=root.querySelector('#playerTag'),village=root.querySelector('#villageJson'),token=root.querySelector('#playerToken'),message=root.querySelector('#memberLoginMessage'),button=memberForm.querySelector('button[type="submit"]');
        root.querySelector('#demoVillage')?.addEventListener('click',async ()=>{
            if(store.auth.demoProtected){
                const password=prompt(tr('Password'));
                if(password===null)return;
                const res=await apiPost('api/auth/demo-village',{password});
                if(!res.ok){message.textContent=tr(res.data.error||'Incorrect password.');return;}
                tag.value=res.data.demoTag;village.value='';token.value=password;return;
            }
            tag.value=store.auth.demoTag;
            village.value=JSON.stringify({...store.auth.demoVillage,tag:store.auth.demoTag,timestamp:Math.floor(Date.now()/1000)});
            token.value='KOW-Preview-Member';
        });
        memberForm.addEventListener('submit',async e=>{
            e.preventDefault();if(button.disabled)return;
            let data;
            try{if(village.value.trim())data=JSON.parse(village.value);}catch{message.textContent=tr('Paste a valid village export.');return;}
            button.disabled=true;message.textContent=tr('Signing in…');
            const playerToken=token.value;token.value='';
            const res=await apiPost('api/auth/member-login',{tag:tag.value.trim(),village:data,playerToken});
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
