export const tracks = await fetch('/tracks.json', { cache: 'no-store' }).then(
  (r) => r.json(),
)
export function gateAt(track, i) {
  const m = tracks[track],
    j = (i - 1) % m.gates.length
  const sign = m.gates[j],
    rise = 0.32 * m.heights[j]
  return { wideX: -0.41 * sign, smallX: 0.64 * sign, rise }
}
export function trackLabel(id) {
  const m = tracks[id]
  return `<div class="trackLabel" style="--track:${m.accent}"><b>${m.name}</b>　${m.code}</div>`
}
export function trackPicker(id, op) {
  const m = tracks[id]
  return `<div class="trackPicker" style="--track:${m.accent}"><div class="trackOptions">${tracks.map((t, i) => `<button data-op="${op}" data-index="${i}" aria-pressed="${id === i}" style="--track:${t.accent}"><span>0${i + 1}</span>${t.name}</button>`).join('')}</div><div class="trackDetail">${m.detail}</div></div>`
}
