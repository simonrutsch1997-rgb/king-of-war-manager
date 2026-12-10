import {forecastCwlOverview} from './cwl-overview-forecast.js';
import {simulateCwl} from './cwl-simulation.js';
self.onmessage=({data})=>{
    try{self.postMessage({result:data.overview?forecastCwlOverview(data):simulateCwl(data)});}
    catch(e){console.error('CWL simulation',e);self.postMessage({error:true});}
};
