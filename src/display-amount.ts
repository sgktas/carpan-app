export type CompactAmount={short:string;full:string};

/** Table form of an exact raw amount; the raw value itself is never changed or stored rounded.
 * - `full` keeps every digit (trailing zeros dropped) and belongs in the title and the detail panel.
 * - `short` rounds half up on the absolute value. It has 6 decimals below 100; from there each extra
 *   whole digit costs one decimal, down to 2 (123.12346, 1,234.5679, 123,456.79), so the column stays narrow.
 * - A non-zero amount below the smallest shown unit reads `<0.000001` (`>−0.000001` when negative), never 0.
 * - All arithmetic is BigInt. A malformed provider row shows a dash instead of breaking the table. */
export function compactAmount(raw:string,decimals:number,locale:string):CompactAmount{
  if(!/^-?\d+$/.test(raw)||!Number.isInteger(decimals)||decimals<0||decimals>255)return {short:'—',full:raw};
  const value=BigInt(raw),negative=value<0n,size=negative?-value:value,sign=negative?'−':'',unit=10n**BigInt(decimals);
  const [group,point]=locale.toLowerCase().startsWith('tr')?['.',',']:[',','.'];
  const text=(scaled:bigint,places:number)=>{
    const digits=scaled.toString().padStart(places+1,'0'),cut=digits.length-places;
    const fraction=digits.slice(cut).replace(/0+$/,'');
    return digits.slice(0,cut).replace(/\B(?=(\d{3})+(?!\d))/g,group)+(fraction?point+fraction:'');
  };
  const full=sign+text(size,decimals);
  if(size>0n&&size*1_000_000n<unit)return {short:`${negative?'>−':'<'}0${point}000001`,full};
  const places=Math.min(decimals,Math.max(2,Math.min(6,8-(size/unit).toString().length))),step=10n**BigInt(decimals-places);
  return {short:sign+text((size+step/2n)/step,places),full};
}
