import { characters } from './characters.js'
const read = async (url) => {
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw Error(url)
  return response.json()
}
const defaults = await read('./skills.json')
export const balance = {
  ...defaults,
  ...(await read('/balance.json').catch(() => ({}))),
}
const {
  Ember: E,
  Kestrel: K,
  Pulse: P,
  Bastion: B,
  Nova: N,
  Gates: G,
  Display: D,
} = balance
const pct = (x) => Math.round(x * 100) + '%'
const definitions = [
  [
    E,
    '超载燃烧',
    '炽热引擎',
    `立即点火，${E.Duration} 秒内免耗能，速度 ${E.Speed} m/s`,
    `连喷 ${E.SustainAfter} 秒后提速 ${pct(E.Bonus)}，持续 ${E.BonusSeconds} 秒`,
    'M13 2Q14 8 8 12L7 8Q0 18 12 22Q24 19 18 8L16 12Q17 5 13 2Z',
  ],
  [
    K,
    '瞬翼闪移',
    '风之翼',
    `沿操作方向闪移并前进 ${K.Forward} 米，可存 ${K.Charges} 次`,
    `横移提速 ${pct(K.Agility)}，转向惯性降低 ${pct(K.InertiaCut)}`,
    'M2 6H12L17 12L12 18H2L8 12ZM15 6H18L23 12L18 18H15L20 12Z',
  ],
  [
    P,
    '脉冲狂欢',
    '活力充能',
    `回 ${P.Energy} 格能量，${P.Duration} 秒内喷射消耗降低 ${pct(P.Saving)}`,
    `连续过 ${P.Every} 组环，额外回 ${P.Reward} 格`,
    'M2 11H6L9 3L13 17L16 7L18 11H22V14H17L16 12L13 23L9 10L8 14H2Z',
  ],
  [
    B,
    '震荡冲击',
    '重装核心',
    `突进 ${B.Forward} 米，${B.Radius} 米内对手减速 ${pct(B.Slow)}，持续 ${B.SlowSeconds} 秒`,
    `漏环减速幅度降低 ${pct(B.Resistance)}`,
    'M12 2L22 6V12L12 23L2 12V6ZM12 6L6 9V11L12 18L18 11V9Z',
  ],
  [
    N,
    '星界跃迁',
    '星轨共鸣',
    `${N.Duration} 秒内额外前进 ${N.Forward} 米并免疫减速`,
    `每次穿过对手尾流回 ${N.Wake} 格`,
    'M12 1L15 9L23 12L15 15L12 23L9 15L1 12L9 9Z',
  ],
]
const icon = (path) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${path}"/></svg>`
export function skillCard(id) {
  const [c, name, passive, active, trait, path] = definitions[id]
  return `<section class="ability" style="--tone:${characters[id].color}"><div>${icon(path)}<b>${name}</b><span>喷射 ${balance.BoostSpeed[id]} m/s　${c.Cooldown} s / ${id === 1 ? '充能' : '冷却'}</span></div>${active}<br><b>${passive}</b> · ${trait}</section>`
}
export const gateHelp = `青环 +${G.Wide.Energy}，金环 +${G.Small.Energy}。命中内圈可多回能并缩短技能冷却。`
const btn = document.getElementById('skill'),
  status = document.getElementById('abilityStatus')
const counter = btn.querySelector('strong'),
  title = btn.querySelector('label')
let audio,
  previous,
  until = 0
function unlock() {
  if (D.Volume <= 0 || !window.AudioContext) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') audio.resume().catch(() => {})
}
addEventListener('pointerdown', unlock, { once: true })
addEventListener('keydown', unlock, { once: true })
function tone(hz) {
  if (!audio || audio.state !== 'running') return
  const t = audio.currentTime,
    osc = audio.createOscillator(),
    gain = audio.createGain()
  osc.frequency.setValueAtTime(hz, t)
  osc.frequency.exponentialRampToValueAtTime(hz * 1.5, t + 0.12)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(Math.min(0.3, D.Volume), t + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.21)
  osc.connect(gain).connect(audio.destination)
  osc.start(t)
  osc.stop(t + 0.22)
}
export function skillHud(p, phase) {
  const id = p.character,
    [c, name, trait, , , path] = definitions[id]
  const ready = p.charges > 0 && phase === 'race' && !p.finish && !p.activeMs
  if (!previous || previous.character !== id || phase !== 'race') {
    btn.querySelector('i').innerHTML = icon(path)
    btn.style.setProperty('--tone', characters[id].color)
    btn.setAttribute('aria-label', name)
    title.textContent = name
    previous = p
    until = 0
  }
  if (p.casts > previous.casts) {
    until = performance.now() + D.CueSeconds * 1000
    tone(245 + id * 52)
    btn.classList.remove('fired')
    void btn.offsetWidth
    btn.classList.add('fired')
  }
  if (p.perfectCount > previous.perfectCount)
    tone(D.PerfectToneHz * 2 ** (Math.min(12, p.combo - 1) / 12))
  if (!previous.charges && p.charges) tone(520)
  const cd = p.cooldownMs / 1000
  btn.style.setProperty('--progress', (1 - cd / c.Cooldown) * 360 + 'deg')
  btn.classList.toggle('ready', !!ready)
  btn.classList.toggle('locked', !p.charges)
  btn.querySelector('em').textContent = id === 1 ? '×' + p.charges : ''
  counter.textContent = cd ? (cd > 1 ? Math.ceil(cd) : cd.toFixed(1)) : ''
  status.style.color = characters[id].color
  status.textContent =
    phase !== 'race' || p.finish
      ? ''
      : p.shockMs
        ? '震荡减速 ' + (p.shockMs / 1000).toFixed(1) + 's'
        : p.activeMs > 350
          ? name + ' ' + (p.activeMs / 1000).toFixed(1) + 's'
          : performance.now() < until
            ? name
            : p.passive
              ? trait
              : ''
  previous = p
}
export function skillConfig(id) {
  return definitions[id][0]
}
