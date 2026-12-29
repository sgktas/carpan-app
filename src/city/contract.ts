/** What the server tells the city page. Shared by both sides, so it brings nothing else along. */
export type CitySay='failed'|'unread'|'in'|'out'|'bridge'|'swap'|'moved'|'sent'|'approve'|'pool'|'create'|'app';
export type CityEvent={hash:string;block:number;/** Unix seconds. */at:number;say:CitySay;coin:'USDC'|'EURC'|null;/** Millionths of the coin. */units:number;to:string|null};
export type CityBuilding={slot:number;address:string;name:string|null;level:'verified'|'contract'|'address';source:string|null;/** Null until the first count. */count:number|null};
/** Unix seconds; `to` is not part of the span when it is a midnight. */
export type Counted={from:number;to:number};
/** What a whole day brought that the day before did not have. `was` is the count of the day before; null when it is not known. */
export type CityChange={/** Unix seconds of the midnight at which the day began. */day:number;fresh:{slot:number;was:number|null}|null;grown:{slot:number;was:number}|null;/** The largest payment from one address to another. */paid:Pick<CityEvent,'hash'|'at'|'coin'|'units'>|null};
export type CityAnswer={buildings:CityBuilding[];counted:Counted|null;/** Null until two whole days are known; a recording has none. */changed?:CityChange|null;head:{block:number;at:number}|null;/** Seconds since the newest block, by the server's clock. */age:number|null;events:CityEvent[]};
/** The addresses that the signed-in reader follows, newest first; empty for everybody else. */
export type CityFollowing={addresses:string[]};
export const SLOTS=21,LIVE_S=60,LATE_S=120,DELAY_S=20,/** While the record is written in groups of blocks. */LONG_DELAY_S=35,WINDOW_S=60,POLL_MS=10_000,RETRY_MS=30_000,BUILD_MS=5_000;
