import * as T from 'three'
import {bendShader,metroBend} from './route.js'
let seed=9200001
const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
const pick=a=>a[Math.floor(rnd()*a.length)]
const frac=(a,b)=>a+rnd()*(b-a)
const floor=Math.floor
const colors=['#36f5ff','#3fb4ff','#fc1768','#da4bff','#7176ff','#ff734d']
function cityAtlas(){
 const tex=document.createElement('canvas')
 tex.width=tex.height=2048
 const c=tex.getContext('2d')
 c.fillStyle='#111225';c.fillRect(0,0,2048,2048)
 for(let i=0;i<12;i++){
  c.save()
  c.translate((i%4)*512,Math.floor(i/4)*512)
  let base=pick(['#131329','#18142b','#191932','#10203b','#0e1125','#101732'])
  c.fillStyle=base;c.fillRect(0,0,512,512)
  let accent=colors[i%6],win=pick([accent,accent,'#ffb873','#91cfff','#32c7ff'])
  for(let j=0;j<230;j++){
    c.fillStyle=pick(['#00011c55','#00000a77','#55588128','#897caa16'])
    c.fillRect(rnd()*512,rnd()*512,frac(1,62),frac(18,244))
  }
  let dy=pick([8,11,13,16,24,19]),nx=pick([17,24,29,40,32,13]),dx=488/nx
  for(let y=3;y<510-dy;y+=dy){
    let chance=rnd()**2*frac(.36,.89),g=rnd(),col=rnd()<.2?accent:win
    if(g<.07){c.fillStyle='#000418';c.fillRect(0,y,512,dy);continue}
    if(g>.91){c.fillStyle='#686d9e55';c.fillRect(0,y,512,1)}
    for(let j=0;j<nx;j++){
      let x=j*dx+11,h=dy*(i%2?.43:.23)
      let lit=rnd()<chance
      c.fillStyle=lit?pick([col,col,col,'#b8caf9']):'#050724'
      c.globalAlpha=lit?frac(.34,1):.82
      c.fillRect(x,y,.72*dx,h)
      if(lit){
        c.globalAlpha=.1;c.fillRect(x-3,y-3,.72*dx+6,h+6)
        c.globalAlpha=.24;c.fillStyle='#ffffff';c.fillRect(x,y,dx*.67,h*.37)
      }
      c.globalAlpha=1
    }
  }
  for(let j=0;j<10;j++){
    let x=8+rnd()*491,y=rnd()*385,h=frac(41,382),w=frac(3,18)
    c.fillStyle=pick(['#101326','#12122d','#0d0c1b','#252040'])
    c.fillRect(x,y,w,h)
    c.fillStyle='#504a6844';c.fillRect(x,y,1,h)
  }
  for(let j=0;j<4;j++){
    c.fillStyle='#08091c';c.fillRect(j*128,0,5,512)
    c.fillStyle='#37466e';c.fillRect(5+j*128,0,1,512)
  }
  if(i%4!==2){
    c.shadowBlur=12;c.shadowColor=accent;c.fillStyle=accent
    for(let j=0;j<2;j++)c.fillRect(i%2?492-9*j:15+9*j,11,4,frac(60,363))
    c.shadowBlur=0
  }
  c.fillStyle=accent;c.fillRect(10,9,492,i%3===1?4:1)
  c.fillStyle='#060818';c.fillRect(0,0,512,7);c.fillRect(0,507,512,5)
  c.restore()
 }
 const signs=['星港','夜航','光速','星軌','雲端','零界','星河','極光']
 signs.forEach((str,i)=>{
  c.save();c.translate(i*256,1536)
  const hue=pick(['#08e3ff','#ff1059','#df33ff','#0bf4eb'])
  c.fillStyle='#090e20';c.fillRect(0,0,256,512)
  c.shadowBlur=24;c.shadowColor=hue;c.lineWidth=4;c.strokeStyle=hue
  c.strokeRect(13,9,230,494)
  c.textAlign='center'
  c.font='900 147px Microsoft YaHei, sans-serif'
  c.fillStyle=hue
  for(let j=0;j<2;j++){
    c.fillText(str[j],128,209+j*161)
    c.strokeStyle='#fffad4';c.lineWidth=2;c.strokeText(str[j],128,209+j*161)
  }
  c.fillStyle='#f5efff';c.font='900 28px Arial';c.fillText(' N E O  /  0'+(i+1),128,459)
  c.fillStyle=hue
  for(let j=0;j<12;j++)c.fillRect(40+15*j,39,9,14)
  c.fillRect(44,401,168,3)
  c.shadowBlur=0
  for(let j=0;j<512;j+=4){c.fillStyle='rgba(0,0,22,.22)';c.fillRect(0,j,256,1)}
  c.restore()
 })
 let a=new T.CanvasTexture(tex)
 a.anisotropy=4;a.minFilter=T.LinearMipMapLinearFilter
 return a
}
const vert=`
${bendShader}
attribute vec3 color;
varying vec3 vTint;
varying vec2 vUv;
varying vec3 vPos;
void main(){
  vTint=color;
  vUv=uv;
  vec3 local=(modelMatrix*vec4(position,1.)).xyz;
  vec4 p=viewMatrix*vec4(bend(local),1.);
  vPos=p.xyz;
  gl_Position=projectionMatrix*p;
}`
const frag=`
uniform sampler2D facades;
varying vec3 vTint;
varying vec2 vUv;
varying vec3 vPos;
void main(){
 float dist=length(vPos);
 vec3 c=vTint;
 if(vUv.x>=0.)c*=texture2D(facades,vUv).rgb;
 float mist=1.-exp(-pow(max(dist/498.,0.),1.62));
 float mid=exp(-abs(vPos.x/dist-.142)*3.6);
 float a=smoothstep(75.,770.,dist);
 vec3 fog=mix(vec3(.145,.144,.403),vec3(.66,.32,.669),a*.86)+vec3(.48,.18,.04)*mid*a;
 fog+=vec3(.045,.137,.192)*exp(-abs(vPos.y/dist+.125)*4.)*(1.-a);
 fog*=1.-.52*smoothstep(.06,.54,-vPos.y/dist);
 c=mix(c,fog,mist);
 c+=vec3(.058,.003,.074)*exp(-abs(vPos.y/dist+.14)*7.)*smoothstep(20.,110.,dist);
 float fade=1.-smoothstep(651.,804.,dist);
 gl_FragColor=vec4(pow(max((c+.055)/1.055,vec3(.0)),vec3(2.4)),fade);
}`
const rgb=c=>typeof c==='number'?[(c>>16)/255,(c>>8&255)/255,(c&255)/255]:c
const fade=(c,f)=>rgb(c).map(i=>i*f)
const glow=[0x31edff,0x62bfff,0xfd1d69,0xdf5aff,0x7276ff,0xff7a4e]
export function district(world,metro=false){
 seed=9200001
 const shader=metro?vert.replace(bendShader,metroBend):vert
 const material=new T.ShaderMaterial({vertexShader:shader,fragmentShader:frag,uniforms:{phase:{value:0},facades:{value:cityAtlas()}},side:T.DoubleSide,transparent:true,forceSinglePass:true})
 const chunks=[],step=120,count=20
 for(let n=0;n<count;n++){
    let pos=[],tints=[],uvs=[],indices=[]
    const quad=(a,b,c,d,tint,ti=-1)=>{
       let t=rgb(tint)
       const idx=pos.length/3
       pos.push(...a,...b,...c,...d)
       tints.push(...t,...t,...t,...t)
       indices.push(idx,idx+1,idx+2,idx+2,idx+3,idx)
       let w=ti<12?.25:.125,u=ti<12?ti%4*.25:(ti-12)*.125,y=ti<12?.75-floor(ti/4)*.25:0
       if(ti<0)u=-1
       uvs.push(u+.003,y+.003,u+w-.003,y+.003,u+w-.003,y+.247,u+.003,y+.247)
    }
    function block(x,z,w,d,top,bot,tint,side,roof,t=-1,u=t){
      const a=x-w*.5,b=x+w*.5,c=z-d*.5,e=z+d*.5
      const wall=(ax,az,bx,bz,hue,tex)=>{
        let m=tex<0?1:Math.min(5,Math.max(1,Math.round((top-bot)/(1.8*(w+d)*.5))))
        for(let k=0;k<m;k++){
          let q=bot+(top-bot)*k/m,j=bot+(top-bot)*(k+1)/m
          quad([ax,q,az],[bx,q,bz],[bx,j,bz],[ax,j,az],hue,tex)
        }
      }
      wall(a,e,b,e,tint,t)
      wall(b,c,a,c,tint,t)
      if(a<30)wall(b,e,b,c,side,u)
      if(b>-30)wall(a,c,a,e,side,u)
      quad([a,top,c],[b,top,c],[b,top,e],[a,top,e],roof)
      if(bot>-30)quad([a,bot,c],[b,bot,c],[b,bot,e],[a,bot,e],0x090d20)
    }
    const solid=(x,z,w,d,t,b,col)=>block(x,z,w,d,t,b,col,fade(col,.71),fade(col,1.26))
    const beam=(x,z,w,d,t,b,col)=>block(x,z,w,d,t,b,col,col,col)
    const tone=[0x1e1935,0x162443,0x13192e,0x1c1b32,0x0e1122,0x241937]
    function tower(x,z,w,d,y,b,detail,sign=false){
      let accent=pick(glow),ink=pick(tone),f=frac(.56,.98),face=floor(12*rnd()),side=floor(12*rnd())
      block(x,z,w,d,y,b,[f*.88,f*.88,f],[f+.08,f+.075,f+.16],fade(ink,1.54),face,side)
      const s=x>0?1:-1
      let h=frac(.08,.22)*w
      solid(x,z,w*1.04,d*1.04,y+h,y,ink)
      beam(x,z,w*1.048,d*1.047,y+h*.74,y+h*.74-w*.013,accent)
      solid(x,z,w*.73,d*.68,y+h+w*.18,y+h,0x14172c)
      if(!detail)return
      let ax=x-s*w*.49,az=z+d*.5
      let rise=frac(.13,.54)*w
      solid(x,z,w*frac(.3,.7),d*.48,y+h+rise,y+h+.14*w,pick(tone))
      for(let j=0;j<3;j++){
        let tx=x+frac(-.22,.22)*w,tz=z+frac(-.16,.16)*d,hi=y+h+rise+w*frac(.17,.71),r=frac(.008,.019)*w
        solid(tx,tz,r,r,hi,y+h,0x27203a)
        beam(tx,tz,r*1.58,r*1.5,hi+r*2.5,hi,0xff3354)
        if(j===0)solid(tx,tz,r*5,r*5,hi*.42+(y+h+rise)*.58,y+h,0x211f3b)
      }
      for(let j=0;j<3;j++){
        let dd=w*frac(.07,.18),xx=x+w*(j*.42-.42),hh=y-w*frac(.22,2.11)
        solid(xx,az,dd,.05*w,y,hh,ink)
        if(rnd()<.77)beam(xx,az+.03*w,dd*.19,.016*w,y-.04*w,hh,accent)
      }
      for(let j=0;j<2;j++){
        let ledge=y-w*frac(.27,1.83),w2=w*frac(.5,.925),z2=z+d*frac(-.03,.02)
        solid(ax,z2,.136*w,w2,ledge,ledge-.064*w,0x161527)
        beam(ax-s*w*.07,z2,.021*w,w2,ledge-.013*w,ledge-.028*w,j?accent:0x55b5ff)
      }
      if(sign){
        let p=x-s*w*.345,q=z+d*.55,cy=y-w*.22,sw=w*.47,sh=w*.97
        solid(p,q,sw*1.09,w*.069,cy+.027*w,cy-sh-.025*w,0x151126)
        quad([p-sw*.5,cy-sh,q+.039*w],[p+sw*.5,cy-sh,q+.039*w],[p+sw*.5,cy,q+.039*w],[p-sw*.5,cy,q+.039*w], [1.42,1.38,1.38],12+floor(rnd()*8))
      }
    }
    for(let s of [-1,1]){
      // a winding margin between skyline and flight corridor
      for(let band=0;band<4;band++){
        let z=-4
        while(z>-120){
          const w=frac(10,24)+band*4.5,d=frac(10,24)+band*3.5
          let x=(metro?22:47)+band*(metro?32:39)+w*.5+frac(0,8)
          let top=band===0?-frac(13,41):frac(-25,22)+band*2
          if(band>0&&rnd()<.26)top+=frac(7,36)
          if(band===0&&rnd()<.22)top=frac(-6,11)
          top=top*.83-6-(s<0?14:0)+17*Math.sin(n*1.55+s*1.4)+Math.cos(1.1*n)*11
          if((n%5===2||n%7===3)&&band===1)top+=32
          if(band===0&&n%6===4)top+=18
          if(metro){
            top=band===0?frac(24,112):frac(60,185)
            if(band===0&&rnd()<.24)top=-21
          }
          tower(s*x,z-d/2,w,d,top,-162,band<3,band<2&&rnd()<.43)
          z-=d+frac(1,6)
        }
      }
      for(let i=0;i<25;i++){
        let x=frac(150,563),w=frac(18,59),z=frac(-119,-1)
        tower(s*x,z,w,frac(18,43),frac(-30,34),-116,false)
      }
      for(let j=0;j<10;j++){
        let w=frac(5,11),d=frac(7,16)
        let x=frac(18,40),top=frac(-103,-51),z=-12*j
        tower(s*x,z,w,d,top,-165,false)
      }
      if(metro){
        // Cantilevered holographic marquees and floor-to-roof service strips.
        const accent=s>0?0xff2774:0x25eaff
        for(let k=0;k<3;k++){
          let z=-20-40*k
          beam(s*21,z,.22,.38,42,-51,accent)
          solid(s*21,z-1,.7,1.4,65,-60,0x10162f)
          if((n+k+s)%3===0){
            const y=8+7*s
            solid(s*21,z,6,1,y+9,y-10,0x090d20)
            quad([s*21-3,y-9,z+.6],[s*21+3,y-9,z+.6],[s*21+3,y+9,z+.6],[s*21-3,y+9,z+.6],[1.6,1.6,1.6],12+(n*3+k)%8)
          }
        }
        if(s===1){
          const y=n%3===1?-20:21
          solid(0,-64,70,7,y+2,y-2,0x181333)
          for(let j of [-1,1])beam(0,-60,70,.3,y+j*1.93+.14,y+j*1.93-.14,accent)
          for(let x=-21;x<=21;x+=3)beam(x,-60,2.5,.15,y+.65,y-.65,x%2?0x8b38cf:0x29bcff)
        }
      }
      // suspended guide rails
      for(let i=0;i<4;i++){
        let x=(26+i*3.65)*s,y=[-23,-36,-53,-16][i]
        for(let k=0;k<8;k++){
        let railZ=-7.5-k*15
        solid(x,railZ,1.89,15,y,y-1.19,0x15152d)
        for(let j=0;j<2;j++){
          beam(x+j*s*.66-s*.4,railZ,j?.076:.162,15,y+.054,y-.026,j?0x5366ac:(i===0?0x3ec9ff:i===1?0xd5206a:i===3?0xff5262:0x433e84))
        }
        }
        for(let k=0;k<9;k++){
          let z=-k*step/9
          solid(x,z,2.39,1.8,y+.08,y-1.23,0x191532)
          beam(x-s*.926,z,.406,1.49,y+.24,y+.08,i===0?0x45faff:i===2?0xff4d68:0x84caff)
        }
      }
      for(let k=0;k<3;k++){
        let z=-step*(k+.5)/3
        solid(s*30.5,z,3,4,-21,-130,0x14132a)
        solid(s*32,z,18,2.72,-19.06,-21.9,0x202043)
        solid(s*29,z,1,1,-11,-20,0x161832)
        beam(s*29,z,.82,1,-9,-11,s<0?0x4af5ff:0xff3867)
        beam(s*29,z,.78,1,-11.84,-12.32,0xffecca)
      }
      for(let j=0;j<6;j++){
        let x=frac(1,13)*s,z=-step*rnd(),a=frac(-136,-82)
        tower(x,z,frac(6,17),frac(8,17),a,-168,false)
      }
    }
    for(let k=0;k<8;k++){
       for(let s of [-1,1]){
         solid(s*8,-7.5-15*k,5,15,-66,-68,0x111433)
         beam(s*6.1,-7.5-15*k,.36,15,-65.91,-66,s===1?0xf641a4:0x36edff)
         beam(s*9,-7.5-15*k,.21,15,-65.91,-66,0x8366ff)
       }
     }
     solid(0,-60,125,120,-153,-168,0x090d1b)
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(tints,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
    geo.setIndex(indices)
    const mesh=new T.Mesh(geo,material)
    mesh.frustumCulled=false;mesh.renderOrder=count-n
    chunks.push(mesh);world.add(mesh)
 }
 return distance=>{
    material.uniforms.phase.value=distance
    for(let i=0;i<count;i++){
      let depth=(i*step-distance+step*count)% (step*count)
      if(depth>step*count/2)depth-=step*count
      chunks[i].visible=Math.abs(depth)<924
      chunks[i].position.z=-depth
      chunks[i].renderOrder=-Math.abs(depth+60)
    }
 }
}
