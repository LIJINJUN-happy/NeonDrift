import { raceWorld, lateral } from './obstacles.js'
import { infinite } from './formats.js'
import { skillFX } from './skill-fx.js'
import { flightGestures } from './gestures.js'
import { balance } from './skills.js'
import { showcase } from './showcase.js'
import { race, input, cast, guideGate } from './race.js'
import {
  advanceSteering,
  clamp,
  flight,
  predictSteering,
  tickMs,
} from './steering.js'
import { course } from './course.js'
import * as T from 'three'
import { ignition, exhaust } from './burst.js'
import { pilot } from './pilot.js'
import { routeX, routeY, heading, slope, gantries } from './route.js'
import { terrain } from './terrain.js'
import { setRoute } from './route.js'
import { district } from './district.js'
const el = (id) => document.getElementById(id)
const canvas = el('game'),
  sky = el('sky')
const keys = new Set(),
  axis = {
    ArrowLeft: 'x-',
    KeyA: 'x-',
    ArrowRight: 'x+',
    KeyD: 'x+',
    ArrowUp: 'y+',
    KeyW: 'y+',
    ArrowDown: 'y-',
    KeyS: 'y-',
  }
const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-dt * rate)
const rand = (a, b) => a + (b - a) * Math.random()
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(52, 1, 0.08, 1460)
let renderer
try {
  renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: false,
    powerPreference: 'high-performance',
  })
} catch (e) {
  el('err').hidden = false
  throw e
}
renderer.setClearColor(0x000000, 0)
const classic = new T.Group()
scene.add(classic)
const fly = district(classic),
  arches = gantries(classic),
  thrust = { value: 0 }
let activeMap = 0
// Retain the original city and at most one alternate environment.
let alternate
function changeMap(id) {
  if (id === activeMap) return
  activeMap = id
  setRoute(id)
  classic.visible = id === 0
  firmament.visible = id < 2
  for (const plane of traffic) plane.craft.visible = id === 0
  if (alternate) alternate.world.visible = alternate.id === id
  if (!id || alternate?.id === id) return
  if (alternate) {
    const materials = new Set()
    alternate.world.traverse((o) => {
      o.geometry?.dispose()
      if (o.material) materials.add(o.material)
    })
    for (const m of materials) {
      m.uniforms?.facades?.value.dispose()
      m.dispose()
    }
    scene.remove(alternate.world)
  }
  const world = new T.Group()
  scene.add(world)
  alternate = {
    id,
    world,
    update: id === 1 ? district(world, true) : terrain(world, id),
  }
}
// Compositing pass, preserving the transparent sky. Bright details feed two halo radii.
const RT = (depthBuffer = false) =>
  new T.WebGLRenderTarget(4, 4, { depthBuffer })
const frame = RT(true),
  bright = RT(),
  a = RT(),
  b = RT(),
  lo = RT(),
  wide = RT()
frame.samples = Math.min(4, renderer.capabilities.maxSamples)
const quad = new T.PlaneGeometry(2, 2)
const screen = new T.Scene(),
  view = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
const layer = new T.Mesh(quad)
layer.frustumCulled = false
screen.add(layer)
function fx(src, val) {
  const uniforms = {}
  for (const k in val) uniforms[k] = { value: val[k] }
  return new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader:
      'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:
      'varying vec2 v;uniform sampler2D img;uniform vec2 stepV;' + src,
  })
}
const threshold = fx(
  `
vec3 getLight(vec2 p){
 vec3 col=texture2D(img,p).rgb;
 float peak=max(col.r,max(col.g,col.b));
 return col*smoothstep(.42,.99,peak)*smoothstep(.035,.39,peak-min(col.r,min(col.g,col.b)));
}
void main(){vec2 j=stepV;vec2 h=vec2(j.x,-j.y);
 gl_FragColor=vec4(.25*(getLight(v+j)+getLight(v-j)+getLight(v+h)+getLight(v-h)),1.);
}`,
  { img: frame.texture, stepV: new T.Vector2() },
)
const blur = fx(
  `
void main(){
 vec3 sum=texture2D(img,v).rgb*.227027;
 sum+=(texture2D(img,v+stepV*1.384615).rgb+texture2D(img,v-stepV*1.384615).rgb)*.316216;
 sum+=(texture2D(img,v+stepV*3.230769).rgb+texture2D(img,v-stepV*3.230769).rgb)*.070270;
 gl_FragColor=vec4(sum,1.);
}`,
  { img: null, stepV: new T.Vector2() },
)
const compose = fx(
  `
uniform sampler2D tight,wide;uniform float boost,warp;
void main(){
 vec2 p=v-.5;
 vec2 shift=p*dot(p,p)*(.002+.009*boost+.055*warp);
 vec4 c=texture2D(img,v);
 c.r=texture2D(img,v+shift).r;
 c.b=texture2D(img,v-shift).b;
 float weight=boost*smoothstep(.16,.56,length(p));
 if(weight>.004){
  vec4 accum=c;
  for(int i=1;i<=6;i++)accum+=texture2D(img,v-p*(float(i)*.0071*weight));
  c=mix(c,accum/7.,.68*weight);
 }
 vec3 halo=texture2D(tight,v).rgb*.39+texture2D(wide,v).rgb*.62;
 vec3 rgb=max(vec3(0.),c.rgb);
 rgb=1.055*pow(rgb,vec3(.4166667))-.055;
 rgb=max(vec3(0.),rgb)*1.067-vec3(.012);
 rgb+=pow(halo,vec3(.69))*.81;
 gl_FragColor=vec4(rgb,c.a);
}`,
  {
    img: frame.texture,
    tight: b.texture,
    wide: wide.texture,
    boost: 0,
    warp: 0,
  },
)
function pass(material, target) {
  layer.material = material
  renderer.setRenderTarget(target)
  renderer.render(screen, view)
}
function diffuse(input, output, u, v) {
  blur.uniforms.img.value = input.texture
  blur.uniforms.stepV.value.set(u / output.width, v / output.height)
  pass(blur, output)
}
function draw() {
  renderer.setRenderTarget(frame)
  renderer.render(scene, camera)
  pass(threshold, bright)
  diffuse(bright, a, 1, 0)
  diffuse(a, b, 0, 1)
  diffuse(b, lo, 1.45, 0)
  diffuse(lo, wide, 0, 1.45)
  pass(compose, null)
}
function flareTexture() {
  let canvas = document.createElement('canvas')
  canvas.width = canvas.height = 192
  let ctx = canvas.getContext('2d'),
    grad = ctx.createRadialGradient(96, 96, 0, 96, 96, 96)
  for (let [p, value] of [
    [0, 1],
    [0.12, 0.81],
    [0.27, 0.24],
    [0.55, 0.065],
    [0.8, 0.015],
    [1, 0],
  ]) {
    grad.addColorStop(p, 'rgba(255,255,255,' + value + ')')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 192, 192)
  return new T.CanvasTexture(canvas)
}
const flare = flareTexture()
function spark(parent, x, y, z, color, w, h, opacity) {
  const s = new T.Sprite(
    new T.SpriteMaterial({
      map: flare,
      color,
      opacity,
      depthWrite: false,
      transparent: true,
      blending: T.AdditiveBlending,
      fog: false,
    }),
  )
  s.position.set(x, y, z)
  s.scale.set(w, h, 1)
  s.renderOrder = 8
  parent.add(s)
  return s
}
const hero = pilot(scene, spark),
  bird = hero.root
const effects = skillFX(hero),
  gestures = flightGestures(hero.rig),
  flame = { value: 0 }
const timer = { value: 0 },
  fireControl = ignition(),
  plasma = exhaust(scene, hero.motors),
  gather = { value: 0 },
  surge = { value: 0 }
const backdrop = new T.Texture(sky)
backdrop.colorSpace = T.SRGBColorSpace
backdrop.anisotropy = 4
function skyReady() {
  backdrop.needsUpdate = true
}
if (sky.complete) skyReady()
else sky.addEventListener('load', skyReady, { once: true })
const firmament = new T.Mesh(
  new T.SphereGeometry(1280, 48, 30),
  new T.ShaderMaterial({
    uniforms: { tex: { value: backdrop } },
    vertexShader: `varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D tex;varying vec3 ray;
 void main(){
   vec3 dir=normalize(ray);
   float phi=atan(dir.x,-dir.z)-.648;
   float h=asin(clamp(dir.y,-1.,1.));
   vec2 p=vec2(.5+.607*sin(phi),.554+.921*h);
   p.x=mix(p.x,.996-.264*(p.x-.996),smoothstep(.98,1.01,p.x));
   p.x=mix(.004-p.x*.26,p.x,smoothstep(-.004,.015,p.x));
   vec3 c=texture2D(tex,vec2(p.x,clamp(p.y,.003,.997))).rgb;
   c*=.70+smoothstep(.27,.52,abs(p.y-.5))*.11;
   float beyond=smoothstep(.961,1.1,p.y)+1.-smoothstep(-.14,.065,p.y);
   gl_FragColor=vec4(mix(c,vec3(.002,.002,.016),beyond),1.);
 }`,
    depthWrite: false,
    side: T.BackSide,
  }),
)
firmament.renderOrder = -2200
scene.add(firmament)
for (const { s, nozzle, trim } of hero.motors) {
  for (let core = 0; core < 2; core++) {
    const jetGeom = new T.CylinderGeometry(1, 1, 1, 20, 26, true).translate(
      0,
      -0.5,
      0,
    )
    let jetMat = new T.ShaderMaterial({
      uniforms: {
        t: timer,
        boost: thrust,
        flame,
        gather,
        surge,
        trim,
        side: { value: s },
        core: { value: core },
      },
      transparent: true,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      vertexShader: `uniform float t,boost,side,core,trim,gather,surge;varying float q;varying float angle;
  void main(){
    vec3 p=position;q=-p.y;angle=position.x;
    float wave=sin(36.*q-t*29.+side*3.)*.057+sin(42.*q+t*46.)*.042;
    float r=mix(.139,.091,core)*(1.-.88*q)*(.98+wave)*(1.+boost*.132+trim*.212+.39*surge-.15*gather);
    p.xz*=r;
   float length=(1.46+boost*1.81+trim*1.46+.047*sin(t*32.+side))*(1.-.42*core)*(1.-.744*gather+.497*surge);
    p.y*=length;
    p.x+=side*length*q*.032+q*.017*sin(t*31.+q*34.+side);
    p.z+=q*q*.093*length;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`,
      fragmentShader: `varying float q; varying float angle; uniform float t,boost,core,flame;
  void main(){
    float u=clamp(q,0.,1.);
    float bands=sin(47.*u-23.*t+angle*2.)*.14;
    vec3 col=mix(vec3(.008,.39,1.),vec3(.19,.014,1.),smoothstep(.03,.77,u));
    col=mix(col,vec3(.345,.88,1.),core*(1.-u*.72));
    col=mix(col,vec3(1.5,.08+.45*core,.005),flame);
    float alpha=pow(1.-u,1.74)*(.322+core*.132+bands+boost*.19);
    gl_FragColor=vec4(col,alpha);
  }`,
    })
    let plume = new T.Mesh(jetGeom, jetMat)
    plume.frustumCulled = false
    plume.renderOrder = 10
    nozzle.add(plume)
  }
  const count = 44
  const particles = new T.BufferGeometry(),
    randoms = []
  for (let i = 0; i < count; i++)
    randoms.push(rand(0, 1), rand(0, 6.28), rand(0.03, 0.197))
  particles.setAttribute('position', new T.Float32BufferAttribute(randoms, 3))
  const sparks = new T.Points(
    particles,
    new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      uniforms: { t: timer, boost: thrust },
      vertexShader: `uniform float t,boost;varying float u;
    void main(){
      u=fract(position.x+t*(1.73+position.z*1.8));
      float r=position.z*(1.+u*1.18);
      vec3 p=vec3(cos(position.y)*r,-u*(1.2+boost*1.7),r*sin(position.y)+.083*u*u);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      gl_PointSize=(2.3+boost*1.73)*(1.-u*.56);
    }`,
      fragmentShader: `varying float u;void main(){gl_FragColor=vec4(.26,.78,1.,(1.-u)*(1.-smoothstep(.08,.5,length(gl_PointCoord-.5))));}`,
    }),
  )
  sparks.frustumCulled = false
  sparks.renderOrder = 12
  nozzle.add(sparks)
}
// Small aircraft moving along distant lanes
const traffic = []
const commuter = new T.BoxGeometry(1, 0.29, 2.36)
for (let i = 0; i < 30; i++) {
  let craft = new T.Group(),
    s = i % 2 === 0 ? 1 : -1
  const light = s < 0 ? 0x95edff : 0xff3161
  let box = new T.Mesh(commuter, new T.MeshBasicMaterial({ color: 0x222249 }))
  craft.add(box)
  spark(craft, 0, 0, 1.26, light, 3.4, 1.08, 1.74)
  spark(craft, 0, 0, 1.26, light, 4.1, 0.36, 2.25)
  craft.position.set(s * rand(20, 26), rand(-28, -12), -i * 12 - 40)
  traffic.push({
    craft,
    s,
    offset: rand(0, 610),
    lane: craft.position.x,
    base: craft.position.y,
    velocity: s < 0 ? -38 : 43,
  })
  scene.add(craft)
}
const particles = 670,
  verts = new Float32Array(particles * 6),
  cols = new Float32Array(particles * 6),
  specks = []
for (let i = 0; i < particles; i++) {
  const x = rand(-45, 45),
    y = rand(-33, 33),
    z = rand(0, 142)
  specks.push({ x, y, z, scale: rand(0.09, 1.33) })
  const k = rand(0.15, 0.89)
  cols.set(
    (Math.random() > 0.65 ? [1, 0.18, 0.36] : [0.35, 0.76, 1]).map(
      (c) => c * k,
    ),
    i * 6,
  )
}
const geometry = new T.BufferGeometry()
geometry.setAttribute(
  'position',
  new T.BufferAttribute(verts, 3).setUsage(T.DynamicDrawUsage),
)
geometry.setAttribute('color', new T.BufferAttribute(cols, 3))
const stars = new T.LineSegments(
  geometry,
  new T.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.71,
    blending: T.AdditiveBlending,
    depthWrite: false,
  }),
)
stars.frustumCulled = false
stars.renderOrder = 11
scene.add(stars)
let W,
  H,
  ratio,
  scale,
  quality = 1,
  avg = 16,
  activeFrames = 0
function size() {
  W = innerWidth
  H = Math.max(1, innerHeight)
  ratio = W / H
  const res =
    Math.min(devicePixelRatio, 2, Math.sqrt(3300000 / (W * H))) * quality
  renderer.setPixelRatio(res)
  renderer.setSize(W, H, false)
  const w = canvas.width,
    h = canvas.height
  frame.setSize(w, h)
  const u = Math.max(1, w >> 2),
    v = Math.max(1, h >> 2)
  for (let tar of [bright, a, b]) tar.setSize(u, v)
  for (let tar of [lo, wide])
    tar.setSize(Math.max(1, w >> 3), Math.max(1, h >> 3))
  threshold.uniforms.stepV.value.set(1 / w, 1 / h)
  camera.aspect = ratio
  scale = Math.min(1, ratio * 1.56)
  bird.scale.setScalar(scale)
}
window.addEventListener('resize', size)
size()
let x = 0,
  y = 0,
  roll = 0,
  lean = 0,
  pitch = 0,
  distance = 0,
  travel = 0,
  time = 0,
  speed = 72,
  down = null,
  lastMove = -1000
let orbit = null,
  orbitA = 0,
  orbitB = 0,
  boost = 0,
  touchId = -1,
  charging = false
let wantsSkill = false
let pose = { x: 0, y: 0, dx: 0, dy: 0 }
let steeringSnapshot = null,
  correctionX = 0,
  correctionY = 0
const held = (a, b) => +(keys.has(a) || keys.has(b))
const firing = () => keys.has('Space') || charging

function steeringIntent() {
  if (down) {
    // Lead the drag target by the distance needed to brake.
    const aim = (target, position, velocity) => {
      const error = target - position
      return Math.abs(error) < 0.008
        ? 0
        : clamp((error - velocity * 0.043) * 7.5)
    }
    return [aim(down.tx, pose.x, pose.dx), aim(down.ty, pose.y, pose.dy)]
  }
  return [
    held('ArrowRight', 'KeyD') - held('ArrowLeft', 'KeyA'),
    held('ArrowUp', 'KeyW') - held('ArrowDown', 'KeyS'),
  ]
}
function sendControl() {
  if (
    !['countdown', 'race'].includes(race.state?.phase) ||
    race.me?.finish ||
    race.me?.out
  )
    return
  const [u, v] = steeringIntent()
  input(u, v, firing())
}
// Keep sending held controls at the simulation rate, even on a slow render frame.
setInterval(sendControl, tickMs)

el('skill').onclick = () => {
  if (race.state?.phase === 'race') wantsSkill = true
}
function clear() {
  wantsSkill = false
  fireControl.reset()
  keys.clear()
  down = null
  orbit = null
  touchId = -1
  charging = false
  sendControl()
}
addEventListener('blur', clear)
document.addEventListener('visibilitychange', clear)
addEventListener('keydown', (e) => {
  if (!race.active) return
  if (
    (e.code === 'ShiftLeft' || e.code === 'ShiftRight') &&
    !e.repeat &&
    race.state.phase === 'race'
  )
    wantsSkill = true
  if (
    (axis[e.code] || e.code === 'Space') &&
    !e.metaKey &&
    !e.altKey &&
    !e.ctrlKey
  ) {
    e.preventDefault()
    if (!keys.has(e.code)) {
      keys.add(e.code)
      if (axis[e.code]) down = null
      lastMove = time
      sendControl()
    }
  }
})
addEventListener('keyup', (e) => {
  if (keys.delete(e.code)) sendControl()
})
const full = el('full')
full.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    full.style.display = 'none'
  }
  full.blur()
}
document.addEventListener('fullscreenchange', () => {
  const expanded = !!document.fullscreenElement
  full.title = expanded ? '退出全屏' : '全屏'
  full.setAttribute('aria-label', full.title)
  full
    .querySelector('path')
    .setAttribute(
      'd',
      expanded
        ? 'M9 3V9H3M15 3V9H21M3 15H9V21M15 21V15H21'
        : 'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15',
    )
})
if (!document.fullscreenEnabled) full.hidden = true

const boostBtn = el('boost')
boostBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault()
  boostBtn.setPointerCapture(e.pointerId)
  touchId = e.pointerId
  charging = true
  sendControl()
})
addEventListener('contextmenu', (e) => e.preventDefault())
document.body.addEventListener('pointerdown', (e) => {
  if (!race.active || e.target.closest('button')) return
  if (e.button === 2 || (e.pointerType === 'touch' && down)) {
    if (orbit) return
    orbit = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      a: orbitA,
      b: orbitB,
    }
  } else if (!down && e.button === 0) {
    down = {
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      x0: x,
      y0: y,
      tx: x,
      ty: y,
    }
  } else return
  document.body.setPointerCapture(e.pointerId)
  lastMove = time
})
addEventListener('pointermove', (e) => {
  if (orbit?.id === e.pointerId) {
    orbit.a += ((e.clientX - orbit.x) * Math.PI * 2) / W
    orbit.b = clamp(orbit.b + ((e.clientY - orbit.y) * 3.2) / H, -0.78, 0.62)
    orbit.x = e.clientX
    orbit.y = e.clientY
    lastMove = time
  }
  if (down?.id !== e.pointerId) return
  down.tx = clamp(down.x0 + ((e.clientX - down.sx) * 4.1) / W)
  down.ty = clamp(down.y0 - ((e.clientY - down.sy) * 4.7) / H)
  lastMove = time
})
for (let key of ['pointerup', 'pointercancel', 'lostpointercapture'])
  addEventListener(key, (e) => {
    if (down?.id === e.pointerId) {
      down = null
      sendControl()
    }
    if (orbit?.id === e.pointerId) {
      orbit = null
      orbitA = Math.atan2(Math.sin(orbitA), Math.cos(orbitA))
    }
    if (e.pointerId === touchId) {
      charging = false
      touchId = -1
      sendControl()
    }
  })
const vec = new T.Vector3(),
  followPos = new T.Vector3()
const showPilot = showcase(scene, hero, spark)
const drawCourse = course(scene, spark, bird)
const worldEffects = raceWorld(scene)
let prev = 0,
  progress = 0
const compass = el('ribbon'),
  segments = Array.from(compass.children)
function loop(t) {
  const elapsed = t - prev,
    dt = Math.max(0.001, Math.min(0.05, (elapsed || 16.6) * 0.001))
  prev = t
  if (canvas.width === 0 || canvas.height === 0) {
    requestAnimationFrame(loop)
    return
  }
  if (activeFrames > 50 && elapsed < 120) avg = avg * 0.95 + elapsed * 0.05
  if (++activeFrames > 154 && avg > 26 && quality > 0.78) {
    quality *= 0.84
    activeFrames = 0
    avg = 16
    size()
  }
  time += dt
  changeMap(
    race.state?.room
      ? race.state.track
      : race.chooseTrack
        ? race.practiceTrack
        : 0,
  )
  const p = race.view
  if (race.reset) {
    effects.reset()
    gestures.reset()
  }
  hero.equip(race.preview ?? p?.character ?? race.character)
  if (race.reset) {
    race.reset = false
    fireControl.reset()
    progress = p?.distance || 0
    x = p?.x || 0
    y = p?.y || 0
    pose = { x, y, dx: p?.dx || 0, dy: p?.dy || 0 }
    correctionX = correctionY = 0
    steeringSnapshot = null
    if (!race.active) clear()
  }
  const racing = race.state?.phase === 'race' && p && !p.finish && !race.me.out
  const [u, v] = racing ? steeringIntent() : [0, 0]
  if (u || v || down) lastMove = time
  if (wantsSkill) {
    if (racing) {
      sendControl()
      cast(u, v)
    }
    wantsSkill = false
  }
  flame.value = racing && p.character === 0 && (p.activeMs || p.ultMs) ? 1 : 0
  const fire = racing && p.energy > 0 && firing()
  if (fire || orbit) lastMove = time
  const act = fireControl.update(dt, fire)
  const { coil, snap, flash } = act
  // Keep ignition effects responsive while following the server's thrust.
  const output = race.active ? (p.thrust ?? +p.boost) : 0
  boost = damp(boost, output, 19, dt)
  compose.uniforms.warp.value =
    racing && p.character === 4
      ? Math.sin(
          Math.PI * Math.min(1, p.activeMs / (balance.Nova.Duration * 1000)),
        )
      : 0
  gather.value = coil
  surge.value = flash
  thrust.value = boost
  compose.uniforms.boost.value = boost + 0.61 * flash
  timer.value = time
  const agile = racing && p.character === 1
  const factor =
    (1 + flight.boostSteering * output) *
    (agile ? 1 + balance.Kestrel.Agility : 1)
  const inertia = agile ? balance.Kestrel.InertiaCut : 0
  const now = performance.now()
  if (racing) {
    advanceSteering(pose, u, v, factor, inertia, dt * 1000)
    if (p !== steeringSnapshot) {
      const confirmed = predictSteering(
        p,
        race.received,
        now,
        race.acknowledged,
        race.history,
        factor,
        inertia,
      )
      const limit = agile && p.activeMs ? 0 : 0.095
      correctionX = clamp(pose.x + correctionX - confirmed.x, -limit, limit)
      correctionY = clamp(pose.y + correctionY - confirmed.y, -limit, limit)
      pose = confirmed
      steeringSnapshot = p
    }
    correctionX *= Math.exp(-dt * 24)
    correctionY *= Math.exp(-dt * 24)
    x = clamp(pose.x + correctionX)
    y = clamp(pose.y + correctionY)
  } else if (p && race.active) {
    x = p.x
    y = p.y
  }
  // Animate from input and flight velocity so a network correction never kicks the rig.
  const mx = racing
    ? 0.58 * u + 0.42 * clamp(pose.dx / (flight.lateralSpeed * factor))
    : 0
  const my = racing
    ? 0.55 * v + 0.45 * clamp(pose.dy / (flight.verticalSpeed * factor))
    : 0
  lean = damp(lean, mx, 13, dt)
  pitch = damp(pitch, my, 12, dt)
  speed = race.active ? p.speed : race.preview !== null ? 12 : 72
  const theta = heading(distance),
    grade = slope(distance)
  const ds = (speed * dt) / Math.hypot(1, Math.tan(theta), Math.tan(grade))
  if (race.active) {
    const aim = Math.min(
      infinite(race.state) ? Infinity : flight.finish,
      p.distance + p.speed * clamp((now - race.received) / 1000, 0, 0.1),
    )
    progress =
      Math.abs(aim - progress) > 16
        ? aim
        : Math.min(
            infinite(race.state) ? Infinity : flight.finish,
            Math.max(progress, damp(progress + speed * dt, aim, 18, dt)),
          )
    distance = progress % flight.lap
    guideGate(progress, x, y)
  } else {
    distance = (distance + ds) % flight.lap
  }
  travel = (travel + ds) % 142
  const turn = heading(distance + 67) - theta
  roll = damp(roll, clamp(-mx * 0.84 - turn * 0.52, -0.96, 0.96), 14, dt)
  orbitA = damp(orbitA, orbit?.a || 0, orbit ? 17 : 5.35, dt)
  orbitB = damp(orbitB, orbit?.b || 0, orbit ? 17 : 5.35, dt)
  const roam = clamp(Math.abs(orbitA) * 1.5 + Math.abs(orbitB) * 2, 0, 1)
  const motion = hero.animate(
    time,
    dt,
    roll,
    pitch,
    lean,
    boost,
    turn,
    grade,
    slope(distance + 44) - grade,
    mx,
    my,
    act,
  )
  const drift = scale * (race.active ? 0.45 : 1)
  const bob = drift * motion.y
  const xx =
      routeX(distance) +
      (race.active
        ? lateral(progress, x * flight.xRange, p.lane)
        : x * flight.xRange),
    yy = routeY(distance) + y * flight.yRange
  bird.position.set(
    xx + drift * (Math.cos(theta) * motion.x - Math.sin(theta) * motion.z),
    yy + bob,
    drift * (Math.sin(theta) * motion.x + Math.cos(theta) * motion.z),
  )
  bird.rotation.set(0, -theta - 0.23 * lean, 0, 'YXZ')
  drawCourse(progress, dt, time, x, y)
  if (race.active) {
    gestures.update(p, race.state, now / 1000, dt, mx, boost, my, fire)
    effects.update(p, dt)
  }
  worldEffects(race.state, p, progress, time, bird, race.active)
  plasma.update(time, act)

  // A third-person camera follows the tangent, with a damped orbital offset.
  const gap = 6.31 + 0.14 * boost - 0.58 * roam
  if (
    race.active &&
    p.hitMs > 0 &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    bird.position.y += 0.043 * Math.sin(time * 61)
  const fov =
    54 +
    (race.active && p.ultMs ? 7 : 0) +
    10 * boost +
    0.73 * motion.load -
    3.65 * coil +
    4.46 * snap
  camera.fov = fov
  camera.updateProjectionMatrix()
  camera.projectionMatrix.elements[9] = -0.093
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  const look = -theta - turn * 0.55 - lean * 0.074
  const elevator =
    0.69 * grade + 0.085 * pitch - 0.025 + 0.043 * Math.sin(time * 0.54) * boost
  camera.rotation.set(
    elevator * (1 - roam) + orbitB,
    look + orbitA,
    clamp(-roll * 0.11 + turn * 0.12, -0.12, 0.12) * (1 - roam),
    'YXZ',
  )
  const focal = gap * Math.tan((fov * Math.PI) / 360) * 2
  const height =
    0.146 - 0.028 * boost - 0.081 * roam - y * 0.079 * (1 - roam) - 0.025 * coil
  const side = race.active ? (0.143 * x + 0.055 * lean) * (1 - roam) : 0.23
  vec.set(-side * focal * Math.min(ratio, 1.9), height * focal, gap)
  vec.applyQuaternion(camera.quaternion)
  camera.position
    .set(xx, yy, 0)
    .add(vec)
    .lerp(followPos.copy(bird.position).add(vec), 0.11 + 0.42 * roam)
  if (race.preview !== null) {
    // Keep the pilot in the open half of the screen while the course moves behind it.
    const tall = ratio < 0.92
    camera.rotation.set(0, -theta, 0, 'YXZ')
    camera.projectionMatrix.elements[8] = tall ? 0 : -0.435
    camera.projectionMatrix.elements[9] = tall ? -0.55 : -0.08
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    bird.rotation.y = -theta + race.angle
    camera.position.copy(bird.position)
    const zoom = showPilot(race, t, thrust)
    const radius = tall
      ? (7.3 + zoom) * scale
      : Math.max(H < 500 ? 3.95 : 3.68, 5.35 / ratio) + zoom
    camera.position.add(
      vec.set(0, 0, radius).applyQuaternion(camera.quaternion),
    )
  } else showPilot(race, t, thrust)
  firmament.position.copy(camera.position)
  for (let plane of traffic) {
    plane.offset = (plane.offset + ds - plane.velocity * dt + 610) % 610
    let z = plane.offset - 459
    plane.craft.position.set(
      routeX(distance - z) + plane.lane,
      routeY(distance - z) + plane.base,
      z,
    )
    plane.craft.rotation.y = -heading(distance - z)
  }
  for (let i = 0; i < particles; i++) {
    const p = specks[i],
      z = ((p.z + travel) % 142) - 105
    const j = i * 6
    const length = p.scale * (0.91 + 4.06 * boost + 4.2 * snap)
    verts[j] = xx + p.x
    verts[j + 3] = xx + p.x + Math.tan(theta) * length
    verts[j + 1] = yy + p.y
    verts[j + 4] = yy + p.y + Math.tan(grade) * length
    verts[j + 2] = z
    verts[j + 5] = z - length
  }
  stars.material.opacity = 0.46 + boost * 0.36
  geometry.attributes.position.needsUpdate = true
  if (!activeMap) {
    fly(distance)
    arches(distance)
  } else alternate.update(distance, time, camera)
  el('speed').textContent = Math.round(speed * 3.6)
  el('height').textContent = Math.round(
    [1280, 830, 3240, 640, 29][activeMap] + yy + bob,
  )
  el('power').style.width = 44 + 56 * Math.max(boost, coil, flash) + '%'
  el('level').style.width = clamp(50 + yy, 1, 100) + '%'
  const bearing = (-(look + orbitA) * 180) / Math.PI
  const mid = Math.round(bearing / 15)
  for (let i = 0; i < 7; i++) {
    const deg = ((((mid - 3 + i) * 15) % 360) + 360) % 360
    const name =
      { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] ||
      String(deg).padStart(3, '0')
    if (segments[i].textContent !== name) segments[i].textContent = name
  }
  compass.style.transform =
    'translateX(' + ((mid - bearing / 15) * 100) / 7 + '%)'
  el('guide').style.opacity = time - lastMove < 4.5 ? '0' : '1'
  el('mode').textContent = flame.value
    ? '超载燃烧'
    : act.age < 0.11
      ? '推进蓄力'
      : boost > 0.04 && (!fire || (p?.energy < 0.65 && output < 0.98))
        ? '减速巡航'
        : act.firing
          ? '喷射加速'
          : orbit
            ? '自由环视'
            : '自由巡航'
  document.body.classList.toggle('active', act.age < 0 || act.firing)
  draw()
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
