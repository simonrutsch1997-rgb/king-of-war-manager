export const VALUE_KEYS = ['combat','reliability','participation','raids','games'];
export const VALUE_PERIODS = [30,60,90];
export function defaultValueSettings(){
    return {periodDays:30,cwTarget:4,cgTarget:4000,weights:{combat:35,reliability:25,participation:15,raids:15,games:10}};
}
export function validateValueSettings(input){
    if(!input||!VALUE_PERIODS.includes(input.periodDays)||!Number.isInteger(input.cwTarget)||input.cwTarget<1||input.cwTarget>30||
        !Number.isInteger(input.cgTarget)||input.cgTarget<1||input.cgTarget>10000||!input.weights||Object.keys(input.weights).length!==VALUE_KEYS.length)return null;
    const weights={};
    for(const k of VALUE_KEYS){
        const n=input.weights[k];
        if(!Number.isInteger(n)||n<0||n>100)return null;
        weights[k]=n;
    }
    if(Object.values(weights).reduce((a,b)=>a+b,0)!==100)return null;
    return {periodDays:input.periodDays,cwTarget:input.cwTarget,cgTarget:input.cgTarget,weights};
}

export function scoreSettings(settings,policy){
    if(!policy)return settings;
    const target=(key,fallback)=>policy.rules[key]?.enabled&&policy.rules[key].value>0?policy.rules[key].value:fallback;
    return {...settings,periodDays:policy.periodDays,cwTarget:target('cw',settings.cwTarget),cgTarget:target('games',settings.cgTarget)};
}
