import {simulateCwl} from './cwl-simulation.js';
self.onmessage=({data})=>{
    try{self.postMessage({result:simulateCwl(data)});}
    catch(e){console.error('CWL simulation',e);self.postMessage({error:true});}
};
