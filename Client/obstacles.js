import * as T from 'three'
import { routeX, routeY } from './route.js'
import { infinite, direction, tuning } from './formats.js'
import { flight } from './steering.js'

const clamp = (x) => Math.max(0, Math.min(1, x))
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))
export function split(d) {
  const s = d % 1200
  return smooth((s - 260) / 67) * smooth((560 - s) / 67)
}
export const widthAt = (d) => 1 - 0.7 * split(d)
export const lateral = (d, x, lane) =>
  widthAt(d) * x + lane * direction(d) * 9.3 * split(d)

const shapeColors = {
  missile: 0xff1534,
  avalanche: 0xbcefff,
  cyclone: 0x68cbff,
  lava: 0xff4515,
  rock: 0xff8548,
  train: 0xff2577,
  ice: 0x93bcff,
  laser: 0xff1252,
  mine: 0xff2244,
  box: 0xcb6bff,
  lift: 0x76ff98,
  wave: 0x5effec,
  vortex: 0xd445ff,
  turbo: 0x6effab,
  bar: 0xff4d45,
}
const good = new Set(['wave', 'lift', 'turbo'])
function featureMesh(type) {
  const root = new T.Group()
  const tone = new T.Color(shapeColors[type])
  const edge = new T.MeshBasicMaterial({
    color: tone.clone().multiplyScalar(1.8),
  })
  const core = new T.MeshBasicMaterial({
    color: tone,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const steel = new T.MeshStandardMaterial({ color: 0x26253d, metalness: 0.47 })
  function mesh(geo, mat, x = 0, y = 0, z = 0) {
    const o = new T.Mesh(geo, mat)
    o.position.set(x, y, z)
    root.add(o)
    return o
  }
  const box = (w, h, d, m, x, y, z) =>
    mesh(new T.BoxGeometry(w, h, d), m, x, y, z)
  const hoop = (r, w, m) => mesh(new T.TorusGeometry(r, w, 6, 40), m)
  if (type === 'missile') {
    const missile = mesh(new T.ConeGeometry(0.45, 2.4, 8), edge)
    missile.rotation.x = Math.PI / 2
    hoop(0.85, 0.055, edge)
    box(1.6, 0.14, 0.35, steel, 0, 0, -0.6)
  } else if (type === 'box') {
    const g = new T.BoxGeometry(1.16, 1.16, 1.16)
    mesh(g, core)
    root.add(
      new T.LineSegments(
        new T.EdgesGeometry(g),
        new T.LineBasicMaterial({ color: 0xeeafff }),
      ),
    )
    mesh(new T.OctahedronGeometry(0.45), edge)
    for (const x of [-0.99, 0.99]) box(0.04, 1.85, 0.06, edge, x, 0, 0)
  } else if (good.has(type)) {
    hoop(0.95, 0.055, edge)
    hoop(0.81, 0.023, edge)
    for (let y of [-0.34, 0.01])
      for (let s of [-1, 1])
        box(0.48, 0.084, 0.1, edge, s * 0.2, y, 0).rotation.z = -s * 0.55
  } else if (type === 'train') {
    box(2, 1.85, 1.9, steel, 0, 0, 0)
    for (let i = -4; i <= 4; i++)
      box(0.16, 0.63, 0.17, i === 4 ? edge : core, i * 0.21, 0.18, 0.95)
    for (let y of [-0.78, 0.83]) box(2, 0.08, 0.12, edge, 0, y, 0.99)
  } else if (type === 'laser' || type === 'bar') {
    box(2, 2, 0.16, core, 0, 0, 0)
    for (let v of [-0.98, 0, 0.98]) box(2, 0.045, 0.18, edge, 0, v, 0)
    for (let s of [-1, 1]) box(0.035, 2, 0.24, edge, s, 0, 0)
  } else if (type === 'lava') {
    box(2, 2, 0.3, core, 0, 0, 0)
    for (let i = -3; i <= 3; i++)
      mesh(
        new T.ConeGeometry(0.21, 1.8 + 0.15 * Math.cos(i), 7),
        i % 2 ? core : edge,
        i * 0.28,
        -0.08,
        0,
      )
  } else if (type === 'avalanche') {
    box(2, 1.55, 0.46, core, 0, 0.18, 0)
    for (let i = -5; i <= 5; i++)
      mesh(
        new T.ConeGeometry(0.13, 0.8 + 0.23 * Math.cos(i), 5),
        i % 2 ? core : edge,
        i * 0.18,
        -0.51,
        0,
      ).rotation.z = Math.PI
  } else if (type === 'vortex' || type === 'cyclone') {
    mesh(new T.CylinderGeometry(1, 0.12, 2, 20, 1, true), core)
    for (let i = 0; i < 6; i++) {
      let o = hoop(0.2 + i * 0.15, 0.028, edge)
      o.rotation.x = Math.PI / 2 + 0.13
      o.position.y = -0.87 + i * 0.34
    }
  } else {
    mesh(
      new T.IcosahedronGeometry(0.99, type === 'ice' ? 0 : 1),
      type === 'ice' ? core : steel,
    )
    const geom = new T.IcosahedronGeometry(1.02)
    root.add(
      new T.LineSegments(
        new T.EdgesGeometry(geom),
        new T.LineBasicMaterial({ color: tone }),
      ),
    )
    if (type === 'mine')
      for (let j = 0; j < 4; j++)
        box(0.13, 2, 0.16, edge, 0, 0, 0).rotation.z = (j * Math.PI) / 4
  }
  return root
}

// Reuse the same buffers as successive sectors come into view.
export function raceWorld(scene) {
  const container = new T.Group()
  scene.add(container)
  const models = new Map()
  const rails = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshBasicMaterial(),
    480,
  )
  rails.frustumCulled = false
  container.add(rails)
  const temp = new T.Object3D(),
    v = new T.Vector3(),
    col = new T.Color()
  const colors = [0x46ffae, 0x43d9ff, 0xff6d35]
  const spray = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
    55,
  )
  spray.frustumCulled = false
  container.add(spray)
  const aura = new T.Group()
  container.add(aura)
  const circles = Array.from({ length: 3 }, () => {
    const o = new T.Mesh(
      new T.TorusGeometry(1, 0.022, 5, 48),
      new T.MeshBasicMaterial({
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    aura.add(o)
    return o
  })
  const shield = new T.Mesh(
    new T.IcosahedronGeometry(1.49, 1),
    new T.MeshBasicMaterial({
      color: 0x61f7ff,
      wireframe: true,
      transparent: true,
      opacity: 0.24,
    }),
  )
  aura.add(shield)
  return (s, p, d, time, hero, active) => {
    container.visible = active
    if (!active) return
    let n = 0
    function beam(x, y, z, bx, by, bz, w, c) {
      if (n >= rails.instanceMatrix.count) return
      temp.position.set(routeX(z) + x, routeY(z) + y, d - z)
      v.set(routeX(bz) + bx, routeY(bz) + by, d - bz)
      temp.lookAt(v)
      temp.scale.set(w, w, temp.position.distanceTo(v) + 0.04)
      temp.position.lerp(v, 0.5)
      temp.updateMatrix()
      rails.setMatrixAt(n, temp.matrix)
      rails.setColorAt(n++, col.set(c).multiplyScalar(1.55))
    }
    const end = infinite(s) ? Infinity : flight.finish
    const first = Math.floor(d / 10) * 10 - 10
    for (let z = first; z < Math.min(d + 340, end); z += 10) {
      const lo = z % 1200
      const lanes = lo >= 260 && lo < 560 ? [-1, 0, 1] : [0]
      for (const lane of lanes) {
        const a = split(z),
          b = split(z + 10),
          c = colors[lane + 1]
        for (const side of [-1, 1]) {
          const x = lateral(z, side * 13.65, lane),
            nx = lateral(z + 10, side * 13.65, lane)
          beam(x, -10, z, nx, -10, z + 10, 0.105, c)
          if (z % 40 === 0) {
            beam(x, -10, z, x, 10, z, 0.1, c)
            beam(x, 10, z, x - side * 0.68, 10, z, 0.17, c)
          }
          if (a + b > 0) beam(x, 10, z, nx, 10, z + 10, 0.09, c)
        }
      }
      if (lo === 260) {
        for (let i = -1; i <= 1; i++) {
          const x = i * 9.3
          beam(
            x - 4.45,
            8,
            z,
            x + 4.45,
            8,
            z,
            0.38,
            colors[i * direction(z) + 1],
          )
          for (const sign of [-1, 1])
            beam(
              x + 4.45 * sign,
              8,
              z,
              x + 4.45 * sign,
              -10,
              z,
              0.16,
              colors[i * direction(z) + 1],
            )
        }
      }
    }
    rails.count = n
    rails.instanceMatrix.needsUpdate = true
    if (rails.instanceColor) rails.instanceColor.needsUpdate = true
    for (const list of models.values()) for (const o of list) o.visible = false
    for (const f of s.features) {
      const z = f.distance
      if (z < d - 3 || z - d > 305 || f.owner === p.id) continue
      const list = models.get(f.type) || []
      let o = list.find((x) => !x.visible)
      if (!o) {
        o = featureMesh(f.type)
        list.push(o)
        models.set(f.type, list)
        container.add(o)
      }
      o.visible = true
      const lane = f.type === 'box' ? p.lane : f.lane
      o.position.set(routeX(z) + lateral(z, f.x, lane), routeY(z) + f.y, d - z)
      o.scale.set(f.width * widthAt(z), f.height, Math.min(3, f.width))
      if (['rock', 'mine', 'ice', 'box'].includes(f.type))
        o.rotation.y = time * 1.8
      if (f.type === 'vortex' || f.type === 'cyclone') o.rotation.y = time * 3
    }
    aura.position.copy(hero.position)
    aura.rotation.copy(hero.rotation)
    const water = s.track === 4 && p.y < -0.83
    const brush = Math.abs(p.x) * flight.xRange > 13.65 - tuning.GrazeMeters
    spray.visible = water || brush || !!p.hitMs || p.effect.startsWith('NEAR')
    if (spray.visible) {
      spray.material.color
        .set(water ? 0x62faff : p.hitMs ? 0xff3311 : 0xffb437)
        .multiplyScalar(1.8)
      for (let j = 0; j < spray.count; j++) {
        const u = (time * 2.5 + j * 0.618) % 1,
          sign = water ? (j % 2 ? 1 : -1) : Math.sign(p.x) || 1
        temp.position.copy(hero.position)
        temp.position.x +=
          sign * (0.28 + u * (0.5 + Math.abs(Math.sin(j * 4)) * 1.8))
        temp.position.y +=
          (water ? -0.5 : 0) + Math.sin(u * 3.14) * Math.sin(j * 8) * 0.91
        temp.position.z += u * 3.7
        temp.rotation.set(0.4 * Math.sin(j), 0.56 * sign, 0)
        temp.scale.set(0.024, 0.018, 0.19 * (1 - u) + 0.035)
        temp.updateMatrix()
        spray.setMatrixAt(j, temp.matrix)
      }
      spray.instanceMatrix.needsUpdate = true
    }
    shield.visible =
      !!p.shieldMs || p.buff === 'cloak' || (p.character === 3 && p.ultMs > 0)
    for (let j = 0; j < 3; j++) {
      const ring = circles[j]
      ring.visible =
        p.ultMs > 0 ||
        p.hitMs > 0 ||
        p.buff === 'portal' ||
        p.buff === 'launch' ||
        p.buff === 'wind' ||
        p.effect.startsWith('NEAR')
      if (!ring.visible) continue
      const u = (time * 2 + j / 3) % 1
      ring.material.color.set(
        p.hitMs
          ? 0xff3311
          : p.ultMs
            ? [0xff4b14, 0x56eaff, 0xff56ca, 0xb1ff46, 0xb573ff][p.character]
            : 0x46ffec,
      )
      ring.material.opacity = (1 - u) * 0.85
      ring.position.z = u * 3
      ring.scale.setScalar(1 + u * 1.2)
      ring.rotation.set(
        0.2 * Math.cos(time * 5 + j),
        0.23 * Math.sin(time * 5 + j),
        time,
      )
      if (p.ultMs) {
        if (p.character === 0) {
          ring.position.z = u * 4
          ring.scale.setScalar(0.6 + u * 2)
        }
        if (p.character === 1) {
          ring.scale.set(2.7, 0.45 + u, 0.7)
          ring.rotation.z = 0.17 * Math.sin(time * 19)
        }
        if (p.character === 2) {
          ring.rotation.x = Math.PI / 2
          ring.position.z = 0
          ring.position.y = u * 2 - 1
        } else ring.position.y = 0
        if (p.character === 3) {
          ring.scale.setScalar(1 + u * 6)
          ring.position.z = -1
        }
        if (p.character === 4) {
          ring.rotation.y = time * 3 + j
          ring.position.z = 0
          ring.scale.setScalar(1.5)
        }
      } else ring.position.y = 0
    }
  }
}
