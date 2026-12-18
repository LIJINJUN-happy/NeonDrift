import * as T from 'three'
import { routeX, routeY } from './route.js'
const { sin, cos, PI } = Math
const tau = 2 * PI
const themes = [
  null,
  null,
  {
    haze: 0x718aca,
    rock: 0x243761,
    light: 0x8bcafe,
    cap: 0xe5faff,
    edge: 0x38ffe7,
    signal: 0xce6aff,
  },
  {
    haze: 0x873445,
    rock: 0x21162d,
    light: 0x732735,
    cap: 0x35152b,
    edge: 0xff4810,
    signal: 0xffb138,
  },
  {
    haze: 0x2d90ac,
    rock: 0x122442,
    light: 0x346da0,
    cap: 0x25d9bf,
    edge: 0x22ffe6,
    signal: 0xfe59c5,
  },
]

// Coordinates are baked along the centerline; each chunk moves only along Z.
// Edges on the flight corridor side remain outside the steering envelope.
function landscape(world, id, uniforms) {
  const snow = id === 2,
    lava = id === 3,
    sea = id === 4
  const theme = themes[id],
    chunks = []
  let seed = 90210 + id
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const rand = (a, b) => a + (b - a) * random()
  const col = (c, k = 1) => new T.Color(c).multiplyScalar(k)
  const rock = col(theme.rock),
    lit = col(theme.light),
    cap = col(theme.cap)
  const edge = col(theme.edge, 1.7),
    signal = col(theme.signal, 1.7)
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms,
    vertexShader: `attribute vec3 color; varying vec3 rgb;varying vec3 pos;
    void main(){rgb=color;vec4 p=modelViewMatrix*vec4(position,1.);pos=p.xyz;gl_Position=projectionMatrix*p;}`,
    fragmentShader: `uniform vec3 haze;uniform float kind;varying vec3 rgb;varying vec3 pos;
    void main(){
      float d=length(pos);
      float fog=1.-exp(-pow(d/340.,1.55));
      vec3 c=rgb;
      if(kind==3.)c+=vec3(.34,.018,.004)*exp(-abs(pos.y+29.)*.057);
      gl_FragColor=vec4(mix(c,haze*(.66+.3*smoothstep(-.25,.4,pos.y/d)),fog),1.);
    }`,
  })
  for (let chunk = 0; chunk < 20; chunk++) {
    const positions = [],
      colors = [],
      base = chunk * 120
    function vertex(v, c) {
      const [x, y, z] = v
      positions.push(routeX(base + z) + x, routeY(base + z) + y, -z)
      colors.push(c.r, c.g, c.b)
    }
    function tri(a, b, c, tone) {
      vertex(a, tone)
      vertex(b, tone)
      vertex(c, tone)
    }
    function quad(a, b, c, d, tone) {
      tri(a, b, c, tone)
      tri(a, c, d, tone)
    }
    function strip(a, b, w, color) {
      const horizontal = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0])
      const offset = ([x, y, z]) => (horizontal ? [x + w, y, z] : [x, y + w, z])
      quad(a, b, offset(b), offset(a), color)
    }
    function tower(x, y, z, r, top, color) {
      const point = (j, h) => [
        x + r * cos((j * tau) / 6),
        h,
        z + r * sin((j * tau) / 6),
      ]
      for (let j = 0; j < 6; j++)
        quad(
          point(j, y),
          point(j + 1, y),
          point(j + 1, top),
          point(j, top),
          color,
        )
    }
    // Broken concentric ledges form asymmetric peaks and fractured sea stacks.
    function peak(side, z, margin, radius, bottom, top, layer) {
      const count = sea ? 9 : 11
      const cx = margin + radius,
        lean = rand(-0.55, 0.65) * radius
      const profile = snow
        ? [1, 0.97, 0.94, 0.81, 0.49, 0.035]
        : lava
          ? [1, 0.88, 0.97, 0.79, 0.81, 0.58]
          : [1, 0.85, 0.84, 0.66, 0.45, 0.28]
      let prev
      const jag = Array.from({ length: count }, () => rand(0.72, 1.06))
      for (let l = 0; l < profile.length; l++) {
        const row = []
        const t = l / (profile.length - 1)
        for (let j = 0; j < count; j++) {
          const a = (tau * j) / count + 0.08 * sin(l * 3 + j)
          const r = radius * profile[l] * jag[j] * rand(0.91, 1.09)
          const x = side * Math.max(margin, cx + cos(a) * r + lean * t)
          const h =
            bottom +
            (top - bottom) *
              ((snow ? Math.sqrt(t) : t) +
                rand(-0.074, 0.074) * (l === 0 || l === 5 ? 0.22 : 1))
          row.push([x, h, z + sin(a) * r * 0.87])
        }
        if (prev) {
          for (let j = 0; j < count; j++) {
            const k = (j + 1) % count
            const shade =
              0.44 +
              0.39 * cos((j * tau) / count + 0.6) * side +
              0.11 * random()
            const dark = rock
              .clone()
              .lerp(lit, Math.max(0.03, shade * t))
              .multiplyScalar(rand(0.56, 1.35))
            const snowLine = snow && l >= 4 && (l === 5 || random() > 0.28)
            const bright = snowLine
              ? cap.clone().multiplyScalar(0.42 + 0.52 * shade)
              : dark.clone().multiplyScalar(rand(0.65, 1.5))
            tri(
              prev[j],
              prev[k],
              row[k],
              snowLine && l === 5 ? bright.clone().multiplyScalar(0.71) : dark,
            )
            tri(prev[j], row[j], row[k], bright)
            if (!layer && lava && j % 3 === 1 && l < 5) {
              const fissure = (v) => [v[0] - side * 0.35, v[1], v[2]]
              strip(
                fissure(prev[j]),
                fissure(row[j]),
                rand(0.15, 0.56),
                random() > 0.5 ? edge : signal,
              )
            }
          }
        }
        prev = row
      }
      for (let j = 0; j < count; j++) {
        const a = prev[j],
          b = prev[(j + 1) % count]
        tri(
          a,
          b,
          [side * (cx + lean), top + 1, z],
          cap.clone().multiplyScalar(rand(0.55, 1.05)),
        )
      }
      if (sea && !layer) {
        // Bioluminescent coral branches grow on the seaward faces.
        for (let j = 0; j < 8; j++) {
          const x = side * (cx + lean + rand(-2, 2)),
            h = rand(1, 5),
            cl = j % 3 ? edge : signal
          const stem = [x, top + h, z + j * 0.24]
          strip([x, top - 1, z + j * 0.24], stem, 0.27, cl)
          strip(
            [x, top + h * 0.47, z + j * 0.24],
            [x + rand(-2, 2), top + h * 0.84, z + j * 0.24],
            0.17,
            cl,
          )
        }
      }
    }
    for (const s of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        const open = (chunk + (s > 0 ? 1 : 0)) % 5 === 1
        const high = sea
          ? rand(open ? -14 : 2, open ? 5 : 35)
          : lava
            ? rand(24, 96)
            : rand(open ? -24 : 5, open ? 8 : 69)
        peak(
          s,
          j * 40 + rand(0, 24),
          rand(20, sea ? 43 : 34),
          snow ? rand(23, 44) : rand(13, 26),
          snow ? -195 : lava ? -92 : -54,
          high,
          0,
        )
        if (sea)
          peak(s, j * 40 + 24, rand(18, 32), rand(5, 12), -41, rand(-12, 7), 0)
      }
      for (let j = 0; j < 4; j++) {
        const deep = j > 1
        peak(
          s,
          rand(0, 120),
          deep ? rand(145, 290) : rand(64, 115),
          rand(37, 86),
          -110,
          sea ? rand(9, 46) : rand(60, snow ? 145 : 132),
          1,
        )
      }
      // Illuminated race pylons, chevrons and low guide cables.
      for (let j = 0; j < 3; j++) {
        const z = j * 40 + 6,
          x = s * 19.6,
          h = sin(((base + z) * tau) / 400) * 5 - 1
        if (j !== 1 && (chunk + j) % 2 === 0) continue
        tower(x, snow ? -195 : lava ? -90 : -56, z, 0.62, h + 2, rock)
        tower(x, h + 0.24, z, 0.64, h + 1.86, edge)
        tower(x, h - 1, z, 0.65, h - 0.57, signal)
        if (j === 1) {
          for (let k = 0; k < 3; k++) {
            const y = h + 4 + k * 2
            strip([x + s * 1.4, y + 1.1, z], [x, y, z], 0.36, edge)
            strip([x, y, z], [x - s * 1.4, y + 1.1, z], 0.36, edge)
          }
        }
      }
      for (let j = 0; j < 12; j++) {
        const point = (z) => [
          s * 19.6,
          -12.6 + 1.4 * sin((tau * (base + z)) / 120),
          z,
        ]
        strip(point(j * 10), point(j * 10 + 10), 0.14, j % 6 ? edge : signal)
      }
    }
    // Open navigation arches at marked sectors.
    if (lava && chunk % 3 === 0) {
      // Cooling fins and molten vents emerging from the canyon floor.
      for (let j = 0; j < 11; j++) {
        const x = rand(-16, 16),
          z = rand(0, 110),
          top = rand(-31, -18)
        tower(x, -98, z, 0.18, top, edge)
        tower(x, top, z, 0.29, top + 1.8, signal)
        for (let k = 0; k < 8; k++) {
          const ax = x + rand(-1.5, 1.5),
            ay = top + rand(2, 6)
          strip([ax, ay, z], [ax + 0.18, ay + 0.47, z], 0.14, edge)
        }
      }
    }
    if (chunk % 4 === 2) {
      for (let j = 0; j < 24; j++) {
        const v = (i, r) => [
          cos((i * PI) / 24) * r,
          sin((i * PI) / 24) * r - 2,
          55,
        ]
        quad(v(j, 22), v(j + 1, 22), v(j + 1, 23.7), v(j, 23.7), rock)
        quad(
          v(j, 21.64),
          v(j + 1, 21.64),
          v(j + 1, 21.93),
          v(j, 21.93),
          j % 4 ? edge : signal,
        )
      }
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    const mesh = new T.Mesh(geo, mat)
    mesh.frustumCulled = false
    world.add(mesh)
    chunks.push(mesh)
  }
  return (distance) => {
    for (let i = 0; i < chunks.length; i++) {
      const z = ((distance - i * 120 + 3600) % 2400) - 1200
      chunks[i].visible = Math.abs(z) < 910
      chunks[i].position.z = z
    }
  }
}

const noise = `
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){
 vec2 f=fract(p),i=floor(p);
 f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float field(vec2 p){return noise(p)*.55+noise(p*2.12)*.27+noise(p*4.3)*.13+noise(p*8.6)*.05;}
`
function surface(world, uniforms) {
  const geo = new T.PlaneGeometry(2100, 1960, 2, 2).rotateX(-PI / 2)
  const mat = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `varying vec3 pos;void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform vec3 haze;uniform float kind,clock,phase;varying vec3 pos;
  ${noise}
  void main(){
   vec2 ray=pos.xz-cameraPosition.xz;
   float dist=length(ray);
   // Repeat the surface exactly every lap.
   vec2 p=vec2(pos.x,mod(phase-pos.z,2400.));
   vec3 c;
   if(kind==3.){
     vec2 uv=p*.082+vec2(clock*.13,clock*.28);
     float v=field(uv+2.7*field(uv*.41));
     float seam=1.-smoothstep(.012,.065,abs(v-.51));
     c=mix(vec3(.055,.003,.008),vec3(.67,.029,.004),v*v);
     c+=vec3(2.5,.29,.008)*seam+vec3(1.,.51,.03)*pow(seam,6.);
   }else if(kind==4.){
     vec2 uv=p*vec2(.072,.57);
     float wave=field(uv+vec2(clock*.47,-clock*.56));
     float path=exp(-abs(ray.x/max(1.,dist)+.22)*9.);
     c=mix(vec3(.003,.019,.095),vec3(.004,.45,.43),wave);
     c+=vec3(.37,.115,.49)*path*smoothstep(.37,.71,wave);
     c+=vec3(.08,.85,1.)*smoothstep(.66,.76,wave)+vec3(.1,.13,.4)*pow(wave,4.);
   }else{
     float snow=field(p*.068);
     c=mix(vec3(.038,.09,.28),vec3(.46,.73,1.),snow);
     c+=vec3(.1,.48,.67)*(1.-smoothstep(.003,.017,abs(snow-.55)));
   }
   gl_FragColor=vec4(mix(c,haze,smoothstep(85.,630.,dist)),1.);
  }`,
  })
  const ground = new T.Mesh(geo, mat)
  world.add(ground)
  return ground
}

function atmosphere(world, uniforms) {
  const sky = new T.Mesh(
    new T.SphereGeometry(1200, 48, 24),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 dir;uniform float clock,kind;uniform vec3 haze;
 ${noise}
 void main(){
  vec3 d=normalize(dir);
  vec2 p=vec2(atan(d.x,-d.z),asin(d.y));
  float h=smoothstep(-.08,.68,d.y);
  vec3 sky=mix(haze,vec3(.008,.003,.053),h);
  float clouds=field(p*vec2(4.,9.)+vec2(.04*clock,0.));
  if(kind==2.){
   float w=.29+.13*sin(4.*p.x+.3*clock)+.043*sin(p.x*11.);
   float rays=noise(vec2(p.x*86.+clock*.5,p.y*1.5));
   sky+=vec3(.02,.83,.59)*exp(-abs(p.y-w)*11.)*(.36+.64*rays);
   sky+=vec3(.33,.036,.59)*exp(-abs(p.y-w-.13)*12.)*rays;
  }else if(kind==3.){
   sky+=vec3(1.3,.115,.012)*pow(1.-smoothstep(-.08,.53,d.y),2.);
   sky*=.21+1.2*clouds;
  }else{
   sky+=vec3(.38,.045,.26)*exp(-abs(p.y-.09)*6.)+.13*clouds;
  }
  vec2 delta=p-vec2(-.23,.207);
  float r=length(delta);
  vec3 sun=kind==3.?vec3(2.,.31,.042):kind==2.?vec3(.61,.97,1.2):vec3(.97,.14,.31);
  float bands=kind==4.?step(.16,fract(delta.y*65.)) :1.;
  sky+=sun*(.13*exp(-r*6.)+bands*(1.-smoothstep(.122,.124,r)));
  if(kind==4.)sky*=.61;
  sky+=vec3(step(.996,hash(floor(p*340.)))*smoothstep(.2,.6,d.y));
  gl_FragColor=vec4(sky,1.);
 }`,
    }),
  )
  sky.renderOrder = -2300
  world.add(sky)
  return sky
}
export function terrain(world, id) {
  const uniforms = {
    phase: { value: 0 },
    clock: { value: 0 },
    kind: { value: id },
    haze: { value: new T.Color(themes[id].haze) },
  }
  const update = landscape(world, id, uniforms)
  const sky = atmosphere(world, uniforms),
    ground = surface(world, uniforms)
  const dust = new T.BufferGeometry(),
    points = []
  for (let j = 0; j < 820; j++)
    points.push(
      Math.random() * 120 - 60,
      Math.random() * 90 - 45,
      Math.random() * 180,
    )
  dust.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  const streaks = new T.Points(
    dust,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `uniform float clock,phase,kind;
 void main(){vec3 p=position;p.z=mod(p.z+phase,150.)-126.;
 p.y=mod(p.y+clock*(kind==2.?-6.:4.),90.)-45.;
 p.x+=sin(p.y*.15+clock)*1.4;
 vec4 v=modelViewMatrix*vec4(p,1.);
 gl_Position=projectionMatrix*v;gl_PointSize=clamp(110./max(2.,-v.z),1.,5.);
 }`,
      fragmentShader: `uniform float kind;void main(){
 float a=1.-smoothstep(.1,.5,length(gl_PointCoord-.5));
 gl_FragColor=vec4(kind==2.?vec3(.75,.86,1.):kind==3.?vec3(1.5,.2,.02):vec3(.05,.9,.85),a*.87);
 }`,
    }),
  )
  streaks.frustumCulled = false
  world.add(streaks)
  return (distance, time, camera) => {
    uniforms.phase.value = distance
    uniforms.clock.value = time
    sky.position.copy(camera.position)
    ground.position.y = id === 4 ? -29 : id === 2 ? -108 : -55
    streaks.position.set(routeX(distance), routeY(distance), 0)
    update(distance)
  }
}
