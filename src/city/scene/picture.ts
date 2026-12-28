import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import type {Pass} from 'three/addons/postprocessing/Pass.js';
import type {Stage} from './look';

/** Turns the scene into the picture on the screen: bloom and colour on a computer, drawn straight on a phone. */
export function createPicture({renderer,scene,camera,lite,now,U}:Stage){
  let level=0,composer:EffectComposer|null=null,bloom:UnrealBloomPass|null=null,grade:ShaderPass|null=null,shade:Pass|null=null;
  if(!lite){
    composer=new EffectComposer(renderer,new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType,samples:4}));bloom=new UnrealBloomPass(new THREE.Vector2(4,4),.4,.6,1);
    grade=new ShaderPass({uniforms:{tDiffuse:{value:null},t:{value:0}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform sampler2D tDiffuse;uniform float t;varying vec2 u;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+t)*43758.5453);}void main(){vec3 c=texture2D(tDiffuse,u).rgb;float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.06);c=mix(c,c*c*(3.-2.*c),.22);c*=mix(.78,1.,smoothstep(1.05,.35,length((u-.5)*vec2(1.05,1.))));c+=(h(gl_FragCoord.xy)-.5)*.018;gl_FragColor=vec4(c,1.);}'});
    for(const pass of [new RenderPass(scene,camera),bloom,new OutputPass(),grade])composer.addPass(pass);
  }
  function resize(){
    const w=innerWidth,h=innerHeight,p=Math.min(devicePixelRatio,(lite?[1.6,1.25,1,.85]:[1.75,1,1,.8])[level]);renderer.setPixelRatio(p);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();if(composer){composer.setPixelRatio(p);composer.setSize(w,h);}
  }
  return {resize,passes:()=>composer?.passes.length??0,
    draw(near:number){if(!composer)return renderer.render(scene,camera);bloom!.strength=now.bloom*(1-.75*near);grade!.uniforms.t.value=U.time.value%7;composer.render();},
    /** Compiles for the target that the scene is really drawn into. */
    async compile(what:THREE.Object3D=scene){if(composer)renderer.setRenderTarget(composer.renderTarget1);const done=renderer.compileAsync(what,camera,scene);renderer.setRenderTarget(null);await done;},
    /** The soft shadow in corners arrives later and only for the best quality. */
    addShade(make:()=>Pass){if(!composer||level)return;shade=make();composer.insertPass(shade,1);resize();},
    setLevel(next:number){
      level=next;if(composer&&bloom){if(shade)shade.enabled=!level;const samples=level>2?0:level>1?2:4;for(const t of [composer.renderTarget1,composer.renderTarget2])if(t.samples!==samples){t.samples=samples;t.dispose();}bloom.enabled=level<3;}resize();
    },
    dispose(){if(!composer)return;for(const pass of composer.passes)pass.dispose();composer.dispose();}};
}
