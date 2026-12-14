import {DAY,eventTime,absenceAt} from './assessment-window.js';

export const participationTarget=(target,days)=>Math.floor(target*days/30);
// Only the participation clock uses the first sighting as a conservative
// substitute for an unknown join. Confirmed attacks and other rules stay intact.
export function participationWindow({tag,joinedTime,tracking,from,now,graceDays,observed,snapshots,notes}){
    const graceEnd=joinedTime+graceDays*DAY;
    const start=observed?Math.max(from,tracking,graceEnd):NaN;
    const elapsed=Number.isFinite(start)?Math.max(0,Math.floor((now-start)/DAY)):0;
    let days=0,covered=0;
    for(let i=0;i<elapsed;i++){
        const date=new Date(start+i*DAY).toISOString();
        if(absenceAt(notes,tag,date))continue;
        days++;
        if(snapshots.has(Math.floor(start/DAY)+i))covered++;
    }
    return {start,days,inGrace:now<graceEnd,covered:days>0&&covered>=Math.ceil(days*.8)};
}
