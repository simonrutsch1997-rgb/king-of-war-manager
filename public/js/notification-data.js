async function request(options={}){
    const r=await fetch('api/notifications',{cache:'no-store',credentials:'same-origin',...options});
    if(!r.ok)throw Error('Benachrichtigungsstatus konnte nicht gespeichert oder geladen werden.');
    return r.json();
}
export async function readNotifications(){return (await request()).records;}
export async function acknowledgeNotification(identity,reason=''){
    return (await request({method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({...identity,reason})})).record;
}
