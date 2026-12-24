import type {Database} from 'bun:sqlite';
import {randomUUID} from 'node:crypto';
import {Router,type Response} from 'express';
import {MOST_VIEWS,READY_VIEWS,viewFilter,viewName,type SavedView} from '../src/saved-views';
import type {AuthRequest} from './auth';

/** The filters an account has given a name. They send no notifications and read nothing by themselves. */
export function initSavedViews(db:Database){
  db.run(`CREATE TABLE IF NOT EXISTS arc_saved_views (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL,
    filter TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE(user_id,filter))`);
}
export const savedViews=(db:Database,userId:string)=>db.query('SELECT id,name,filter FROM arc_saved_views WHERE user_id=? ORDER BY created_at,rowid').all(userId) as SavedView[];
export function saveView(db:Database,userId:string,name:string,filter:string,now=Date.now()):SavedView|'exists'|'full'{
  return db.transaction(()=>{
    const own=savedViews(db,userId);
    if([...READY_VIEWS,...own].some(view=>view.filter===filter))return 'exists';
    if(own.length>=MOST_VIEWS)return 'full';
    const view={id:randomUUID(),name,filter};
    db.run('INSERT INTO arc_saved_views(id,user_id,name,filter,created_at) VALUES(?,?,?,?,?)',[view.id,userId,name,filter,now]);
    return view;
  }).immediate();
}

/** Mounted behind `requireAuth`: every line below is about the signed-in account only. */
export function createSavedViewRoutes(db:Database):Router{
  const router=Router(),refusal=(res:Response)=>(status:number,error:string,code:string)=>res.status(status).json({error,code});
  router.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
  router.get('/',(req:AuthRequest,res)=>res.json(savedViews(db,req.userId!)));
  router.post('/',(req:AuthRequest,res)=>{
    const refuse=refusal(res),name=viewName(req.body?.name),filter=viewFilter(req.body?.filter);
    if(!name)return refuse(400,'Görünüme 1 ile 40 karakter arasında bir ad ver.','invalid_name');
    if(!filter)return refuse(400,'Filtre okunamadı.','invalid_filter');
    const saved=saveView(db,req.userId!,name,filter);
    if(saved==='exists')return refuse(409,'Bu filtre zaten bir görünüm.','view_exists');
    if(saved==='full')return refuse(409,'En çok 20 görünüm saklanır. Yenisi için birini sil.','views_full');
    return res.json(saved);
  });
  // A view that is already gone is what was asked for.
  router.delete('/:id',(req:AuthRequest,res)=>{db.run('DELETE FROM arc_saved_views WHERE id=? AND user_id=?',[req.params.id,req.userId!]);res.json({ok:true});});
  return router;
}
