import {uiText} from '../i18n.js';
import { t as tr } from '../i18n.js';
import {routeSubnav} from '../subnav.js';
import { canViewMemberSettings } from '../store.js';

/** The roster and both clan management views share one members sub-navigation. */
export function memberNav(current) {
    const tabs = [
        ['roster', '#/members', tr("Squad")],
        ...(canViewMemberSettings() ? [['matrix', '#/members/matrix', tr("Performance matrix")],['activity', '#/members/assessment', uiText("Mitgliederbewertung")]] : []),
        ['composition', '#/members/composition', uiText("Kaderentwicklung")],
        ...(canViewMemberSettings() ? [['donations', '#/members/donations', tr("Donations")],['rules', '#/members/rules', tr("Rulebook")]] : [])
    ];
    return routeSubnav(tr("Members"),tabs,['value','recruitment'].includes(current)?'rules':current);
}

export function memberSettingsNav(current){
    if(!canViewMemberSettings())return '';
    return routeSubnav(uiText("Bewertungsparameter"),[['rules','#/members/rules',uiText("Clanregeln")],['value','#/members/value',uiText("Score-Gewichtung")],['recruitment','#/members/recruitment',uiText("Aufnahmekriterien")]],current);
}
