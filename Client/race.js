import {
  formats,
  formatMenu,
  team,
  color,
  extraHud,
  bindActions,
  infinite,
  ults,
  ultTips,
} from './formats.js'
import { tracks, gateAt, trackLabel, trackPicker } from './tracks.js'
import { skillCard, skillHud, gateHelp } from './skills.js'
import { characters } from './characters.js'
import { flight } from './steering.js'
const $ = (id) => document.getElementById(id)
const screen = $('screen'),
  cells = document.querySelectorAll('#cells b')
document.querySelector('#panel header').innerHTML =
  document.querySelector('.brand').innerHTML
export const colors = [
  '#60faff',
  '#ff497b',
  '#ffbd47',
  '#ad86ff',
  '#9fff53',
  '#ffe0d6',
  '#78a7ff',
  '#ff873f',
  '#afedff',
]
const esc = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const fmt = (t) =>
  Math.floor(t / 60000) + ':' + ((t % 60000) / 1000).toFixed(3).padStart(6, '0')
export const race = {
  state: null,
  me: null,
  active: false,
  received: 0,
  history: [],
  acknowledged: null,
  practiceTrack: 0,
  preview: null,
  showNumber: 0,
  replay: false,
  angle: 2.62,
  character: 0,
}
let ws,
  Req,
  Res,
  seq = 0,
  name = localStorage.neonName || '',
  page = 'login',
  last = '',
  timer,
  ready = false,
  retry = false
let token = sessionStorage.neonToken || localStorage.neonToken
function fresh() {
  token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
}
if (!token) fresh()
function identity() {
  const character = Number(localStorage.getItem('pilot:' + token))
  return { name, token, character: characters[character] ? character : 0 }
}
let kind = 'classic'
bindActions(race, send)
let pending = null
function toast(msg) {
  clearTimeout(timer)
  $('toast').hidden = false
  $('toast').textContent = msg
  timer = setTimeout(() => ($('toast').hidden = true), 3000)
}
function send(op, extra = {}) {
  if (ws?.readyState !== 1) return
  const bytes = Req.encode({ op, ...extra }).finish()
  const packet = new Uint8Array(bytes.length + 4),
    head = new DataView(packet.buffer)
  head.setUint16(0, bytes.length + 2)
  head.setUint16(2, 4)
  packet.set(bytes, 4)
  ws.send(packet)
}
function connect() {
  ws = new WebSocket(
    (location.protocol === 'https:' ? 'wss://' : 'ws://') +
      location.host +
      '/ws',
  )
  ws.binaryType = 'arraybuffer'
  ws.onopen = () => {
    if (ready) send('login', identity())
    else {
      send('ping')
      render()
    }
  }
  ws.onclose = () => {
    if (!ready) {
      setTimeout(connect, 600)
      return
    }
    pending = null
    toast('连接中断 · 正在重连')
    setTimeout(connect, 1200)
  }
  ws.onmessage = ({ data }) => {
    const view = new DataView(data)
    if (view.getUint16(2) !== 5 || view.getUint16(0) !== data.byteLength - 2)
      return
    const s = Res.decode(new Uint8Array(data, 4))
    if (s.error) {
      pending = null
      if (ready && s.error.includes('已在线')) {
        setTimeout(() => send('login', identity()), 1000)
        return
      }
      if (s.error.includes('已在线') && !retry && !ready) {
        fresh()
        retry = true
        send('login', identity())
        return
      }
      toast(s.error)
      return
    }
    if (['board', 'history', 'survivalBoard', 'ghostBoard'].includes(s.phase)) {
      if (
        race.state?.phase === 'lobby' &&
        (s.phase !== 'ghostBoard' ||
          (page === 'ghostBoard' && s.track === race.practiceTrack))
      ) {
        page = s.phase
        render(s)
      }
      return
    }
    if (!ready) {
      ready = true
      sessionStorage.neonToken = token
      localStorage.neonToken ??= token
      localStorage.neonName = name
    }
    if (s.phase !== race.state?.phase || s.room !== race.state?.room) {
      if (s.kind && s.room && s.mode !== 'practice') kind = s.kind
      page = s.phase
      race.history = []
      race.acknowledged = null
      seq = 0
      race.reset = true
    }
    race.character = s.character || 0
    if (pending !== null && s.phase === 'lobby' && s.character === pending) {
      localStorage.setItem('pilot:' + token, String(s.character))
      page = 'lobby'
      pending = null
    }
    if (page !== 'pilots') {
      race.preview = null
      document.body.classList.remove('choosing')
    }
    race.state = s
    race.received = performance.now()
    race.me = s.riders.find((p) => p.id === s.id)
    race.view = race.me?.out ? s.riders[0] : race.me
    race.active = ['countdown', 'race'].includes(s.phase)
    document.body.classList.toggle('flying', race.active)
    if (race.active) {
      const consumed = race.history.findLast((h) => h.seq <= race.me.seq)
      if (consumed) race.acknowledged = consumed
      race.history = race.history.filter((h) => h.seq > race.me.seq)
      hud(s)
    } else if (
      ![
        'join',
        'board',
        'history',
        'survivalBoard',
        'ghostBoard',
        'routes',
        'formats',
        'help',
      ].includes(page)
    )
      render(s)
  }
}
setInterval(() => {
  if (!race.active) send('ping')
}, 12000)
export function cast(x, y) {
  if (race.state?.phase === 'race' && !race.me.finish && race.me.charges)
    send('skill', { x, y })
}
export function input(x, y, fire) {
  if (
    !['race', 'countdown'].includes(race.state?.phase) ||
    race.me.finish ||
    race.me.out ||
    ws?.readyState !== 1
  )
    return
  const c = { x, y, fire, seq: ++seq, at: performance.now() }
  race.history.push(c)
  if (race.history.length > 30) race.history.shift()
  send('input', c)
}
function hud(s) {
  const p = race.view,
    rank = s.riders.indexOf(p) + 1
  $('rank').innerHTML =
    `<b>P${rank}</b> / ${s.riders.length}　${infinite(s) ? formats[s.kind][0] : 'LAP ' + Math.min(3, 1 + Math.floor(p.distance / 2400)) + '/3'}<small>${fmt(p.finish || s.ms)}　${esc(p.name)}</small><div class="circuit" style="color:${tracks[s.track].accent}">${tracks[s.track].name}</div>`
  $('count').textContent =
    s.phase === 'countdown'
      ? Math.ceil(s.ms / 1000)
      : p.finish
        ? '完成比赛'
        : s.ms < 550
          ? 'GO'
          : ''
  $('effect').textContent = p.finish ? '等待其他飞行员冲线' : p.effect

  skillHud(p, s.phase)
  extraHud(s, race.me, p)
  document
    .getElementById('effect')
    .classList.toggle('perfect', p.effect.startsWith('PERFECT'))
  cells.forEach(
    (b, i) =>
      (b.style.width = Math.max(0, Math.min(1, p.energy - i)) * 100 + '%'),
  )
}
function gateCue(dx, dy, radius, color) {
  const aligned = Math.hypot(dx, dy) <= radius + flight.gateMargin
  const mark = aligned
    ? '◎'
    : '→↗↑↖←↙↓↘'[(Math.round((Math.atan2(dy, dx) * 4) / Math.PI) + 8) % 8]
  return '<b style=color:' + color + '>' + mark + '</b>'
}
const targetHud = $('target')
let lastTarget
export function guideGate(distance, x, y) {
  const i = Math.floor(distance / flight.interval) + 1
  const remaining = Math.ceil(
    Math.min(
      i * flight.interval,
      infinite(race.state) ? Infinity : flight.finish,
    ) - distance,
  )
  let target = ''
  if (!race.view.finish) {
    if (!infinite(race.state) && i * flight.interval >= flight.finish) {
      target = 'FINISH · ' + remaining + ' M'
    } else {
      const { wideX, smallX, rise } = gateAt(race.state.track, i)
      target =
        gateCue(
          (wideX - x) * flight.xRange,
          (rise - y) * flight.yRange,
          flight.wideRadius,
          '#6dfaff',
        ) +
        remaining +
        ' M' +
        gateCue(
          (smallX - x) * flight.xRange,
          (-rise - y) * flight.yRange,
          flight.smallRadius,
          '#ffbc30',
        )
    }
  }
  if (target !== lastTarget) {
    targetHud.innerHTML = target
    lastTarget = target
  }
}
function validMulti() {
  return !['survival', 'ghost'].includes(kind)
}
function render(s = race.state) {
  race.chooseTrack = page === 'routes' || page === 'ghostBoard'
  document.body.classList.toggle('choosing', page === 'pilots')
  const btn = (op, label, main = false) =>
    `<button data-op="${op}" class="${main ? 'primary' : ''}">${label}</button>`
  const actions = (...list) =>
    '<div class="actions">' + list.join('') + '</div>'
  const title = (en, cn) => `<small>${en}</small><h2>${cn}</h2>`
  const back = btn('back', '返回大厅')
  const leave = btn('leave', '返回大厅')
  const rows = (list, wait = false) =>
    list
      .map(
        (p, i) =>
          `<div class="row ${p.id === s.id ? 'mine' : ''}"><i style="background:${color(p)}"></i>${page === 'history' ? 'P' + p.slot : i + 1}<span>${team(p)}${page === 'history' ? tracks[p.track].name : esc(p.name)}${wait ? ' · ' + characters[p.character || 0].name : ''}${p.bot ? ' · AI' : ''}</span><strong>${wait ? (!p.online ? '掉线' : s.host === p.id && s.mode === 'private' ? '房主' : p.ready ? '已准备' : '未准备') : page === 'survivalBoard' ? Math.floor(p.distance) + ' m' : s.kind === 'cut' || s.kind === 'survival' ? Math.floor(p.distance) + ' m' : p.team ? p.points + ' 分' : fmt(p.finish)}</strong></div>`,
      )
      .join('')
  let html = ''
  switch (page) {
    case 'login':
      html =
        title('PILOT  /  01', '飞行员登录') +
        '<input id="nick" maxlength="12" autocomplete="nickname" placeholder="输入昵称" aria-label="昵称">' +
        actions(btn('login', '进入航站　 →', true)) +
        '<p>多人飞行 · 六种赛制 · 五条航线</p>'
      break
    case 'pilots': {
      const c = characters[race.preview]
      html =
        title('PILOT  /  0' + (race.preview + 1) + '　OF　05', '选择飞行员') +
        '<div class="roster">' +
        characters
          .map(
            (item, i) =>
              `<button data-op="look" data-index="${i}" aria-pressed="${race.preview === i}" style="--tone:${item.color}"><i></i><b>${item.name}</b><span>${item.code}</span><em>${race.character === i ? '当前' : '0' + (i + 1)}</em></button>`,
          )
          .join('') +
        '</div><p class="kit">' +
        c.move +
        '　/　' +
        c.detail +
        '</p>' +
        skillCard(race.preview) +
        '<p class="ultTip">Q · ' +
        ults[race.preview] +
        '　' +
        ultTips[race.preview] +
        '</p>' +
        actions(
          btn('equip', '使用「' + c.name + '」', true),
          btn('back', '取消'),
        )
      break
    }
    case 'lobby':
      html =
        title('NEON LEAGUE  /  05 CIRCUITS', esc(name)) +
        actions(
          btn(
            'pilots',
            '选择角色　·　' + characters[race.character].name + '　›',
          ),
          btn('formats', '选择玩法　·　' + formats[kind][0] + '　›'),
          ...(validMulti()
            ? [btn('quick', '快速匹配 · 随机赛道', true)]
            : [btn('routes', '开始' + formats[kind][0], true)]),
          ...(validMulti() ? [btn('create', '创建房间')] : []),
          btn('joinPage', '加入房间'),
          btn('training', '单人练习'),
          btn('board', '排行榜'),
          btn('history', '历史成绩'),
          btn('survivalBoard', '生存榜'),
          btn('help', '玩法指南'),
          btn('logout', '切换昵称'),
        ) +
        '<p>' +
        formats[kind][2] +
        '<br>空格喷射 · Shift 技能 · Q 终极 · E 道具或传能<br>' +
        gateHelp +
        (s.persistent ? '' : '<br>数据库离线，成绩可能无法保存。') +
        '</p>'
      break
    case 'help':
      html =
        title('PILOT MANUAL', '飞行指南') +
        actions(back) +
        '<div class="manual"><p><b>起步</b>　倒计时提示变绿时按住喷射。太早会过热。空格喷射，Shift 技能，Q 终极，E 道具或传能。</p>' +
        '<p><b>分岔</b>　飞到对应颜色的入口。绿线补能并绕开机关，蓝线常规，橙线更快但有障碍。左右会轮换。</p>' +
        '<p><b>擦边</b>　贴近光轨或从机关边缘掠过，连续三次获得加速。碰撞打断连击；贴海飞行可回能。</p>' +
        '<p><b>终极</b>　穿环、尾流、飞行里程和擦边积累充能，每场一次。道具赛穿过紫箱随机获得道具。</p>' +
        '<p><b>组队</b>　青红交替分队。队友尾流双倍，绯兔技能为队友回能，玄甲技能为队友加盾。</p>' +
        '<p><b>幽灵</b>　单人练习、穿环竞速和幽灵挑战可生成赛道最佳记录。可按昵称查找好友。</p></div>'
      break
    case 'formats':
      html =
        title('RACE TYPE / 06', '选择玩法') + formatMenu(kind) + actions(back)
      break
    case 'ghostBoard':
      html =
        title('TIME TRIAL', tracks[s.track].name + ' · 选择幽灵') +
        '<div class="findGhost"><input id="friend" placeholder="好友昵称 · 留空查看前十" maxlength="12"><button data-op="search">查找</button></div><div class="records">' +
        '<button data-op="challenge" data-id="guide">领航员 <strong>内置轨迹</strong></button><button data-op="challenge" data-id="">我的最佳 <strong>个人</strong></button>' +
        (s.records.length ? '' : '<p>暂无匹配的公开轨迹</p>') +
        s.records
          .map(
            (row, i) =>
              `<button data-op="challenge" data-id="${row.id}">${i + 1} · ${esc(row.name)}<strong>${fmt(row.finish)}</strong></button>`,
          )
          .join('') +
        '</div>' +
        actions(btn('routes', '返回选图'), back)
      break
    case 'survivalBoard':
      html =
        title('ENDURANCE / TOP 10', '无限生存 · 距离榜') +
        (rows(s.records) || '<p>暂无生存纪录</p>') +
        actions(back)
      break
    case 'routes':
      html =
        title('SOLO / 05', kind === 'classic' ? '练习赛道' : formats[kind][0]) +
        '<p>' +
        formats[kind][2] +
        '</p>' +
        trackPicker(race.practiceTrack, 'previewTrack') +
        actions(
          btn(
            'practice',
            (kind === 'ghost'
              ? '选择幽灵'
              : kind === 'survival'
                ? '开始生存'
                : '开始练习') +
              ' · ' +
              tracks[race.practiceTrack].name,
            true,
          ),
          back,
        )
      break
    case 'join':
      html =
        title('INVITE  /  06', '加入好友房') +
        '<input id="code" inputmode="numeric" maxlength="6" placeholder="六位房间号">' +
        actions(btn('join', '加入', true), back)
      break
    case 'waiting':
    case 'matching': {
      const quick = page === 'matching',
        host = s.host === s.id
      html =
        title(
          formats[s.kind][0] +
            ' / ' +
            s.riders.length +
            ' OF ' +
            (s.kind === 'cut' ? 8 : 4),
          quick
            ? '匹配中 · ' + Math.ceil(s.ms / 1000) + ' 秒'
            : '房间号　' + s.room,
        ) +
        (host && !quick ? trackPicker(s.track, 'track') : trackLabel(s.track)) +
        '<div class="' +
        (s.kind === 'cut' ? 'rosterGrid' : '') +
        '">' +
        rows(s.riders, true) +
        '</div>' +
        (host && !quick && s.kind === 'teams' && s.riders.length > 1
          ? '<div class="pair"><span>我的搭档</span>' +
            s.riders
              .filter((x) => x.id !== s.id)
              .map(
                (x) =>
                  `<button data-op="mate" data-id="${x.id}" aria-pressed="${x.team === 1}">${esc(x.name)}</button>`,
              )
              .join('') +
            '<button data-op="mate" data-id="">自动</button></div>'
          : '') +
        actions(
          quick
            ? ''
            : host
              ? btn('start', '开始竞赛', true)
              : btn('ready', race.me.ready ? '取消准备' : '准备', true),
          leave,
        ) +
        '<p>' +
        (quick
          ? '满员立即出发，10 秒后 AI 补位。'
          : '换图或更换搭档后需重新准备。空位由 AI 补齐。') +
        '</p>'
      break
    }
    case 'result':
      html =
        title(
          formats[s.kind][0] + ' / FINISH',
          s.verdict
            ? esc(s.verdict)
            : s.mode === 'practice'
              ? '练习完成'
              : '竞赛结算',
        ) +
        trackLabel(s.track) +
        '<div class="' +
        (s.kind === 'cut' ? 'rosterGrid' : '') +
        '">' +
        rows(s.riders) +
        '</div>' +
        actions(btn('again', '再来一局', true), leave) +
        (s.persistent ? '' : '<p>数据库离线，成绩可能无法保存。</p>')
      break
    case 'board':
    case 'history':
      html =
        title('PILOT  /  TOP 10', page === 'board' ? '最快纪录' : '最近十场') +
        (rows(s.records) || '<p>暂无成绩，参加竞赛后查看。</p>') +
        actions(back)
      break
  }
  if (html !== last) {
    screen.innerHTML = html
    last = html
    if (page === 'login') $('nick').value = name
  }
}
screen.onclick = (e) => {
  const button = e.target.closest('button')
  const op = button?.dataset.op
  if (!op) return
  if (op === 'mate') return send('mate', { rival: button.dataset.id })
  if (op === 'formats' || op === 'help') {
    page = op
    render()
    return
  }
  if (op === 'format') {
    kind = button.dataset.key
    page = 'lobby'
    render()
    return
  }
  if (op === 'training') {
    kind = 'classic'
    page = 'routes'
    render()
    return
  }
  if (op === 'create' || op === 'quick') return send(op, { kind })
  if (op === 'search') {
    send('ghostBoard', {
      track: race.practiceTrack,
      name: $('friend').value.trim(),
    })
    return
  }
  if (op === 'challenge')
    return send('practice', {
      kind: 'ghost',
      track: race.practiceTrack,
      rival: button.dataset.id,
    })
  if (op === 'routes' || op === 'previewTrack') {
    if (op === 'previewTrack') race.practiceTrack = Number(button.dataset.index)
    page = 'routes'
    render()
    return
  }
  if (op === 'track')
    return send('track', { track: Number(button.dataset.index) })
  if (op === 'practice') {
    if (kind === 'ghost') {
      page = 'ghostBoard'
      render({ track: race.practiceTrack, records: [] })
      if (race.state.persistent)
        send('ghostBoard', { track: race.practiceTrack })
      return
    }
    return send('practice', { track: race.practiceTrack, kind })
  }
  if (op === 'pilots' || op === 'look') {
    if (op === 'pilots') race.angle = 2.62
    race.preview =
      op === 'pilots' ? race.character : Number(button.dataset.index)
    race.showNumber++
    race.replay = false
    page = 'pilots'
    render()
    return
  }
  if (op === 'equip') {
    if (ws.readyState !== 1) return toast('正在重连，请稍后再试')
    pending = race.preview
    send('select', { character: pending })
    return
  }
  if (op === 'login') {
    name = $('nick').value.trim()
    if (!name) return toast('请输入昵称')
    send(op, identity())
  } else if (op === 'logout') {
    ready = false
    page = 'login'
    race.state = null
    ws.close()
    render()
  } else if (op === 'joinPage' || op === 'back') {
    if (page === 'ghostBoard') send('leave')
    race.preview = null
    pending = null
    page = op === 'back' ? 'lobby' : 'join'
    render()
  } else if (op === 'join') send(op, { room: $('code').value.trim() })
  else send(op)
}
const stage = document.createElement('div')
stage.id = 'turntable'
stage.innerHTML =
  '<button aria-label="向左旋转">‹</button><button class="replay" aria-label="重播展示动作" title="重播动作，拖动角色可旋转">↻ 重播动作</button><button aria-label="向右旋转">›</button>'
$('menu').append(stage)
stage.querySelector('.replay').onclick = () => {
  race.replay = true
  race.showNumber++
}
stage.firstElementChild.onclick = () => (race.angle -= Math.PI / 4)
stage.lastElementChild.onclick = () => (race.angle += Math.PI / 4)
let spin
stage.onpointerdown = (e) => {
  if (e.target.closest('button')) return
  stage.setPointerCapture(e.pointerId)
  spin = { id: e.pointerId, x: e.clientX, angle: race.angle }
}
stage.onpointermove = (e) => {
  if (spin?.id === e.pointerId)
    race.angle =
      spin.angle + ((e.clientX - spin.x) * Math.PI * 2) / stage.clientWidth
}
stage.onlostpointercapture = () => {
  spin = null
}
screen.onkeydown = (e) => {
  if (e.key === 'Enter' && e.target.matches('input'))
    screen.querySelector('button').click()
}
$('exit').onclick = () => send('leave')
protobuf
  .load('/race.proto')
  .then((root) => {
    Req = root.lookupType('neon.C2SRace')
    Res = root.lookupType('neon.S2CRace')
    connect()
  })
  .catch(() => toast('协议加载失败，请刷新页面'))
