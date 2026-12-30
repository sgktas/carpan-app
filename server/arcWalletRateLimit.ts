import type {NextFunction,Request,Response} from 'express';
import {AuthRequestLimiter,clientKey} from './authRequestGuard';

const paidResearchRoute=/^\/(?:arc\/(?:wallets\/0x[0-9a-f]{40}(?:\/(?:research|transfers|balances))?|addresses\/0x[0-9a-f]{40}|contracts\/0x[0-9a-f]{40}|verified|transfers)|onchain\/(?:transfers|networks\/\d+\/(?:data|blocks\/[^/]+\/around)))$/i;
// The neighbours of a block and the balances of the wallet page come from the node and cost no credit, so they do not use up the paid reads.
const nodeRoute=/\/(?:around|balances)$/i;
// Keyless reads behind the live screens. [\s\S] also covers an escaped slash inside the network ID.
const publicLiveRoute=/^\/(?:onchain\/(?:networks\/[\s\S]+\/live|bridge\/live)|arc\/(?:deployments|city(?:\/(?:following|home|building))?)|ecosystem)$/i;
export const crawler=/\b(?:ahrefsbot|gptbot|googlebot|bingbot|petalbot|bytespider|semrushbot|claudebot|claude-web|ccbot|anthropic-ai|facebookexternalhit|meta-externalagent|amazonbot|applebot|yandexbot|duckduckbot|dotbot|mj12bot|sogou|baiduspider)\b|(?:bot\b|crawler|spider)/i;
// Express decodes route parameters after middleware; normalize the same spelling
// here so escaped paths cannot skip their read guard.
const guardedPath=(req:Request)=>{try{return decodeURIComponent(req.path).replace(/^\/api(?=\/)/i,'').replace(/\/+$/,'');}catch{return null;}};
type Options={limiter?:AuthRequestLimiter;clock?:()=>number;limit?:number;windowMs?:number};
/** Public pages remain indexable; paid API enrichment is not a crawler resource.
 * The proxy-normalized Express IP is authority. Raw forwarding headers never are. */
export function createArcWalletReadGuard(options:Options={}){
  const limiter=options.limiter||new AuthRequestLimiter(),clock=options.clock||Date.now;
  const limit=options.limit||60,windowMs=options.windowMs||60000;
  return (req:Request,res:Response,next:NextFunction)=>{
    const path=guardedPath(req);
    if(path===null||!['GET','HEAD'].includes(req.method)||!paidResearchRoute.test(path))return next();
    res.set('X-Robots-Tag','noindex, nofollow');
    res.set('Cache-Control','no-store');
    if(crawler.test(String(req.get('User-Agent')||'').slice(0,1000)))
      return res.status(403).json({error:'Automated crawlers cannot access this research API. Use the public website.',code:'crawler_not_supported'});
    const result=limiter.consume(`${nodeRoute.test(path)?'arc-node':'arc-public'}:${clientKey(req.ip||req.socket.remoteAddress)}`,limit,windowMs,clock());
    if(!result.allowed){
      res.set('Retry-After',String(result.retryAfter));
      return res.status(429).json({error:'Too many wallet research requests. Wait before trying again.',code:'research_rate_limited'});
    }
    next();
  };
}
/** The reads of our own 24-hour record. They cost no credit, so they are counted apart from the paid ones. */
export function createRecordGuard(options:Options={}){
  const limiter=options.limiter||new AuthRequestLimiter(),clock=options.clock||Date.now;
  const limit=options.limit||120,windowMs=options.windowMs||60000;
  return (req:Request,res:Response,next:NextFunction)=>{
    const path=guardedPath(req);
    if(path===null||!['GET','HEAD'].includes(req.method)||!/^\/arc\/transactions$/i.test(path))return next();
    res.set('X-Robots-Tag','noindex, nofollow');
    const result=limiter.consume(`arc-record:${clientKey(req.ip||req.socket.remoteAddress)}`,limit,windowMs,clock());
    if(result.allowed)return next();
    res.set('Retry-After',String(result.retryAfter));
    res.set('Cache-Control','private, no-store');
    return res.status(429).json({error:'Çok fazla filtre isteği. Biraz bekleyip yeniden dene.',code:'record_rate_limited'});
  };
}
/** Shared by the public live reads. It has its own counter and a limit high enough for
 * several open tabs, and never refuses search engines: these pages are meant to be indexed. */
export function createPublicLiveGuard(options:Options={}){
  const limiter=options.limiter||new AuthRequestLimiter(),clock=options.clock||Date.now;
  const limit=options.limit||300,windowMs=options.windowMs||60000;
  return (req:Request,res:Response,next:NextFunction)=>{
    const path=guardedPath(req);
    if(path===null||!['GET','HEAD'].includes(req.method)||!publicLiveRoute.test(path))return next();
    const result=limiter.consume(`public-live:${clientKey(req.ip||req.socket.remoteAddress)}`,limit,windowMs,clock());
    if(result.allowed)return next();
    res.set('Retry-After',String(result.retryAfter));
    res.set('Cache-Control','no-store');
    return res.status(429).json({error:'Çok fazla canlı veri isteği. Biraz bekleyip yeniden dene.',code:'live_rate_limited'});
  };
}
