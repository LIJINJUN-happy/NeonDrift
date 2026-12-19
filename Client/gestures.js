import * as T from 'three'
import { flight } from './steering.js'

const tau = Math.PI * 2
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const mix = (a, b, weight) => a + (b - a) * weight
const smooth = (start, end, t) => {
  const u = Math.max(0, Math.min(1, (t - start) / (end - start)))
  return u * u * (3 - 2 * u)
}
const pulse = (t, a, b, c, d) => smooth(a, b, t) * (1 - smooth(c, d, t))

// Sample the chance once per sustained bank, independent of render rate.
// The wider silhouettes need a longer recovery.
const styles = [
  { duration: .81, chance: .47, recovery: 4.1, glance: 1.04 },
  { duration: .74, chance: .58, recovery: 3.7, glance: .91 },
  { duration: .72, chance: .62, recovery: 3.6, glance: 1.17 },
  { duration: .98, chance: .31, recovery: 5.6, glance: 1.14 },
  { duration: .94, chance: .4, recovery: 4.9, glance: 1.22 },
]

function rivalSide(p, riders) {
  let score = Infinity, side = 0
  for (const other of riders) {
    if (other.id === p.id || other.finish || !other.online) continue
    const behind = p.distance - other.distance
    if (behind < -4 || behind > 42) continue
    const lateral = (other.x - p.x) * flight.xRange
    const range = Math.hypot(behind, lateral, (other.y - p.y) * flight.yRange)
    if (range < score) {
      score = range
      side = Math.sign(lateral) || Math.sign(other.slot - p.slot)
    }
  }
  return side
}

// The forearm points down in bind pose. At speed the chest is nearly
// horizontal, so reaching ahead means swinging the shoulder past 90 degrees.
function reach(l, amount, spread, grip, bend) {
  const { upper, elbow, hand, fingers, s } = l
  upper.rotation.x = mix(upper.rotation.x, 3.07, amount)
  upper.rotation.y = mix(upper.rotation.y, -.09 * s, amount)
  upper.rotation.z = mix(upper.rotation.z, -s * spread, amount)
  elbow.rotation.x = mix(elbow.rotation.x, bend, amount)
  hand.rotation.x = mix(hand.rotation.x, -.1, amount)
  fingers.rotation.z = mix(fingers.rotation.z, -s * grip, amount)
}

function stylePose(rig, id, time, drive, bank, lead, tuck) {
  const { thorax, pelvicPivot, limbs, hinges } = rig
  const beat = Math.sin(time * 7.6)
  const turning = Math.abs(bank)
  const sprint = drive * (1 - tuck)
  if (id === 1) {
    for (const { part, s } of hinges) {
      part.rotation.y = -s * (.54 * drive + .38 * tuck)
      part.rotation.z = s * (.16 + .06 * Math.sin(time * 4 + s) - .72 * tuck) - .28 * bank
    }
  } else if (id === 2) {
    for (const { part, s } of hinges) {
      part.rotation.x += .52 * drive + .14 * Math.sin(time * 8.3 + s)
      part.rotation.z += .31 * bank - .17 * s * tuck
    }
  } else if (id === 4) {
    const orbit = hinges[0].part
    orbit.rotation.z = time * 1.17
    orbit.rotation.x = .21 * Math.sin(time * 2.2) + .28 * drive
    orbit.rotation.y = -.31 * bank
  }
  for (const l of limbs) {
    const { s, upper, elbow, hip, knee, hand } = l
    const leading = s === lead
    const inside = Math.max(0, bank * s)
    switch (id) {
      case 0: // Ember punches into the slipstream with one fist.
        if (leading) reach(l, sprint, .87, 1.12, .38)
        else upper.rotation.z += s * (.23 * turning + .13 * sprint)
        hip.rotation.x += (leading ? -.15 : .36) * sprint
        knee.rotation.x -= (leading ? 0 : .46) * sprint
        break
      case 1: // Kestrel steers with one wing open and both hands swept aft.
        upper.rotation.z += s * (.29 * (1 - drive) - .48 * inside - .29 * sprint)
        upper.rotation.x -= .28 * sprint
        elbow.rotation.x *= 1 - .65 * sprint
        hand.rotation.z -= .36 * bank
        break
      case 2: { // Pulse pumps opposite arms and knees on alternating beats.
        const stride = .5 + .5 * beat * s
        reach(l, sprint * stride, .91, .62, .62)
        hip.rotation.x += .57 * sprint * (1 - stride) + .19 * inside
        knee.rotation.x -= .78 * sprint * (1 - stride)
        break
      }
      case 3: // Bastion drives the shoulder forward behind a raised guard.
        reach(l, sprint, leading ? .78 : .98, 1.14, leading ? .29 : 1.03)
        elbow.rotation.x += .46 * (1 - sprint) * (1 - tuck)
        hip.rotation.z += s * .11
        break
      case 4: // Nova opens both palms in a slow, asymmetric sweep.
        upper.rotation.z += s * (.34 + .45 * sprint + .17 * Math.sin(time * 2.35 + s))
        upper.rotation.x += .44 * sprint + .26 * inside
        hand.rotation.x += .38 * Math.sin(time * 2.35 + s - .54)
        l.fingers.rotation.z *= .24
        break
    }
    upper.rotation.z = mix(upper.rotation.z, s * .26, tuck)
    upper.rotation.x = mix(upper.rotation.x, -.19, tuck)
    elbow.rotation.x = mix(elbow.rotation.x, id === 3 ? 1.42 : .81, tuck)
    hip.rotation.x += tuck * (id === 2 ? .82 : .28)
    knee.rotation.x -= tuck * (id === 2 ? .92 : .37)
  }
  // Raise the leading shoulder so the fist clears the bright nozzle in view.
  if (id === 0 || id === 3) thorax.rotation.z += .31 * lead * sprint
  if (id === 2) thorax.rotation.z += .21 * beat * sprint
  thorax.rotation.y += (id === 3 ? -.22 : -.11) * lead * sprint
  pelvicPivot.rotation.y += .13 * lead * sprint
}

export function flightGestures(rig) {
  const { suspension, thorax, pelvicPivot, head, limbs } = rig
  const look = new T.Quaternion()
  const angle = new T.Euler()
  let direction, held, skipped, rollAt, rollSide, nextRoll
  let glanceAt, glanceSide, releaseAt, nextGlance, lead, boosting, drive, casts, busyUntil

  function reset() {
    direction = held = skipped = drive = busyUntil = 0
    rollAt = glanceAt = -10
    releaseAt = Infinity
    rollSide = glanceSide = lead = 1
    nextRoll = 0
    nextGlance = 3 + Math.random() * 3
    boosting = false
    casts = null
  }
  reset()

  function update(p, state, t, dt, steer, thrust, climb, firing = false) {
    if (state.phase !== 'race' || p.finish || reduced.matches) return
    const id = p.character
    const style = styles[id]
    const seconds = state.ms / 1000
    if (casts !== null && casts !== p.casts) busyUntil = seconds + .8
    casts = p.casts
    const busy = seconds < busyUntil || p.activeMs > 0 || p.shockMs > 0
    const focused = busy || firing || thrust > .16 || Math.abs(steer) > .35 || Math.abs(climb) > .35
    const gateTime = (flight.interval - p.distance % flight.interval) / Math.max(86, p.speed)
    const side = Math.abs(steer) > .62 ? Math.sign(steer) : 0
    if (side !== direction) {
      direction = side
      held = 0
    }
    if (side && held < .105) {
      held += dt
      if (held >= .105 && seconds >= nextRoll && gateTime > style.duration + .14 &&
          !busy && side * p.x < .94) {
        if (skipped >= 2 || Math.random() < style.chance) {
          rollSide = side
          rollAt = t
          nextRoll = seconds + style.recovery + Math.random() * 1.6
          nextGlance = Math.max(nextGlance, seconds + style.duration + 1)
          skipped = 0
        } else skipped++
      }
    }
    const spin = (t - rollAt) / style.duration
    const tuck = pulse(spin, 0, .27, .7, 1)
    if (spin < 1) {
      // Roll about the model's own axis. The camera, HUD, nameplate and
      // collision path all stay in the unrolled flight frame.
      const wind = pulse(spin, 0, .12, .14, .31)
      suspension.rotation.z = rollSide * (.16 * wind - tau * smooth(.1, 1, spin))
      thorax.rotation.z *= 1 - .67 * tuck
      pelvicPivot.rotation.z += rollSide * .28 * Math.sin(tau * spin) * tuck
      head.rotation.z *= 1 - tuck
    }
    if (!boosting && thrust > .16) {
      lead = side || -lead
      boosting = true
    } else if (thrust < .06) boosting = false
    // Keep the thrust pose through overdrive. Only the skill flip and punch
    // need exclusive control of the limbs.
    const override = p.shockMs > 0 || (id === 2 && seconds < busyUntil) || (id === 3 && busy)
    drive = mix(drive, override ? 0 : smooth(.04, .9, thrust), 1 - Math.exp(-dt * 11))
    stylePose(rig, id, t, drive, steer, lead, tuck)

    if (seconds >= nextGlance && !focused && spin >= 1 &&
        gateTime > style.glance + .12) {
      const rival = rivalSide(p, state.riders)
      if (rival || state.mode === 'practice' || seconds > nextGlance + 4) {
        glanceSide = rival || -glanceSide
        glanceAt = t
        releaseAt = Infinity
        nextGlance = seconds + 8 + Math.random() * 6
      }
    }
    const age = (t - glanceAt) / style.glance
    if (age >= 1 || t >= releaseAt + .16) return
    // Release once, even if the player gives the controls just a short tap.
    if (focused) releaseAt = Math.min(releaseAt, t)
    const weight = 1 - smooth(0, .16, t - releaseAt)
    const focus = weight * pulse(age, 0, .29, .57, .92)
    const shoulder = weight * pulse(age, .07, .4, .54, 1)
    const turn = shoulder * glanceSide
    // Shift the visor clear of the jet pack in the chase view. Counterturn
    // at the waist so the legs still trail along the flight path.
    suspension.rotation.y = -.71 * turn
    pelvicPivot.rotation.y += .47 * turn
    thorax.rotation.z -= .21 * turn
    thorax.rotation.x += .32 * shoulder
    look.setFromEuler(angle.set(.68, -1.46 * glanceSide, .34 * glanceSide, 'ZXY'))
    head.quaternion.slerp(look, focus)
    const i = glanceSide === 1 ? 1 : 0
    const { upper, elbow, hand, fingers } = limbs[i]
    const accent = weight * pulse(age, .3, .47, .54, .78)
    // The head leads. React on the same side a beat later.
    switch (id) {
      case 0:
        upper.rotation.z += .31 * turn
        elbow.rotation.x += 1.06 * accent
        fingers.rotation.z = mix(fingers.rotation.z, -glanceSide * 1.12, shoulder)
        break
      case 1:
        rig.hinges[i].part.rotation.z -= .62 * turn
        rig.hinges[1 - i].part.rotation.z -= .23 * turn
        upper.rotation.z -= .45 * turn
        break
      case 2:
        upper.rotation.z += .83 * turn
        elbow.rotation.x += .39 * shoulder
        hand.rotation.z += .53 * shoulder * Math.sin(age * tau * 3)
        fingers.rotation.z *= 1 - shoulder
        break
      case 3:
        head.rotation.x -= .21 * accent
        upper.rotation.z -= .27 * turn
        elbow.rotation.x += .85 * shoulder
        break
      case 4:
        upper.rotation.z += .57 * turn
        hand.rotation.x += .72 * accent
        rig.hinges[0].part.rotation.y += .61 * turn
        break
    }
  }
  return { update, reset }
}
