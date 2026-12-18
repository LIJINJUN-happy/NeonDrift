const pb = require('../../../Client/vendor/protobuf.min.js'),
  assert = require('node:assert/strict')
const root = pb.parse(
    require('node:fs').readFileSync(
      'proto/mutual_pb/pb_src/race.proto',
      'utf8',
    ),
  ).root,
  Req = root.lookupType('neon.C2SRace'),
  Res = root.lookupType('neon.S2CRace')
const url = process.env.URL || 'ws://127.0.0.1:17860/ws'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function wait(fn, ms = 6000) {
  for (let i = 0; i < ms / 50; i++) {
    if (fn()) return
    await sleep(50)
  }
  throw Error('timeout ' + fn)
}
async function connect(i, token = crypto.randomUUID().replaceAll('-', '')) {
  let ws = new WebSocket(url),
    p = { ws, token, seq: 0 },
    last
  ws.binaryType = 'arraybuffer'
  p.send = (op, args = {}) => {
    let b = Req.encode({ op, ...args }).finish(),
      buf = Buffer.alloc(b.length + 4)
    buf.writeUInt16BE(b.length + 2)
    buf.writeUInt16BE(4, 2)
    buf.set(b, 4)
    ws.send(buf)
  }
  ws.onopen = () => p.send('login', { name: '测试' + i, token })
  ws.onmessage = (e) => {
    let b = Buffer.from(e.data)
    assert.equal(b.readUInt16BE(2), 5)
    let m = Res.decode(b.subarray(4))
    if (m.error) throw Error(m.error)
    if (m.phase != last) {
      console.log(i, m.phase, m.room, m.persistent)
      last = m.phase
    }
    p.m = m
  }
  await wait(() => p.m)
  return p
}
;(async () => {
  let a = await connect(1),
    b = await connect(2)
  a.send('select', { character: 4 })
  b.send('select', { character: 2 })
  await wait(() => a.m.character === 4 && b.m.character === 2)
  a.send('create')
  await wait(() => a.m.room)
  b.send('join', { room: a.m.room })
  await wait(() => b.m.room)
  b.send('ready')
  await wait(() => a.m.riders[1]?.ready)
  a.send('track', { track: 3 })
  await wait(() => a.m.track === 3 && b.m.track === 3 && !a.m.riders[1].ready)
  b.send('ready')
  await wait(() => a.m.riders[1].ready)
  a.send('start')
  await wait(() => a.m.phase == 'race')
  a.send('skill')
  b.send('skill')
  await wait(() =>
    [a, b].every((p) =>
      p.m.riders
        .filter((r) => !r.bot)
        .every((r) => r.casts === 1 && r.cooldownMs > 0),
    ),
  )
  b.ws.close()
  await sleep(450)
  b = await connect(2, b.token)
  assert.equal(b.m.room, a.m.room)
  assert.equal(b.m.track, 3)
  assert(b.m.riders.find((r) => r.id === b.m.id).cooldownMs > 0)
  b.send('skill')
  await sleep(200)
  assert.equal(b.m.riders.find((r) => r.id === b.m.id).casts, 1)
  for (const { m } of [a, b]) {
    assert.equal(m.riders.find((p) => p.id === a.m.id).character, 4)
    assert.equal(m.riders.find((p) => p.id === b.m.id).character, 2)
    assert.equal(new Set(m.riders.map((p) => p.character)).size, 4)
  }
  let timer = setInterval(() => {
    for (let p of [a, b])
      p.send('input', { seq: ++p.seq, fire: true, x: 0, y: 0 })
  }, 50)
  await wait(() => a.m.phase == 'result', 110000)
  clearInterval(timer)
  console.log(a.m.riders.map((r) => [r.name, r.finish]))
  assert.equal(a.m.riders.length, 4)
  assert(a.m.riders.every((r) => r.casts >= 1))
  assert(
    a.m.riders.every(
      (r, i, l) => r.finish > 0 && (!i || r.finish >= l[i - 1].finish),
    ),
  )
  a.send('leave')
  await wait(() => a.m.phase == 'lobby')
  a.send('history')
  await wait(() => a.m.phase == 'history')
  assert(a.m.records.length)
  assert.equal(a.m.records[0].track, 3)
  a.send('board')
  await wait(() => a.m.phase == 'board')
  assert(a.m.records.length)
  b.send('again')
  await wait(() => b.m.phase === 'waiting')
  assert.equal(b.m.track, 3)
  b.ws.close()
  a.ws.close()
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
