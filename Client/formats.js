export const tuning = await fetch('/formats.json', { cache: 'no-store' }).then(
  (r) => r.json(),
)
export const direction = (d) => (Math.floor(d / 1200) % 2 === 1 ? -1 : 1)
export const formats = {
  classic: ['穿环竞速', '4 人 · 3 圈', '穿环、擦边积攒能量，率先冲线获胜。'],
  items: [
    '道具竞速',
    '4 人 · 3 圈',
    '穿过紫色方箱拾取道具，按 E 使用。每次只能携带一件。',
  ],
  teams: [
    '双人组队',
    '2 V 2',
    '好友房可选搭档。队友尾流双倍，E 传 1 格能量。名次积分 5 / 3 / 2 / 1。',
  ],
  cut: [
    '末位淘汰',
    '8 人 · ' + tuning.CutSeconds + ' 秒',
    '每 ' + tuning.CutSeconds + ' 秒淘汰最后一名，淘汰后跟随领先者观战。',
  ],
  survival: [
    '无限生存',
    tuning.Shields + ' 格护盾',
    '飞行速度和障碍密度逐渐增加。碰撞扣盾，护盾耗尽结束，按距离排名。',
  ],
  ghost: [
    '幽灵挑战',
    '计时追逐',
    '挑战领航员、自己的最佳轨迹或榜上玩家。所有幽灵均可穿过。',
  ],
}
export const ults = ['日冕爆发', '极寒幻翼', '无限脉冲', '泰坦降临', '时空折叠']
export const ultTips = [
  '超速喷射',
  '连续三次向前闪移',
  '无限喷射',
  '免疫并震荡附近对手',
  '跃迁并免疫减速',
].map((text, i) => tuning.UltimateSeconds[i] + ' 秒 · ' + text)
const labels = {
  missile: '导弹锁定 · 开盾',
  avalanche: '雪崩 · 下潜',
  cyclone: '水龙卷',
  box: '道具箱',
  train: '列车横穿',
  laser: '激光墙',
  turbo: '超导加速环',
  ice: '落冰',
  lift: '上升气流',
  rock: '滚石',
  lava: '岩浆喷发',
  wave: '浪尖弹射',
  vortex: '漩涡',
  mine: '地雷',
  bar: '限宽障碍',
}
const usage = {
  battery: '回满能量',
  cloak: '隐身免伤 3s',
  mine: '留下陷阱',
  magnet: '自动拾取 6s',
  emp: '干扰周围喷射',
  portal: '突进 58m',
  missile: '锁定前方对手',
  shield: '抵挡一次攻击',
}
const items = {
  battery: '能量电池',
  cloak: '量子隐身',
  mine: '电子地雷',
  magnet: '能量磁铁',
  emp: '电磁脉冲',
  portal: '空间传送',
  missile: '追踪导弹',
  shield: '能量护盾',
}
export const infinite = (s) => ['survival', 'cut'].includes(s?.kind)
export function team(p) {
  return p.team === 1 ? '青 · ' : p.team === 2 ? '红 · ' : ''
}
export function color(p) {
  return p.team === 1
    ? '#63ffff'
    : p.team === 2
      ? '#ff588b'
      : [
          '#56faff',
          '#ff5988',
          '#ffca56',
          '#c698ff',
          '#8cff9b',
          '#ffe0d6',
          '#78a7ff',
          '#ff873f',
          '#afedff',
        ][p.slot % 9]
}
export function formatMenu(key) {
  return (
    '<div class="formats">' +
    Object.entries(formats)
      .map(
        ([k, [name, info]], i) =>
          `<button data-op="format" data-key="${k}" aria-pressed="${k === key}"><b>0${i + 1}</b>${name}<small>${info}</small></button>`,
      )
      .join('') +
    '</div><p>' +
    formats[key][2] +
    '</p>'
  )
}
const $ = (id) => document.getElementById(id)
const action = $('action'),
  ultimate = $('ultimate'),
  alert = $('alert'),
  info = $('formatInfo')
export function bindActions(race, send) {
  function trigger(op) {
    const p = race.me
    if (race.state?.phase !== 'race' || !p || p.out || p.finish) return
    if (op === 'ultimate') {
      if (p.meter >= 100 && !p.spent) send(op)
    } else if (p.team) send('give')
    else if (p.item) send('use')
  }
  action.onclick = () => trigger('use')
  ultimate.onclick = () => trigger('ultimate')
  addEventListener('keydown', (e) => {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.code === 'KeyQ') trigger('ultimate')
    if (e.code === 'KeyE') trigger('use')
  })
}
export function extraHud(s, me, p) {
  const counting = s.phase === 'countdown'
  const danger = p.hitMs > 0
  document.body.classList.toggle('spectator', !!me.out)
  document.body.classList.toggle('damaged', danger)
  document.body.classList.toggle('charged', !!p.ultMs)
  ultimate.hidden = counting || !!me.out || !!me.finish
  ultimate.style.setProperty('--pct', p.meter + '%')
  ultimate.classList.toggle('primed', p.meter >= 100)
  ultimate.innerHTML = `<b>${p.ultMs ? (p.ultMs / 1000).toFixed(1) + 's' : p.spent ? '已用' : p.meter >= 100 ? '释放' : p.meter + '%'}</b><span>Q · ${ults[p.character]}</span>`
  action.hidden =
    counting || !!me.out || !!me.finish || !['teams', 'items'].includes(s.kind)
  action.innerHTML = p.team
    ? 'E · 传能'
    : p.item
      ? 'E · ' + items[p.item]
      : '等待拾取'
  action.classList.toggle('primed', !!p.item || !!p.team)
  const parts = []
  if (s.kind === 'cut') {
    const left = s.riders.filter((x) => !x.out)
    parts.push(
      '剩余 ' + left.length + ' / 8　' + Math.ceil(s.nextCut / 1000) + 's',
    )
    if (me.out) parts.push('第 ' + me.out + ' 名 · 观战 ' + p.name)
    else if (left.at(-1)?.id === p.id && s.nextCut <= 5000)
      parts.push('末位危险！')
  } else if (s.kind === 'survival')
    parts.push(
      Math.floor(p.distance) +
        ' M　' +
        '◆'.repeat(p.armor) +
        '◇'.repeat(Math.max(0, tuning.Shields - p.armor)),
    )
  else if (s.ghost)
    parts.push(
      '幽灵 · ' +
        s.ghost.name +
        '　' +
        (s.ghost.finish
          ? '已完赛'
          : (p.distance >= s.ghost.distance ? '领先 ' : '落后 ') +
            Math.abs(p.distance - s.ghost.distance).toFixed(0) +
            ' m'),
    )
  else if (p.team)
    parts.push(
      (p.team === 1 ? '青队' : '红队') +
        ' · 队友 ' +
        (s.riders.find((x) => x.team === p.team && x.id !== p.id)?.name || ''),
    )
  if (p.team) {
    const mate = s.riders.find((x) => x.team === p.team && x.id !== p.id)
    if (mate) parts.push('队友能量 ' + mate.energy.toFixed(1) + '/3')
  }
  if (p.item) parts.push(usage[p.item])
  if (p.shieldMs) parts.push('护盾 ' + Math.ceil(p.shieldMs / 1000) + 's')
  if (p.buff)
    parts.push(
      items[p.buff] || { launch: '完美起步', wind: '气流加速' }[p.buff],
    )
  if (p.near) parts.push('擦边 ×' + p.near)
  info.textContent = parts.join('\n')
  info.classList.toggle('urgent', s.kind === 'cut' && s.nextCut <= 5000)
  const segment = p.distance % 1200
  const f =
    s.features.find((o) => o.type === 'missile') ||
    s.features
      .filter(
        (o) =>
          o.distance > p.distance &&
          o.type !== 'box' &&
          o.distance - p.distance < 145,
      )
      .sort((a, b) => a.distance - b.distance)[0]
  let text = '',
    tone = '#85faff'
  if (counting) {
    const go =
      s.ms >= 1000 * tuning.LaunchMin && s.ms <= 1000 * tuning.LaunchMax
    text = go
      ? '现在按住喷射！'
      : '剩 ' + tuning.LaunchMax + ' ～ ' + tuning.LaunchMin + ' 秒按住喷射'
    tone = go ? '#aaff54' : '#fff'
    $('count').textContent = (s.ms / 1000).toFixed(1)
  } else if (!p.finish) {
    if (f?.type === 'missile') {
      text = '⚠ 导弹锁定 · 立即防御'
      tone = '#ff536c'
    } else if (segment >= 115 && segment < 260) {
      text =
        (direction(p.distance) > 0
          ? '← 补能　│　常规　│　捷径 →　'
          : '← 捷径　│　常规　│　补能 →　') +
        Math.ceil(260 - segment) +
        ' m'
    } else if (f) {
      const gift = ['turbo', 'lift', 'wave'].includes(f.type)
      const gap = Math.max(
        Math.abs(p.x * 13.9 - f.x) - f.width,
        Math.abs(p.y * 11.4 - f.y) - f.height,
      )
      tone = gift ? '#8effb1' : gap <= 0 ? '#ff6176' : '#ffce72'
      text =
        (gift ? '＋ ' : gap <= 0 ? '⚠ ' : '◇ ') +
        labels[f.type] +
        '　' +
        Math.ceil(f.distance - p.distance) +
        ' m'
    } else if (p.lane)
      text =
        p.lane === 1
          ? '极限捷径 · +' + Math.round((tuning.FastFactor - 1) * 100) + '%'
          : '安全航线 · 补能'
  }
  alert.textContent = text
  alert.style.color = tone
}
