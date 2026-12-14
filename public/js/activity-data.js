import {assessmentAvailability} from './assessment-window.js';
/** Shared activity evaluation and status metadata for the management and roster views. */
import { store, members } from './store.js';
import { validateRules } from './activity-rules.js';
import { activityRows } from './activity-model.js';

export const statuses = {
    active: ['win', "Active"],
    review: ['warn', "Needs review"],
    violation: ['loss', "Rule violations"],
    unknown: ['draw', "Insufficient data"],
    grace: ['prep', "Grace period"],
    unrated: ['draw', "Rules not enabled"]
};

export async function readRules() {
    const res = await fetch('api/clan-rules',{cache:'no-store',credentials:'same-origin'});
    if (!res.ok) throw new Error('Could not load clan rules');
    const data = await res.json();
    const settings=validateRules(data.settings);
    if (!settings || !Number.isSafeInteger(data.revision)) throw new Error('Invalid rules response');
    return {...data,settings};
}

export function currentActivityRows(settings,donations,ruleOverrides=[],absences=[]) {
    return activityRows({
        donations,ruleOverrides,clan:store.clan, archiveWars:store.archiveWars,warPlans:store.warPlans, members: members(), wars: store.wars, raids: store.raids, games: store.games,
        history: store.history, memberDates: store.memberDates, status:store.status, absences,available: assessmentAvailability(store.dataAvailability,store.status)
    }, settings);
}
