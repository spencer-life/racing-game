import * as T from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

// A cylindrical cyclorama with a brushed floor. The reflected view is sampled
// across a small blurry footprint so that the car doesn't sit on a perfect mirror.
export function stage(scene, low) {
  const wall = new T.Mesh(
    new T.CylinderGeometry(13, 13, 16, 128, 1, true),
    new T.ShaderMaterial({
      side: T.BackSide,
      vertexShader: `varying vec3 pos;void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 pos;
      void main(){
        float h=pos.y+7.98;
        float a=atan(pos.x,pos.z);
        float key=pow(max(0.,cos(a+.9)),4.);
        float halo=exp(-pow(abs(h-.3)*.39,1.65));
        vec3 c=vec3(.009,.011,.017)+vec3(.061,.078,.11)*halo*(.36+key);
        float wall=smoothstep(.006,.03,abs(sin(a*15.)));
        c*=.92+.08*wall;
        float tube=exp(-abs(h-.15)*38.);
        c+=vec3(1.,.22,.078)*(tube*.65+.045*exp(-abs(h-.15)*3.))*(.15+.85*wall);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  );
  wall.position.y = 7.98;
  scene.add(wall);
  const shader = {
    uniforms: Reflector.ReflectorShader.uniforms,
    vertexShader: `uniform mat4 textureMatrix;varying vec4 uv4;varying vec2 world;
    void main(){world=position.xy;uv4=textureMatrix*vec4(position,1.);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec4 uv4; varying vec2 world;
    float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
    void main(){
      float r=length(world),noise=hash(gl_FragCoord.xy);
      float shine=.28*exp(-r*.165);
      vec2 p=uv4.xy/uv4.w;
      vec3 mirror=vec3(0.);
      for(int i=0;i<9;i++){
        float a=float(i)*2.4+noise*6.28;
        mirror+=min(texture2D(tDiffuse,p+vec2(cos(a),sin(a)*2.)*.0016*float(i)).rgb,vec3(1.4))/9.;
      }
      float highlight=exp(-length(world-vec2(-1.,2.))*.41);
      vec3 base=vec3(.019,.022,.029)+highlight*vec3(.17,.195,.24);
      float arc=abs(r-3.48);
      base+=vec3(.06,.067,.079)*(1.-smoothstep(.005,.015,arc));
      base+=(noise-.5)*.006;
      gl_FragColor=vec4(base+shine*mirror,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  };
  const plane = new T.PlaneGeometry(32, 32);
  const floor = low
    ? new T.Mesh(plane, new T.MeshStandardMaterial({ color: 0x424856, roughness: 0.47, metalness: 0.34 }))
    : new Reflector(plane, { textureWidth: 800, textureHeight: 480, multisample: 0, shader });
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.004;
  floor.receiveShadow = true;
  scene.add(floor);
}
