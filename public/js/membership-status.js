// A complete current roster is required before identifying a departure.
export function membershipStatus(tag,clan,available){
    const roster=clan?.memberList;
    if(!tag||available===false||!Array.isArray(roster)||
        (Number.isInteger(clan.members)&&roster.length!==clan.members))return 'Kaderstand offen';
    return roster.some(m=>m.tag===tag)?'Im Clan':'Ausgetreten';
}
export const membershipTone=label=>({'Im Clan':'win','Kaderstand offen':'draw','Ausgetreten':'loss'})[label]||'draw';
