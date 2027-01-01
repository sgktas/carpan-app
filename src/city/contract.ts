/** What the server tells the city page. Shared by both sides, so it brings nothing else along. */
export type CitySay='failed'|'unread'|'in'|'out'|'bridge'|'swap'|'moved'|'sent'|'approve'|'pool'|'create'|'app';
export type CityEvent={hash:string;block:number;/** Unix seconds. */at:number;say:CitySay;coin:'USDC'|'EURC'|null;/** Millionths of the coin. */units:number;to:string|null;/** Added by the page of a signed-in reader and never part of an answer: this transaction is their own. */own?:Pick<CityOwn,'way'|'other'>};
export type CityBuilding={slot:number;address:string;name:string|null;level:'verified'|'contract'|'address';source:string|null;/** Null until the first count. */count:number|null};
/** Unix seconds; `to` is not part of the span when it is a midnight. */
export type Counted={from:number;to:number};
/** What a whole day brought that the day before did not have. `was` is the count of the day before; null when it is not known. */
export type CityChange={/** Unix seconds of the midnight at which the day began. */day:number;fresh:{slot:number;was:number|null}|null;grown:{slot:number;was:number}|null;/** The largest payment from one address to another. */paid:Pick<CityEvent,'hash'|'at'|'coin'|'units'>|null};
/** The building of an address that has no place in the list: whoever searched for it, or follows it, sees it. `count` and `counted` are null while the record tells nothing. */
export type CityGuest=Omit<CityBuilding,'slot'>&{counted:Counted|null;/** All transactions there ever were, for a project that the city knows by name; null while the source is silent. */total?:number|null};
export type CityAnswer={buildings:CityBuilding[];counted:Counted|null;/** Null until two whole days are known; a recording has none. */changed?:CityChange|null;head:{block:number;at:number}|null;/** Seconds since the newest block, by the server's clock. */age:number|null;events:CityEvent[]};
/** The addresses that the signed-in reader follows, newest first; empty for everybody else. */
export type CityFollowing={addresses:string[]};
/** What a transaction was for the owner of the house: money that came or left, or something else that the owner did. `coin` and `units` are the owner's own part. */
export type CityOwn=Pick<CityEvent,'hash'|'coin'|'units'>&{way:'in'|'out'|'act';/** The other side of the payment, when there is only one. */other:string|null};
/** The house of the signed-in reader; without a proven wallet there is none. `count` and `counted` are null while the record tells nothing. */
export type CityHome={address:string|null;count:number|null;counted:Counted|null;/** The last minute, oldest first. */events:CityOwn[];/** Only in an answer to a reader who said when they last looked. */away?:CityAway|null};
/** Payments of USDC and EURC, in millionths; the two are never one sum. */
export type CitySum={count:number;usdc:number;eurc:number};
/** What came to the owner of the house and left it since the last look. The last minute is not in it: the city shows that itself. */
export type CityAway={/** Unix seconds of the last look; null when the record does not reach back to it. */since:number|null;in:CitySum;out:CitySum;/** The newest that came, newest first. */newest:(Omit<CityOwn,'way'>&{/** Unix seconds. */at:number})[]};
export const SLOTS=21,/** Where the reader's own house stands among the slots. */HOUSE=40,/** Where the building of a searched or followed address stands. */GUEST=41,LIVE_S=60,LATE_S=120,DELAY_S=20,/** While the record is written in groups of blocks. */LONG_DELAY_S=35,WINDOW_S=60,POLL_MS=10_000,RETRY_MS=30_000,BUILD_MS=5_000,/** Payments that are told one by one. */AWAY_ROWS=3;
