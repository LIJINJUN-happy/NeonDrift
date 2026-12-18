import { skillFX } from './skill-fx.js'
import { balance } from './skills.js'
import { gateAt } from './tracks.js'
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
  for (let j = 0; j < 8; j++) {
    const arc = new T.Mesh(
      new T.TorusGeometry(radius + 0.32, 0.055, 5, 9, 0.53),
      mat,
    )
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
        p.casts < this.casts
      ) {
        effects.reset()
        this.kit = p.character
      }
      this.casts = p.casts
      avatar.equip(p.character || 0)
      if (canvas.title !== p.name) {
        canvas.title = p.name
        const ctx = canvas.getContext('2d')
        ctx.clearRect(0, 0, 512, 80)
        ctx.fillStyle = '#06091ddc'
        ctx.fillRect(0, 0, 512, 80)
        ctx.fillStyle = colors[slot]
        ctx.font = 'bold 46px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText((p.bot ? 'AI  ' : '') + p.name, 256, 57, 488)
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
      this.x += (p.x - this.x) * k
      this.y += (p.y - this.y) * k
      const z = local - this.d
      // A trailing pilot between the chase camera and the player can hide the entire course.
      root.visible = z < 0.65 && z > -400 && !p.finish
      if (!root.visible) return
      root.position.set(
        routeX(this.d) + this.x * 13.9,
        routeY(this.d) + this.y * 11.4,
        z,
      )
      root.rotation.y = -heading(this.d)
      const near = root.position.distanceTo(delta)
      if (near < 1.6) {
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
      avatar.animate(
        t,
        dt,
        -p.dx * 0.28,
        p.dy * 0.6,
        p.dx * 0.55,
        this.thrust,
        0,
        0,
        0,
        p.dx,
        p.dy,
        { coil: 0, snap: 0, flash: 0 },
      )
      effects.update(p, dt)
    },
  }
}
export function course(scene, spark, hero) {
  const gates = Array.from({ length: 3 }, () => {
    const pair = [ring(5.1, 0x22ecff), ring(3, 0xffab16)]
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
  return (d, dt, t) => {
    for (const pair of gates) for (const ring of pair) ring.visible = false
    for (const m of trails) m.visible = false
    for (const a of rivals) if (a) a.root.visible = false
    if (!race.active) return
    gates.forEach(([wide, small], idx) => {
      const i = Math.floor(d / 200) + 1 + idx,
        { sign, rise: offset } = gateAt(race.state.track, i)
      if (i >= 36) return
      const x = routeX(i * 200),
        y = routeY(i * 200),
        rise = offset * 11.4
      wide.visible = small.visible = true
      wide.position.set(x - 0.41 * sign * 13.9, y + rise, d - i * 200)
      small.position.set(x + 0.64 * sign * 13.9, y - rise, d - i * 200)
    })
    race.state.wakes.forEach((w, i) => {
      const mesh = trails[i]
      if (!mesh || w.owner === race.me.id) return
      mesh.visible = true
      mesh.position.set(
        routeX(w.distance) + w.x * 13.9,
        routeY(w.distance) + w.y * 11.4,
        d - w.distance + 7.5,
      )
    })
    for (const p of race.state.riders) {
      if (p.id === race.me.id) continue
      const a = (rivals[p.slot] ??= opponent(scene, spark, p.slot))
      a.draw(p, hero.position, dt, t, d)
    }
  }
}
