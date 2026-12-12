// Smoke test: chạy server trước (GAME_MS=60000 node server.js), rồi `GAME_MS=60000 node bots.js [số bot]`.
// Mặc định thử đủ 30 người; dùng ván ~1 phút để thử cả rương, hoán đổi và khiên chặn.
const assert = require('assert');
const { io } = require('socket.io-client');
const QUESTIONS = require('./questions.json');
const URL = 'http://localhost:' + (process.env.PORT || 3000), N = +process.argv[2] || 30;

const leaks = [], leak = why => leaks.push(why);
let chests = 0, swapPicks = 0, swapHits = 0, swapBlocked = 0, attackHits = 0, feeds = 0, ends = 0, hostEnd, lateErr, earlyAcks = 0, wrongMapping = 0, answers = 0;
const rewards = new Set();
const host = io(URL);

host.on('feed', () => feeds++);
host.on('end', r => (hostEnd = r));
host.emit('host:create', { origin: URL }, async ({ code }) => {
  const bots = [];
  for (let i = 0; i < N; i++) bots.push(await spawn(code, 'bot' + i));
  if (N === 30) {
    const extra = io(URL);
    const result = await new Promise(resolve => extra.emit('join', { code, name: 'extra' }, resolve));
    extra.close();
    assert.strictEqual(result.err, 'Phòng đã đủ 30 nhóm', 'người thứ 31 phải bị từ chối');
  }
  host.emit('host:start');
  await new Promise(r => setTimeout(r, 500));
  // vào muộn phải bị từ chối
  const late = io(URL);
  late.emit('join', { code, name: 'late' }, r => { lateErr = r.err; late.close(); });
});

function spawn(code, name) {
  return new Promise(resolve => {
    const s = io(URL);
    const play = q => setTimeout(() => {
      // đáp án hiển thị đã bị xáo: tìm vị trí đúng bằng nội dung chữ
      const src = QUESTIONS.find(x => x.q === q.text), right = q.options.indexOf(src.options[src.answer]);
      const wantCorrect = Math.random() < 0.85, pick = wantCorrect ? right : (right + 1) % q.options.length;
      s.emit('answer', pick, res => {
        if (res.err) { earlyAcks++; return; }
        answers++;
        if (res.ok !== wantCorrect) wrongMapping++;
        if (!res.chest) return play(res.next);
        chests++;
        // đang mở rương thì không được trả lời câu khác
        s.emit('answer', 0, r => { if (!['early', 'closed'].includes(r.err)) leak('trả lời được khi đang mở rương'); });
        s.emit('chest', Math.floor(Math.random() * 3), r => {
          if (r.err) return; // hết giờ
          if (!['steal', 'swap', 'shield', 'lose', 'half', 'double', 'bonus', 'attack'].includes(r.item)) leak('món lạ: ' + r.item);
          rewards.add(r.item);
          if (!r.pick) { if (!r.event) leak('rương không có sự kiện'); return play(r.next); }
          const isSwap = r.item === 'swap';
          if (isSwap) swapPicks++;
          if (!r.pick.length || r.pick.some((p, i) => p.name === name || (isSwap && p.rank !== i + 1))) leak('danh sách đối thủ sai');
          s.emit('answer', 0, a => { if (!['early', 'closed'].includes(a.err)) leak('trả lời được khi đang chọn người'); }); // đang chọn người thì chưa được trả lời
          // chưa test được khiên chặn thì cố tình nhắm người có Khiên; test được rồi thì tránh họ để hoán đổi thành công
          const want = r.pick.filter(p => !!p.shield === (isSwap && !swapBlocked)), from = want.length ? want : r.pick;
          const target = from[Math.floor(Math.random() * from.length)];
          s.emit(r.item, target.name, w => {
            if (w.err) return;
            if (!w.event || ![r.item, 'blocked', 'shield'].includes(w.event.kind)) leak('chọn đối thủ không ra sự kiện hợp lệ');
            else if (w.event.kind === 'blocked') { if (w.event.item !== r.item) leak('khiên chặn sai món'); if (isSwap) swapBlocked++; }
            else if (w.event.victim === target.name) { if (isSwap) swapHits++; else attackHits++; }
            play(w.next);
          });
        });
      });
    }, q.delay + 50);
    s.on('start', ({ q }) => play(q));
    s.on('end', () => { if (++ends === N) finish(); });
    s.emit('join', { code, name }, res => {
      assert.ifError(res.err); // không gửi skin -> server chọn ngẫu nhiên
      resolve(s);
    });
  });
}

function finish() {
  setTimeout(() => {
    assert.strictEqual(hostEnd.top3.length, 3, 'top3 phải có 3 người');
    assert.strictEqual(hostEnd.total, N, 'kết quả phải đủ người chơi');
    assert.ok(hostEnd.top3[0].score >= hostEnd.top3[1].score && hostEnd.top3[1].score >= hostEnd.top3[2].score, 'top3 phải xếp giảm dần');
    assert.ok(lateErr, 'vào muộn phải bị từ chối');
    assert.strictEqual(wrongMapping, 0, 'ánh xạ đáp án xáo bị sai');
    assert.ok(answers > N, 'bot phải trả lời được nhiều câu');
    assert.ok(feeds > 0 && chests > 0, 'phải có ít nhất một rương');
    assert.deepStrictEqual(leaks, [], 'rương xử lý sai');
    assert.ok(swapHits > 0, 'hoán đổi phải trúng đúng người được chọn');
    assert.ok(swapPicks > 0, 'phải có ít nhất một lần chọn người hoán đổi');
    assert.ok(swapBlocked > 0, 'phải có ít nhất một lần hoán đổi trúng Khiên');
    assert.ok(hostEnd.awards.length >= 2 && hostEnd.awards.every(a => a.player && a.value), 'phải có giải thưởng');
    assert.ok(hostEnd.top3.every(p => p.skin >= 1 && p.skin <= 40), 'top3 phải kèm nhân vật');
    console.log(`OK: ${answers} câu trả lời, ${chests} rương, ${swapPicks} lần chọn người hoán đổi (${swapHits} trúng người chọn, ${swapBlocked} trúng Khiên), ${attackHits} tấn công, các loại rương: ${[...rewards].join(', ')}, ${feeds} sự kiện, top3 =`, hostEnd.top3.map(p => `${p.name}:${p.score}`).join(', '));
    process.exit(0);
  }, 300);
}
setTimeout(() => { console.error('TIMEOUT'); process.exit(1); }, (+process.env.GAME_MS || 60000) + 25000);
