import { t as tr } from '../i18n.js';
import { esc } from '../util.js';
import { canViewMemberSettings } from '../store.js';

/** The roster and both clan management views share one members sub-navigation. */
export function memberNav(current) {
    const tabs = [
        ['roster', '#/members', tr("Squad")],
        ...(canViewMemberSettings() ? [['matrix', '#/members/matrix', tr("Performance matrix")],['activity', '#/members/assessment', 'Mitgliederbewertung']] : []),
        ['composition', '#/members/composition', 'Kaderstruktur'],
        ['history', '#/members/history', tr("Membership history")],
        ...(canViewMemberSettings() ? [['donations', '#/members/donations', tr("Donations")],['rules', '#/members/rules', tr("Rulebook")]] : [])
    ];
    return `<nav class="seg submenu member-subnav" aria-label="${esc(tr("Members"))}">${tabs.map(([id, href, label]) =>
        `<a href="${href}"${(id === current || id === 'rules' && ['value','recruitment'].includes(current)) ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</nav>`;
}

export function memberSettingsNav(current){
    if(!canViewMemberSettings())return '';
    return `<nav class="seg submenu member-subnav" aria-label="Bewertungsparameter">${[['rules','#/members/rules','Clanregeln'],['value','#/members/value','Score-Gewichtung'],['recruitment','#/members/recruitment','Aufnahmekriterien']].map(([id,href,label])=>`<a href="${href}"${current===id?' aria-current="page"':''}>${label}</a>`).join('')}</nav>`;
}
