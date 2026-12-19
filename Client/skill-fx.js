import * as T from 'three'
import { balance, skillConfig } from './skills.js'

const tones = [0xff520b, 0x1ddfff, 0xff27ae, 0x96ff34, 0xb574ff]
const tau = 2 * Math.PI
const clamp = (x) => Math.max(0, Math.min(1, x))
export function skillFX(avatar) {
  const { root, rig } = avatar
  const fx = new T.Group()
  root.add(fx)
  const rings = Array.from({ length: 3 }, (_, i) => {
    const mesh = new T.Mesh(
      new T.TorusGeometry(1, i ? 0.009 : 0.018, 5, 56),
      new T.MeshBasicMaterial({
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    fx.add(mesh)
    return mesh
  })
  const shards = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
    36,
  )
  shards.frustumCulled = false
  const temp = new T.Object3D()
  fx.add(shards)
  let last = -1,
    elapsed = Infinity,
    kit = -1,
    flip = false
  const echo = new T.Group(),
    ice = new T.MeshBasicMaterial({
      color: 0x39caff,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    })
  fx.add(echo)
  const inv = new T.Matrix4()
  function freezePose() {
    // Capture the visible rigid armor in pilot-local space, reusing the model geometry.
    echo.visible = false
    root.updateWorldMatrix(true, true)
    inv.copy(root.matrixWorld).invert()
    let count = 0
    root.traverseVisible((o) => {
      if (
        !o.isMesh ||
        !o.material.isMeshStandardMaterial ||
        o.material.transparent
      )
        return
      let part = echo.children[count++]
      if (!part) {
        part = new T.Mesh(o.geometry, ice)
        part.matrixAutoUpdate = false
        echo.add(part)
      }
      part.geometry = o.geometry
      part.matrix.multiplyMatrices(inv, o.matrixWorld)
      part.matrixWorldNeedsUpdate = true
    })
    while (echo.children.length > count) echo.remove(echo.children[count])
    echo.visible = true
  }
  const originals = new Map(),
    ghost = new T.MeshBasicMaterial({
      color: 0x714aec,
      transparent: true,
      opacity: 0.47,
      depthWrite: true,
      blending: T.NormalBlending,
    })
  function restore() {
    for (const [mesh, m] of originals) mesh.material = m
    originals.clear()
  }
  // Undo transient changes before the wardrobe applies a new character.
  function reset() {
    restore()
    if (kit === 4) rig.hinges[0].part.rotation.z = 0
    if (kit === 1) for (const { part } of rig.hinges) part.rotation.z = 0
    kit = -1
    last = -1
    elapsed = Infinity
    fx.visible = false
    echo.visible = false
  }
  function update(p, dt) {
    if (!p || p.finish) {
      reset()
      return
    }
    const id = p.character,
      cfg = skillConfig(id)
    if (last !== p.casts || kit !== id) {
      const fresh = kit === id && last >= 0 && last !== p.casts
      // Finish a committed side roll instead of adding a second spin axis.
      flip = id === 2 && !rig.suspension.rotation.z
      last = p.casts
      kit = id
      elapsed = p.activeMs
        ? Math.max(0, cfg.Duration - p.activeMs / 1000)
        : fresh
          ? 0
          : Infinity
      if (id === 1 && p.casts && elapsed < 0.5) freezePose()
      for (const o of [...rings, shards])
        o.material.color
          .set(tones[id])
          .multiplyScalar(balance.Display.Glow * 1.8)
    } else elapsed += dt
    const span = Math.max(cfg.Duration, 0.72)
    const u = clamp(elapsed / span)
    fx.visible = u < 1
    const envelope = Math.sin(Math.PI * u)
    if (id === 4) {
      rig.hinges[0].part.rotation.z += tau * 3 * u
      if (p.activeMs && !originals.size) {
        root.traverseVisible((o) => {
          if (
            o.isMesh &&
            !o.material.transparent &&
            o.material.isMeshStandardMaterial
          ) {
            originals.set(o, o.material)
            o.material = ghost
          }
        })
      } else if (!p.activeMs && originals.size) restore()
    }
    if (id === 1)
      for (const { s, part } of rig.hinges)
        part.rotation.z += s * 0.48 * envelope
    if (!fx.visible) return
    if (id === 1) {
      echo.position.set(-p.dx * envelope, -p.dy * envelope, 1.3 * envelope)
      ice.opacity = 0.09 * (1 - u) * balance.Display.Glow
    }
    if (id === 0) root.rotation.x -= 0.22 * envelope
    if (id === 2 && flip) {
      const f = clamp(elapsed / 0.72)
      root.rotation.x += tau * f * f * (3 - 2 * f)
      for (const { hip, knee } of rig.limbs) {
        hip.rotation.x += 0.85 * Math.sin(f * Math.PI)
        knee.rotation.x -= 0.97 * Math.sin(f * Math.PI)
      }
    }
    if (id === 3) {
      const arm = rig.limbs[1],
        w = Math.sin(Math.PI * Math.sqrt(u))
      arm.upper.rotation.x += (1.6 - arm.upper.rotation.x) * w
      arm.upper.rotation.z *= 1 - w
      arm.elbow.rotation.x *= 1 - w
      arm.fingers.rotation.z = -1.1
    }
    for (let i = 0; i < 3; i++) {
      const o = rings[i],
        f = (u * (id === 2 ? 4 : 1) + i / 3) % 1
      o.material.opacity = 0.86 * (1 - f) * clamp(6 * (1 - u))
      o.position.set(0, 0, id === 3 ? -1.5 : 1.6 * f)
      o.scale.setScalar(id === 3 ? 0.5 + 6 * f : 0.55 + 1.1 * f)
      o.rotation.set(
        id === 4 ? 0.78 * Math.sin(elapsed * 6 + i) : 0.12,
        id === 2 ? 0.36 * Math.sin(i * 2) : 0,
        elapsed * 4,
      )
    }
    shards.material.opacity = 0.9 * clamp((1 - u) * 5)
    for (let i = 0; i < shards.count; i++) {
      const f = (i * 0.618 + elapsed * 1.7) % 1,
        angle = i * 2.399 + elapsed * (id === 4 ? 4 : 0.75)
      const r = 0.48 + f * (id === 3 ? 4 : 1.1)
      temp.position.set(r * Math.cos(angle), r * Math.sin(angle), f * 2.7)
      temp.rotation.set(0.24 * Math.cos(angle), -0.24 * Math.sin(angle), angle)
      temp.scale.set(0.018, 0.023, id === 2 ? 0.045 : 0.21)
      temp.updateMatrix()
      shards.setMatrixAt(i, temp.matrix)
    }
    shards.instanceMatrix.needsUpdate = true
  }
  fx.visible = false
  return { reset, update }
}

