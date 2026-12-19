import { tracks, gateAt, trackLabel, trackPicker } from './tracks.js'
import { skillCard, skillHud, gateHelp } from './skills.js'
import { characters } from './characters.js'
import { flight } from './steering.js'
const $ = (id) => document.getElementById(id)
const screen = $('screen'),
  cells = document.querySelectorAll('#cells b')
document.querySelector('#panel header').innerHTML =
  document.querySelector('.brand').innerHTML
export const colors = ['#60faff', '#ff497b', '#ffbd47', '#ad86ff']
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
    if (['board', 'history'].includes(s.phase)) {
      if (race.state?.phase === 'lobby') {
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
    race.active = ['countdown', 'race'].includes(s.phase)
    document.body.classList.toggle('flying', race.active)
    if (race.active) {
      const consumed = race.history.findLast((h) => h.seq <= race.me.seq)
      if (consumed) race.acknowledged = consumed
      race.history = race.history.filter((h) => h.seq > race.me.seq)
      hud(s)
    } else if (!['join', 'board', 'history', 'routes'].includes(page)) render(s)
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
  if (race.state?.phase !== 'race' || race.me.finish || ws?.readyState !== 1)
    return
  const c = { x, y, fire, seq: ++seq, at: performance.now() }
  race.history.push(c)
  if (race.history.length > 30) race.history.shift()
  send('input', c)
}
function hud(s) {
  const p = race.me,
    rank = s.riders.indexOf(p) + 1
  $('rank').innerHTML =
    `<b>P${rank}</b> / ${s.riders.length}　LAP ${Math.min(3, 1 + Math.floor(p.distance / 2400))}/3<small>${fmt(p.finish || s.ms)}　${esc(p.name)}</small><div class="circuit" style="color:${tracks[s.track].accent}">${tracks[s.track].name}</div>`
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
  const remaining = Math.ceil(Math.min(i * flight.interval, flight.finish) - distance)
  let target = ''
  if (!race.me.finish) {
    if (i * flight.interval >= flight.finish) {
      target = 'FINISH · ' + remaining + ' M'
    } else {
      const { wideX, smallX, rise } = gateAt(race.state.track, i)
      target = gateCue((wideX - x) * flight.xRange, (rise - y) * flight.yRange, flight.wideRadius, '#6dfaff') +
        remaining + ' M' +
        gateCue((smallX - x) * flight.xRange, (-rise - y) * flight.yRange, flight.smallRadius, '#ffbc30')
    }
  }
  if (target !== lastTarget) {
    targetHud.innerHTML = target
    lastTarget = target
  }
}
function render(s = race.state) {
  race.chooseTrack = page === 'routes'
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
          `<div class="row ${p.id === s.id ? 'mine' : ''}"><i style="background:${colors[p.slot % 4]}"></i>${page === 'history' ? 'P' + p.slot : i + 1}<span>${page === 'history' ? tracks[p.track].name : esc(p.name)}${wait ? ' · ' + characters[p.character || 0].name : ''}${p.bot ? ' · AI' : ''}</span><strong>${wait ? (!p.online ? '掉线' : s.host === p.id && s.mode === 'private' ? '房主' : p.ready ? '已准备' : '未准备') : fmt(p.finish)}</strong></div>`,
      )
      .join('')
  let html = ''
  switch (page) {
    case 'login':
      html =
        title('PILOT  /  01', '飞行员登录') +
        '<input id="nick" maxlength="12" autocomplete="nickname" placeholder="输入昵称" aria-label="昵称">' +
        actions(btn('login', '进入航站　 →', true)) +
        '<p>4 人实时穿环竞速　 /　3 圈　 /　7.2 KM</p>'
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
          btn('quick', '快速匹配 · 随机赛道　→', true),
          btn('create', '创建房间'),
          btn('joinPage', '加入房间'),
          btn('routes', '单人练习'),
          btn('board', '排行榜'),
          btn('history', '历史成绩'),
          btn('logout', '切换昵称'),
        ) +
        '<p>WASD 或滑动转向，空格喷射，Shift 释放技能。<br>' +
        gateHelp +
        (s.persistent ? '' : '<br>数据库离线，成绩可能无法保存。') +
        '</p>'
      break
    case 'routes':
      html =
        title('SOLO  /  03 LAPS', '练习赛道') +
        trackPicker(race.practiceTrack, 'previewTrack') +
        actions(
          btn(
            'practice',
            '开始练习 · ' + tracks[race.practiceTrack].name,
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
          quick ? 'MATCHING' : 'PRIVATE  /  ' + s.riders.length + ' OF 4',
          quick
            ? '匹配中 · ' + Math.ceil(s.ms / 1000) + ' 秒'
            : '房间号　' + s.room,
        ) +
        (host && !quick ? trackPicker(s.track, 'track') : trackLabel(s.track)) +
        rows(s.riders, true) +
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
          : '房主可选赛道，换图后需重新准备。空位由 AI 补齐。') +
        '</p>'
      break
    }
    case 'result':
      html =
        title(
          'FINISH  /  03',
          s.mode === 'practice' ? '练习完成' : '竞赛结算',
        ) +
        trackLabel(s.track) +
        rows(s.riders) +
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
  if (op === 'routes' || op === 'previewTrack') {
    if (op === 'previewTrack') race.practiceTrack = Number(button.dataset.index)
    page = 'routes'
    render()
    return
  }
  if (op === 'track')
    return send('track', { track: Number(button.dataset.index) })
  if (op === 'practice') return send('practice', { track: race.practiceTrack })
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
