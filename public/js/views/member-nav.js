import { t as tr } from '../i18n.js';
import { esc } from '../util.js';
import { canViewMemberSettings } from '../store.js';

/** The roster and both clan management views share one members sub-navigation. */
export function memberNav(current) {
    const tabs = [
        ...(canViewMemberSettings() ? [['activity', '#/members/assessment', tr("Activity and assessment")]] : []),
        ['roster', canViewMemberSettings()?'#/members/roster':'#/members', tr("Squad")],
        ['history', '#/members/history', tr("Membership history")],
        ['composition', '#/members/composition', tr("Roster composition")],
        ...(canViewMemberSettings() ? [['donations', '#/members/donations', tr("Donations")]] : []),
        ['rules', '#/members/rules', tr("Rulebook")]
    ];
    return `<nav class="seg submenu member-subnav" aria-label="${esc(tr("Members"))}">${tabs.map(([id, href, label]) =>
        `<a href="${href}"${(id === current || id === 'activity' && current === 'value') ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</nav>`;
}
