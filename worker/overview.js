/** Read-only overview enrichment from already collected member snapshots.
 * No external API calls, no new schema. */
export async function overviewEvidence(db,now=new Date()){
    const since=new Date(+now-31*86400000).toISOString().slice(0,10);
    const [{results:upgrades},{results:profiles}]=await Promise.all([
        db.prepare(`WITH observed AS (
            SELECT tag,date,name,town_hall,LAG(town_hall) OVER(PARTITION BY tag ORDER BY date) AS previous,
                LAG(date) OVER(PARTITION BY tag ORDER BY date) AS previous_date
            FROM member_daily WHERE date>=?
        ) SELECT tag,date,name,previous AS "from",town_hall AS "to" FROM observed
        WHERE previous_date=date(date,'-1 day') AND previous>0 AND town_hall>previous ORDER BY date DESC,tag LIMIT 50`).bind(since).all(),
        db.prepare(`SELECT m.tag,(SELECT data FROM offense_history h WHERE h.tag=m.tag ORDER BY date DESC LIMIT 1) AS data FROM member_daily m WHERE m.date=(SELECT MAX(date) FROM member_daily)`).all()
    ]);
    const scores={};
    for(const r of profiles){
        if(!r.data)continue;
        const p=JSON.parse(r.data);
        if(Number.isFinite(p?.score)&&Number.isInteger(p.th))scores[r.tag]={score:p.score,th:p.th};
    }
    return {upgrades,scores};
}
