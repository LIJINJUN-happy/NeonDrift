import * as T from 'three'

const tau = Math.PI * 2
const unit = (x) => Math.max(0, Math.min(1, x))
const ease = (x) => {
  x = unit(x)
  return x * x * (3 - 2 * x)
}
const step = (t, a, b) => ease((t - a) / (b - a))
const hold = (t, a, b, c, d) => step(t, a, b) * (1 - step(t, c, d))
const { sin, cos } = Math

// Preview choreography runs after the flight rig poses the joints each frame.
// All coordinates here are in the pilot's turntable frame, with -Z facing out.
export function showcase(scene, hero, spark) {
  const { root, rig } = hero
  const { thorax, pelvicPivot, head, limbs } = rig
  const frame = new T.Group()
  scene.add(frame)
  frame.visible = false
  const shine = spark(frame, 0, 0, 0, 0xffffff, 1, 1, 0)
  const material = () =>
    new T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      fog: false,
    })
  const arcs = Array.from({ length: 4 }, (_, i) => {
    const o = new T.Mesh(
      new T.TorusGeometry(
        1,
        i === 0 ? 0.017 : 0.009,
        5,
        80,
        i < 2 ? tau : Math.PI * 1.28,
      ),
      material(),
    )
    frame.add(o)
    return o
  })
  const shard = new T.Object3D()
  const sparks = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    material(),
    54,
  )
  sparks.frustumCulled = false
  frame.add(sparks)
  const origin = new T.Vector3()
  const up = new T.Vector3(0, 1, 0)
  const rest = new T.Euler()
  let start = 0,
    last = -1,
    previous = []
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  function reset() {
    for (const { part, base } of previous) part.rotation.copy(base)
    previous = []
    frame.visible = false
  }
  function arc(i, x, y, z, r, alpha, rx = 0, ry = 0, rz = 0) {
    const o = arcs[i]
    o.visible = alpha > 0.001
    o.position.set(x, y, z)
    o.rotation.set(rx, ry, rz, 'YXZ')
    o.scale.setScalar(r)
    o.material.opacity = alpha
  }
  function burst(age, duration, reach, type) {
    const u = unit(age / duration)
    if (u <= 0 || u >= 1) return
    const spread = 1 - (1 - u) ** 2
    sparks.visible = true
    sparks.material.opacity = 1 - u * u
    for (let j = 0; j < sparks.count; j++) {
      const angle = j * 2.39996 + u * 0.36
      const d = reach * (0.48 + (0.52 * ((j * 37) % 53)) / 52) * spread
      const h = sin(j * 29.2)
      let x = cos(angle),
        y = h * 0.5,
        z = sin(angle)
      if (type === 0) {
        y = -0.75 - 0.5 * Math.abs(h)
        x *= 0.6
        z *= 0.6
      }
      if (type === 1) {
        y = 0.55 * h + 0.12
        z *= 0.22
      }
      if (type === 2) {
        y = sin(angle)
        z = h * 0.3
      }
      if (type === 3) {
        y = sin(angle)
        z = h * 0.23
      }
      if (type === 4) {
        y = 0.35 + h * 0.52
        x *= 0.82
        z *= 0.82
      }
      shard.position.set(x * d, y * d - 0.16 * u * u, z * d).add(origin)
      shard.quaternion.setFromUnitVectors(up, restDir.set(x, y, z).normalize())
      const w = (0.008 + (0.011 * (j % 5)) / 4) * (1 - u * 0.7)
      shard.scale.set(w, w * (type === 2 ? 1.6 : 5.5), w)
      shard.updateMatrix()
      sparks.setMatrixAt(j, shard.matrix)
    }
    sparks.instanceMatrix.needsUpdate = true
  }
  const restDir = new T.Vector3()
  // Joint rotations use shoulder pitch, outward sweep, elbow flexion and leg tuck.
  function pose(
    l,
    pitch,
    sweep,
    flex,
    tuck,
    bend,
    spread = 0.18,
    twist = 0,
    grip = 0.62,
  ) {
    const { s, upper, elbow, hip, knee, fingers } = l
    upper.rotation.set(pitch, s * twist, s * sweep, 'ZXY')
    elbow.rotation.set(flex, -s * 0.09, -s * 0.09)
    hip.rotation.set(tuck, s * 0.08, s * spread, 'ZXY')
    knee.rotation.x = -bend
    fingers.rotation.z = -s * grip
  }
  return function show(race, now, thrust) {
    const id = race.preview
    if (id === null) {
      if (frame.visible) reset()
      last = -1
      return 0
    }
    if (last !== race.showNumber) {
      reset()
      previous = rig.hinges.map(({ part }) => ({
        part,
        base: part.rotation.clone(),
      }))
      last = race.showNumber
      start = now
      const color = [0xff520d, 0x1beeff, 0xff319b, 0x8cff12, 0x943aff][id]
      for (const o of [...arcs, sparks, shine])
        o.material.color.set(color).multiplyScalar(1.75)
    }
    // Rest between entrances; reduced-motion users can still explicitly replay a move.
    const elapsed = (now - start) / 1000
    const t = reduced.matches
      ? race.replay
        ? Math.min(4, elapsed)
        : 4
      : elapsed % 6.5
    frame.visible = true
    frame.position.copy(root.position)
    frame.quaternion.setFromEuler(rest.set(0, root.rotation.y, 0))
    frame.scale.copy(root.scale)
    sparks.visible = false
    shine.material.opacity = 0
    for (const o of arcs) o.visible = false
    origin.set(0, 0, 0)
    let lift = 0,
      yaw = 0,
      flip = 0,
      roll = 0,
      flare = 0,
      drive = 0
    let zoom = 0
    const breath = 0.03 * sin((t * tau) / 3.25)
    thorax.rotation.set(-0.66 + breath, 0, 0, 'ZXY')
    pelvicPivot.rotation.set(-0.55, 0, 0, 'ZXY')
    head.rotation.set(0.13, -0.12, 0, 'YXZ')
    if (id === 0) {
      // Ember: compress, ignite, corkscrew and brake with one knee up.
      const coil = hold(t, 0, 0.42, 0.44, 0.78),
        jet = hold(t, 0.4, 0.68, 1.42, 2.2)
      const spin = step(t, 0.42, 1.63)
      yaw = tau * spin - 0.52 * coil + 0.3 * hold(t, 1.4, 1.7, 2, 2.6)
      lift = -0.22 * coil + 0.27 * jet
      roll = -0.38 * jet
      flip = 0.18 * coil - 0.4 * jet
      drive = jet
      zoom = 0.43 * jet
      for (const l of limbs) {
        const lead = l.s === 1
        pose(
          l,
          0.08 + 0.6 * coil - 0.35 * jet,
          0.44 + 0.5 * coil + (lead ? 1.07 : 0.05) * jet,
          0.48 + 0.92 * coil,
          (lead ? 0.53 : 0.07) + 0.76 * coil - 0.2 * jet,
          (lead ? 0.86 : 0.37) + 0.65 * coil,
        )
      }
      for (let i = 0; i < 2; i++)
        arc(
          i + 2,
          0,
          lift - 0.32 + i * 0.34,
          0,
          0.59 + 0.42 * jet,
          jet * 0.92,
          1.25 + i * 0.48,
          0,
          yaw + i * Math.PI,
        )
      origin.set(0, -0.42, 0)
      burst(t - 0.48, 0.94, 1.16, id)
      flare = hold(t, 0.39, 0.53, 0.56, 0.92)
    } else if (id === 1) {
      // Kestrel: fold both wings, bank through the turn, then fan out.
      const fold = hold(t, 0, 0.43, 0.69, 1.12),
        spread = hold(t, 0.65, 1.04, 2.18, 3.12)
      const bank = hold(t, 0.12, 0.63, 0.7, 1.3)
      yaw = 2.64 * bank - 0.29 * spread
      roll = 0.54 * bank - 0.21 * spread
      flip = -0.3 * fold
      lift = -0.12 * fold + 0.12 * spread
      zoom = 0.24 * bank + 0.58 * spread
      for (const { s, part } of rig.hinges) {
        part.rotation.z =
          s * (-1.12 * fold + 0.32 * spread + 0.055 * sin(t * 5) * spread)
        part.rotation.y = -s * 0.68 * fold
      }
      for (const l of limbs) {
        pose(
          l,
          -0.16 + 0.9 * fold,
          0.74 - 0.48 * fold + 0.86 * spread,
          0.32 + 1.44 * fold,
          0.1 + 0.48 * fold,
          0.38 + 0.67 * fold + 0.15 * l.s,
          0.16 + 0.09 * spread,
        )
        arc(
          l.s === 1 ? 2 : 3,
          l.s * 0.43,
          0.38,
          0,
          0.74,
          spread * 0.78,
          0.4,
          l.s * 0.2,
          l.s === 1 ? -0.4 : 2.65,
        )
      }
      origin.set(0, 0.44, 0.16)
      burst(t - 0.8, 1.3, 1.76, id)
      drive = 0.45 * spread
    } else if (id === 2) {
      // Pulse: spring up into a tucked backflip; ears overshoot on landing.
      const crouch = hold(t, 0, 0.35, 0.37, 0.61),
        air = hold(t, 0.32, 0.64, 1.16, 1.57)
      const tuck = hold(t, 0.42, 0.71, 0.96, 1.35),
        wave = hold(t, 1.27, 1.62, 2.73, 3.27)
      const rebound = hold(t, 1.25, 1.53, 1.55, 1.85)
      flip = tau * step(t, 0.39, 1.34) - 0.25 * crouch
      lift = -0.23 * crouch + 0.24 * air - 0.15 * rebound
      roll = 0.21 * wave
      zoom = 0.36 * air + 0.24 * wave
      head.rotation.z = -0.29 * wave
      for (const { s, part } of rig.hinges) {
        part.rotation.x =
          0.28 + 0.73 * tuck - 0.39 * crouch + 0.31 * wave * sin(13 * t + s)
        part.rotation.z = -s * (0.26 + 0.37 * rebound)
      }
      for (const l of limbs) {
        const hand = l.s === 1 ? wave : 0
        pose(
          l,
          0.08 + 0.95 * tuck,
          0.49 +
            0.48 * crouch +
            0.46 * wave +
            hand * (0.63 + 0.23 * sin(t * 14)),
          0.55 + 0.51 * tuck + 0.83 * hand,
          0.18 + 1.2 * tuck + 0.53 * crouch,
          0.46 + 1.46 * tuck + 0.6 * crouch + hand * 0.96,
          0.21 + 0.12 * wave,
          0,
          0.42 - 0.36 * wave,
        )
      }
      arc(
        0,
        0,
        -0.84,
        0,
        0.34 + step(t, 0.31, 0.98) * 0.73,
        hold(t, 0.3, 0.4, 0.48, 1),
        Math.PI / 2,
      )
      origin.set(0.08, 0.18, 0)
      burst(t - 1.25, 1.15, 1.45, id)
      drive = 0.8 * air
    } else if (id === 3) {
      // Bastion: brace, draw back the right gauntlet, strike and recover.
      const wind = hold(t, 0, 0.69, 0.71, 0.96),
        hit = hold(t, 0.69, 0.94, 1.47, 2.27)
      const brace = hold(t, 0, 0.44, 1.68, 2.53)
      yaw = 0.72 * wind - 0.57 * hit
      flip = -0.23 * hit
      lift = -0.14 * brace
      zoom = 0.29 * hit
      head.rotation.y = -yaw * 0.7
      for (const l of limbs) {
        const fist = l.s === 1
        pose(
          l,
          fist ? 0.32 - 0.83 * wind + 1.31 * hit : 0.34 - 0.64 * hit,
          0.33 + 0.21 * wind,
          fist ? 1.26 + 0.36 * wind - 1.18 * hit : 1.3 + 0.68 * wind,
          0.13 + brace * (fist ? 0.12 : 0.73),
          0.34 + 0.62 * brace,
          0.29 + 0.21 * brace,
          0,
          1.16,
        )
      }
      drive = 0.46 * hit
      flare = hold(t, 0.23, 0.77, 0.91, 1.32)
    } else {
      // Nova: levitate, open the palms, and precess the orbital crown.
      const rise = hold(t, 0.09, 1.22, 2.74, 3.84),
        open = hold(t, 0.42, 1.58, 2.81, 3.96)
      lift = 0.14 * rise
      yaw = -0.57 * rise
      zoom = 0.52 * rise
      head.rotation.x += 0.32 * open
      rig.hinges[0].part.rotation.z = tau * step(t, 0.22, 3.59)
      for (const l of limbs)
        pose(
          l,
          0.02 + 0.22 * open,
          0.57 + 1.19 * open,
          0.49 - 0.23 * open,
          0.14 + 0.38 * rise,
          0.49 + 0.55 * rise,
          0.15 + 0.18 * rise,
          0,
          0.34 - 0.27 * open,
        )
      for (let i = 0; i < 4; i++) {
        const angle = t * 2.35 + (i * Math.PI) / 2
        arc(
          i,
          0,
          0.14 + lift,
          0,
          0.8 + 0.41 * rise,
          0.8 * open,
          1.13 + 0.24 * sin(angle),
          0.67 * cos(angle),
          angle,
        )
      }
      origin.set(0, -0.68, 0)
      burst(t - 0.68, 2.56, 1.48, id)
    }
    root.position.y += lift * root.scale.y
    root.rotation.y += yaw
    root.rotation.x += flip
    root.rotation.z += roll
    thrust.value = drive
    if (id === 3) {
      const fist = limbs.find((l) => l.s === 1).hand
      fist.getWorldPosition(origin)
      frame.worldToLocal(origin)
      for (let i = 0; i < 2; i++) {
        const age = t - 0.9 - i * 0.11
        arc(
          i,
          origin.x,
          origin.y,
          origin.z - 0.04,
          0.12 + 0.86 * step(age, 0, 0.65),
          hold(age, 0, 0.06, 0.1, 0.68),
          0,
          -0.52,
        )
      }
      burst(t - 0.91, 0.79, 1.3, id)
    }
    shine.position.copy(origin)
    shine.scale.setScalar(0.3 + 0.94 * flare)
    shine.material.opacity = flare
    return zoom
  }
}
