import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
const TAU=Math.PI*2,L=2400,K=TAU/L
// Integer harmonics keep the tangent continuous across the lap seam.
let route=0
export function setRoute(id){route=id}
export function routeX(z){
 const f=K*z
 if(route===1)return 48*Math.sin(3*f-.8)+21*Math.sin(6*f+1)+66*Math.sin(f)
 if(route===2)return 103*Math.sin(2*f-.4)+25*Math.sin(4*f+1)
 if(route===3)return 42*Math.sin(4*f+.65)+20*Math.sin(7*f-.86)+43*Math.sin(2*f)
 if(route===4)return 88*Math.sin(2*f-.8)+19*Math.sin(5*f)+26*Math.cos(3*f)
 return 74*Math.sin(K*z*2-.45)+23*Math.sin(K*z*4+.23)+94*Math.sin(K*z-2.1)}
export function routeY(z){
 const f=K*z
 if(route===1)return 17*Math.sin(4*f)+8*Math.sin(7*f-.9)
 if(route===2)return 49*Math.sin(2*f+2.2)+19*Math.cos(4*f)+9*Math.sin(6*f)
 if(route===3)return 18*Math.cos(3*f+.5)+8*Math.sin(6*f-.6)
 if(route===4)return 6*Math.sin(4*f+1)+4*Math.sin(6*f)
 return 24*Math.sin(K*z*3+.42)+10*Math.sin(K*z*5-1.08)}
export const heading=d=>Math.atan((routeX(d+2)-routeX(d-2))*.25)
export const slope=d=>Math.atan((routeY(d+2)-routeY(d-2))*.25)
export const bendShader=`
uniform float phase;
vec3 bend(vec3 p){
 float f=(phase-p.z)*.002617993878;
 float X=74.*sin(f*2.-.45)+23.*sin(f*4.+.23)+94.*sin(f-2.1);
 float Y=24.*sin(f*3.+.42)+10.*sin(f*5.-1.08);
 return vec3(p.x+X,p.y+Y,p.z);
}`
export const metroBend=`
uniform float phase;
vec3 bend(vec3 p){
 float f=(phase-p.z)*.002617993878;
 float X=48.*sin(3.*f-.8)+21.*sin(6.*f+1.)+66.*sin(f);
 float Y=17.*sin(4.*f)+8.*sin(7.*f-.9);
 return vec3(p.x+X,p.y+Y,p.z);
}`
// A maintenance arch and a separate line of service bridges.
function makeGate(style){
 const geo=[]
 const V=new T.Vector3()
 function push(g,c){
  let f=g.index?g.toNonIndexed():g
  f.deleteAttribute('uv');f.deleteAttribute('normal')
  const col=new T.Color(c),count=f.attributes.position.count,colors=new Float32Array(count*3)
  if(typeof c==='string'&&c[0]==='!')col.set(c.slice(1)).multiplyScalar(1.66)
  for(let j=0;j<count;j++){
    V.fromBufferAttribute(f.attributes.position,j)
    const f1=col.g>.36||col.r>.41?1:(.44+.48*Math.abs(Math.cos(V.x*.12+V.y*.014))+Math.min(.32,V.z*.135))
    colors.set([col.r*f1,col.g*f1,col.b*f1],3*j)
  }
  f.setAttribute('color',new T.BufferAttribute(colors,3));geo.push(f)
 }
 const phi=Math.PI/180
 const dark=0x171b37,edge=0x373451,metal=0x59618d,white=0x798ab8
 function panel(angle,r,z,w,h,d,col){
    push(new T.BoxGeometry(w,h,d).translate(r,0,z).rotateZ(angle*phi),col)
 }
 function arc(r,t,z,a,b,col){
   push(new T.TorusGeometry(r,t,6,Math.max(2,Math.ceil((b-a)/5)),(b-a)*phi).rotateZ(a*phi).translate(0,0,z),col)
 }
 const swatches=style%2?[0xff2763,0xfc7944]:[0x36eeff,0x427dff]
 if(style<2){
   for(let i=0;i<8;i++){
    const ang=45*i,cyan=i<2||i===7||i===6?swatches[0]:style===1?0x74eaff:0xff287d
    arc(36,1.75,.2,ang+1,ang+44,dark)
    arc(36,.47,1.69,ang+2,ang+43,metal)
    arc(34.45,.43,1.07,ang+2,ang+43,cyan)
    arc(36.7,.156,1.96,ang+4,ang+41,cyan)
    arc(34.5,.23,-.94,ang+2,ang+43,cyan)
    arc(34.72,.117,-2.43,ang+3,ang+42,swatches[1])
    arc(37.89,.31,.02,ang,ang+45,edge)
    arc(32.52,.073,0,ang+11,ang+35,cyan)
    for(let j=0;j<10;j++){
      const u=ang+j*4.5+2
      panel(u,36.02,2.01,.87,2,.26,j%3===0?white:edge)
      panel(u,33.52,1.46,.48,.16,.32,cyan)
      if(j%3===0)panel(u,37.96,0,.64,.35,3,metal)
    }
    panel(ang,36,0,6.58,3.5,6.45,dark)
    panel(ang,35.5,0,5.77,2.81,6.71,metal)
    panel(ang,35.5,0,4.92,2.37,6.91,dark)
    panel(ang,35.5,0,2.78,.65,7.08,cyan)
    panel(ang,32.56,0,.45,3.64,6.17,cyan)
    panel(ang,38.86,.13,2.4,1.94,4.76,edge)
   }
   for(let s of [-1,1]){
     for(let i=0;i<4;i++){
        let x=s*(34.4+i*1.47)
        push(new T.BoxGeometry(1.6,50,4).translate(x,-27,-.72),i%2?edge:dark)
        push(new T.BoxGeometry(.21,44,4.25).translate(x,-27,-.72),i%2?swatches[0]:metal)
     }
   }
 }else{
   let y=style===2?26:-30
   function deck(x,dy,z,a,b,c,ink){push(new T.BoxGeometry(a,b,c).translate(x,y+dy,z),ink)}
   deck(0,0,0,208,3.8,8,dark)
   for(let j of [-1,1]){
     deck(0,j*2.15,0,208,.72,9,edge)
     deck(0,j*1.88,0,208,.19,9.54,swatches[0])
     deck(0,j*2.76,-3,208,.19,.66,metal)
     deck(j*44,-16,0,5,81,7,dark)
     deck(j*42,-16,0,.5,82,7.5,swatches[1])
   }
   for(let i=-14;i<=14;i++){
     deck(i*6,0,0,.35,4.8,9,metal)
     deck(i*6,.4,0,4.74,.47,8.19,style===2?0x6fa3ff:0xfb3572)
     deck(i*6,-1,0,4.74,.41,8.19,white)
   }
 }
 const out=mergeGeometries(geo);geo.forEach(g=>g.dispose());return out
}
export function gantries(scene){
 const geometries=[0,1,2,3].map(makeGate)
 const material=new T.ShaderMaterial({
  vertexShader:`attribute vec3 color;varying vec3 tint;varying float range;
    void main(){vec4 p=modelViewMatrix*vec4(position,1.);tint=color;range=length(p.xyz);gl_Position=projectionMatrix*p;}`,
  fragmentShader:`varying vec3 tint;varying float range;
    void main(){
     float t=1.-exp(-pow(range/405.,1.48));
     vec3 haze=mix(vec3(.016,.02,.106),vec3(.542,.136,.476),smoothstep(100.,810.,range));
     gl_FragColor=vec4(mix(tint,haze,t),1.-smoothstep(546.,746.,range));
    }`,
    transparent:true,side:T.DoubleSide,forceSinglePass:true})
 let tracks=[[138,0],[330,3],[434,2],[623,1],[790,3],[983,0],[1041,0],[1099,0],[1280,3],[1490,2],[1594,1],[1794,3],[1854,2],[2016,0],[2240,3]]
 const pieces=tracks.map(([s,i])=>{
   const obj=new T.Mesh(geometries[i],material)
   scene.add(obj)
   obj.position.set(routeX(s),routeY(s),-s)
   return {s,obj}
 })
 return d=>{
   for(const {s,obj} of pieces){
     let z=(d-s+3600)%2400-1200
     obj.position.z=z;obj.visible=Math.abs(z)<750
     obj.renderOrder=-Math.abs(z)
   }
 }
}

