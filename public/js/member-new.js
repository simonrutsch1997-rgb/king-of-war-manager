import {t as tr} from './i18n.js';
import {esc,fmtDate} from './util.js';

const DAY=86400000;
/** Join dates are observed UTC snapshot days, not exact join timestamps.
 * Initial roster members have no known join date and must not be marked new. */
export function isNewMember(joined,now=Date.now()){
    if(!joined||joined.beforeTracking!==false||!/^\d{4}-\d{2}-\d{2}$/.test(joined.date||''))return false;
    const start=Date.parse(joined.date+'T00:00:00Z');
    return Number.isFinite(start)&&new Date(start).toISOString().slice(0,10)===joined.date&&now>=start&&now<start+7*DAY;
}
export function newMemberBadge(joined,now=Date.now()){
    return isNewMember(joined,now)?`<span class="badge prep member-new-badge" title="${esc(tr('Joined {0}',fmtDate(joined.date)))}">${tr('New')}</span>`:'';
}

/** Latest observed joins first; unknown/pre-tracking dates are never treated as exact. */
export function compareJoinDates(a,b,joinedAt={}){
    const date=m=>{const j=joinedAt?.[m.tag];if(j?.beforeTracking!==false||!/^\d{4}-\d{2}-\d{2}$/.test(j.date||''))return -Infinity;const t=Date.parse(j.date+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===j.date?t:-Infinity;};
    const x=date(a),y=date(b);return x===y?0:x>y?-1:1;
}
