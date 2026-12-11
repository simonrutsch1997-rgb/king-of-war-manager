// The hosted preview previously used a copied snapshot. Create an independent
// synthetic namespace in the existing preview D1 binding, without deleting or
// exposing the old tables. All API routes (including authentication and writes)
// receive the same isolated binding. Production never enters this path.
import {STATEMENTS} from './schema.js';
import {isDemoPreview} from './preview.js';

const prefix='anonymous_v1_';
const identifiers=new Set(STATEMENTS.flatMap(sql=>{
    const name=sql.match(/^CREATE (?:TABLE|INDEX) IF NOT EXISTS (\w+)/i)?.[1];
    return name?[name.toLowerCase()]:[];
}));
const wrappers=new WeakMap();

// Only rewrite SQL identifiers, not JSON paths, string literals or bound
// values. The Worker uses fixed SQL and parameterized user input.
export function previewSql(sql){
    return sql.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|\b[A-Za-z_][A-Za-z0-9_]*\b/g,token=>{
        if(token.startsWith('"')){
            const name=token.slice(1,-1).toLowerCase();
            return identifiers.has(name)?'"'+prefix+name+'"':token;
        }
        return identifiers.has(token.toLowerCase())?prefix+token.toLowerCase():token;
    });
}

export function isolatePreview(env){
    if(!isDemoPreview(env)||env.PREVIEW_ANONYMOUS!=='1')return env;
    let DB=wrappers.get(env.DB);
    if(!DB){
        const original=env.DB;
        DB={prepare(sql){return original.prepare(previewSql(sql));},batch(stmts){return original.batch(stmts);}};
        wrappers.set(original,DB);
    }
    return {...env,DB,PREVIEW_SNAPSHOT:'0',DIAGNOSTICS_PUBLIC_KEY:undefined};
}
