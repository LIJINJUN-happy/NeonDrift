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
const period = 8.4

// Trail samples live in the turntable's coordinates, so dragging the model also
// turns the swept light. Taper by elapsed time, independent of refresh rate.
function lightTrail(frame) {
  const count = 36
  const path = Array.from({ length: count }, () => new T.Vector3())
  const times = new Float64Array(count)
  const vertices = new T.BufferAttribute(new Float32Array(count * 6), 3)
  const colors = new T.BufferAttribute(new Float32Array(count * 6), 3)
  const geometry = new T.BufferGeometry()
  const triangles = []
  for (let i = 2; i < count * 2; i += 2)
    triangles.push(i - 2, i - 1, i, i, i - 1, i + 1)
  geometry.setIndex(triangles)
  geometry.setAttribute('position', vertices.setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('color', colors.setUsage(T.DynamicDrawUsage))
  const strip = new T.Mesh(geometry, new T.MeshBasicMaterial({
    transparent: true, vertexColors: true, depthWrite: false,
    blending: T.AdditiveBlending, side: T.DoubleSide,
  }))
  strip.frustumCulled = false
  frame.add(strip)
  let first = 0, size = 0
  const tip = new T.Vector3()
  return function trace(t, joint, x, y, z, strength, width, color) {
    if (t < times[first] || t - times[first] > .12 || strength <= .001) size = 0
    strip.visible = strength > .001
    if (!strip.visible) return
    if (!size || t - times[first] >= 1 / 90) {
      first = (first + count - 1) % count
      size = Math.min(count, size + 1)
      times[first] = t
    }
    frame.worldToLocal(joint.localToWorld(tip.set(x, y, z)))
    path[first].copy(tip)
    for (let i = 0; i < size; i++) {
      const j = (first + i) % count
      const p = path[j]
      const fade = unit(1 - (t - times[j]) / .33)
      const r = width * fade / Math.max(.3, p.length())
      vertices.setXYZ(2 * i, p.x, p.y, p.z)
      vertices.setXYZ(2 * i + 1, p.x * (1 - r), p.y * (1 - r), p.z * (1 - r))
      const light = strength * fade * fade
      colors.setXYZ(2 * i, (color.r + .36) * light, (color.g + .36) * light, (color.b + .36) * light)
      colors.setXYZ(2 * i + 1, color.r * light * .11, color.g * light * .11, color.b * light * .11)
    }
    geometry.setDrawRange(0, (size - 1) * 6)
    vertices.needsUpdate = colors.needsUpdate = true
  }
}

// Preview choreography runs after the flight rig poses the joints each frame.
// All coordinates here are in the pilot's turntable frame, with -Z facing out.
export function showcase(scene, hero, spark) {
  const { root, rig } = hero
  const { thorax, pelvicPivot, head, limbs } = rig
  const frame = new T.Group()
  scene.add(frame)
  frame.visible = false
  const trails = [lightTrail(frame), lightTrail(frame)]
  const shine = spark(frame, 0, 0, 0, 0xffffff, 1, 1, 0)
  const palms = limbs.map(() => spark(frame, 0, 0, 0, 0xffffff, 1, 1, 0))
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
  let start = 0, last = -1
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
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
  // Mirror lateral angles at the shoulder, elbow, hip and wrist. Positive pitch
  // takes an arm forward. A bent knee and a pointed boot trail behind the hip.
  function arm(l, pitch, sweep, flex, twist, grip, wrist = 0) {
    const { s, upper, elbow, hand, fingers } = l
    upper.rotation.set(pitch, s * twist, s * sweep, 'ZXY')
    elbow.rotation.set(flex, -s * .13, -s * .1)
    hand.rotation.set(wrist, s * (.34 - .23 * grip), -s * .11)
    fingers.rotation.set(.02, 0, -s * grip)
  }
  function leg(l, tuck, bend, spread, toe = -.21) {
    const { s, hip, knee, boot } = l
    hip.rotation.set(tuck, s * .12, s * spread, 'ZXY')
    knee.rotation.set(-bend, .06 * s, -.04 * s)
    boot.rotation.set(toe, s * .13, s * .06)
  }
  // Layer the joint motion over a continuous weight shift, including the
  // recovery at the loop seam. Capture the pivot before translating the pilot.
  return function show(race, now, thrust) {
    const id = race.preview
    if (id === null) {
      frame.visible = false
      last = -1
      return 0
    }
    if (last !== race.showNumber) {
      last = race.showNumber
      start = now
      const color = [0xff560e, 0x29ddff, 0xff349e, 0x94ff28, 0xa45aff][id]
      for (const o of [...arcs, sparks, shine, ...palms])
        o.material.color.set(color).multiplyScalar(1.75)
    }
    const elapsed = (now - start) / 1000
    const t = reduced.matches
      ? race.replay ? Math.min(elapsed, period) : 0
      : elapsed % period
    frame.visible = true
    frame.position.copy(root.position)
    frame.quaternion.setFromEuler(rest.set(0, root.rotation.y, 0))
    frame.scale.copy(root.scale)
    sparks.visible = false
    for (const o of arcs) o.visible = false
    origin.set(0, 0, 0)
    const phase = t * tau / period
    const breath = sin(phase * 3 + id)
    const sway = sin(phase * 2 + id * 1.6)
    let lift = .048 * breath, side = .053 * sway, depth = 0
    let yaw = .09 * sway, flip = 0, roll = .043 * cos(phase * 2 + id)
    let flare = 0, drive = 0, zoom = 0, trail = 0, glow = 0
    let strikeSide = 1, impact = -1
    rig.suspension.position.set(0, 0, 0)
    thorax.rotation.set(-.14 + .033 * breath, .08 * sway, .04 * sway, 'ZXY')
    pelvicPivot.rotation.set(-.08, -.055 * sway, -.043 * sway, 'ZXY')
    head.rotation.set(.12 + .035 * breath, .28 - .14 * sway, -.06 * sway, 'YXZ')

    if (id === 0) {
      // Ember checks the igniter, winds up, cuts a flaming helix, then
      // lunges toward the viewer and brings a fist back to the chest.
      const check = hold(t, 0, .58, .92, 1.48)
      const coil = hold(t, .72, 1.45, 1.57, 2.03)
      const turn = step(t, 1.53, 3.09)
      const jet = hold(t, 1.45, 1.91, 2.91, 3.64)
      const catchAir = hold(t, 2.69, 3.32, 3.51, 4.09)
      const launch = hold(t, 3.52, 4.12, 4.73, 5.59)
      const brake = hold(t, 4.8, 5.47, 5.64, 6.29)
      const salute = hold(t, 5.72, 6.39, 7.1, 8.13)
      const nod = hold(t, 6.46, 6.76, 6.81, 7.17)
      yaw += tau * turn - .68 * coil + .67 * catchAir - .27 * launch + .32 * salute
      roll += .29 * coil - .59 * jet + .25 * catchAir - .36 * launch + .16 * brake
      flip = -.35 * coil - .24 * jet - .82 * launch + .32 * brake
      lift += -.2 * coil + .34 * jet - .19 * catchAir + .17 * launch - .15 * brake
      side += .32 * sin(turn * tau) - .19 * catchAir + .17 * launch
      depth = .17 * coil - .34 * launch
      zoom = .5 * jet + .22 * catchAir + .08 * launch - .19 * salute
      drive = .88 * jet + launch
      trail = jet + .66 * launch
      glow = .38 * check + .77 * coil + .47 * launch
      head.rotation.y += -.81 * check + .48 * coil - .49 * jet + .56 * launch
      head.rotation.x += -.38 * check + .47 * launch - .23 * nod
      thorax.rotation.y += -.32 * coil + .27 * jet + .19 * brake
      pelvicPivot.rotation.y += .27 * coil - .41 * jet + .14 * launch
      for (const l of limbs) {
        const lead = l.s < 0
        const fist = lead ? check + salute : 0
        const reach = lead ? launch : 0
        arm(l, .15 + .28 * fist - .57 * coil - .37 * jet + 2.24 * reach - .42 * launch,
          .37 - .28 * fist + (lead ? 1.15 : .34) * jet + .85 * brake + .1 * catchAir,
          .48 + 1.47 * fist + .62 * coil - .31 * jet - .38 * launch + .54 * catchAir,
          .11 + .63 * fist - .2 * jet, .7 + .39 * (fist + coil) - .51 * brake, -.19 * fist)
        leg(l, (lead ? .12 : .51) + .73 * (coil + catchAir) - .39 * launch + (lead ? .66 : .1) * brake,
          (lead ? .32 : .8) + .73 * coil + .51 * catchAir + .51 * brake - .21 * launch,
          .17 + .25 * jet + .15 * brake, -.23 - .29 * launch)
      }
      for (let i = 0; i < 2; i++)
        arc(i + 2, 0, lift - .36 + i * .47, 0, .76 + .39 * jet, jet * .93,
          1.14 + .42 * i, .28, yaw + i * Math.PI)
      origin.set(side, lift - .43, depth)
      burst(t - 1.56, 1.31, 1.47, id)
      burst(t - 3.84, 1.13, 1.65, id)
      flare = hold(t, 1.48, 1.67, 1.75, 2.24) + hold(t, 3.7, 3.94, 4.03, 4.41)
    } else if (id === 1) {
      // Kestrel scans the horizon. The wing roots lead the feather tips
      // through a back-facing fan, a dive and a braking flare.
      const scout = hold(t, 0, .7, .98, 1.54)
      const fold = hold(t, .45, 1.12, 1.57, 2.16)
      const turn = step(t, .97, 2.41)
      const fan = hold(t, 1.58, 2.25, 3.15, 3.96)
      const dive = hold(t, 2.99, 3.81, 4.17, 4.96)
      const brake = hold(t, 4.04, 4.81, 5.4, 6.23)
      const perch = hold(t, 5.31, 6.27, 7.18, 8.29)
      const tip = hold(t, 6.33, 6.79, 6.95, 7.65)
      yaw += 3.52 * turn + (tau - 3.52) * step(t, 3.07, 4.78) - .43 * scout + .44 * brake - .28 * perch
      roll += -.32 * fold + .18 * fan + 1.18 * dive - .36 * brake + .17 * perch
      flip = -.34 * fold - .93 * dive + .21 * brake
      lift += -.12 * fold + .14 * fan - .28 * dive + .22 * brake
      side += .22 * fold - .38 * dive + .18 * brake
      zoom = .32 * turn * (1 - step(t, 4.99, 6.18)) + .42 * dive + .21 * fan
      drive = .42 * fan + .84 * dive + .24 * brake
      trail = .86 * fan + dive + .67 * brake
      head.rotation.y += -.84 * scout + .63 * fan - .67 * dive + .49 * perch
      head.rotation.x += .43 * dive - .25 * tip
      thorax.rotation.z += -.22 * dive + .18 * brake
      pelvicPivot.rotation.z -= .37 * dive
      for (const { s, part } of rig.hinges) {
        const sweep = hold(t + .085 * s, 1.47, 2.16, 3.06, 3.89)
        const flutter = sin(10 * t + s * .48) * (.065 * fan + .095 * brake)
        part.rotation.z = s * (-1.04 * fold + .39 * sweep - .52 * dive + .43 * brake + flutter + .14 * perch)
        part.rotation.y = -s * (.78 * fold + .42 * dive - .15 * brake)
      }
      for (const l of limbs) {
        const signal = l.s > 0 ? scout + perch : 0
        const inside = l.s < 0
        arm(l, -.07 + .35 * signal + .46 * fold - .38 * dive + .28 * brake,
          .6 - .35 * fold + 1.03 * fan + (inside ? -.34 : .61) * dive + 1.29 * brake - .43 * signal,
          .37 + 1.77 * signal + 1.23 * fold - .24 * fan - .18 * brake,
          .14 + .36 * signal, .44 + .42 * fold - .31 * (fan + brake), .24 * tip)
        leg(l, .13 + .5 * fold + (inside ? .54 * dive : -.32 * dive) + (inside ? .09 : .72) * perch,
          .34 + .73 * fold + (inside ? .65 : -.17) * dive + .54 * brake + (inside ? .04 : .82) * perch,
          .18 + .18 * fan + .12 * brake, -.34 - .28 * dive)
        arc(inside ? 2 : 3, .44 * l.s, .37 + lift, 0, .75 + .2 * fan, .75 * (fan + brake),
          .43, l.s * .28, (inside ? 2.65 : -.4) + .35 * sin(phase * 3))
      }
      origin.set(0, .37 + lift, .12)
      burst(t - 1.95, 1.39, 1.84, id)
      burst(t - 4.51, 1.13, 1.55, id)
    } else if (id === 2) {
      // Pulse bounces twice to find the beat, flips, kicks out of the tuck
      // and waves while the ears keep oscillating after each landing.
      const hop = hold(t, .12, .44, .49, .8) + hold(t, .79, 1.14, 1.21, 1.56)
      const crouch = hold(t, 1.13, 1.65, 1.74, 2.09)
      const air = hold(t, 1.68, 2.17, 2.78, 3.41)
      const tuck = hold(t, 1.86, 2.19, 2.55, 3.02)
      const kick = hold(t, 2.58, 3.03, 3.23, 3.76)
      const land = hold(t, 3.06, 3.48, 3.59, 4.03)
      const spring = hold(t, 3.57, 4.19, 4.55, 5.16)
      const wave = hold(t, 4.38, 5.03, 6.15, 6.79)
      const wink = hold(t, 5.91, 6.52, 6.7, 7.24)
      const bow = hold(t, 6.72, 7.34, 7.48, 8.29)
      const bounce = sin(9.2 * t) * hop
      flip = tau * step(t, 1.79, 3.17) - .38 * crouch - .29 * land - .45 * bow
      lift += .16 * hop - .25 * crouch + .28 * air - .21 * land + .19 * spring - .1 * bow
      roll += .19 * bounce + .51 * kick - .33 * spring + .24 * wave - .17 * wink
      side += .18 * bounce + .2 * kick - .2 * spring + .08 * wave
      yaw += -.45 * crouch + .67 * kick - .41 * spring + .32 * wave
      zoom = .59 * air + .35 * kick + .22 * hop + .24 * spring + .15
      drive = .5 * hop + .87 * air + .51 * spring
      trail = air + .47 * kick + .48 * spring
      glow = .3 * hop + .52 * wave
      head.rotation.z += .18 * bounce - .32 * wave + .29 * wink
      head.rotation.x += -.33 * tuck + .24 * spring - .18 * bow
      thorax.rotation.x -= .38 * tuck
      pelvicPivot.rotation.x += .26 * tuck
      for (const { s, part } of rig.hinges) {
        const wag = sin(12.7 * t + s) * (.26 * hop + .38 * land + .19 * wave)
        part.rotation.x = .28 + .66 * tuck - .36 * crouch + .43 * spring + wag
        part.rotation.z = -s * (.26 + .35 * land + .21 * hop + .31 * wink)
      }
      for (const l of limbs) {
        const hand = l.s < 0 ? wave : 0
        const flick = sin((t - 4.98) * 12.1)
        const foot = l.s > 0 ? kick : 0
        arm(l, .17 + .67 * tuck - .3 * crouch + .26 * hand + .56 * wink,
          .47 + .42 * hop + .38 * crouch - .31 * tuck + 1.06 * kick + .86 * spring +
            hand * (1.62 + .35 * flick) - .28 * wink,
          .59 + .61 * hop + .78 * tuck - .34 * kick + .57 * hand + 1.18 * wink,
          .14 + .42 * wink, .46 + .5 * tuck - .43 * wave, .36 * hand * cos(12.1 * (t - 4.98)))
        leg(l, .23 + .49 * hop + .58 * crouch + 1.12 * tuck + 1.09 * foot + .48 * land + .37 * hand,
          .5 + .38 * hop + .61 * crouch + 1.29 * tuck - .37 * foot + .78 * land + .91 * hand,
          .16 + .23 * hop + .46 * kick + .1 * spring, -.19 - .39 * foot)
      }
      for (let i = 0; i < 2; i++) {
        const age = t - [1.73, 3.42][i]
        arc(i, 0, -1, 0, .28 + step(age, 0, .9) * .95, hold(age, 0, .13, .25, .91), Math.PI / 2)
      }
      origin.set(side, lift, 0)
      burst(t - 2.9, 1.34, 1.52, id)
      burst(t - 6.22, .99, 1.16, id)
    } else if (id === 3) {
      // Bastion plants a wide stance, blocks, throws a quick jab, then
      // loads the other shoulder for a much heavier punch and recoil.
      const brace = hold(t, .06, .75, 4.53, 5.72)
      const guard = hold(t, .19, .92, 1.24, 1.72)
      const jab = hold(t, 1.22, 1.59, 1.78, 2.37)
      const wind = hold(t, 1.94, 3.03, 3.19, 3.59)
      const hit = hold(t, 3.12, 3.51, 4.02, 4.92)
      const recoil = hold(t, 3.48, 3.78, 3.9, 4.32)
      const vent = hold(t, 4.42, 5.32, 5.87, 6.54)
      const proud = hold(t, 5.82, 6.59, 7.55, 8.33)
      const nod = hold(t, 6.72, 7.02, 7.08, 7.49)
      strikeSide = t < 2.4 ? -1 : 1
      impact = t - (t < 2.8 ? 1.55 : 3.45)
      yaw += .24 * guard - .65 * jab - .83 * wind + .93 * hit - .18 * recoil + .36 * proud
      flip = -.17 * brace - .11 * jab + .21 * wind - .25 * hit + .19 * vent
      roll += .12 * guard - .19 * wind + .24 * hit - .14 * vent
      lift += -.18 * brace + .11 * jab - .12 * wind + .19 * hit - .11 * recoil + .13 * vent
      side += .08 * jab + .21 * wind - .14 * hit
      depth = -.2 * jab + .21 * wind - .41 * hit + .13 * recoil
      zoom = .19 * brace - .14 * wind + .34 * recoil - .14 * proud
      drive = .35 * jab + .72 * hit + .26 * vent
      trail = .62 * jab + hit
      glow = .37 * guard + .75 * wind + .34 * vent
      head.rotation.y -= .72 * (yaw - .09 * sway)
      head.rotation.x += -.21 * guard + .28 * hit - .25 * nod
      thorax.rotation.y += -.26 * jab - .36 * wind + .3 * hit
      pelvicPivot.rotation.y += .29 * jab + .4 * wind - .43 * hit
      for (const l of limbs) {
        const rear = l.s > 0
        const extend = rear ? hit : jab
        const chamber = rear ? wind : .38 * jab
        arm(l, .14 + .22 * brace - .83 * chamber + 1.42 * extend - .39 * vent + .38 * proud,
          .33 + .52 * chamber - .19 * extend + .83 * vent - .24 * proud,
          .74 + .64 * brace + .64 * guard - 1.26 * extend + .19 * wind + 1.09 * proud,
          .13 + .63 * guard + .62 * proud, 1.12 - .83 * vent, -.23 * vent)
        leg(l, .13 + (rear ? .19 : .77) * brace + .31 * wind - (rear ? .39 : .06) * hit,
          .33 + .63 * brace + .29 * wind - .21 * hit, .24 + .21 * brace + .1 * vent)
      }
      flare = hold(impact, -.16, .02, .07, .49) * (strikeSide > 0 ? 1 : .61)
    } else {
      // Nova gathers two lights into a miniature orrery, suspends it while
      // turning, then casts it outward and slowly folds into a bow.
      const gather = hold(t, .03, 1.16, 1.43, 2.46)
      const rise = hold(t, .85, 2.64, 5.17, 6.93)
      const open = hold(t, 1.37, 2.62, 4.03, 4.91)
      const draw = hold(t, 3.84, 4.78, 4.9, 5.59)
      const cast = hold(t, 4.82, 5.43, 5.78, 6.89)
      const bow = hold(t, 6.05, 7.04, 7.27, 8.34)
      const spin = step(t, 1.84, 4.66)
      lift += -.12 * gather + .21 * rise - .11 * draw + .14 * cast - .09 * bow
      yaw += .47 * gather - tau * spin + .46 * cast + .29 * bow
      roll += .24 * sin(tau * spin) + .13 * cast
      flip = -.19 * gather + .19 * open - .23 * draw + .17 * cast - .42 * bow
      zoom = .14 + .48 * rise + .21 * cast - .19 * bow
      drive = .28 * rise + .54 * cast
      glow = .62 * gather + .44 * open + .67 * draw + .96 * cast
      trail = .73 * open + .94 * cast
      head.rotation.x += -.34 * gather + .29 * open - .33 * draw + .34 * cast - .21 * bow
      head.rotation.y += .43 * sin(tau * spin) - .28 * gather
      thorax.rotation.y += .32 * sin(tau * spin)
      pelvicPivot.rotation.y -= .23 * sin(tau * spin)
      const ring = rig.hinges[0].part
      ring.rotation.z = phase + tau * 2 * step(t, .66, 6.89)
      ring.rotation.x = .48 * open - .47 * draw + .26 * cast
      for (const l of limbs) {
        const float = sin(phase * 3 + l.s) * open
        const collect = gather + draw + .49 * bow
        arm(l, .11 + .56 * collect - .14 * open + .32 * cast,
          .57 - .39 * collect + 1.17 * open + .29 * float + 1.36 * cast,
          .48 + .85 * collect - .21 * open - .28 * cast,
          .21 + .75 * collect - .54 * open, .34 + .31 * collect - .27 * (open + cast), -.31 * open + .37 * cast)
        leg(l, .13 + (l.s > 0 ? .68 : .14) * rise + .19 * gather,
          .4 + (l.s > 0 ? .88 : .23) * rise + .12 * draw, .15 + .14 * open, -.32 - .28 * rise)
      }
      for (let i = 0; i < 4; i++) {
        const angle = phase * 3 + (i * Math.PI) / 2
        arc(i, 0, .14 + lift, -.4 * gather,
          .32 + .86 * rise - .49 * draw + .42 * cast,
          .75 * hold(t, .52, 1.38, 5.36, 6.42),
          1.12 + .46 * sin(angle), .71 * cos(angle), angle)
      }
      origin.set(0, .25 + lift, -.39)
      burst(t - 1.53, 2.07, 1.43, id)
      burst(t - 5.11, 1.52, 1.92, id)
      flare = .76 * hold(t, 4.14, 4.92, 5.11, 5.56)
    }

    // Let the small joints settle a beat after the torso changes direction.
    for (const l of limbs) {
      const swayArm = sin(phase * 3 - .43 + .6 * l.s)
      l.upper.position.y = .568 + .017 * swayArm
      l.upper.rotation.z += l.s * (.052 * swayArm - .05 * roll)
      l.elbow.rotation.x += .067 * sin(phase * 3 - .98 + .6 * l.s)
      l.hand.rotation.x += .081 * sin(phase * 3 - 1.32 + l.s)
      l.hip.rotation.x += .072 * cos(phase * 2 + l.s)
      l.knee.rotation.x -= .087 * cos(phase * 2 + l.s - .69)
      l.boot.rotation.x += .083 * sin(phase * 2 + l.s - .94)
      l.engine.rotation.set(-.51 - .23 * drive, .06 * l.s, .22 * l.s + .17 * roll)
    }
    root.position.add(restDir.set(side, lift, depth).multiplyScalar(root.scale.y).applyQuaternion(frame.quaternion))
    root.rotation.y += yaw
    root.rotation.x = flip
    root.rotation.z = roll
    thrust.value = drive
    for (let i = 0; i < limbs.length; i++) {
      const l = limbs[i]
      const palm = palms[i]
      frame.worldToLocal(l.hand.localToWorld(palm.position.set(0, -.095, 0)))
      const power = id === 3 && l.s !== strikeSide ? .12 * glow : glow
      palm.scale.setScalar(.25 + .46 * power)
      palm.material.opacity = power
      if (id === 1) {
        trails[i](t, rig.hinges[i].part, l.s * .83, .35, .31, trail, .19, shine.material.color)
      } else if (id === 2) {
        trails[i](t, l.boot, 0, -.1, -.21, trail, .14, shine.material.color)
      } else {
        trails[i](t, l.hand, 0, -.13, 0, trail, id === 3 ? .19 : .13, shine.material.color)
      }
    }
    if (id === 3) {
      origin.copy(palms[strikeSide > 0 ? 1 : 0].position)
      for (let i = 0; i < 2; i++) {
        const age = impact - i * .11
        arc(i, origin.x, origin.y, origin.z - .09, .12 + .95 * step(age, 0, .64),
          hold(age, 0, .06, .13, .69), 0, strikeSide * .23)
      }
      burst(impact, .77, strikeSide > 0 ? 1.49 : .98, id)
    }
    shine.position.copy(origin)
    shine.scale.setScalar(.3 + .92 * flare)
    shine.material.opacity = flare
    return zoom
  }
}
