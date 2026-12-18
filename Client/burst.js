import * as T from 'three'

const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))
const randomColor=[0x34e8ff,0xb7faff,0x547fff,0xff73a5,0xeefeff]
const smooth=(a,b,t)=>{
  const x=clamp((t-a)/(b-a))
  return x*x*(3-2*x)
}
const tint=color=>{
  const value=new T.Color(color)
  return [value.r,value.g,value.b]
}

export function ignition(){
 const state={coil:0,snap:0,flash:0,age:10,firing:false,launch:false}
 let elapsed=10,held=false,armed=false

 function reset(){
  elapsed=10;held=false;armed=false
  state.coil=0
 }
 function update(dt,key){
  if(key&&!held){
   elapsed=0;armed=true
  }else if(!key&&armed){
   elapsed=10;armed=false
  }
  held=key
  elapsed=Math.min(10,elapsed+dt)
  const age=elapsed-.36

  state.age=age
  state.launch=armed&&age>=.11
  if(state.launch)armed=false
  state.firing=age>=.11&&key
  state.coil=elapsed>=10?state.coil*Math.exp(-dt*16):smooth(0,.12,elapsed)*(1-smooth(.31,.57,elapsed))
  state.snap=smooth(.11,.25,age)*(1-smooth(.38,.70,age))
  state.flash=smooth(.105,.155,age)*(1-smooth(.23,.48,age))
  return state
 }
 return {reset,update}
}

function plumeMaterial(time,color,side){
 return new T.ShaderMaterial({
  transparent:true,
  depthTest:true,
  depthWrite:false,
  side:T.DoubleSide,
  blending:T.AdditiveBlending,
  uniforms:{time:{value:0},birth:{value:-99},origin:{value:new T.Vector3()},forward:{value:new T.Vector3(0,0,1)},right:{value:new T.Vector3(1,0,0)},up:{value:new T.Vector3(0,1,0)},hue:{value:new T.Vector3(...tint(color))},side:{value:side}},
  vertexShader:`
   uniform float time,birth,side;
   uniform vec3 origin,forward,right,up;
   varying vec2 uvWake;
   varying float living;
   void main(){
    uvWake=uv;
    float age=time-birth;
    living=1.-smoothstep(.96,1.43,age);
    float u=uv.y;
    float lateral=position.x;
    float distance=max(age,0.)*(13.+4.*clamp(side*side,0.,1.));
    float turbulence=sin(u*12.-age*16.+side*2.)*.19+sin(u*23.+age*25.)*.075;
    float width=(.24+age*.22)*(1.-u*.76);
    vec3 point=origin+forward*(distance*u)
      +right*(lateral*width+turbulence*u)
      +up*(sin(u*10.-age*12.+side)*u*(.12+age*.14)+lateral*.11*u);
    vec4 mv=modelViewMatrix*vec4(point,1.);
    gl_Position=projectionMatrix*mv;
   }
  `,
  fragmentShader:`
   uniform float time,birth;
   uniform vec3 hue;
   varying vec2 uvWake;
   varying float living;
   void main(){
    float age=time-birth;
    float u=uvWake.y;
    float edge=abs(uvWake.x*2.-1.);
    float core=1.-smoothstep(.02,.72,edge);
    float taper=smoothstep(0.,.13,u)*(1.-.62*smoothstep(.70,1.,u));
    float grain=.78+.22*sin(u*81.-age*31.+edge*6.);
    vec3 colour=mix(hue,vec3(.43,.21,1.),smoothstep(.57,1.,edge)*.49+u*.13);
    colour=mix(colour,vec3(.91,.98,1.),core*.59);
    float alpha=living*taper*grain*(.12+.30*core+.08*edge)*exp(-age*.42);
    gl_FragColor=vec4(colour,alpha);
   }
  `,
  forceSinglePass:true
 })
}

export function exhaust(scene,motors){
 const clock={value:0}
 const forward=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3()
 const origin=new T.Vector3(),quaternion=new T.Quaternion()
 const localForward=new T.Vector3(0,0,1),localRight=new T.Vector3(1,0,0),localUp=new T.Vector3(0,1,0)
 const spawned=[]
 let sequence=0

 const emitters=motors.map(({s,nozzle})=>{
  const rings=[0,1,2].map(i=>{
   const hue=i===1?(s<0?0xff3c88:0x9a58ff):i===2?0xe8fdff:(s<0?0x20dfff:0x47a3ff)
   const material=new T.MeshBasicMaterial({
    color:hue,transparent:true,opacity:0,
    blending:T.AdditiveBlending,depthTest:true,depthWrite:false,
    side:T.DoubleSide,toneMapped:false
   })
   const ring=new T.Mesh(new T.TorusGeometry(1,.024,8,60),material)
   ring.frustumCulled=false
   ring.renderOrder=14
   ring.visible=false
   nozzle.add(ring)
   return {ring,index:i}
  })

  const wakeGeometry=new T.PlaneGeometry(2,1,2,34)
  const wakes=Array.from({length:2},(_,i)=>{
   const material=plumeMaterial(clock,s<0?0x37dfff:0x688cff,s+i*.41)
   const mesh=new T.Mesh(wakeGeometry,material)
   mesh.visible=false
   mesh.frustumCulled=false
   mesh.renderOrder=13
   scene.add(mesh)
   return mesh
  })

  const count=96,total=count*3
  const geometry=new T.BufferGeometry()
  const position=new Float32Array(total*3)
  const velocity=new Float32Array(total*3)
  const colours=new Float32Array(total*3)
  const birth=new Float32Array(total).fill(-100)
  const lifetime=new Float32Array(total)
  const size=new Float32Array(total)
  geometry.setAttribute('position',new T.BufferAttribute(position,3))
  geometry.setAttribute('aVelocity',new T.BufferAttribute(velocity,3))
  geometry.setAttribute('aColor',new T.BufferAttribute(colours,3))
  geometry.setAttribute('aBirth',new T.BufferAttribute(birth,1))
  geometry.setAttribute('aLife',new T.BufferAttribute(lifetime,1))
  geometry.setAttribute('aSize',new T.BufferAttribute(size,1))
  const material=new T.ShaderMaterial({
   uniforms:{time:clock},transparent:true,depthTest:true,depthWrite:false,
   blending:T.AdditiveBlending,vertexColors:true,forceSinglePass:true,
   vertexShader:`
    attribute vec3 aColor;
    attribute vec3 aVelocity;
    attribute float aBirth,aLife,aSize;
    uniform float time;
    varying vec3 vColor;
    varying float vAlpha;
    void main(){
     float age=time-aBirth;
     float life=max(aLife,.01);
     float q=clamp(age/life,0.,1.);
     vec3 p=position+aVelocity*max(age,0.);
     p.x+=sin(age*17.+position.y*4.)*age*.11;
     p.y+=cos(age*13.+position.x*3.)*age*.10;
     vec4 mv=modelViewMatrix*vec4(p,1.);
     gl_Position=projectionMatrix*mv;
     gl_PointSize=clamp(aSize*(188./max(4.,-mv.z))*(1.-q*.46),1.,28.);
     vColor=aColor;
     vAlpha=step(0.,age)*(1.-smoothstep(life*.37,life,q*life));
    }
   `,
   fragmentShader:`
    varying vec3 vColor;
    varying float vAlpha;
    void main(){
     float d=length(gl_PointCoord-.5)*2.;
     float core=1.-smoothstep(.04,.90,d);
     gl_FragColor=vec4(vColor,vAlpha*core*.94);
    }
   `
  })
  const sparks=new T.Points(geometry,material)
  sparks.frustumCulled=false
  sparks.renderOrder=15
  scene.add(sparks)
  return {s,nozzle,rings,wakes,geometry,position,velocity,colours,birth,lifetime,size,count,spawned:null}
 })

 function trigger(time){
  scene.updateMatrixWorld(true)
  for(const emitter of emitters){
   emitter.nozzle.getWorldPosition(origin)
   emitter.nozzle.getWorldQuaternion(quaternion)
   forward.copy(localForward).applyQuaternion(quaternion).normalize()
   right.copy(localRight).applyQuaternion(quaternion).normalize()
   up.copy(localUp).applyQuaternion(quaternion).normalize()

   emitter.spawned=time
   const slot=sequence%3,offset=slot*emitter.count
   for(let i=0;i<emitter.count;i++){
    const idx=offset+i,k=idx*3
    const angle=Math.random()*Math.PI*2
    const radius=Math.sqrt(Math.random())*.24
    const drift=2.4+Math.random()*6.5
    const initial=origin.clone()
      .addScaledVector(right,Math.cos(angle)*radius)
      .addScaledVector(up,Math.sin(angle)*radius)
      .addScaledVector(forward,Math.random()*.18)
    emitter.position[k]=initial.x
    emitter.position[k+1]=initial.y
    emitter.position[k+2]=initial.z
    const velocity=forward.clone().multiplyScalar(7.5+Math.random()*12)
      .addScaledVector(right,Math.cos(angle)*drift)
      .addScaledVector(up,Math.sin(angle)*drift)
    emitter.velocity[k]=velocity.x
    emitter.velocity[k+1]=velocity.y
    emitter.velocity[k+2]=velocity.z
    const hue=new T.Color(randomColor[Math.floor(Math.random()*randomColor.length)])
    emitter.colours[k]=hue.r
    emitter.colours[k+1]=hue.g
    emitter.colours[k+2]=hue.b
    emitter.birth[idx]=time+Math.random()*.12
    emitter.lifetime[idx]=.56+Math.random()*.64
    emitter.size[idx]=.12+Math.random()*.24
   }
   for(const attribute of ['position','aVelocity','aColor','aBirth','aLife','aSize']){
    emitter.geometry.attributes[attribute].needsUpdate=true
   }
   emitter.wakes.forEach((mesh,i)=>{
    mesh.material.uniforms.time.value=time
    mesh.material.uniforms.birth.value=time
    mesh.material.uniforms.origin.value.copy(origin).addScaledVector(up,(i-.5)*.055)
    mesh.material.uniforms.forward.value.copy(forward)
    mesh.material.uniforms.right.value.copy(right)
    mesh.material.uniforms.up.value.copy(up)
    mesh.visible=true
   })
   emitter.rings.forEach(({ring,index})=>{
    ring.userData.start=time
    ring.userData.delay=[0,.057,.132][index]
    ring.userData.duration=[.67,.76,.88][index]
    ring.material.opacity=0
    ring.visible=true
   })
   emitter.spawned=slot
  }
  sequence++
 }

 function update(time,action){
  clock.value=time
  if(action.launch)trigger(time)
  for(const {rings,wakes,geometry,spawned} of emitters){
   if(spawned!==null){
    const age=time-wakes[0].material.uniforms.birth.value
    for(const mesh of wakes){mesh.material.uniforms.time.value=time}
    for(const {ring,index} of rings){
     const elapsed=time-ring.userData.start-ring.userData.delay
     const q=elapsed/ring.userData.duration
     ring.visible=q>=0&&q<1.03
     if(ring.visible){
      const progress=smooth(0,1,q)
      const radius=.105+progress*(index===2?1.64:1.35)
      ring.position.z=-.035-progress*.61-index*.012
      ring.scale.setScalar(radius)
      ring.material.opacity=(index===2?.43:.72)*Math.pow(Math.max(0,1-q),1.35)*(.84+.16*Math.sin(time*39+index))
     }
    }
    if(age>1.5){
     for(const mesh of wakes)mesh.visible=false
    }
   }
  }
 }
 return {update}
}
