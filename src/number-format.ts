/** A percentage written the way the language writes it: 0.5% in English, %0,5 in Turkish. `value` is already in percent. */
export function formatPercent(value:number,locale:string,digits=2):string{
  return new Intl.NumberFormat(locale,{style:'percent',maximumFractionDigits:digits}).format(value/100);
}

/** The newest day that has ended. Days are UTC because the explorer counts them that way; today is still filling up. */
export function lastFullDay(points:{date:string;value:number}[],now:Date):{date:string;value:number}|null{
  const today=now.toISOString().slice(0,10);
  return points.filter(point=>point.date.slice(0,10)<today).reduce<{date:string;value:number}|null>((last,point)=>!last||point.date>last.date?point:last,null);
}
