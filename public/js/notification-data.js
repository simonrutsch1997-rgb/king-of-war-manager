async function request(options={}){
    const r=await fetch('api/notifications',{cache:'no-store',credentials:'same-origin',...options});
    if(r.status===409)throw Object.assign(Error('Meldung wurde bereits aktualisiert.'),{status:409});
    if(!r.ok)throw Error('Benachrichtigungsstatus konnte nicht gespeichert oder geladen werden.');
    return r.json();
}
export async function readNotifications(){return (await request()).records;}
export async function acknowledgeNotification(identity,reason='',expectedAckId=0){
    return (await request({method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({...identity,reason,expectedAckId})})).record;
}
