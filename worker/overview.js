/** Read-only overview enrichment from already collected member snapshots.
 * No external API calls, no new schema. */
export async function overviewEvidence(db,now=new Date()){
    const since=new Date(+now-31*86400000).toISOString().slice(0,10);
    const [{results:upgrades},scores,{results:development}]=await Promise.all([
        db.prepare(`WITH observed AS (
            SELECT tag,date,name,town_hall,LAG(town_hall) OVER(PARTITION BY tag ORDER BY date) AS previous,
                LAG(date) OVER(PARTITION BY tag ORDER BY date) AS previous_date
            FROM member_daily WHERE date>=?
        ) SELECT tag,date,name,previous AS "from",town_hall AS "to" FROM observed
        WHERE previous_date=date(date,'-1 day') AND previous>0 AND town_hall>previous ORDER BY date DESC,tag LIMIT 50`).bind(since).all(),
        overviewScores(db),
        db.prepare(`SELECT c.date,c.member_count,json_extract(c.data,'$.warLeague.name') AS league,
            CASE WHEN COUNT(m.tag)=c.member_count AND COUNT(CASE WHEN m.town_hall>0 THEN 1 END)=c.member_count THEN AVG(m.town_hall) END AS avg_th,
            COUNT(CASE WHEN json_type(h.data,'$.score') IN ('integer','real') AND json_extract(h.data,'$.th')=m.town_hall THEN 1 END) AS rush_known,
            SUM(CASE WHEN json_type(h.data,'$.score') IN ('integer','real') AND json_extract(h.data,'$.th')=m.town_hall AND json_extract(h.data,'$.score')<85 THEN 1 ELSE 0 END) AS rush_count
            FROM clan_daily c LEFT JOIN member_daily m ON m.date=c.date
            LEFT JOIN offense_history h ON h.tag=m.tag AND h.date=c.date WHERE c.date>=? GROUP BY c.date ORDER BY c.date`).bind(new Date(+now-360*86400000).toISOString().slice(0,10)).all()
    ]);
    return {upgrades,scores,development};
}

export async function overviewScores(db){
    const {results:profiles}=await db.prepare(`SELECT m.tag,(SELECT data FROM offense_history h WHERE h.tag=m.tag AND h.date=m.date ORDER BY date DESC LIMIT 1) AS data FROM member_daily m WHERE m.date=(SELECT MAX(date) FROM member_daily)`).all();
    const scores={};
    for(const r of profiles){
        if(!r.data)continue;
        const p=JSON.parse(r.data);
        if(Number.isFinite(p?.score)&&Number.isInteger(p.th))scores[r.tag]={score:p.score,th:p.th};
    }
    return scores;
}
