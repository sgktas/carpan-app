/** Decides from the time between frames when the city must become simpler, and when this device cannot draw it. */
export const LOWEST=3;
const SLOW=1/34,HOPELESS=1/20,PATIENCE=1.2,LAST_CHANCE=5;
export function createGovernor(level:number):{frame(dt:number):'keep'|'lower'|'give-up'}{
  let slow=0,hopeless=0;
  return {frame(dt){
    // Longer than half a second is a hidden tab or a sleeping computer, not drawing.
    if(dt>.5)return 'keep';
    if(level>=LOWEST){hopeless=dt>HOPELESS?hopeless+dt:Math.max(0,hopeless-dt*.7);return hopeless>=LAST_CHANCE?'give-up':'keep';}
    slow=Math.max(0,slow+(dt>SLOW?dt:-dt*.7));if(slow<PATIENCE)return 'keep';
    slow=0;level++;return 'lower';
  }};
}
