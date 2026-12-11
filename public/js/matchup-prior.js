// Shared TH adjustment for the forecast prior and observed defense residual.
export const thShift=d=>d>0?.25*Math.min(d,3):.6*d;
export function matchupSkill(skill,d){
    const cap=d>=-1?3:d===-2?2.4:d===-3?2:1.6;
    return Math.max(.05,Math.min(cap,skill+thShift(d)));
}
