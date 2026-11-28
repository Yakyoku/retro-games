import * as T from 'three';

// Full-resolution linear-light capture, followed by one depth-aware lens pass.
// The XR renderer bypasses both the render target and this pass.
export function makeOptics(renderer,camera){
 const target=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,depthBuffer:true,stencilBuffer:false,generateMipmaps:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
 target.depthTexture=new T.DepthTexture(4,4,T.UnsignedIntType);
 const u={image:{value:target.texture},depth:{value:target.depthTexture},stepUV:{value:new T.Vector2(.25,.25)},focal:{value:6},aperture:{value:.42},thermal:{value:0},clock:{value:0},nearClip:{value:camera.near},farClip:{value:camera.far}};
 const material=new T.ShaderMaterial({
  uniforms:u,depthTest:false,depthWrite:false,
  vertexShader:`varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`varying vec2 vUv;uniform sampler2D image,depth;uniform vec2 stepUV;uniform float focal,aperture,thermal,clock,nearClip,farClip;
  float viewZ(vec2 uv){float d=texture2D(depth,uv).r;return nearClip*farClip/(farClip-d*(farClip-nearClip));}
  void main(){
   vec2 uv=vUv;vec3 pre=texture2D(image,uv).rgb;
   // Distort a narrow halo around incandescent seams, leaving the hull steady.
   float heat=thermal*smoothstep(.65,2.15,pre.r)*smoothstep(.14,.96,pre.r-pre.g);
   uv+=stepUV*heat*vec2(.8*sin(uv.y*138.+clock*2.3),.45*cos(uv.x*149.+clock*1.9));
   float z=viewZ(uv),coc=min(abs(z-focal)/max(z,.1),3.2)*aperture;
   vec3 center=texture2D(image,uv).rgb,soft=center,glare=vec3(0.);float weight=1.,shadow=0.;
   // Vogel-disc positions keep the lens isotropic at each supported resolution.
   for(int i=0;i<8;i++){
    float f=float(i)+.5,angle=f*2.399963;vec2 dir=vec2(cos(angle),sin(angle))*sqrt(f/8.);
    vec2 tap=uv+dir*stepUV*coc;float neighbor=viewZ(tap);
    float w=1.-smoothstep(.1,2.5,max(0.,z-neighbor));
    soft+=texture2D(image,tap).rgb*w;weight+=w;
    vec3 highlight=texture2D(image,uv+dir*stepUV*7.5).rgb;
    glare+=highlight*smoothstep(1.8,4.,dot(highlight,vec3(.24,.68,.08)));
    float dz=z-viewZ(uv+dir*stepUV*4.7);shadow+=smoothstep(.035,.22,dz)*(1.-smoothstep(.30,1.0,dz));
   }
   vec3 color=soft/weight*(1.-shadow*.019)+glare*.0038;
   gl_FragColor=vec4(color,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`
 });
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
 const screen=new T.Scene(),quad=new T.Mesh(g,material);quad.frustumCulled=false;screen.add(quad);
 const lens=new T.Camera();
 function resize(w,h,ratio){const x=Math.max(1,Math.round(w*ratio)),y=Math.max(1,Math.round(h*ratio));target.setSize(x,y);u.stepUV.value.set(1/x,1/y);}
 function draw(scene){
  renderer.setRenderTarget(target);renderer.render(scene,camera);
  renderer.setRenderTarget(null);renderer.render(screen,lens);
 }
 return {u,resize,draw};
}
