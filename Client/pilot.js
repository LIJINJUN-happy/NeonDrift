import {characters} from './characters.js'
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
const mat=(color,metalness=.35,roughness=.36)=>new T.MeshStandardMaterial({color,metalness,roughness})
const light=color=>new T.MeshBasicMaterial({color})
const yellow=mat(0xffa20d,.22,.27),sun=mat(0xffd445,.15,.34),white=mat(0xe3e1e0,.28,.29),ink=mat(0x101120,.25,.57),suit=mat(0x26263b,.08,.63),plate=mat(0x4d5266,.63,.3),metal=mat(0x848da9,.61,.25),glass=mat(0x0b1529,.52,.115),rubber=mat(0x080818,.1,.54),orange=mat(0xf6430c,.25),aqua=light(0x30f4ff),blue=light(0x087cff),red=light(0xff1348),bright=light(0xeaffff),cloth=mat(0xf30732,.04,.53)
const group=(parent,x=0,y=0,z=0)=>{
  const g=new T.Group()
  g.position.set(x,y,z);parent.add(g)
  return g
}
const shape=(parent,g,m,x,y,z,rx=0,ry=0,rz=0)=>{
 const obj=new T.Mesh(g,m)
 obj.position.set(x,y,z);obj.rotation.set(rx,ry,rz)
 parent.add(obj);return obj
}
function box(g,m,x,y,z,w,h,d,r=.012,rx=0,ry=0,rz=0){
 return shape(g,r>0?new RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d),m,x,y,z,rx,ry,rz)
}
function orb(g,m,x,y,z,w,h,d,rx=0,ry=0,rz=0){
 return shape(g,new T.SphereGeometry(1,28,16).scale(w,h,d),m,x,y,z,rx,ry,rz)
}
function band(g,m,x,y,z,top,btm,h,d=1,rx=0,rz=0,n=16){
 return shape(g,new T.CylinderGeometry(top,btm,h,n).scale(1,1,d),m,x,y,z,rx,0,rz)
}
function pipe(g,m,p,q,r,r2=r){
 const a=new T.Vector3(...p),b=new T.Vector3(...q),mid=a.clone().lerp(b,.5)
 const o=band(g,m,mid.x,mid.y,mid.z,r2,r,a.distanceTo(b),1,0,0,10)
 o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.sub(a).normalize())
 return o
}
// Bake the rigid sections independently, preserving shoulders, elbows, knees and ankles.
function bake(g){
 const bins=new Map()
 for(let o of [...g.children]){
   if(!o.isMesh)continue
   o.updateMatrix()
   let geom=o.geometry.index?o.geometry.toNonIndexed():o.geometry
   geom.applyMatrix4(o.matrix);geom.deleteAttribute('uv')
   if(!bins.has(o.material))bins.set(o.material,[])
   bins.get(o.material).push(geom)
   g.remove(o)
 }
 for(let [m,geos] of bins){
   g.add(new T.Mesh(mergeGeometries(geos),m))
   geos.forEach(g=>g.dispose())
 }
}
export function pilot(scene,spark){
 const root=group(scene),suspension=group(root,0,.014,0)
 const thorax=group(suspension),pelvicPivot=group(suspension)
 const body=group(thorax,0,-.137,0),pelvis=group(pelvicPivot,0,-.137,0)
 const head=group(body,0,.796,-.035), limbs=[],motors=[]
 orb(pelvis,suit,0,.022,0,.211,.176,.139)
 band(body,ink,0,.366,0,.29,.173,.501,.629)
 orb(body,plate,0,.524,-.024,.298,.194,.18)
 band(body,suit,0,.221,0,.178,.173,.211,.72)
 for(let i=0;i<3;i++)band(body,plate,0,.168+i*.064,0,.192+i*.011,.184+i*.009,.055,.757)
 band(pelvis,ink,0,.086,0,.233,.24,.112,.78)
 band(pelvis,metal,0,.108,0,.235,.24,.019,.78)
 box(pelvis,plate,0,.105,-.177,.123,.075,.044,.013)
 box(pelvis,sun,0,.109,-.201,.074,.032,.012)
 box(body,ink,0,.38,-.159,.171,.247,.045,.034,-.19)
 box(body,aqua,0,.487,-.199,.079,.024,.016)
 for(let i=0;i<3;i++)box(body,white,0,.435-i*.033,-.191+i*.007,.06-i*.013,.01,.01)
 band(body,rubber,0,.726,0,.119,.129,.16,.92)
 band(body,cloth,0,.699,0,.175,.21,.082,1.03)
 orb(body,cloth,0,.724,.005,.2,.055,.168,.12,.08,.062)
 orb(body,cloth,-.15,.692,.074,.104,.072,.1)
 // helmet, panoramic visor and wraparound impact shell
 orb(head,ink,0,.125,0,.178,.205,.193)
 orb(head,glass,0,.127,-.039,.184,.155,.194)
 orb(head,yellow,0,.18,.023,.192,.173,.194)
 orb(head,glass,0,.12,-.061,.186,.123,.184)
 orb(head,plate,0,.045,-.017,.16,.082,.178)
 box(head,yellow,0,.026,-.17,.179,.08,.084,.029,-.25)
 box(head,ink,0,.031,-.213,.101,.039,.012)
 orb(head,ink,0,.18,.03,.059,.177,.195)
 orb(head,white,-.031,.18,.031,.014,.18,.195)
 box(head,plate,0,.123,.184,.226,.111,.056,.018,.245)
 box(head,rubber,0,.116,.21,.19,.069,.024,.015,.245)
 box(head,red,0,.124,.224,.17,.018,.011,.006,.245)
 box(head,bright,0,.126,.231,.114,.006,.006)
 box(head,ink,0,.042,.148,.179,.054,.058,.016)
 for(let i=-2;i<=2;i++)box(head,metal,i*.032,.044,.18,.015,.033,.009,.003,.09,0,.17)
 // spine power pack
 box(body,ink,0,.406,.176,.46,.585,.258,.084,-.07)
 box(body,plate,0,.42,.267,.345,.501,.147,.045,-.07)
 box(body,yellow,0,.48,.346,.278,.347,.06,.034,-.084)
 box(body,ink,0,.494,.376,.199,.235,.033,.02,-.06)
 box(body,plate,0,.484,.393,.14,.201,.015,.009,-.075)
 for(let i=0;i<4;i++)box(body,i===0?bright:aqua,0,.542-i*.037,.406+i*.0025,.097-i*.01,.018,.013,.004)
 box(body,rubber,0,.234,.337,.236,.127,.082,.021,-.06)
 for(let i=-2;i<=2;i++)box(body,metal,i*.038,.238,.381,.012,.082,.011,.003,-.06,0,-.19)
 for(let s of [-1,1]){
   // helmet radio, edge lights and neck ring
   band(head,ink,s*.181,.116,.004,.09,.09,.036,1,0,Math.PI/2)
   band(head,metal,s*.206,.116,.004,.069,.069,.023,1,0,Math.PI/2)
   band(head,yellow,s*.224,.116,.004,.054,.054,.02,1,0,Math.PI/2)
   band(head,ink,s*.236,.116,.004,.038,.038,.009,1,0,Math.PI/2)
   band(head,aqua,s*.243,.116,.004,.029,.029,.007,1,0,Math.PI/2)
   box(head,ink,s*.13,.157,.135,.054,.098,.039,.011,.3,s*.38)
   box(head,white,s*.134,.166,.152,.025,.056,.018,.007,.3,s*.38)
   for(let j=0;j<10;j++){
     let u=j*.138,q=(j+1)*.138
     const pv=(a)=>[.185*s*Math.sin(a),.124+.03*Math.sin(a),-.063-.184*Math.cos(a)]
     pipe(head,aqua,pv(u),pv(q),.006)
   }
   box(body,yellow,s*.155,.51,-.136,.19,.208,.099,.044,-.184,-.3*s,-.128*s)
   box(body,ink,s*.135,.55,-.192,.115,.038,.026,.012,-.184,-.3*s,-.128*s)
   box(body,white,s*.163,.446,-.177,.098,.024,.022,.006,-.184,-.3*s,-.128*s)
   box(pelvis,ink,s*.217,.06,0,.101,.159,.18,.024)
   box(pelvis,plate,s*.221,.075,.056,.093,.113,.12,.014)
   box(pelvis,orange,s*.215,.109,.125,.079,.019,.018)
   const upper=group(body,.306*s,.568,0),elbow=group(upper,0,-.365,0),hand=group(elbow,0,-.324,0)
   orb(upper,suit,0,-.045,0,.116,.16,.117)
   band(upper,suit,0,-.213,0,.106,.077,.268,1.08)
   orb(upper,yellow,s*.02,-.005,.003,.154,.135,.151)
   band(upper,yellow,s*.014,-.062,.002,.138,.15,.097,.99,0,-s*.11)
   band(upper,ink,s*.013,-.119,0,.147,.145,.023,.997,0,-s*.11)
   band(upper,white,s*.008,-.145,0,.118,.115,.034,1.03)
   box(upper,rubber,s*.029,-.037,.145,.118,.072,.025,.012,.03,s*.17)
   box(upper,aqua,s*.027,-.03,.162,.078,.016,.009)
   band(upper,ink,0,-.258,0,.094,.089,.064)
   orb(elbow,ink,0,0,0,.092,.086,.088)
   orb(elbow,plate,0,-.021,.062,.083,.089,.052)
   band(elbow,yellow,0,-.152,0,.107,.076,.211,1.15)
   box(elbow,plate,0,-.155,.097,.123,.164,.034,.023,.143)
   box(elbow,aqua,0,-.169,.117,.029,.096,.014,.007,.143)
   band(elbow,ink,0,-.254,0,.082,.079,.064,1.06)
   band(elbow,white,0,-.278,0,.08,.078,.022,1.06)
   band(elbow,ink,0,-.313,0,.063,.064,.05)
   box(hand,suit,0,-.054,0,.089,.114,.137,.034)
   box(hand,plate,s*.035,-.058,.008,.046,.077,.108,.015)
   const fingers=group(hand,0,-.091,0)
   for(let i=0;i<4;i++){
     const len=[.086,.096,.09,.077][i],z=(i-1.5)*.032
     box(fingers,ink,0,-len*.365,z,.045,.076,.029,.013,.065*(1.5-i),0,-s*.09)
     box(fingers,rubber,-.013*s,-len*.882,z*1.1,.04,.053,.027,.011,.09*(1.5-i),0,-s*.47)
     box(fingers,plate,s*.021,-.032,z,.009,.024,.02,.003)
   }
   bake(fingers)
   orb(hand,ink,-s*.034,-.075,-.066,.027,.061,.026,.26,0,-s*.28)
   const hip=group(pelvis,s*.135,-.004,0),knee=group(hip,0,-.493,0),boot=group(knee,0,-.447,0)
   orb(hip,suit,0,-.054,0,.126,.146,.132)
   band(hip,suit,0,-.235,0,.134,.095,.408,1.11)
   box(hip,plate,s*.011,-.218,-.072,.202,.326,.147,.06,.044,0,-s*.055)
   box(hip,yellow,s*.099,-.204,.009,.059,.253,.187,.029,.01,0,-s*.07)
   box(hip,white,s*.105,-.216,.099,.034,.14,.035,.009)
   for(let i=0;i<2;i++)band(hip,ink,0,-.112-i*.219,0,.138-i*.016,.135-i*.016,.039,1.11)
   band(hip,plate,0,-.379,0,.113,.101,.016,1.125)
   orb(knee,ink,0,0,0,.104,.112,.113)
   orb(knee,yellow,0,-.002,-.077,.108,.126,.081)
   band(knee,ink,0,-.242,0,.097,.068,.389,1.03)
   band(knee,yellow,0,-.213,0,.106,.071,.251,1.17)
   box(knee,plate,0,-.213,.081,.132,.238,.077,.029,.115)
   box(knee,ink,0,-.218,.12,.09,.18,.028,.016,.114)
   box(knee,aqua,0,-.216,.137,.033,.122,.017,.006,.117)
   band(knee,white,0,-.33,0,.082,.076,.047,1.09)
   band(knee,ink,0,-.38,0,.084,.083,.072)
   box(boot,ink,0,-.029,-.059,.176,.19,.301,.048)
   box(boot,yellow,0,-.073,-.138,.187,.088,.188,.032)
   box(boot,plate,0,-.025,.058,.167,.13,.104,.028)
   box(boot,red,0,-.011,.112,.131,.023,.013)
   box(boot,rubber,0,-.13,-.056,.193,.067,.345,.023)
   for(let i=0;i<6;i++)box(boot,plate,0,-.167,-.199+i*.055,.147,.015,.027,.004)
   // gimballed twin turbines
   const engine=group(body,s*.283,.474,.246)
   box(body,metal,s*.236,.442,.217,.169,.176,.15,.04)
   band(engine,ink,0,-.023,0,.115,.132,.547)
   band(engine,plate,0,.231,0,.106,.131,.086)
   band(engine,aqua,0,.235,0,.112,.116,.02)
   band(engine,rubber,0,.279,0,.08,.105,.036)
   band(engine,yellow,0,.14,0,.137,.138,.129)
   band(engine,white,0,.054,0,.133,.137,.043)
   band(engine,ink,0,.017,0,.142,.14,.034)
   band(engine,yellow,0,-.081,0,.137,.147,.151)
   box(engine,ink,0,.014,.123,.118,.339,.058,.024)
   for(let i=0;i<4;i++)box(engine,i===0?bright:aqua,0,.142-i*.043,.155,.081,.016,.012,.005)
   box(engine,metal,0,-.092,.153,.06,.097,.011,.004)
   band(engine,ink,0,-.179,0,.159,.154,.058)
   band(engine,blue,0,-.214,0,.144,.14,.036)
   band(engine,metal,0,-.252,0,.133,.159,.056)
   band(engine,ink,0,-.289,0,.161,.17,.044)
   for(let i=0;i<12;i++){
     let a=i*Math.PI/6
     box(engine,i%3===2?metal:plate,.157*Math.sin(a),-.281,.157*Math.cos(a),.061,.097,.018,.005,-.19,a)
   }
   band(engine,aqua,0,-.317,0,.151,.147,.019)
   band(engine,bright,0,-.333,0,.134,.124,.027)
   for(let g of [upper,elbow,hand,hip,knee,boot,engine])bake(g)
   const nozzle=group(engine,0,-.352,0)
   const halo=spark(nozzle,0,-.043,0,0x04dfff,.886,.71,.89)
   spark(nozzle,0,-.018,0,0xc2ffff,.482,.33,1.2)
   const streak=spark(nozzle,0,-.026,0,0x22e8ff,1.36,.032,.92)
   motors.push({s,nozzle,halo,streak,trim:{value:0}})
   limbs.push({s,upper,elbow,hand,fingers,hip,knee,boot,engine})
 }
 bake(head);bake(body);bake(pelvis)
 const sunLamp=(color,intensity,x,y,z)=>{
  const l=new T.DirectionalLight(color,intensity);l.position.set(x,y,z);scene.add(l)
 }
 scene.add(new T.HemisphereLight(0xe1efff,0xb776a1,1.12))
 sunLamp(0xffedf0,1.62,-.35,1,.68)
 sunLamp(0x40bdff,3.62,-1,.24,-.33)
 sunLamp(0xff427a,3.92,1,.31,-.16)
 sunLamp(0xffbe52,3.18,.25,.29,-1)
 const glow=new T.PointLight(0x18dfff,.212,1.34);glow.position.set(0,-.065,.654);body.add(glow)
 const scarf=new T.BufferGeometry(),p=new Float32Array(37*3*3),ids=[],uv=[]
 for(let i=0;i<=36;i++)for(let j=0;j<3;j++){
   uv.push(i/36,j/2)
   let k=3*i+j
   if(i&&j<2)ids.push(k-3,k,k-2,k-2,k,k+1)
 }
 scarf.setIndex(ids);scarf.setAttribute('uv',new T.Float32BufferAttribute(uv,2));scarf.setAttribute('position',new T.BufferAttribute(p,3).setUsage(T.DynamicDrawUsage))
 const ribbon=new T.Mesh(scarf,new T.ShaderMaterial({uniforms:{tint:{value:new T.Color(0xff002b)}},side:T.DoubleSide,vertexShader:`
 varying vec2 v;varying vec3 wp;
 void main(){v=uv;vec4 a=modelViewMatrix*vec4(position,1.);wp=a.xyz;gl_Position=projectionMatrix*a;}
 `,fragmentShader:`
 uniform vec3 tint; varying vec2 v;varying vec3 wp;
 void main(){
  vec3 N=normalize(cross(dFdx(wp),dFdy(wp)));
  float f=.39+abs(dot(N,normalize(vec3(.2,1.,.3))))*.75;
  float u=v.x-.034*abs(v.y-.5);
  vec3 color=tint*f;
  if(abs(u-.847)<.018 || abs(u-.89)<.009)color=vec3(1.,.57,.23)*f;
  color+=vec3(.54,.023,.055)*smoothstep(.34,.52,abs(v.y-.5));
  gl_FragColor=vec4(color,1.);
 }`}))
 ribbon.frustumCulled=false;body.add(ribbon)
 // Angular springs are integrated in small time steps so the joints keep their momentum at any refresh rate.
 const {sin,cos,exp,min,max}=Math
 const bound=(x,lo=-1,hi=1)=>min(hi,max(lo,x))
 function follow(hz,drag=.82){
   const w=hz*2*Math.PI
   let p,v=0
   return (target,dt)=>{
     if(p===undefined)p=target
     const n=Math.ceil(dt*120),h=dt/n
     for(let i=0;i<n;i++){
       v+=(w*w*(target-p)-2*w*drag*v)*h
       p+=h*v
     }
     return p
   }
 }
 const heave=follow(1.2,.69),sway=follow(1.04,.74),surge=follow(.96,.7)
 const bankSpring=follow(3.85,.84),spine=follow(3.05,.83),turnHead=follow(2.85),gaze=follow(2.4),twist=follow(2.3)
 const hipsRoll=follow(2.75,.79),hipsYaw=follow(2.05),hipsPitch=follow(2.48,.78)
 const liftSpring=follow(3.1),pullSpring=follow(2.4),wind=follow(1.18),launch=follow(2.62,.82)
 const response={x:0,y:0,z:0,lift:0,load:0}
 const clothLag=Array.from({length:9},(_,i)=>follow(5.4-i*.23,.86))
 let windPhase=0,pressure=0,boostPrev=0
 for(const arm of limbs){
   const offset=arm.s*.047
   arm.motion=[follow(1.49+offset,.72),follow(1.55+offset,.73),follow(1.52+offset,.74),follow(1.18+offset,.72),follow(1.29+offset,.71),follow(1.31+offset,.75),follow(1.15+offset,.75),follow(1.03+offset,.76),follow(2.58+offset,.87)]
 }
 // Blend held gliding poses with slow asymmetric weight transfers. All angles are in radians.
 function animate(time,dt,bank,climb,lean,boost,curve,grade,drop,mx,my,action){
   // The display, flight gestures and skills layer over a fresh pose each frame.
   suspension.rotation.set(0,0,0)
   for(const {part,rest} of rig.hinges)part.rotation.copy(rest)
   const {coil,snap,flash}=action
   const flare=coil*(1-.32*snap)
   const lift=liftSpring(climb,dt)
   const tilt=bankSpring(bank,dt)
   const throttle=launch(boost,dt)
   const cruise=1-.81*throttle
   const ax=pullSpring(bound((mx-lean)*2.2),dt)
   const ay=bound((my-lift)*1.67)
   const impulse=bound((boost-boostPrev)/dt*.36,-1,1)
   boostPrev=boost
   const jetKick=wind(impulse,dt)
   const moving=min(1,Math.hypot(lean,lift))
   const free=cruise*(1-.49*moving)*(1-.78*coil)
   const tide=1.937*time+.34*sin(.739*time)-.26
   const rise=sin(tide),buoyancy=cos(tide),swell=sin(.918*time+.38)
   const weight=sin(1.054*time+.67*sin(.571*time)-.44)
   const ease=Math.tanh(1.45*weight)
   const breath=sin(2.291*time+.72*sin(.507*time)+.87)
   const gust=sin(3.24*time+.56*sin(time*1.213))
   const shift=free*(.69*ease+.31*sin(.674*time+.85))
   const balance=bound(shift*.67+tilt*.94-.22*ax)
   const support=bound(-rise*.64+gust*.17+.6*ay+.29*lift+.68*jetKick)
   pressure+=(support-pressure)*(1-exp(-dt*5.6))
   response.x=sway((.136*weight+.047*sin(2.118*time-.58))*free+.143*ax-.092*tilt,dt)
   response.y=heave((.141*rise+.059*swell+.024*gust)*free+.133*ay-.086*jetKick+.052*lift+.037*pressure,dt)
   response.z=surge((.097*sin(tide-.57)+.049*breath)*free-.285*jetKick-.077*throttle,dt)
   response.y+=-.202*coil-.078*snap-.102*throttle
   response.z+=.482*coil-.605*snap-.155*throttle
   response.lift=pressure
   response.load=jetKick
   const roll=tilt+shift*.114+.029*breath*free
   // Lead with the shoulders. The hips follow a little later as the legs stream out.
   const chestPitch=spine(-.96-.36*throttle+.20*lift+.34*grade+(.041*buoyancy-.024*swell+.015*gust)*free-.105*jetKick-.065*ay,dt)
   const yaw=twist(-.15*lean-.081*ax-.10*shift+.042*free*sin(time*1.741+.38),dt)
   const counter=hipsRoll(.78*tilt-.062*shift-.055*ax+.022*free*sin(tide-.71),dt)
   const stride=hipsPitch(-.84-.36*throttle+.16*lift+.27*grade-.08*jetKick+(.039*buoyancy+.027*rise)*free,dt)
   const waist=hipsYaw(.1*shift-.07*lean+.079*ax,dt)
   const compact=chestPitch*(1-.24*coil)-.06*coil
   const attack=bound(compact+(-1.44-compact)*snap,-1.47,-.49)
   thorax.rotation.set(attack,yaw+.105*coil-.087*snap,roll,'ZXY')
   pelvicPivot.rotation.set(stride*(1-flare-snap)-.64*flare-1.28*snap,waist-.127*coil,counter,'ZXY')
   suspension.position.set(-.039*balance,.014+.014*breath*free,-.12-.13*throttle+.025*shift)
   // The helmet stabilises the horizon and anticipates upcoming bends.
   head.rotation.set(-.42*coil+.16*snap+gaze(-.71*chestPitch+.31*grade+.03*breath*free+.26*drop+.058*lift,dt),
      turnHead(-.27*lean-.167*ax-.42*curve-.103*free*sin(.97*time+.61)+.026*breath,dt),
      -.54*roll+.036*balance,'YXZ')
   for(const {s,upper,elbow,hand,fingers,hip,knee,boot,engine,motion} of limbs){
     const [sweep,spread,flex,wrist,thigh,open,kick,ankle,gimbal]=motion
     const side=s*balance
     const curl=free*(.5+.5*Math.tanh(s*1.77*sin(.981*time+.59*sin(.478*time)+1.22)))
     const pulse=sin(tide-.49+s*.81),sail=sin(1.367*time+s*.95+.57*breath)
     const drag=free*(.094*pulse+.047*sail)
     const reach=spread(1.008-.407*throttle+.14*lift+.126*side+.112*sail*free+.144*ay+.113*free*buoyancy-.064*jetKick,dt)
     const trailing=sweep(-.32-.165*throttle-.211*side+drag+.092*s*ax-.155*jetKick,dt)
     upper.position.y=.568+.013*breath*free+.021*side+.017*lift
     const pull=1-flare-snap
     upper.rotation.set(trailing*pull-.73*flare-.413*snap,-s*(.146+.113*side-.115*lift+.452*flare),s*(reach*pull+1.327*flare+.424*snap),'ZXY')
     const bend=flex(.515-.23*throttle-.132*side+.123*free*sin(tide+.35+s*1.5)-.11*lift-.104*ay,dt)
     elbow.rotation.set(bend*pull+1.606*flare+.125*snap,-s*(.197-.19*side+.47*flare),s*(-.136+.103*side+.093*drag-.392*flare))
     const flick=wrist(.14*free*sin(2.44*time+.77*s)+.29*side-.16*jetKick+.13*lift,dt)
     hand.rotation.set(.071+flick,s*(.49-.33*throttle-.37*flick),s*(-.077-.13*free*buoyancy+.21*side))
     fingers.rotation.set(.019,-s*.041,-s*min(1.14,.33+.66*throttle+.108*side-.13*pulse*free+.785*coil+.392*snap))
     // Relax one leg into the slipstream while the other tucks under the hip.
     const tuck=thigh(-.155+.57*curl+.068*side+.174*lift+.074*free*pulse-.152*jetKick+.12*ay,dt)
     const abduction=open(.171-.077*throttle+.085*curl+.067*side+.055*free*sin(tide-.71+.6*s),dt)
     hip.rotation.set(tuck*pull+(.923+.195*s)*flare+(-.106+.056*s)*snap,s*(.105+.125*curl+.101*coil),s*(abduction*pull+.427*flare+.09*snap)+.081*tilt+.094*ax,'ZXY')
     const shin=kick(-.196-.678*curl-.137*cruise-.133*lift-.058*side+.097*free*sin(tide+.61*s-.48)+.09*jetKick,dt)
     knee.rotation.set(min(-.075,shin*pull-(1.902+.094*s)*flare-.112*snap),s*.043,-s*(.027+.064*curl))
     const toe=ankle(-.344-.217*throttle+.162*curl+.109*free*sin(tide+s*.87-.86)+.18*ay-.091*lift,dt)
     boot.rotation.set(toe*pull-.094*flare-.75*snap,s*(.101+.146*curl),s*.071+.086*balance)
     const nozzleAngle=gimbal(-.97-.455*throttle-chestPitch+.042*s*balance+.093*pressure-.06*jetKick,dt)
     engine.rotation.set(bound(nozzleAngle,-.693,-.138)*pull-.56*flare-.216*snap,s*.052,s*(.207+.125*coil)+.129*tilt-.104*ax)
   }
   for(const m of motors){
     const trim=.15*pressure+.133*lift+m.s*(.105*lean+.107*ax+.047*shift)+.123*jetKick
     m.trim.value=trim*(1-coil)+.028*flash
     m.halo.material.opacity=.59+.37*boost+.17*trim+.57*coil+.91*flash+.052*sin(time*27+m.s)
     m.streak.material.opacity=.53+.56*boost+.19*trim+.41*coil+1.12*flash
   }
   glow.intensity=.081+.176*coil+.761*flash+.115*boost+.022*pressure+.009*sin(time*33)
   // Propagate gusts down the length of the scarf without phase jumps when boosting.
   windPhase+=dt*(5.2+boost*4.7+.31*gust)
   let flow=.275*lean+.135*shift+.08*ax
   for(let i=0;i<clothLag.length;i++)flow=clothLag[i](flow,dt)
   const slope=bound(Math.tan(attack)*.73+.29,-1.085,.193)
   for(let i=0;i<=36;i++){
     const u=i/36,tail=u*u,t=u*7.6-windPhase
     const swing=sin(.72*t+.8)+.24*sin(1.79*t-.17)
     const angle=.52+.63*sin(t+.4)+.23*balance
     const h=u*1.18,up=slope*h+u*(.076*sin(t)+.055*sin(1.63*t+.2)+.092*tilt-.111*lift)+.118*sin(u*3.14159)
     for(let j=0;j<3;j++){
       const k=(i*3+j)*3,v=(j-1)*.068*(1-.22*u)
       p[k]=-.155-u*(.901+.106*swing-.298*snap)-flow*tail+.056*u*sin(t-1)+v*sin(angle)
       p[k+1]=.716+up+v*cos(angle)
       p[k+2]=.103+h-.152*tail*(slope*slope)+.029*sin(t*2)*u+v*.29
     }
   }
   scarf.attributes.position.needsUpdate=true
   return response
 }
 const rig={suspension,thorax,pelvicPivot,head,limbs,hinges:[]}
 return {root,animate,motors,rig,equip:wardrobe(root,head,body,limbs,ribbon,motors,rig)}
}

// Accessories attach to animated joints. Build each kit once per rider, on demand.
function wardrobe(root, head, body, limbs, ribbon, motors, rig) {
  const originals = new Map(),
    kits = new Map()
  root.traverse((o) => {
    if (o.isMesh) originals.set(o, o.material)
  })
  let current = -1
  function build(id) {
    const [armor, panels, neon, fabric] = characters[id].paint
    const shell = mat(armor, 0.36, 0.3),
      trim = mat(panels, 0.48, 0.33),
      lit = light(neon)
    const palette = new Map([
      [yellow, shell],
      [plate, trim],
      [aqua, lit],
      [sun, lit],
      [cloth, mat(fabric, 0.16)],
      [red, lit],
    ])
    const mounts = [], hinges = []
    const mount = (joint) => {
      const part = group(joint)
      mounts.push(part)
      return part
    }
    if (id === 0) return { mounts, hinges, palette: new Map() }
    const helm = mount(head),
      pack = mount(body)
    if (id === 4) {
      pack.position.set(0, .42, .49)
      hinges.push({part:pack})
      for (const [radius, width, m] of [
        [0.29, 0.014, lit],
        [0.22, 0.008, bright],
      ])
        shape(
          helm,
          new T.TorusGeometry(radius, width, 6, 48),
          m,
          0,
          0.47,
          0,
          Math.PI / 2,
        )
      for (const [radius, width, m] of [
        [0.68, 0.038, trim],
        [0.69, 0.013, lit],
        [0.61, 0.008, lit],
      ])
        shape(
          pack,
          new T.TorusGeometry(radius, width, 8, 64),
          m,
          0,
          0,
          0,
          0.15,
        )
    }
    if (id === 3) {
      box(helm, shell, 0, 0.22, 0, 0.43, 0.245, 0.415, 0.06)
      box(helm, ink, 0, 0.118, -0.19, 0.405, 0.121, 0.128, 0.026)
      box(helm, lit, 0, 0.13, -0.259, 0.34, 0.026, 0.016)
      box(pack, trim, 0, 0.46, 0.406, 0.41, 0.59, 0.155, 0.04)
      for (let j = 0; j < 5; j++)
        box(pack, lit, 0, 0.65 - j * 0.083, 0.49, 0.27, 0.025, 0.018)
    }
    for (const { s, upper, elbow, engine, boot } of limbs) {
      const shoulder = mount(upper),
        forearm = mount(elbow),
        pod = mount(engine),
        shoe = mount(boot)
      if (id === 1) {
        // Three swept, staggered feathers anchored above the turbine.
        const wing = mount(body)
        wing.position.set(s*.24,.6,.32)
        hinges.push({part:wing,s})
        for (let j = 0; j < 3; j++) {
          const a = [0, -0.105 * j, 0],
            b = [s * (0.83 - 0.135 * j), 0.35 - 0.27 * j, 0.31]
          pipe(wing, shell, a, b, 0.102, 0.015)
          pipe(
            wing,
            lit,
            [a[0], a[1] + 0.086, a[2]],
            [b[0], b[1] + 0.012, b[2]],
            0.021,
            0.008,
          )
        }
        pipe(
          helm,
          shell,
          [s * 0.17, 0.18, 0.02],
          [s * 0.29, 0.37, 0.28],
          0.061,
          0.006,
        )
        box(
          helm,
          lit,
          s * 0.085,
          0.152,
          -0.234,
          0.174,
          0.023,
          0.026,
          0.008,
          0,
          s * 0.2,
          -s * 0.15,
        )
        box(
          forearm,
          shell,
          s * 0.079,
          -0.154,
          0.109,
          0.045,
          0.32,
          0.121,
          0.017,
          -0.32,
        )
        box(shoe, lit, 0, -0.035, 0.112, 0.125, 0.024, 0.027)
      } else if (id === 2) {
        const ear = group(helm, s * 0.105, 0.27, 0)
        hinges.push({part:ear,s})
        ear.rotation.set(0.28, 0, -s * 0.26)
        box(ear, shell, 0, 0.205, 0, 0.118, 0.48, 0.087, 0.042)
        for (const side of [-1, 1])
          box(ear, lit, 0, 0.223, 0.042 * side, 0.057, 0.345, 0.016, 0.008)
        orb(helm, shell, s * 0.203, 0.12, 0, 0.082, 0.107, 0.107)
        orb(helm, lit, s * 0.27, 0.12, 0, 0.023, 0.068, 0.068)
        box(
          helm,
          lit,
          s * 0.086,
          0.132,
          -0.231,
          0.078,
          0.042,
          0.023,
          0.01,
          0,
          s * 0.3,
          s * 0.19,
        )
        for (let j = 0; j < 2; j++) {
          const x = s * (0.46 + 0.083 * j)
          orb(
            pack,
            shell,
            x,
            0.53 - j * 0.19,
            0.34,
            0.15,
            0.213,
            0.15,
            0.45,
            0,
            -s * 0.47,
          )
          orb(pack, lit, x, 0.5 - j * 0.19, 0.477, 0.082, 0.103, 0.039)
        }
        band(pod, lit, 0, 0.164, 0, 0.151, 0.151, 0.036)
      } else if (id === 3) {
        box(
          shoulder,
          shell,
          s * 0.087,
          0.009,
          0,
          0.37,
          0.324,
          0.39,
          0.049,
          0,
          0,
          s * 0.1,
        )
        for (let j = 0; j < 3; j++)
          box(
            shoulder,
            lit,
            s * 0.09,
            0.07 - j * 0.059,
            -0.198,
            0.218,
            0.019,
            0.015,
            0.004,
            0,
            0,
            s * 0.1,
          )
        box(forearm, shell, s * 0.04, -0.164, 0, 0.254, 0.27, 0.257, 0.039)
        box(shoe, trim, 0, -0.053, -0.07, 0.24, 0.215, 0.35, 0.038)
        const x = s * 0.202
        band(pod, trim, x, 0.03, 0.112, 0.118, 0.118, 0.58)
        band(pod, lit, x, 0.03, 0.112, 0.12, 0.12, 0.237)
        for (const y of [-0.135, 0.19])
          band(pod, shell, x, y, 0.112, 0.141, 0.141, 0.066)
      } else {
        for (let j = 0; j < 3; j++) {
          const a = j * 0.55 + 0.94
          const x = s * 0.68 * Math.sin(a),
            y = 0.68 * Math.cos(a)
          shape(
            pack,
            new T.OctahedronGeometry(0.106),
            lit,
            x,
            y,
            0,
            0,
            0,
            s * (Math.PI / 2 - a),
          ).scale.y = 1.86
        }
        pipe(
          helm,
          lit,
          [s * 0.16, 0.12, -0.05],
          [s * 0.238, 0.403, 0.074],
          0.038,
          0.003,
        )
        shape(
          helm,
          new T.OctahedronGeometry(0.054),
          lit,
          0,
          0.164,
          -0.25,
        ).scale.y = 1.6
        shape(
          shoulder,
          new T.OctahedronGeometry(0.167),
          shell,
          s * 0.055,
          0,
          0,
        ).scale.y = 1.42
        band(forearm, lit, 0, -0.197, 0, 0.12, 0.12, 0.031)
      }
    }
    for (const part of mounts) bake(part)
    for (const hinge of hinges) hinge.rest = hinge.part.rotation.clone()
    return { mounts, hinges, palette }
  }
  return (id) => {
    if (current === id) return
    if (current >= 0)
      for (const part of kits.get(current).mounts) part.visible = false
    if (!kits.has(id)) kits.set(id, build(id))
    const { mounts, hinges, palette } = kits.get(id)
    rig.hinges=hinges
    for (const part of mounts) part.visible = true
    for (const [mesh, m] of originals) mesh.material = palette.get(m) ?? m
    ribbon.visible = id === 0 || id === 2
    ribbon.material.uniforms.tint.value.set(id === 2 ? 0xe33bff : 0xff002b)
    const hue = characters[id].paint[2]
    for (const { halo, streak } of motors) {
      halo.material.color.set(hue)
      streak.material.color.set(hue)
    }
    current = id
  }
}

