import { t as tr } from '../i18n.js';
import { esc } from '../util.js';
import { canViewMemberSettings } from '../store.js';

/** The roster and both clan management views share one members sub-navigation. */
export function memberNav(current) {
    const tabs = [
        ['roster', '#/members', tr("Squad")],
        ...(canViewMemberSettings() ? [['matrix', '#/members/matrix', tr("Performance matrix")]] : []),
        ['composition', '#/members/composition', tr("Roster composition")],
        ['history', '#/members/history', tr("Membership history")],
        ...(canViewMemberSettings() ? [['rules', '#/members/rules', tr("Rulebook")], ['activity', '#/members/assessment', tr("Detail table")], ['donations', '#/members/donations', tr("Donations")]] : [])
    ];
    return `<nav class="seg submenu member-subnav" aria-label="${esc(tr("Members"))}">${tabs.map(([id, href, label]) =>
        `<a href="${href}"${(id === current || id === 'activity' && current === 'value') ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</nav>`;
}
