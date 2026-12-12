const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const { io } = require('socket.io-client');
const QUESTIONS = require('../questions.json');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const request = (socket, event, payload) => new Promise((resolve, reject) => {
  socket.timeout(5000).emit(event, payload, (err, result) => err ? reject(err) : resolve(result));
});
const once = (socket, event, accept = () => true) => new Promise((resolve, reject) => {
  const timeout = setTimeout(() => { socket.off(event, receive); reject(new Error(`timeout: ${event}`)); }, 5000);
  const receive = result => { if (accept(result)) { clearTimeout(timeout); socket.off(event, receive); resolve(result); } };
  socket.on(event, receive);
});

test('real sockets: rewards, half penalty, target validation, pending reconnect and single-use attack', { timeout: 40000 }, async t => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const child = spawn(process.execPath, ['test/fixtures/chest-server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(port), GAME_MS: '30000', PUBLIC_URL: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const sockets = [];
  t.after(() => { sockets.forEach(s => s.close()); child.kill(); });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('server startup timeout')), 5000);
    child.once('error', reject);
    child.stdout.once('data', () => { clearTimeout(timeout); resolve(); });
    child.stderr.on('data', d => reject(new Error(d.toString())));
  });
  const connect = async () => {
    const s = io(`http://127.0.0.1:${port}`, { reconnection: false });
    sockets.push(s);
    await once(s, 'connect');
    return s;
  };
  const host = await connect();
  const { code } = await request(host, 'host:create', { origin: 'http://localhost' });
  let actor = await connect();
  const victim = await connect();
  const joined = await request(actor, 'join', { code, name: 'Actor' });
  await request(victim, 'join', { code, name: 'Victim' });
  let actorStart = once(actor, 'start'), victimStart = once(victim, 'start');
  host.emit('host:start');
  let q = (await actorStart).q;
  const victimQ = (await victimStart).q;
  const answer = async (s, question) => {
    await sleep(question.delay + 20);
    const source = QUESTIONS.find(v => v.q === question.text);
    const result = await request(s, 'answer', question.options.indexOf(source.options[source.answer]));
    assert.ifError(result.err);
    return result;
  };
  // Hai thiết bị trả lời độc lập ngay từ đếm ngược.
  const victimAnswer = answer(victim, victimQ);
  const nextChest = async () => {
    let result;
    for (let i = 0; i < 4; i++) {
      result = await answer(actor, q);
      if (i < 3) { assert.equal(result.chest, false); q = result.next; }
    }
    assert.equal(result.chest, true);
    return result.score;
  };
  let before = await nextChest();
  let result = await request(actor, 'chest', 0);
  assert.equal(result.event.kind, 'double');
  assert.equal(result.score, before * 2);
  q = result.next;
  before = await nextChest();
  result = await request(actor, 'chest', 1);
  assert.equal(result.event.kind, 'bonus');
  assert.equal(result.score, before + Math.round(before * .1));
  q = result.next;
  before = await nextChest();
  result = await request(actor, 'chest', 2);
  assert.equal(result.item, 'attack');
  assert.deepEqual(result.pick.map(v => v.name), ['Victim']); // Actor đang dẫn đầu vẫn tấn công được.
  assert.equal(result.pick[0].rank, 2);
  assert.equal((await request(actor, 'answer', 0)).err, 'early');
  assert.equal((await request(actor, 'swap', 'Victim')).err, 'early');
  assert.equal((await request(actor, 'attack', 'Actor')).err, 'target');
  assert.equal((await request(actor, 'attack', 'Unknown')).err, 'target');
  actor.close();
  actor = await connect();
  result = await request(actor, 'join', { code, name: 'Actor', token: joined.token });
  assert.equal(result.targetPick.item, 'attack');
  assert.deepEqual(result.targetPick.list.map(v => v.name), ['Victim']);
  const victimScore = (await victimAnswer).score;
  const updated = once(victim, 'me', v => v.score === victimScore - Math.round(victimScore * .1));
  result = await request(actor, 'attack', 'Victim');
  assert.equal(result.event.kind, 'attack');
  assert.equal(result.event.amt, Math.round(victimScore * .1));
  assert.equal(result.score, before); // Điểm trừ không chuyển cho người tấn công.
  q = result.next;
  await updated;
  assert.equal((await request(actor, 'attack', 'Victim')).err, 'early');
  assert.equal((await request(actor, 'chest', 2)).err, 'closed');
  before = await nextChest();
  result = await request(actor, 'chest', 0);
  assert.equal(result.event.kind, 'half');
  assert.equal(result.event.amt, Math.round(before * .5));
  assert.equal(result.score, before - Math.round(before * .5));
  assert.ok(result.next.text);
});
