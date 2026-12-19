const response = await fetch('/flight.json', { cache: 'no-store' })
if (!response.ok) throw Error('无法读取飞行参数')
export const flight = await response.json()
export const clamp = (v, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, v))
export const tickMs = 1000 / flight.hz

function stepAxis(position, velocity, target, inertia, step) {
  const response = target === 0
    ? flight.brakeResponse
    : velocity * target < 0 ? flight.reverseResponse : flight.steerResponse
  const gain = inertia ? 1 - (1 - response) ** (1 / Math.max(.01, 1 - inertia)) : response
  const nextVelocity = velocity + (target - velocity) * gain
  position = clamp(position + nextVelocity * step / flight.hz)
  velocity += (nextVelocity - velocity) * step
  if (Math.abs(position) === 1 && position * velocity > 0) velocity = 0
  return [position, velocity]
}

export function advanceSteering(pose, x, y, factor, inertia, ms) {
  for (let ticks = ms / tickMs; ticks > 0; ticks--) {
    const step = Math.min(1, ticks)
    ;[pose.x, pose.dx] = stepAxis(pose.x, pose.dx, x * flight.lateralSpeed * factor, inertia, step)
    ;[pose.y, pose.dy] = stepAxis(pose.y, pose.dy, y * flight.verticalSpeed * factor, inertia, step)
  }
}

export function predictSteering(rider, received, now, acknowledged, pending, factor, inertia) {
  const pose = { x: rider.x, y: rider.y, dx: rider.dx, dy: rider.dy }
  let at = Math.max(now - 120, received - tickMs * .5)
  let control = acknowledged
  for (const next of pending) {
    const end = clamp(next.at, at, now)
    advanceSteering(pose, control?.x || 0, control?.y || 0, factor, inertia, end - at)
    at = end
    control = next
  }
  advanceSteering(pose, control?.x || 0, control?.y || 0, factor, inertia, now - at)
  return pose
}
