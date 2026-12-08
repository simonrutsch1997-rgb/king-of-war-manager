import { test } from 'node:test';
import assert from 'node:assert/strict';
import { store, loadAll } from '../public/js/store.js';
import { render } from '../public/js/views/account.js';

test('signed-out application does not fetch clan data and password form submits only to authentication API',async()=>{
    const calls=[];
    globalThis.fetch=async (path,options)=>{
        calls.push({path,options});
        if(path==='api/auth/me')return Response.json({user:null,signIn:true});
        if(path==='api/auth/login')return Response.json({user:{shared:true,role:'leader'}});
        throw Error('Unexpected request: '+path);
    };
    store.clan={name:'previous'};
    await loadAll();
    assert.equal(store.clan,null);
    assert.deepEqual(calls.map(c=>c.path),['api/auth/me']);
    const input={value:'test-only-password',focus(){}};
    const message={textContent:''},button={disabled:false};
    let submit;
    const form={querySelector:()=>button,addEventListener:(name,fn)=>{assert.equal(name,'submit');submit=fn;}};
    const nodes={'#sharedLogin':form,'#sharedPassword':input,'#loginMessage':message};
    const root={innerHTML:'',querySelector:key=>nodes[key]};
    let reloaded=false;
    globalThis.location={hash:'#/account',reload(){reloaded=true;}};
    render(root);
    assert.match(root.innerHTML,/type="password"/);
    assert.doesNotMatch(root.innerHTML,/discord/i);
    await submit({preventDefault(){}});
    assert.equal(calls[1].path,'api/auth/login');
    assert.deepEqual(JSON.parse(calls[1].options.body),{password:'test-only-password'});
    assert.equal(input.value,'');
    assert.equal(location.hash,'#/');
    assert.equal(reloaded,true);
});
