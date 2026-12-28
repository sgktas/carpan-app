/** Opens models.bin. Its bytes are sorted by kind (see `streams`), because the same models then travel in 0.66 MB instead of 1.12. */
export type Raw={p:Float32Array;n:Float32Array;u:Float32Array;c:Float32Array;x:Uint32Array};
/** Of each model: corners, triangle corners, size of one position step, size of one picture step. */
export type Packed={mesh:Record<string,[number,number,number,number]>;/** Lengths: position low and high, direction, picture low and high, colour, triangle low and high. */streams:number[]};

export function unpack(bytes:Uint8Array,{mesh,streams}:Packed):(name:string)=>Raw{
  let at=0;const [pl,ph,dir,ul,uh,colour,xl,xh]=streams.map(length=>bytes.subarray(at,at+=length)),start:Record<string,[number,number]>={};
  let corners=0,indexes=0;for(const [name,[nv,ni]] of Object.entries(mesh)){start[name]=[corners,indexes];corners+=nv;indexes+=ni;}
  const signed=(v:number,bits:number)=>v<<32-bits>>32-bits;
  return name=>{
    const [nv,ni,ps,us]=mesh[name],[first,from]=start[name],p=new Float32Array(nv*3),n=new Float32Array(nv*3),u=new Float32Array(nv*2),c=new Float32Array(nv*3),x=new Uint32Array(ni);
    for(let k=0;k<3;k++)for(let i=0,q=first*3+k*nv,v=0;i<nv;i++,q++){
      // Each position is written as the step from the one before it, with the sign in the lowest bit.
      const z=pl[q]|ph[q]<<8;v=signed(v+(z>>>1^-(z&1)),16);p[i*3+k]=v*ps;c[i*3+k]=colour[q]/255;if(k<2)u[i*2+k]=signed(ul[first*2+k*nv+i]|uh[first*2+k*nv+i]<<8,16)*us;
    }
    // A direction is a point on an octahedron that was folded flat: two numbers instead of three.
    for(let i=0;i<nv;i++){let a=signed(dir[first*2+i],8)/127,b=signed(dir[first*2+nv+i],8)/127;const d=1-Math.abs(a)-Math.abs(b);if(d<0){const t=a;a=(1-Math.abs(b))*(t<0?-1:1);b=(1-Math.abs(t))*(b<0?-1:1);}const l=Math.hypot(a,b,d);n[i*3]=a/l;n[i*3+1]=b/l;n[i*3+2]=d/l;}
    // Zero is a corner not seen yet; any other number counts back from the newest one.
    for(let i=0,top=0;i<ni;i++){const back=xl[from+i]|xh[from+i]<<8;x[i]=back?top-back:top++;}
    return {p,n,u,c,x};
  };
}
