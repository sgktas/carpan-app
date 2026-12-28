import * as THREE from 'three';
import binUrl from '../assets/models.bin?url';
import metaUrl from '../assets/models.json?url';
import vehiclesUrl from '../assets/vehicles.webp?url';
import trim1Url from '../assets/trim-1.webp?url';
import trim2Url from '../assets/trim-2.webp?url';
import objectsUrl from '../assets/objects.webp?url';
import plasterUrl from '../assets/plaster.webp?url';
import brickUrl from '../assets/brick.webp?url';
import asphaltUrl from '../assets/asphalt.webp?url';
import aerialUrl from '../assets/asphalt-aerial.webp?url';
import pavingUrl from '../assets/paving.webp?url';
import grassUrl from '../assets/grass.webp?url';

/** Ready-made models and photographed surfaces. Their authors and licences are listed in ../assets/SOURCES.json. */
type Lamps={front:number[]|null;tail:number[]|null};
type HouseMeta={dim:[number,number,number];list:[string,number,number,number,number,number][];g:number[]};
type Meta={mesh:Record<string,[number,number,number,number,number,number]>;vehicles:Record<string,Lamps>;houses:Record<string,HouseMeta>;parts:Record<string,number[]>;mean:Record<string,number[]>};
type Raw={p:Float32Array;n:Float32Array;u:Float32Array;c:Float32Array;x:Uint16Array|Uint32Array};
type Piece={N:number;x:Uint32Array;p:Float32Array;n:Float32Array;u:Float32Array;/** Shade. */a:Float32Array;/** Random number of the part. */r:Float32Array};
type Quad=[number[][],number[],number[][],number];
export type Uniforms={night:{value:number};lit:{value:number};time:{value:number};glow:{value:THREE.Texture|null};sun:{value:THREE.Color}};
export type Level='hi'|'lo';

export async function texture(url:string,repeat=false):Promise<THREE.Texture>{
  const t=await new THREE.TextureLoader().loadAsync(url);if(repeat)t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;
}
const read=async(url:string)=>{const answer=await fetch(url);if(!answer.ok)throw Error(`${url} ${answer.status}`);return answer;};
/** Splices text into a built-in shader; a mark that three.js no longer has must not pass silently. */
export function splice(source:string,...changes:[string,string][]):string{for(const [mark,text] of changes){if(!source.includes(mark))throw Error(`Shader mark missing: ${mark}`);source=source.replace(mark,()=>text);}return source;}
export const geometry=({p,n,u,c,x}:Raw)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('normal',new THREE.BufferAttribute(n,3));g.setAttribute('uv',new THREE.BufferAttribute(u,2));g.setAttribute('aC',new THREE.BufferAttribute(c,3));g.setIndex(new THREE.BufferAttribute(x,1));return g;};

/* The same part drawn with a few flat faces, for buildings far from the camera. */
function mesh(quads:Quad[]):Piece{
  const N=quads.length*4,o:Piece={N,x:new Uint32Array(quads.length*6),p:new Float32Array(N*3),n:new Float32Array(N*3),u:new Float32Array(N*2),a:new Float32Array(N),r:new Float32Array(N)};
  quads.forEach(([P,normal,uv,shade],i)=>{P.forEach((v,k)=>{const q=i*4+k;o.p.set(v,q*3);o.n.set(normal,q*3);o.u.set(uv[k]??uv[0],q*2);o.a[q]=shade;});o.x.set([0,1,2,0,2,3].map(k=>i*4+k),i*6);});return o;
}
const face=(x0:number,x1:number,y0:number,y1:number,z:number,uv:number[][],shade:number):Quad=>[[[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z]],[0,0,1],uv,shade],tone=(q:number)=>[[(q+.5)/16,.5]];
const boxOf=([a,b,c]:number[],[d,e,f]:number[],uv:number[][],shade:number):Quad[]=>[face(a,d,b,e,f,uv,shade),[[[a,e,f],[d,e,f],[d,e,c],[a,e,c]],[0,1,0],uv,shade],[[[a,b,c],[d,b,c],[d,b,f],[a,b,f]],[0,-1,0],uv,shade*.6],[[[d,b,f],[d,b,c],[d,e,c],[d,e,f]],[1,0,0],uv,shade],[[[a,b,c],[a,b,f],[a,e,f],[a,e,c]],[-1,0,0],uv,shade]];
const PALETTE=['#1c1b1a','#26231f','#1f3a35','#2b2d30','#a3a5a2','#24517a','#ece7dc','#b98d46','#6d6964','#8a7b6f','#5c4c3e','#66554a','#fff','#fff','#fff','#fff'];
export const MODELS={car:['sedan','wagon','hatchback','minivan'],van:['van']} as const;

export type Kit=Awaited<ReturnType<typeof loadKit>>;
export async function loadKit(){
  const [bin,meta,paint,trim1,trim2,objects,plaster,brick,asphalt,asphaltAerial,paving,grass]=await Promise.all([
    read(binUrl).then(answer=>new Response(answer.body!.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()),
    read(metaUrl).then(answer=>answer.json() as Promise<Meta>),texture(vehiclesUrl),
    ...[trim1Url,trim2Url,objectsUrl,plasterUrl,brickUrl,asphaltUrl,aerialUrl,pavingUrl,grassUrl].map(url=>texture(url,true))]);
  const surfaces={asphalt,asphaltAerial,paving,grass,brick},mean=(name:string)=>new THREE.Vector3(...meta.mean[name]);
  function raw(name:string):Raw{
    const [o,nv,ni,ps,us,big]=meta.mesh[name];let q=o;const skip=(bytes:number)=>{const at=q;q+=Math.ceil(bytes/4)*4;return at;};
    const P=new Int16Array(bin,skip(nv*6),nv*3),N=new Int8Array(bin,skip(nv*3),nv*3),U=new Int16Array(bin,skip(nv*4),nv*2),C=new Uint8Array(bin,skip(nv*3),nv*3),x=big?new Uint32Array(bin,skip(ni*4),ni):new Uint16Array(bin,skip(ni*2),ni);
    const p=new Float32Array(nv*3),n=new Float32Array(nv*3),u=new Float32Array(nv*2),c=new Float32Array(nv*3);
    for(let i=0;i<nv;i++)for(let k=0;k<3;k++){p[i*3+k]=P[k*nv+i]*ps;n[i*3+k]=N[k*nv+i]/127;c[i*3+k]=C[k*nv+i]/255;if(k<2)u[i*2+k]=U[k*nv+i]*us;}return {p,n,u,c,x};
  }

  /** Only the paint takes the colour that the code gives a vehicle. */
  function vehicleMaterial(U:Uniforms){
    const m=new THREE.MeshPhysicalMaterial({map:paint,roughness:.4,metalness:.1,clearcoat:1,clearcoatRoughness:.06});m.onBeforeCompile=s=>{s.uniforms.uNight=U.night;
      s.vertexShader=splice(s.vertexShader,['#include <common>','#include <common>\nattribute vec3 aC;attribute float aOn;varying vec3 vC;varying float vOn;'],['#include <begin_vertex>','#include <begin_vertex>\nvC=aC;vOn=aOn;']);
      s.fragmentShader=splice(s.fragmentShader,['#include <common>','#include <common>\nvarying vec3 vC;varying float vOn;uniform float uNight;float vR,vM,vK;vec3 vE;'],
      ['#include <map_fragment>','vec4 tx=texture2D(map,vMapUv);'],
      ['#include <color_fragment>',`{float ty=vC.y*3.,mk=tx.a*step(ty,.5);vec3 c=tx.rgb;c=mix(c,c*vColor.rgb,mk);vR=mix(.62,.36,mk);vM=.25*mk;vK=mix(.12,1.,mk);
       if(ty>2.5){c=vec3(.012,.015,.018);vR=.06;vM=.1;vK=1.;}else if(ty>1.5){vR=.16;vM=.2;vK=1.;c*=1.1;}else if(ty>.5){float l=max(c.r,max(c.g,c.b));vR=mix(.85,.32,smoothstep(.05,.25,l));vM=smoothstep(.08,.3,l)*.8;c*=1.35;}
       vE=vec3(0.);if(vOn>.5&&ty>1.5&&ty<2.5){if(vC.z>.75)vE=vec3(1.,.9,.72)*(.15+uNight*1.5);else if(vC.z>.25)vE=c*vec3(3.,.4,.3)*(vOn>1.5?3.2:.1+uNight*1.);}
       float o=.3+.7*vC.x;c*=o;diffuseColor=vec4(c,1.);}`],
      ['#include <roughnessmap_fragment>','float roughnessFactor=vR;'],['#include <metalnessmap_fragment>','float metalnessFactor=vM;'],
      ['#include <lights_physical_fragment>','#include <lights_physical_fragment>\nmaterial.clearcoat*=vK;'],
      ['#include <aomap_fragment>','float oq=mix(.12,1.,vC.x);reflectedLight.indirectDiffuse*=oq;reflectedLight.indirectSpecular*=oq;clearcoatSpecularIndirect*=oq;'],
      ['#include <emissivemap_fragment>','totalEmissiveRadiance+=vE;'],
      ['#include <opaque_fragment>','outgoingLight=min(max(outgoingLight,vec3(0.)),vec3(1.9));\n#include <opaque_fragment>']);};return m;
  }

  /* Town houses: walls, windows and cornices from the facade kit, put together here. */
  const parts:Record<string,{r:Raw;g:(Piece|undefined)[];q:(Piece|null)[]|null}>={},partOf=(name:string)=>parts[name]??={r:raw(name.startsWith('ek_')?name:'mod_'+name),g:[],q:null};
  /** The triangles of one material of a part, as a small mesh of its own. */
  function piece(name:string,gs:number[],k:number):Piece{
    const s=partOf(name),known=s.g[k];if(known)return known;
    let at=0;for(let i=0;i<k;i++)at+=gs[i];const n=gs[k],m=new Map<number,number>(),x=new Uint32Array(n),r=s.r,ids:number[]=[];for(let i=0;i<n;i++){const v=r.x[at+i];let q=m.get(v);if(q===undefined){q=ids.length;m.set(v,q);ids.push(v);}x[i]=q;}
    const N=ids.length,o:Piece={N,x,p:new Float32Array(N*3),n:new Float32Array(N*3),u:new Float32Array(N*2),a:new Float32Array(N),r:new Float32Array(N)};
    ids.forEach((v,q)=>{for(let c=0;c<3;c++){o.p[q*3+c]=r.p[v*3+c];o.n[q*3+c]=r.n[v*3+c];}o.u[q*2]=r.u[v*2];o.u[q*2+1]=r.u[v*2+1];o.a[q]=r.c[v*3];o.r[q]=r.c[v*3+2]*3;if(k===5&&o.n[q*3+1]>.9&&Math.floor(o.u[q*2]*16)===8)o.a[q]=.8;});return s.g[k]=o;
  }
  function plain(name:string,gs:number[]):(Piece|null)[]{
    const s=partOf(name);if(s.q)return s.q;const out:(Piece|null)[]=[null,null,null,null,null,null];
    const box=(k:number)=>{const o=piece(name,gs,k),a=[1e9,1e9,1e9],b=[-1e9,-1e9,-1e9];for(let i=0;i<o.p.length;i++){const c=i%3;a[c]=Math.min(a[c],o.p[i]);b[c]=Math.max(b[c],o.p[i]);}return [a,b];};
    if(name.startsWith('wall_pier'))return s.q=out;
    if(name.startsWith('wall'))out[0]=mesh([face(0,3,0,3,0,[[0,0],[1,0],[1,1],[0,1]],.92)]);
    else if(gs[4]){
      const [a,b]=box(3),g=piece(name,gs,4),R:number[][]=[];
      for(let i=0;i<g.x.length;i+=3){const t=[0,1,2].map(k=>g.x[i+k]),X=t.map(v=>g.p[v*3]),Y=t.map(v=>g.p[v*3+1]);let q=[Math.min(...X),Math.max(...X),Math.min(...Y),Math.max(...Y)];if((q[1]-q[0])*(q[3]-q[2])<.03)continue;
        for(let k=R.length-1;k>=0;k--){const w=R[k];if(q[0]<w[1]-.01&&q[1]>w[0]+.01&&q[2]<w[3]-.01&&q[3]>w[2]+.01){q=[Math.min(q[0],w[0]),Math.max(q[1],w[1]),Math.min(q[2],w[2]),Math.max(q[3],w[3])];R.splice(k,1);}}R.push(q);}
      out[5]=mesh([face(a[0],b[0],a[1],b[1],.05,tone(13),.8)]);out[4]=mesh(R.map(q=>face(q[0],q[1],q[2],q[3],.1,[[0,0]],.95)));}
    else{const k=gs.findIndex(n=>n>0),[a,b]=box(k),c=[a[0],a[1],Math.min(a[2],-.1)];if(name.startsWith('crown')){const m=a[1]+(b[1]-a[1])*.55;out[5]=mesh([...boxOf(c,[b[0],m,b[2]*.4],tone(14),.6),...boxOf([a[0],m,c[2]],b,tone(14),.95)]);}else out[5]=mesh(boxOf(c,b,tone(k===1?12:14),.9));}
    return s.q=out;
  }
  function house(type:string,far=false):THREE.BufferGeometry{
    const b=meta.houses[type],[w,d,h]=b.dim,bag:[Piece,number,number,number,number,number][][]=Array.from({length:6},()=>[]);let nv=0,nx=0;
    const put=(k:number,o:Piece|null,a:number,ox:number,oy:number,oz:number,random:number)=>{if(!o||!o.x.length)return;bag[k].push([o,a&3,ox,oy,oz,random]);nv+=o.N;nx+=o.x.length;};
    b.g.forEach((n,k)=>{if(n)put(k,piece('ek_'+type,b.g,k),0,0,0,0,-1);});
    for(const [m,a,x,y,z,random] of b.list){const gs=meta.parts[m];if(far)plain(m,gs).forEach((o,k)=>put(k,o,a,x,y,z,random));else gs.forEach((n,k)=>{if(n)put(k,piece(m,gs,k),a,x,y,z,random);});}
    // A dark core behind the walls, so that no light comes through the joints.
    {const X=.6,Y=h-.35,uv=tone(1);put(5,mesh([[[[X,0,-d+X],[X,0,-X],[X,Y,-X],[X,Y,-d+X]],[-1,0,0],uv,0],[[[w-X,0,-X],[w-X,0,-d+X],[w-X,Y,-d+X],[w-X,Y,-X]],[1,0,0],uv,0],[[[X,0,-X],[w-X,0,-X],[w-X,Y,-X],[X,Y,-X]],[0,0,1],uv,0],[[[w-X,0,-d+X],[X,0,-d+X],[X,Y,-d+X],[w-X,Y,-d+X]],[0,0,-1],uv,0]]),0,0,0,0,0);}
    const p=new Float32Array(nv*3),n=new Float32Array(nv*3),u=new Float32Array(nv*2),c=new Float32Array(nv*3),x=new Uint32Array(nx),groups:[number,number,number][]=[];let at=0,I=0;
    bag.forEach((list,k)=>{const start=I;for(const [o,a,ox,oy,oz,random] of list){const cs=[1,0,-1,0][a],sn=[0,1,0,-1][a];
      for(let i=0;i<o.N;i++){const q=at+i,X=o.p[i*3],Z=o.p[i*3+2],A=o.n[i*3],D=o.n[i*3+2];p[q*3]=X*cs+Z*sn+ox-w/2;p[q*3+1]=o.p[i*3+1]+oz;p[q*3+2]=-X*sn+Z*cs-oy+d/2;n[q*3]=A*cs+D*sn;n[q*3+1]=o.n[i*3+1];n[q*3+2]=-A*sn+D*cs;c[q*3]=o.a[i];c[q*3+1]=k;c[q*3+2]=random<0?o.r[i]:random;}
      u.set(o.u,at*2);for(let i=0;i<o.x.length;i++)x[I+i]=o.x[i]+at;at+=o.N;I+=o.x.length;}groups.push([start,I-start,k]);});
    const g=geometry({p,n,u,c,x});for(const [s,q,k] of groups)if(q)g.addGroup(s,q,k);return g;
  }
  /** What casts the shadow of a house: its body, cornice and awnings, without the glass. */
  function shell(type:string):THREE.BufferGeometry{
    const b=meta.houses[type],[w,d,h]=b.dim,e=piece('ek_'+type,b.g,5),m=mesh([...boxOf([-w/2+.45,0,-d/2+.45],[w/2-.45,h,d/2-.45],tone(0),1),...boxOf([-w/2-.45,h+.3,-d/2-.45],[w/2+.45,h+1,d/2+.45],tone(0),1)]);
    const p=new Float32Array(m.p.length+e.p.length),x=new Uint32Array(m.x.length+e.x.length);p.set(m.p);for(let i=0;i<e.N;i++){p[m.p.length+i*3]=e.p[i*3]-w/2;p[m.p.length+i*3+1]=e.p[i*3+1];p[m.p.length+i*3+2]=e.p[i*3+2]+d/2;}x.set(m.x);e.x.forEach((v,i)=>{x[m.x.length+i]=v+m.N;});
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setIndex(new THREE.BufferAttribute(x,1));g.computeVertexNormals();return g;
  }
  /** Plaster or brick, stone, wood, metal, glass with rooms behind it, and plain tones. */
  function houseMaterials(U:Uniforms){
    const maps=[plaster,trim1,trim2,objects,objects,plaster],tones=PALETTE.map(q=>{const c=new THREE.Color(q);return new THREE.Vector3(c.r,c.g,c.b);}),dot='vec3(dot(vColor.rgb,vec3(.33)))*vec3(1.08,1.,.9)';
    return maps.map((map,k)=>{const m=new THREE.MeshStandardMaterial({map,roughness:[.9,.82,.7,.62,.06,.75][k],metalness:[0,0,0,.05,.35,0][k]});m.customProgramCacheKey=()=>'kit'+k;m.onBeforeCompile=s=>{
      Object.assign(s.uniforms,{uBrick:{value:brick},uWall:{value:mean('plaster')},uPal:{value:tones},uNight:U.night,uLit:U.lit});
      s.vertexShader=splice(s.vertexShader,['#include <common>','#include <common>\nattribute vec3 aC;attribute vec2 aB;varying vec3 vC,vL,vCam,vLn;varying vec2 vB;'],['#include <begin_vertex>','#include <begin_vertex>\nvC=aC;vB=aB;vL=position;vLn=normal;vCam=(inverse(modelMatrix*instanceMatrix)*vec4(cameraPosition,1.)).xyz;']);
      s.fragmentShader=splice(s.fragmentShader,['#include <common>',`#include <common>
   varying vec3 vC,vL,vCam,vLn;varying vec2 vB;uniform sampler2D uBrick;uniform vec3 uWall,uPal[16];uniform float uNight,uLit;vec3 vE;float h1(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}`],
      ['#include <map_fragment>',`vE=vec3(0.);vec3 c=texture2D(map,vMapUv).rgb;float grime=mix(.72,1.,smoothstep(0.,2.6,vL.y));vec3 street=vec3(1.,.66,.36)*uNight*.32*exp(-vL.y*.28);
   ${k===0?`vec3 pl=c/uWall*vColor.rgb,br=texture2D(uBrick,vec2(abs(vLn.x)>.5?vL.z:vL.x,vL.y)*.42).rgb;float bl=dot(br,vec3(.3,.6,.1));vec3 bn=br/vec3(.4336,.1928,.1014);float bn1=dot(bn,vec3(.33));c=mix(pl,vColor.rgb*mix(vec3(bn1),bn,.3)*mix(.75,1.15,h1(floor(vec3((abs(vLn.x)>.5?vL.z:vL.x)*3.8,vL.y*11.,3.)))),step(.5,vB.x));`:''}
   ${k===1?`{float l=dot(c,vec3(.3,.6,.1));c=mix(${dot},vColor.rgb,.25)*l*4.6;}`:''}
   ${k===2||k===3?'{float l=dot(c,vec3(.3,.6,.1));vec3 f=vB.y<.34?vec3(.75,.72,.64):vB.y<.67?vec3(.055,.06,.065):vec3(.05,.095,.08);c=f*(.35+l*(vB.y<.34?9.:14.));c=min(c,f*1.35);}':''}
   ${k===5?`{int q=int(vMapUv.x*16.);c=uPal[q];if(q==2)c=vB.y<.34?vec3(.03,.05,.1):vB.y<.67?vec3(.028,.03,.032):vec3(.02,.06,.045);if(q==5)c=mix(c,vec3(.36,.05,.05)*vec3(.3,1.8,1.2),step(.5,fract(vB.y*7.)));if(q==8)c*=.8+.4*h1(floor(vL*3.));vec3 fr=vB.y<.34?vec3(.75,.72,.64):vB.y<.67?vec3(.055,.06,.065):vec3(.05,.095,.08);if(q==13)c=fr*.74;if(q==14)c=fr*.7;if(q==12)c=mix(${dot},vColor.rgb,.25)*.42;}`:''}
   ${k===4?`{vec3 N=normalize(vLn),V=normalize(vL-vCam),A=vec3(N.z,0.,-N.x);float dn=max(-dot(V,N),.05),da=dot(V,A),x=dot(vL,A)+300.,y=vL.y;bool shop=vC.z>1.5;float wd=3.,dp=shop?5.:3.6;vec2 cell=vec2(floor(x/wd),floor(y/3.));float fx=mod(x,wd),fy=mod(y,3.);
     float tx=(da>0.?wd-fx:fx)/max(abs(da),1e-3),ty=(V.y>0.?2.9-fy:fy)/max(abs(V.y),1e-3),tz=dp/dn,t=min(tx,min(ty,tz));vec3 id=vec3(cell+vB.y*91.,dot(N,vec3(3.,0.,7.)));float r=h1(id),r2=h1(id+17.);
     vec2 q=vec2(fx+da*t,fy+V.y*t);vec3 wall=mix(vec3(.75,.62,.45),vec3(.55,.62,.62),r2),room;
     if(t==tz){room=wall*.75;if(shop){vec2 s=vec2(q.x*2.6,q.y*2.2);float sh=h1(vec3(floor(s),r*9.));vec3 gd=vec3(sh,h1(vec3(floor(s),3.)),h1(vec3(floor(s),5.)));gd=mix(vec3(dot(gd,vec3(.33))),gd,.3)*vec3(1.,.9,.76)*.75+.08;room=mix(vec3(.46,.35,.24),gd,step(.14,fract(s.x))*step(.2,fract(s.y))*step(q.y,2.3));}else if(q.x>1.&&q.x<2.1&&q.y>1.1&&q.y<1.9)room=vec3(.2,.28,.3)*(.6+r);}
     else if(t==ty)room=V.y>0.?vec3(1.)*(1.+1.6*smoothstep(.5,.0,length(vec2(q.x-1.5,dn*t-dp*.45)))):vec3(.34,.22,.13);else room=wall*.55;
     room*=exp(-t*.09);float lit=shop?1.:step(r,uLit*1.25),cur=shop?0.:step(.45,r2)*step(abs(fx-1.5),1.4)*step(abs(abs(fx-1.5)-(.18+.7*r2)),.3);room=mix(room,vec3(.85,.8,.7)*(.75+.25*sin(fx*44.)),cur);if(!shop&&r2<.3&&fy>1.9-.7*r)room=vec3(.8,.76,.66)*(.92+.08*sin(fy*90.));
     vE=room*lit*mix(vec3(1.,.72,.42),vec3(1.,.86,.66),r2)*(uNight*(shop?.95:.72)+.03);c=mix(room*.1,vec3(.42,.47,.52),.55);}`:''}
   float o=${k===4?'mix(.6,1.,vC.x)':'.25+.75*vC.x'};diffuseColor.rgb=c*o*${k===4?'1.':'grime'};vE+=${k===4?'vec3(0.)':'diffuseColor.rgb*street'};`],
      ['#include <color_fragment>',''],['#include <aomap_fragment>',`float oq=${k===4?'1.':'mix(.2,1.,vC.x)'};reflectedLight.indirectDiffuse*=oq;reflectedLight.indirectSpecular*=oq;`],
      ['#include <emissivemap_fragment>','totalEmissiveRadiance+=vE;'],['#include <opaque_fragment>','outgoingLight=min(max(outgoingLight,vec3(0.)),vec3(5.));\n#include <opaque_fragment>']);};return m;});
  }
  return {surfaces,mean,raw,house,shell,houseMaterials,vehicleMaterial,lamps:meta.vehicles,houseSizes:Object.fromEntries(Object.entries(meta.houses).map(([k,b])=>[k,b.dim])) as Record<string,[number,number,number]>,
    vehicle:(name:string,level:Level)=>geometry(raw(`${name}_${level}`)),textures:[paint,trim1,trim2,objects,plaster,brick,asphalt,asphaltAerial,paving,grass]};
}
