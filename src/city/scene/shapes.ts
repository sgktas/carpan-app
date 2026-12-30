import * as THREE from 'three';
import {C} from './look';
import {TAU,type Random} from './plan';

export type P2=[number,number];
export type Ring=P2[];
type Height=number|((q:P2)=>number);
export type Style={style?:number;c?:string;seed?:number;id?:number;smooth?:boolean;cap?:boolean;roof?:string;base?:number};
export const ROOF=10,PLAIN=9,LED=11;

/** Collects walls and roofs into one mesh. */
export function builder(R:Random){
  const G={p:[] as number[],n:[] as number[],f:[] as number[],i:[] as number[],c:[] as number[]},colours:Record<string,THREE.Color>={},col=(c:string)=>colours[c]??=C(c);let muted=false;
  const vert=(p:number[],n:number[],f:number[],i:number[],c:THREE.Color)=>{if(muted)return;G.p.push(p[0],p[1],p[2]);G.n.push(n[0],n[1],n[2]);G.f.push(f[0],f[1]);G.i.push(...i);G.c.push(c.r,c.g,c.b);};
  /** Walls between outlines plus an optional roof. An outline is a list of [x,z], clockwise seen from below. */
  function loft(rings:Ring[],ys:Height[],{style=PLAIN,c='#cccccc',seed=R(),id=-1,smooth=false,cap=true,roof='#6f6c69',base=0}:Style={}){
    const k=col(c),n=rings[0].length,mid=rings.map(r=>r.reduce<P2>((s,p)=>[s[0]+p[0]/n,s[1]+p[1]/n],[0,0])),height=(r:number,q:P2)=>{const y=ys[r];return typeof y==='function'?y(q):y;};
    for(let l=0;l<rings.length-1;l++){let run=0;const A=rings[l],B=rings[l+1],per=smooth?A.reduce((s,p,e)=>s+Math.hypot(A[(e+1)%n][0]-p[0],A[(e+1)%n][1]-p[1]),0):0;
      for(let e=0;e<n;e++){const e2=(e+1)%n,a=A[e],b=A[e2],a2=B[e],b2=B[e2],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<1e-4)continue;
        const flat=[dz/len,0,-dx/len],normal=(q:P2)=>{if(!smooth)return flat;const x=q[0]-mid[l][0],z=q[1]-mid[l][1],h=Math.hypot(x,z)||1;return [x/h,0,z/h];},s0=smooth?run:0,info=[seed,style,id,smooth?per:len];run+=len;
        const P=([[a,l,s0],[b,l,s0+len],[b2,l+1,s0+len],[a2,l+1,s0]] as [P2,number,number][]).map(([q,r,s])=>[[q[0],height(r,q),q[1]],normal(q),[s,height(r,q)-base]]);
        for(const w of [0,2,1,0,3,2])vert(P[w][0],P[w][1],P[w][2],info,k);}}
    if(cap){const T=rings[rings.length-1],last=ys.length-1,m=mid[mid.length-1],rc=col(roof),slope=typeof ys[last]==='function';for(let e=0;e<n;e++)for(const q of [m,T[(e+1)%n],T[e]])vert([q[0],height(last,q),q[1]],[0,1,0],[0,0],[seed,slope?PLAIN:ROOF,id,1],rc);}
  }
  function geometry(){const g=new THREE.BufferGeometry();for(const [name,list,size] of [['position',G.p,3],['normal',G.n,3],['aF',G.f,2],['aInfo',G.i,4],['color',G.c,3]] as const)g.setAttribute(name,new THREE.Float32BufferAttribute(list,size));return g;}
  return {loft,geometry,/** Runs a drawing without keeping it, so the random numbers after it stay the same. */quietly(on:boolean){muted=on;}};
}
export const at=(cx:number,cz:number,ry:number,pts:Ring,s=1,tw=0):Ring=>{const c=Math.cos(ry+tw),d=Math.sin(ry+tw);return pts.map(([x,z])=>[cx+(x*c+z*d)*s,cz+(-x*d+z*c)*s]);};
export const rect=(w:number,d:number,ch=0):Ring=>ch?[[-w/2+ch,-d/2],[w/2-ch,-d/2],[w/2,-d/2+ch],[w/2,d/2-ch],[w/2-ch,d/2],[-w/2+ch,d/2],[-w/2,d/2-ch],[-w/2,-d/2+ch]]:[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]];
export const round=(w:number,d:number,n=32,p=2):Ring=>Array.from({length:n},(_,k)=>{const a=k/n*TAU-Math.PI,c=Math.cos(a),s=Math.sin(a);return [Math.sign(c)*Math.pow(Math.abs(c),2/p)*w/2,Math.sign(s)*Math.pow(Math.abs(s),2/p)*d/2];});
export type Loft=ReturnType<typeof builder>['loft'];
export type Tower={x:number;z:number;ry:number;id:number;c:string};
export const parapet=(loft:Loft,ring:Ring,y:number,c:string,id=-1,led=false)=>{const n=ring.length,m=ring.reduce((s,p)=>[s[0]+p[0]/n,s[1]+p[1]/n],[0,0]),sc=(k:number):Ring=>ring.map(p=>[m[0]+(p[0]-m[0])*k,m[1]+(p[1]-m[1])*k]);loft([sc(1.012),sc(1.012)],[y-.12,y+.26],{c,id,cap:false,style:led?LED:PLAIN});loft([sc(.965),sc(.965)].map(r=>r.slice().reverse()),[y-.12,y+.26],{c,cap:false});};
/** The stepped tower: the height of its roof, and the tip of its mast, where a red lamp blinks. */
export function stepTower(loft:Loft,b:Tower,h:number){let y=0;for(const [f,s] of [[.46,1],[.27,.78],[.17,.56],[.1,.36]]){const r=at(b.x,b.z,b.ry,rect(7.4*s,7*s,.7*s));loft([r,r],[y,y+h*f],{style:3,c:b.c,id:b.id});parapet(loft,r,y+h*f,'#d9d2c4',b.id,s<.5);y+=h*f;}loft([at(b.x,b.z,b.ry,round(.5,.5,8)),at(b.x,b.z,b.ry,round(.08,.08,8))],[y,y+6],{c:'#c9ccd0'});return {top:y+1,tip:y+6};}
