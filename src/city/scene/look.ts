import * as THREE from 'three';
import {Water} from 'three/addons/objects/Water.js';
import {splice,type Kit,type Uniforms} from './assets';
import {V,UL,UW,VL,VW,UEND,VEND,TAU,at3,cells,clamp,fbm,hill,lerp,rng,shore,warp} from './plan';

export const C=(value:THREE.ColorRepresentation='#fff')=>new THREE.Color(value);
type HourText={sun:number[];sunC:string;sunI:number;hemiS:string;hemiG:string;hemiI:number;top:string;mid:string;low:string;fog:string;cloud:string;lit:number;night:number;water:string;exp:number;env:number;bloom:number;near:number;far:number};
const HOURS:HourText[]=[ // day, sunset, night
{sun:[-.42,.66,.36],sunC:'#fff1dc',sunI:3.5,hemiS:'#bcd6f2',hemiG:'#8d8779',hemiI:.75,top:'#2f6fb8',mid:'#7fb2de',low:'#d5e6f0',fog:'#c3d8e6',cloud:'#ffffff',lit:.05,night:.1,water:'#1c6c86',exp:1.0,env:.85,bloom:.06,near:120,far:900},
  {sun:[-.86,.27,.3],sunC:'#ffae6b',sunI:5,hemiS:'#8fa3cf',hemiG:'#6d5a50',hemiI:.75,top:'#2b4a83',mid:'#8a94b4',low:'#f6bd86',fog:'#d9a684',cloud:'#ffcfa3',lit:.42,night:.8,water:'#24506a',exp:.95,env:.8,bloom:.26,near:110,far:720},
  {sun:[-.6,.5,-.3],sunC:'#9db8ee',sunI:1.1,hemiS:'#4a659f',hemiG:'#3a3036',hemiI:1.7,top:'#050a18',mid:'#0e1a36',low:'#33415f',fog:'#1b2741',cloud:'#33415f',lit:.5,night:1.25,water:'#0b2238',exp:1.15,env:.95,bloom:.3,near:100,far:760}
];
const COLOURS=['sunC','hemiS','hemiG','top','mid','low','fog','cloud','water'] as const,NUMBERS=['sunI','hemiI','lit','night','exp','env','bloom','near','far'] as const;
export type Hour=Record<typeof COLOURS[number],THREE.Color>&Record<typeof NUMBERS[number],number>&{sun:THREE.Vector3};
const hourOf=(t:HourText)=>({...Object.fromEntries(COLOURS.map(k=>[k,C(t[k])])),...Object.fromEntries(NUMBERS.map(k=>[k,t[k]])),sun:V(...t.sun).normalize()}) as Hour;

export type Stage=ReturnType<typeof createStage>;
/** Renderer, light, sky and the clock that takes the city from day to night. */
export function createStage(canvas:HTMLCanvasElement,options:{phone:boolean;calm:boolean}){
  const {phone,calm}=options,lite=phone,renderer=new THREE.WebGLRenderer({canvas,antialias:lite,powerPreference:'high-performance'});
  renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(phone?42:36,1,.5,2600),fog=new THREE.Fog(0xffffff,100,700);scene.fog=fog;
  const skyU={top:{value:C('#000')},mid:{value:C('#000')},low:{value:C('#000')},cloud:{value:C('#fff')},sun:{value:V(0,1,0)},sunC:{value:C('#fff')}};
  const skyMaterial=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:skyU,vertexShader:'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:SKY});
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(1900,40,24),skyMaterial));
  const sun=new THREE.DirectionalLight(0xffffff,3);sun.castShadow=true;sun.shadow.mapSize.setScalar(lite?2048:4096);Object.assign(sun.shadow.camera,{left:-128,right:128,top:100,bottom:-100,near:10,far:460});sun.shadow.bias=-.0005;sun.shadow.normalBias=.08;sun.shadow.radius=2.5;
  const hemi=new THREE.HemisphereLight(0xffffff,0x888888,1);scene.add(sun,sun.target,hemi);
  const U:Uniforms={night:{value:1},lit:{value:.5},time:{value:0},glow:{value:null},sun:{value:C()}};
  const hours=HOURS.map(hourOf),now=hourOf(HOURS[1]),envs:THREE.WebGLRenderTarget[]=[],hourly:((now:Hour)=>void)[]=[],trash:{dispose():void}[]=[];let hour=1,goal=1,envAt=-1;
  function mix(h:number){const n=Math.min(1,Math.floor(h)),a=hours[n],b=hours[n+1],e=h-n;for(const k of COLOURS)now[k].copy(a[k]).lerp(b[k],e);for(const k of NUMBERS)now[k]=lerp(a[k],b[k],e);now.sun.copy(a.sun).lerp(b.sun,e).normalize();}
  function wear(){
    sun.target.position.set(22,0,-8);sun.position.copy(now.sun).multiplyScalar(210).add(sun.target.position);sun.color.copy(now.sunC);sun.intensity=now.sunI;U.sun.value.copy(now.sunC).multiplyScalar(now.sunI);
    hemi.color.copy(now.hemiS);hemi.groundColor.copy(now.hemiG);hemi.intensity=now.hemiI;for(const k of ['top','mid','low','cloud','sunC'] as const)skyU[k].value.copy(now[k]);skyU.sun.value.copy(now.sun);
    fog.color.copy(now.fog);fog.near=now.near;fog.far=now.far;U.lit.value=now.lit;U.night.value=now.night;renderer.toneMappingExposure=now.exp;scene.environmentIntensity=now.env;for(const listen of hourly)listen(now);
  }
  /** What glass and paint reflect at each of the three hours. */
  function reflections(){
    const pm=new THREE.PMREMGenerator(renderer),s=new THREE.Scene(),own:(THREE.BufferGeometry|THREE.Material)[]=[];const add=(g:THREE.BufferGeometry,m:THREE.Material)=>{own.push(g);if(m!==skyMaterial)own.push(m);const k=new THREE.Mesh(g,m);s.add(k);return k;};
    add(new THREE.SphereGeometry(50,40,24),skyMaterial);const r=rng(3),blocks:[THREE.MeshBasicMaterial,number][]=[];
    for(let k=0;k<46;k++){const a=k/46*TAU,h=2+r()*9,m=new THREE.MeshBasicMaterial(),b=add(new THREE.BoxGeometry(2.4+r()*3,h,2),m);b.position.set(Math.cos(a)*32,h/2-4,Math.sin(a)*32);b.lookAt(0,h/2-4,0);blocks.push([m,.35+r()*.5]);}
    const floor=new THREE.MeshBasicMaterial();add(new THREE.CircleGeometry(49,32).rotateX(-Math.PI/2),floor).position.y=-4;
    hours.forEach((t,k)=>{mix(k);wear();for(const [m,shade] of blocks)m.color.copy(t.fog).multiplyScalar(shade*(k===2?.9:.62));floor.color.copy(t.hemiG).multiplyScalar(.5);envs[k]=pm.fromScene(s,.01,.1,100);});
    pm.dispose();for(const item of own)item.dispose();trash.push(...envs);
  }
  function reflect(){const e=Math.round(hour);if(e!==envAt&&envs[e]){envAt=e;scene.environment=envs[e].texture;}}
  return {renderer,scene,camera,canvas,phone,calm,lite,U,now,hourly,trash,reflections,
    setHour(h:number,quick=false){goal=clamp(h,0,2);if(quick||calm){hour=goal;mix(hour);wear();reflect();}},
    moveHour(dt:number){if(Math.abs(goal-hour)<.002)return;hour+=clamp(goal-hour,-dt*.9,dt*.9);mix(hour);wear();reflect();}};
}
const SKY=`varying vec3 d;uniform vec3 top,mid,low,sun,sunC,cloud;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  float fb(vec2 p){float a=0.,w=.5;for(int i=0;i<5;i++){a+=w*n(p);p=p*2.07+3.1;w*=.5;}return a;}
  void main(){vec3 e=normalize(d),s=normalize(sun);float y=max(e.y,0.),m=max(dot(e,s),0.);
  vec3 c=mix(low,mid,smoothstep(0.,.2,y));c=mix(c,top,smoothstep(.12,.75,y));c+=sunC*(pow(m,6.)*.16+pow(m,60.)*.45)*(1.-smoothstep(0.,.7,y)*.5);
  vec2 q=e.xz/(y+.16);float k=fb(q*vec2(.55,1.25)+vec2(2.3,.4)),k2=fb(q*1.9+9.);float cl=smoothstep(.5,.82,k+.18*k2)*smoothstep(.015,.16,y);
  vec3 cc=mix(cloud*.62+top*.2,cloud*(1.+.5*pow(m,3.)),smoothstep(.4,.75,k2));c=mix(c,cc,cl*.62);c+=sunC*pow(m,2600.)*22.*(1.-cl*.7);gl_FragColor=vec4(c,1.);}`;
export const NOISE=`float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm2(vec2 p){return .5*vn(p)+.28*vn(p*2.1+3.)+.15*vn(p*4.3)+.07*vn(p*9.1);}`;
const SHORE=`float smin2(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float shoreD(vec2 p){float e=(p.x+31.)/11.;e*=e;return smin2(44.+23.*exp(-e*e)+2.4*sin(p.x*.05+.4)-p.y,p.x+66.,9.);}`;

/** Streets, markings, lamplight and grass are drawn for each pixel from the street plan. */
export function createGround({scene,U,lite,trash}:Stage,kit:Kit){
  const kinds=new THREE.DataTexture(new Uint8Array(16*8*4),16,8);kinds.magFilter=kinds.minFilter=THREE.NearestFilter;trash.push(kinds);
  const data=kinds.image.data as Uint8Array;for(const c of cells){const i=(c.j*16+c.i)*4;data[i]=c.kind*127;data[i+3]=255;}
  const material=new THREE.MeshStandardMaterial({roughness:.9}),{surfaces:s0,mean}=kit;
  material.onBeforeCompile=s=>{Object.assign(s.uniforms,{uNight:U.night,uKind:{value:kinds},uU:{value:UL},uUW:{value:UW},uV:{value:VL},uVW:{value:VW},tA:{value:s0.asphalt},tB:{value:s0.asphaltAerial},tP:{value:s0.paving},tG:{value:s0.grass},mA:{value:mean('asphalt')},mB:{value:mean('asphaltAerial')},mP:{value:mean('paving')},mG:{value:mean('grass')}});
    s.vertexShader=splice(s.vertexShader,['#include <common>','#include <common>\nattribute vec2 aP;varying vec2 vQ;'],['#include <begin_vertex>','#include <begin_vertex>\nvQ=aP;']);
    s.fragmentShader=splice(s.fragmentShader,['#include <common>',`#include <common>
  varying vec2 vQ;uniform float uNight,uU[${UL.length}],uUW[${UL.length}],uV[${VL.length}],uVW[${VL.length}];uniform sampler2D uKind,tA,tB,tP,tG;uniform vec3 mA,mB,mP,mG;${NOISE}${SHORE}
  float gR=.9;vec3 gE=vec3(0.);float under(float d,float w){return 1.-smoothstep(-w,w,d);}`],['#include <color_fragment>',`{
  float sd=shoreD(vQ);if(sd<0.)discard;vec2 p=vQ;float w=max(fwidth(p.x),fwidth(p.y))*.75;
  float a=1e3,b=1e3,aw=2.,bw=2.,ax=0.,bx=0.;int ai=0,bi=0;
  for(int k=0;k<${UL.length};k++){float d=abs(p.x-uU[k])-uUW[k];if(d<a){a=d;aw=uUW[k];ax=p.x-uU[k];ai=k;}}
  for(int k=0;k<${VL.length};k++){float d=abs(p.y-uV[k])-uVW[k];if(d<b){b=d;bw=uVW[k];bx=p.y-uV[k];bi=k;}}
  if(p.y>uV[${VL.length-1}]+uVW[${VL.length-1}]||p.y<${VEND}.)a=1e3;if(p.x<uU[0]-uUW[0]||p.x>${UEND}.)b=1e3;
  float d=min(a,b),n=fbm2(p*.9),n3=vn(p*7.);
  vec4 kd=vec4(0.);if(p.x>uU[0]&&p.x<uU[${UL.length-1}]&&p.y>uV[0]&&p.y<uV[${VL.length-1}]){int ci=0,cj=0;for(int k=0;k<${UL.length-1};k++)if(p.x>uU[k])ci=k;for(int k=0;k<${VL.length-1};k++)if(p.y>uV[k])cj=k;kd=texture2D(uKind,(vec2(float(ci),float(cj))+.5)/vec2(16.,8.));}
  bool town=p.x>uU[0]-9.&&p.x<uU[${UL.length-1}]+4.&&p.y>uV[0]-4.;
  vec3 grass=mix(vec3(.085,.13,.05),vec3(.17,.2,.085),fbm2(p*.55))*(.8+.4*n3);{float fo=smoothstep(-66.,-96.,p.y)+smoothstep(108.,136.,p.x),c=fbm2(p*.16+4.);grass=mix(grass,mix(vec3(.028,.05,.02),vec3(.075,.1,.035),vn(p*1.6)*.6+vn(p*4.)*.4)*(.65+.7*c),clamp(fo,0.,1.)*smoothstep(.2,.42,c+.12));}grass*=mix(vec3(1.),texture2D(tG,p*.33).rgb/mG,.9);vec3 pave=vec3(.34,.33,.315)*(.88+.2*n)*mix(vec3(1.),texture2D(tP,p*.31).rgb/mP,1.)*mix(vec3(1.),texture2D(tB,p*.17).rgb/mB,.55);
  float jx=abs(fract(p.x*1.1)-.5),jy=abs(fract(p.y*1.1)-.5),jw=w*1.1;pave*=1.-.16*(1.-smoothstep(.0,.05+jw,.5-max(jx,jy)))*(1.-smoothstep(.1,.35,jw));
  vec3 col=town?pave:grass;
  if(kd.r>.6)col=mix(grass,pave*1.05,max(under(abs(length((p-vec2(.0))*vec2(.0))+1.),w),under(d-1.25,w)));
  else if(kd.r>.3){vec2 t=fract(p*.42)-.5;col=mix(vec3(.46,.42,.37),vec3(.33,.3,.28),step(0.,t.x*t.y))*(.9+.16*n);}
  if(town&&p.y>uV[${VL.length-1}]+uVW[${VL.length-1}]+2.4&&sd>3.)col=mix(col,grass,smoothstep(3.,3.3,sd));
  if(town&&p.x<uU[0]-uUW[0]-2.)col=mix(col,grass,smoothstep(2.6,2.9,sd));
  float road=under(d,w);vec3 ta=texture2D(tA,p*.55).rgb/mA,tb=texture2D(tB,p*.09+.3).rgb/mB;float wear=dot(ta,vec3(.33))*dot(tb,vec3(.33));vec3 asph=vec3(.058,.058,.06)*(.75+.5*n)*pow(ta,vec3(1.5))*pow(tb,vec3(1.7));
  float along,across,hw,cr;bool onA=a<b;if(onA){along=p.y;across=ax;hw=aw;cr=b;}else{along=p.x;across=bx;hw=bw;cr=a;}
  float mk=0.;if(d<0.&&cr>0.){float open=smoothstep(1.55,1.6,cr),dash=step(.5,fract(along*.42));
    mk=max(mk,(hw>2.8?under(abs(abs(across)-.07)-.03,w):under(abs(across)-.035,w)*dash)*open);
    if(hw>2.8)mk=max(mk,under(abs(abs(across)-1.47)-.03,w)*dash*open);
    mk=max(mk,under(abs(abs(across)-(hw-.92))-.022,w)*.6*open);
    mk=max(mk,under(abs(cr-.78)-.42,w)*under(abs(fract(across*1.75)-.5)-.24,w*1.75)*step(abs(across),hw-.12));
    mk=max(mk,under(abs(cr-1.5)-.07,w)*step(.05,onA?(across*-1.)*sign(cr)*0.+1.:1.)*.8);}
  mk*=(.5+.5*vn(p*3.))*clamp(.25+.8*wear,0.,1.);asph=mix(asph,vec3(.62,.61,.57),mk*.85);
  col=mix(col,asph,road);col=mix(col,vec3(.42,.41,.39),under(abs(d-.07)-.07,w));
  gR=mix(town?.86:1.,clamp(.52+.3*n+.25*(wear-1.),.3,.95),road);
  float L=0.;if(a<4.){float q=mod(p.y+4.5,9.)-4.5;for(int k=-1;k<=1;k+=2){float o=ax*float(k)-aw-.1;L+=exp(-(q*q+o*o)*.2);}}
  if(b<4.){float q=mod(p.x+4.5,9.)-4.5;for(int k=-1;k<=1;k+=2){float o=bx*float(k)-bw-.1;L+=exp(-(q*q+o*o)*.2);}}
  if(kd.r>.3)L+=.25;gE=col*vec3(1.,.66,.36)*L*uNight*1.5;
  diffuseColor.rgb=col;}`],
    ['#include <roughnessmap_fragment>','float roughnessFactor=gR;'],['#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gE;']);};
  kinds.needsUpdate=true;
  const u0=-74,u1=250,v0=-230,v1=74,step=lite?3:2,nu=Math.round((u1-u0)/step),nv=Math.round((v1-v0)/step),pos:number[]=[],uv:number[]=[],idx:number[]=[];
  for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){const u=u0+i*step,v=v0+j*step,[x,z]=warp(u,v);pos.push(x,hill(u,v),z);uv.push(u,v);if(i<nu&&j<nv){const a=j*(nu+1)+i,b=a+1,c=a+nu+1,d=c+1;idx.push(a,c,b,b,c,d);}}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('aP',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();const ground=new THREE.Mesh(g,material);ground.receiveShadow=true;scene.add(ground);
  // The quay wall follows the shore.
  const line:[number,number][]=[],solve=(f:(value:number)=>number,a:number,b:number)=>{for(let k=0;k<30;k++){const m=(a+b)/2;if(f(m)>0)b=m;else a=m;}return (a+b)/2;};
  for(let v=-230;v<26;v+=2)line.push([solve(u=>shore(u,v),-90,-30),v]);for(let u=line[line.length-1][0]+.3;u<250;u+=1)line.push([u,solve(v=>-shore(u,v),10,80)]);
  const q:number[]=[],n:number[]=[],ix:number[]=[];line.forEach(([u,v],k)=>{const p=at3(u,v),t=at3(...line[Math.min(k+1,line.length-1)]).sub(at3(...line[Math.max(k-1,0)])).normalize();for(const y of [.32,-3]){q.push(p.x,y,p.z);n.push(-t.z,0,t.x);}if(k){const i=k*2;ix.push(i-2,i-1,i,i,i-1,i+1);}});
  const w=new THREE.BufferGeometry();w.setAttribute('position',new THREE.Float32BufferAttribute(q,3));w.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));w.setIndex(ix);const wall=new THREE.Mesh(w,new THREE.MeshStandardMaterial({color:'#8c8479',roughness:.95,side:THREE.DoubleSide}));wall.receiveShadow=true;scene.add(wall);
}

/** Glass that reflects the sky, with rooms behind it. */
export function facadeMaterial(U:Uniforms,kit:Kit){
  const facade=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.78,metalness:0}),{surfaces:s0,mean}=kit;
  facade.onBeforeCompile=s=>{Object.assign(s.uniforms,{uNight:U.night,uLit:U.lit,uGlow:U.glow,tT:{value:s0.brick},mT:{value:mean('brick')},tC:{value:s0.asphaltAerial},mC:{value:mean('asphaltAerial')}});
    s.vertexShader=splice(s.vertexShader,['#include <common>','#include <common>\nattribute vec2 aF;attribute vec4 aInfo;varying vec2 vF;varying vec3 vWp,vWn;flat varying vec4 vI;'],['#include <begin_vertex>','#include <begin_vertex>\nvF=aF;vI=aInfo;vWp=position;vWn=normal;']);
    s.fragmentShader=splice(s.fragmentShader,['#include <common>',`#include <common>
  varying vec2 vF;varying vec3 vWp,vWn;flat varying vec4 vI;uniform float uNight,uLit;uniform sampler2D uGlow,tT,tC;uniform vec3 mT,mC;${NOISE}
  float gG=0.,gRo=.78,gMe=0.;vec3 gE=vec3(0.),gJ=vec3(0.);`],['#include <color_fragment>',`#include <color_fragment>
  {float st=vI.y,sd=vI.x,glow=vI.z>=0.?texture2D(uGlow,vec2((vI.z+.5)/64.,.5)).r:0.;vec3 col=diffuseColor.rgb;
  if(st<5.5){
    vec2 c,m0,m1;float rm=1.;
    if(st<.5){c=vec2(.52,.88);m0=vec2(.03,.17);m1=vec2(.97,.985);rm=3.;}
    else if(st<1.5){c=vec2(1.35,.9);m0=vec2(.012,.3);m1=vec2(.988,.86);}
    else if(st<2.5){c=vec2(.86,.95);m0=vec2(.23,.22);m1=vec2(.77,.83);}
    else if(st<3.5){c=vec2(.4,.88);m0=vec2(.34,.1);m1=vec2(1.01,.98);rm=4.;}
    else {c=vec2(1.55,.82);m0=vec2(.07,.17);m1=vec2(.93,.9);}
    bool shop=vF.y<1.3;if(shop){c=vec2(1.8,1.3);m0=vec2(.04,.05);m1=vec2(.96,.72);rm=1.;}
    c.x=vI.w/max(1.,floor(vI.w/c.x+.5));
    vec2 q=vF/c,id=floor(q),f=fract(q),w=clamp(fwidth(q),.0008,.5);float far=smoothstep(.3,.85,max(w.x,w.y));
    vec2 a=smoothstep(m0-w,m0+w,f)*(1.-smoothstep(m1-w,m1+w,f));float win=mix(a.x*a.y,(min(m1.x,1.)-m0.x)*(m1.y-m0.y),far);
    vec2 rid=vec2(floor(id.x/rm),id.y);float fl=h21(vec2(id.y*3.7,sd*91.)),lit=shop?.9:clamp(uLit*(.3+1.5*fl*fl)*(.7+.6*sd)+glow*.4,0.,.97);
    float r=h21(rid+sd*vec2(173.,417.)),tone=h21(rid*1.7+sd*57.),on=mix(step(r,lit),lit,far);
    vec3 N=normalize(vWn),T=normalize(cross(N,vec3(0.,1.,0.))),rd=normalize(vWp-cameraPosition);vec3 dd=vec3(dot(rd,T),rd.y,max(-dot(rd,N),.06));
    vec2 cs=vec2(c.x*rm,c.y),p=vec2(mod(vF.x,cs.x),f.y*c.y);
    float tx=(dd.x>0.?cs.x-p.x:p.x)/max(abs(dd.x),.001),ty=(dd.y>0.?c.y-p.y:p.y)/max(abs(dd.y),.001),tz=1.6/dd.z,t=min(tx,min(ty,tz));
    float sh=t==tz?.6:t==ty?(dd.y>0.?1.35:.3):.42;sh*=exp(-t*.2);if(tone>.62&&!shop)sh=mix(sh,.75,step(1.-(tone-.55),f.y));sh=mix(sh,.6,far);
    vec3 lamp=mix(vec3(1.,.5,.2),vec3(1.,.79,.52),st<1.5||st>2.5?.35+.65*sd:tone*.6);if(shop)lamp=mix(vec3(1.,.62,.3),vec3(.95,.9,.85),tone);
    gE=win*on*sh*lamp*uNight*(shop?1.3:.85)*(.55+.9*tone);
    vec3 glass=mix(vec3(.34,.42,.5),col,.45);if(shop)glass=vec3(.3);
    float stain=.86+.2*vn(vec2(vF.x*1.7+sd*50.,vF.y*.22))+.06*vn(vF*6.);vec3 wall=(st<.5?mix(col*.42,vec3(.2,.23,.27),.4):col)*stain;
    if(st>1.5&&st<2.5||st>3.5){vec3 bt=texture2D(tT,vF*.7).rgb/mT,ct=texture2D(tC,vF*.12+sd).rgb/mC;wall*=mix(vec3(dot(bt,vec3(.33))),bt,.4)*mix(vec3(1.),ct,.6);}if(st>3.5&&!shop&&f.y<.17)wall=vec3(.72,.7,.67)*stain;
    float room=.5+.5*h21(rid*2.3+sd*7.);diffuseColor.rgb=mix(wall,glass*(1.02+.45*room),win);
    gG=win;gRo=mix(st<.5?.35:.82,.07,win);gMe=mix(st<.5||(st>2.5&&st<3.5)?.65:0.,.95,win);
    gJ=(T*(h21(id+sd*31.)-.5)+vec3(0.,1.,0.)*(h21(id*1.3+sd*77.)-.5))*.05*win*(1.-far);
    gE+=win*glow*vec3(.12,.3,.75)*.32+col*vec3(1.,.62,.34)*uNight*.3*exp(-vF.y*.3);
  }else if(st<10.5){if(st>9.5){diffuseColor.rgb*=.75+.4*fbm2(vWp.xz*1.6);gRo=.95;}}
  else{gE=mix(vec3(.55,.78,1.),col,.0)*(.12+uNight*.9)*(1.+glow*2.4);diffuseColor.rgb=vec3(.7);}
  }`],
    ['#include <roughnessmap_fragment>','float roughnessFactor=gRo;'],['#include <metalnessmap_fragment>','float metalnessFactor=gMe;'],
    ['#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(gJ,0.)).xyz);'],['#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gE;'],
    ['#include <opaque_fragment>','outgoingLight=min(max(outgoingLight,vec3(0.)),vec3(5.));\n#include <opaque_fragment>']);};return facade;
}

/** Far mountains on two rings. */
export function createRanges({scene,hourly}:Stage){
  const far=(radius:number,h:number,seed:number)=>{const n=220,p:number[]=[],ix:number[]=[];for(let k=0;k<=n;k++){const a=k/n*TAU,x=Math.cos(a)*radius,z=Math.sin(a)*radius,q=fbm(Math.cos(a)*5+seed,Math.sin(a)*5+seed),y=h*Math.max(.02,q-.28)*2;p.push(x,-3,z,x*1.02,y,z*1.02);if(k){const i=k*2;ix.push(i-2,i-1,i,i,i-1,i+1);}}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();const m=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,fog:false});scene.add(new THREE.Mesh(g,m));return m;};
  const ranges=[[far(1150,120,3),.82],[far(860,70,11),.62]] as const;hourly.push(now=>{for(const [m,k] of ranges)m.color.copy(now.fog).lerp(now.low,.25).multiplyScalar(k);});
}

/** Open water: a mirror on a computer, a plain reflecting surface on a phone. */
export function createWater({scene,lite,hourly,trash}:Stage){
  const S=256,d=new Uint8Array(S*S*4),waves:number[][]=[],r=rng(9);for(let k=0;k<30;k++)waves.push([Math.round((r()-.5)*(k<8?10:52)),Math.round((r()-.5)*(k<8?10:52)),r()*6.28,(k<8?1:.36)]);
  const H=new Float32Array(S*S);for(const [a,b,p,q] of waves)for(let y=0;y<S;y++)for(let x=0;x<S;x++)H[y*S+x]+=q*Math.sin((a*x+b*y)/S*TAU+p);const h=(x:number,y:number)=>H[(y&255)*S+(x&255)];
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){const v=V(-(h(x+1,y)-h(x-1,y))*.42,-(h(x,y+1)-h(x,y-1))*.42,1).normalize(),i=(y*S+x)*4;d[i]=(v.x*.5+.5)*255;d[i+1]=(v.y*.5+.5)*255;d[i+2]=(v.z*.5+.5)*255;d[i+3]=255;}
  const t=new THREE.DataTexture(d,S,S);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true;trash.push(t);
  const g=new THREE.PlaneGeometry(3600,3600),place=(m:THREE.Mesh)=>{m.rotation.x=-Math.PI/2;m.position.y=-1.5;scene.add(m);};
  if(lite){
    const m=new THREE.MeshStandardMaterial({roughness:.22,metalness:.45,normalMap:t,normalScale:new THREE.Vector2(.16,.16)});t.repeat.setScalar(150);place(new THREE.Mesh(g,m));hourly.push(now=>{m.color.copy(now.water).lerp(now.fog,.2);});
    return {step(dt:number){t.offset.x+=dt*.012;},every(_frames:number){},fresh(){}};
  }
  const water=new Water(g,{textureWidth:1024,textureHeight:1024,waterNormals:t,sunDirection:V(0,1,0),sunColor:0xffffff,waterColor:0x17324f,distortionScale:.7,fog:true}),u=(water.material as THREE.ShaderMaterial).uniforms;u.size.value=13;place(water);
  hourly.push(now=>{u.waterColor.value.copy(now.water);u.sunColor.value.copy(now.sunC).multiplyScalar(now.night>1?.35:.75);u.sunDirection.value.copy(now.sun);});
  // Small repeated things are left out of the mirror; on a slow device it is also redrawn less often.
  const mirror=water.onBeforeRender;let every=1,n=0;
  water.onBeforeRender=(...a)=>{if(n++%every)return;const hide=scene.children.filter(k=>(k as THREE.InstancedMesh).isInstancedMesh&&k.visible&&!k.userData.mirror);hide.forEach(k=>{k.visible=false;});mirror.apply(water,a);hide.forEach(k=>{k.visible=true;});};
  trash.push({dispose(){(u.mirrorSampler.value as THREE.Texture&{renderTarget?:THREE.WebGLRenderTarget}).renderTarget?.dispose();}});
  return {step(dt:number){u.time.value+=dt*.4;},every(frames:number){every=frames;},/** The next picture gets a new reflection, also where it is drawn less often: the view has jumped. */fresh(){n=0;}};
}
