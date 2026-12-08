import { t as tr } from '../i18n.js';
import { icons } from '../util.js';
import { store, apiPost } from '../store.js';

export async function signOut(all=false) {
    const res=await apiPost(all?'api/auth/logout-all':'api/auth/logout');
    if(!res.ok){alert(tr(res.data.error||'Could not sign out.'));return;}
    location.replace(location.pathname+location.search+'#/account');
    location.reload();
}

export function render(root) {
    if(store.session){
        root.innerHTML=`<h1 class="page-title">${tr("Your account")}</h1>
            <section class="card shared-login-card"><h2 class="card-title">${tr(store.session.shared ? "Administrator access" : "Guest access")}</h2>
            <p class="note">${tr(store.session.shared ? "You are signed in with full management access." : "You can view all areas, but cannot change settings or plans.")}</p>
            <div class="row"><button id="sharedLogout" type="button" class="btn">${tr("Sign out")}</button>
            ${store.session.shared ? `<button id="sharedLogoutAll" type="button" class="btn">${tr("Sign out everyone")}</button>` : ""}</div></section>`;
        root.querySelector('#sharedLogout').addEventListener('click',()=>signOut());
        root.querySelector('#sharedLogoutAll')?.addEventListener('click',()=>{if(confirm(tr("End all sessions?")))signOut(true);});
        return;
    }
    const configured=store.auth.signIn;
    root.innerHTML=`<section class="card shared-login-card">
        <h1 class="page-title">${tr("King of War Manager")}</h1>
        <p class="note">${tr("Enter the shared clan password to access the dashboard.")}</p>
        <form id="sharedLogin" class="stack">
            <label class="field"><span>${tr("Password")}</span><input id="sharedPassword" class="input" type="password" maxlength="512" autocomplete="current-password" required ${configured?'':'disabled'}></label>
            <button type="submit" class="btn btn-primary" ${configured?'':'disabled'}>${icons.logIn}${tr("Sign in")}</button>
            <p class="note" role="status" id="loginMessage">${configured?'':tr("Sign-in is not configured.")}</p>
        </form></section>`;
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
