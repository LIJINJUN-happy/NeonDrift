import { lateral, widthAt } from './obstacles.js'
import { infinite, color, team } from './formats.js'
import { skillFX } from './skill-fx.js'
import { flightGestures } from './gestures.js'
import { balance } from './skills.js'
import { gateAt } from './tracks.js'
import { clamp, flight } from './steering.js'
import * as T from 'three'
import { pilot } from './pilot.js'
import { routeX, routeY, heading } from './route.js'
import { colors, race } from './race.js'

function ring(radius, color) {
  const g = new T.Group()
  const mat = new T.MeshBasicMaterial({ color })
  mat.color.multiplyScalar(2)
  g.add(new T.Mesh(new T.TorusGeometry(radius, 0.115, 6, 72), mat))
  const center = new T.Mesh(
    new T.TorusGeometry(
      radius * balance.Gates.PerfectRadiusRatio,
      0.044,
      5,
      48,
    ),
    new T.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    }),
  )
  g.add(center)
  const edge = new T.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  })
  const limit = radius + flight.gateMargin
  g.add(new T.Mesh(new T.TorusGeometry(limit, 0.038, 5, 72), edge))
  g.userData.edge = edge
  for (let j = 0; j < 8; j++) {
    const arc = new T.Mesh(new T.TorusGeometry(limit, 0.055, 5, 9, 0.27), mat)
    arc.rotation.z = (j * Math.PI) / 4
    g.add(arc)
  }
  return g
}
function opponent(scene, spark, slot) {
  // Keep the demo's global lights out of the shared scene.
  const avatar = pilot(new T.Group(), spark)
  const root = avatar.root
  const effects = skillFX(avatar)
  const gestures = flightGestures(avatar.rig)

  scene.add(root)
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 80
  const map = new T.CanvasTexture(canvas)
  const tag = new T.Sprite(
    new T.SpriteMaterial({
      map,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  )
  tag.renderOrder = 30
  root.add(tag)
  tag.position.y = 1.85
  const jets = avatar.motors.map(({ nozzle }) =>
    spark(nozzle, 0, 0, 1.1, colors[slot], 0.62, 2.8, 1),
  )
  return {
    root,
    avatar,
    tag,
    jets,
    draw(p, delta, dt, t, local) {
      if (
        this.id !== p.id ||
        this.kit !== p.character ||
        p.casts < this.casts ||
        this.room !== race.state.room ||
        this.phase !== race.state.phase
      ) {
        effects.reset()
        gestures.reset()
        this.kit = p.character
        this.room = race.state.room
        this.phase = race.state.phase
        this.thrust = 0
      }
      this.casts = p.casts
      avatar.equip(p.character || 0)
      if (slot === 8 && this.ghostKit !== p.character) {
        this.ghostKit = p.character
        const hologram = (this.hologram ??= new T.MeshBasicMaterial({
          color: 0x59ebff,
          transparent: true,
          opacity: 0.36,
          depthWrite: true,
        }))
        root.traverse((o) => {
          if (o.isMesh && o.material.isMeshStandardMaterial)
            o.material = hologram
        })
      }
      if (canvas.title !== p.name || this.team !== p.team) {
        this.team = p.team
        canvas.title = p.name
        const ctx = canvas.getContext('2d')
        ctx.clearRect(0, 0, 512, 80)
        ctx.fillStyle = '#06091ddc'
        ctx.fillRect(0, 0, 512, 80)
        ctx.fillStyle = color(p)
        ctx.font = 'bold 46px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(
          team(p) + (p.id === 'ghost' ? '◇ ' : p.bot ? 'AI  ' : '') + p.name,
          256,
          57,
          488,
        )
        map.needsUpdate = true
      }
      const target =
        p.distance +
        p.speed * Math.min(0.1, (performance.now() - race.received) / 1000)
      const k = 1 - Math.exp(-dt * 17)
      if (this.id !== p.id || Math.abs(this.d - target) > 18) {
        this.id = p.id
        this.d = target
        this.x = p.x
        this.y = p.y
      }
      this.d += (target - this.d) * k
      const age = Math.min(0.1, (performance.now() - race.received) / 1000)
      this.x += (clamp(p.x + p.dx * age) - this.x) * k
      this.y += (clamp(p.y + p.dy * age) - this.y) * k
      const z = local - this.d
      // A trailing pilot between the chase camera and the player can hide the entire course.
      root.visible = z < 0.65 && z > -400 && !p.finish
      if (p.buff === 'cloak') root.visible = false
      if (!root.visible) return
      root.position.set(
        routeX(this.d) + lateral(this.d, this.x * flight.xRange, p.lane),
        routeY(this.d) + this.y * flight.yRange,
        z,
      )
      root.rotation.set(0, -heading(this.d), 0, 'YXZ')
      const near = root.position.distanceTo(delta)
      if (near < (p.id === 'ghost' ? 0.64 : 1.6)) {
        root.visible = false
        return
      }
      const w = Math.max(0.9, (6 - z) * 0.17)
      tag.scale.set(w, w / 6.4, 1)
      tag.position.y = 1.65 + w * 0.1
      tag.visible = z > -160
      const output = p.thrust ?? +p.boost
      this.thrust ??= output
      this.thrust += (output - this.thrust) * k
      for (const j of jets) {
        j.material.opacity = this.thrust
        j.scale.y = 0.8 + 2 * this.thrust
      }
      const steer = clamp(p.dx / flight.lateralSpeed)
      const climb = clamp(p.dy / flight.verticalSpeed)
      avatar.animate(
        t,
        dt,
        -steer * 0.8,
        climb,
        steer,
        this.thrust,
        0,
        0,
        0,
        p.dx,
        p.dy,
        { coil: 0, snap: 0, flash: 0 },
      )
      gestures.update(
        p,
        race.state,
        performance.now() / 1000,
        dt,
        steer,
        this.thrust,
        climb,
      )
      effects.update(p, dt)
      if (p.ultMs) {
        for (const j of jets) {
          j.material.color.set(
            [0xff5114, 0x32edff, 0xff67ba, 0xaaff44, 0xc575ff][p.character],
          )
          j.material.opacity = 1
          j.scale.y = 6
        }
        root.rotation.z += 0.1 * Math.sin(t * 12)
      } else for (const j of jets) j.material.color.set(color(p))
    },
  }
}
export function course(scene, spark, hero) {
  const gates = Array.from({ length: 3 }, () => {
    const pair = [
      ring(flight.wideRadius, 0x22ecff),
      ring(flight.smallRadius, 0xffab16),
    ]
    scene.add(...pair)
    return pair
  })
  const trails = Array.from({ length: 8 }, () => {
    const mesh = new T.Mesh(
      new T.CylinderGeometry(3.4, 0.45, 15, 20, 1, true),
      new T.MeshBasicMaterial({
        color: 0x148bff,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
      }),
    )
    mesh.rotation.x = Math.PI / 2
    scene.add(mesh)
    return mesh
  })
  const rivals = []
  return (d, dt, t, pilotX, pilotY) => {
    for (const pair of gates) for (const ring of pair) ring.visible = false
    for (const m of trails) m.visible = false
    for (const a of rivals) if (a) a.root.visible = false
    if (!race.active) return
    const first = Math.max(1, Math.floor((d - 5) / flight.interval) + 1)
    gates.forEach(([wide, small], idx) => {
      const i = first + idx
      const at = i * flight.interval
      if (!infinite(race.state) && at >= flight.finish) return
      const { wideX, smallX, rise } = gateAt(race.state.track, i)
      const x = routeX(at),
        y = routeY(at)
      wide.visible = small.visible = true
      wide.scale.x = small.scale.x = widthAt(at)
      wide.position.set(
        x + lateral(at, wideX * flight.xRange, race.view.lane),
        y + rise * flight.yRange,
        d - at,
      )
      small.position.set(
        x + lateral(at, smallX * flight.xRange, race.view.lane),
        y - rise * flight.yRange,
        d - at,
      )
      const aligned = (gx, gy, radius) =>
        at >= d &&
        at - d < flight.interval &&
        Math.hypot(
          (gx - pilotX) * flight.xRange,
          (gy - pilotY) * flight.yRange,
        ) <=
          radius + flight.gateMargin
      wide.userData.edge.opacity = aligned(wideX, rise, flight.wideRadius)
        ? 0.72
        : 0.3
      small.userData.edge.opacity = aligned(smallX, -rise, flight.smallRadius)
        ? 0.72
        : 0.3
    })
    race.state.wakes.forEach((w, i) => {
      const mesh = trails[i]
      if (!mesh || w.owner === race.view.id) return
      mesh.visible = true
      mesh.position.set(
        routeX(w.distance) + lateral(w.distance, w.x * flight.xRange, w.lane),
        routeY(w.distance) + w.y * flight.yRange,
        d - w.distance + 7.5,
      )
    })
    for (const p of race.state.ghost
      ? [...race.state.riders, race.state.ghost]
      : race.state.riders) {
      if (p.id === race.view.id || p.out) continue
      const a = (rivals[p.slot] ??= opponent(scene, spark, p.slot))
      a.draw(p, hero.position, dt, t, d)
    }
  }
}
