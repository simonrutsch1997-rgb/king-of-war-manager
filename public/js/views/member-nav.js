import { t as tr } from '../i18n.js';
import { esc } from '../util.js';
import { canViewMemberValue, canViewMemberSettings } from '../store.js';

/** The roster and both clan management views share one members sub-navigation. */
export function memberNav(current) {
    const tabs = [
        ['roster', '#/members', tr("Roster")],
        ...(canViewMemberSettings() ? [['activity', '#/members/activity', tr("Activity")]] : []),
        ...(canViewMemberSettings() ? [['rules', '#/members/rules', tr("Clan rules")]] : []),
        ...(canViewMemberValue() ? [['value', '#/members/value', tr("Clan value")]] : [])
    ];
    return `<nav class="seg submenu member-subnav" aria-label="${esc(tr("Members"))}">${tabs.map(([id, href, label]) =>
        `<a href="${href}"${id === current ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</nav>`;
}
