// Canonical destinations for the retired report catalog. Keep old bookmarks
// working, including the selected war, without creating a second report view.
const destinations = {
    'member-performance': 'wars/analysis/member-performance',
    'attack-usage': 'wars/analysis/attack-usage',
    'war-stats': 'wars/analysis/war-stats',
    predictions: 'wars/analysis/predictions',
    'war-plan': 'wars/analysis/war-plan',
    'cwl-scorecard': 'cwl/scorecard',
    membership: 'members/history',
    donations: 'members/donations',
    inactive: 'members/assessment',
    raids: 'raids/history',
    'clan-games': 'games/history',
    roster: 'members/composition'
};
export function legacyReportPath(id, arg) {
    const path = Object.hasOwn(destinations, id) ? destinations[id] : '';
    return path + (arg && ['war-plan','inactive'].includes(id) ? '/' + encodeURIComponent(arg) : '');
}
