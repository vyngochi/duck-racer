const http = require("http"),
  os = require("os"),
  path = require("path"),
  crypto = require("crypto");
const express = require("express"),
  { Server } = require("socket.io"),
  QR = require("qrcode");
const { cleanSkin } = require("./public/ducks.js");

const QUESTIONS = require("./questions.json");
const PORT = +process.env.PORT || 3000;
const GAME_MS = +process.env.GAME_MS || 180000;
const COUNTDOWN_MS = 3000,
  MAX_PLAYERS = 30; // mỗi nhóm 1 người chơi, tối đa 30 nhóm
// rương: sau mỗi rương phải đúng thêm CHEST_GAP câu mới có thể gặp lại, rồi mỗi câu đúng có CHEST_CHANCE khả năng (~2-3 rương / người / ván 3 phút)
const CHEST_CHANCE = 0.25,
  CHEST_GAP = 3;

QUESTIONS.forEach((q, i) => {
  const ok =
    q.q &&
    Array.isArray(q.options) &&
    q.options.length >= 2 &&
    Number.isInteger(q.answer) &&
    q.answer >= 0 &&
    q.answer < q.options.length;
  if (!ok) throw new Error(`questions.json: câu ${i + 1} sai định dạng`);
});

const app = express();
app.use(express.static(path.join(__dirname, "public")));
const server = http.createServer(app);
const io = new Server(server);
const rooms = new Map();

const shuffle = (a) => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const ranked = (room) =>
  [...room.players.values()].sort(
    (a, b) => b.score - a.score || a.scoredAt - b.scoredAt,
  );
const pub = (p) => ({
  n: p.n,
  name: p.name,
  skin: p.skin,
  score: p.score,
  streak: p.streak,
  shield: !!p.shield,
});
const leftMs = (room) =>
  Math.max(0, Math.min(GAME_MS, room.endsAt - Date.now()));
const lanIps = () =>
  Object.entries(os.networkInterfaces())
    // Card mạng ảo có thể xuất hiện trước Wi-Fi; IP của nó không dùng được trên điện thoại.
    .sort(([a], [b]) => {
      const virtual = /vethernet|wsl|hyper-v|virtual|vmware|vbox|docker|vpn|tailscale|zerotier|wireguard|tun|tap/i;
      return Number(virtual.test(a)) - Number(virtual.test(b));
    })
    .flatMap(([, addresses]) => addresses || [])
    .filter(
      (i) =>
        i.family === "IPv4" && !i.internal && !i.address.startsWith("169.254."),
    )
    .map((i) => i.address);
const lanIp = () =>
  lanIps().find((a) => /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(a)) ||
  lanIps()[0];
const feed = (room, f) => io.to("r" + room.code).emit("feed", f);

function nextQ(p, delay) {
  if (!p.deck.length) p.deck = shuffle(QUESTIONS.map((_, i) => i));
  const qi = p.deck.pop(),
    q = QUESTIONS[qi];
  const order = shuffle(q.options.map((_, i) => i)); // order[k] = chỉ số gốc của đáp án hiển thị ở vị trí k
  p.cur = {
    qi,
    correctPos: order.indexOf(q.answer),
    sentAt: Date.now() + delay,
  };
  p.view = { text: q.q, options: order.map((i) => q.options[i]) };
  return { ...p.view, delay };
}

// kind lấy từ rương người chơi chọn: 'steal' | 'swap' | 'shield' | 'lose'; target: người được chọn để hoán đổi (đã kiểm tra đứng trên p)
function runEvent(room, p, kind, target) {
  const list = ranked(room),
    above = list.slice(0, list.indexOf(p)).slice(-3); // tối đa 3 người ngay trên
  if (kind === "lose") {
    // rương xui: mất 10% điểm hiện tại, Khiên không chặn
    const amt = Math.round(p.score * 0.1);
    p.score -= amt;
    return {
      kind,
      amt,
      actor: p.name,
      text: `${p.name} mở trúng rương xui, mất ${amt} điểm!`,
    };
  }
  if (!above.length && kind !== "shield") {
    p.shield = true;
    return {
      kind: "shield",
      actor: p.name,
      text: `${p.name} đang dẫn đầu nên nhận Khiên bảo vệ!`,
    };
  }
  if (kind === "shield") {
    p.shield = true;
    return { kind, actor: p.name, text: `${p.name} nhận Khiên bảo vệ!` };
  }
  const v =
    target ||
    (kind === "steal"
      ? above[above.length - 1]
      : above[crypto.randomInt(above.length)]);
  if (v.shield) {
    v.shield = false;
    return {
      kind: "blocked",
      item: kind, // món bị chặn: steal | swap
      actor: p.name,
      victim: v.name,
      text: `Khiên của ${v.name} đã chặn ${p.name}!`,
    };
  }
  if (kind === "steal") {
    const amt = Math.round(v.score * 0.1);
    v.score -= amt;
    p.score += amt;
    p.stolen += amt;
    return {
      kind,
      amt,
      actor: p.name,
      victim: v.name,
      text: `${p.name} cướp ${amt} điểm của ${v.name}!`,
    };
  }
  [p.score, v.score] = [v.score, p.score];
  p.scoredAt = v.scoredAt = Date.now();
  return {
    kind,
    actor: p.name,
    victim: v.name,
    text: `${p.name} hoán đổi điểm với ${v.name}!`,
  };
}

// hoán đổi: người chơi tự chọn 1 người đang xếp trên mình
const above = (room, p) => {
  const list = ranked(room);
  return list.slice(0, list.indexOf(p));
};
const swapList = (room, p) =>
  above(room, p).map((v, i) => ({
    name: v.name,
    skin: v.skin,
    score: v.score,
    rank: i + 1,
    shield: !!v.shield,
  }));

function tickBoard(room) {
  const list = ranked(room),
    left = leftMs(room);
  io.to("h" + room.code).emit("board", {
    left,
    total: list.length,
    answered: room.answered,
    correct: room.correct,
    list: list.map(pub),
  });
  const top = list.slice(0, 8).map(pub); // bảng xếp hạng trên máy người chơi: điện thoại và laptop đều lấy 8
  list.forEach(
    (p, i) =>
      p.sid &&
      io
        .to(p.sid)
        .emit("me", {
          score: p.score,
          rank: i + 1,
          total: list.length,
          left,
          shield: !!p.shield,
          top,
        }),
  );
}

function awards(list) {
  const top = (score, min = 1) => {
    const p = list
      .filter((x) => score(x) >= min)
      .sort((a, b) => score(b) - score(a))[0];
    return p && { ...pub(p), v: score(p) };
  };
  const acc = (p) =>
    p.correct + p.wrong >= 5
      ? Math.round((100 * p.correct) / (p.correct + p.wrong))
      : 0;
  return [
    {
      icon: "lightning",
      title: "Nhanh như chớp",
      p: top((p) => (p.correct ? -p.fastest : -Infinity), -Infinity),
      fmt: (v) => `${(-v / 1000).toFixed(1)} giây`,
    },
    {
      icon: "target",
      title: "Thần chính xác",
      p: top(acc),
      fmt: (v) => `${v}% đúng`,
    },
    {
      icon: "detective",
      title: "Người may mắn nhất",
      p: top((p) => p.stolen),
      fmt: (v) => `cướp ${v} điểm`,
    },
    {
      icon: "fire",
      title: "Chuỗi dài nhất",
      p: top((p) => p.best, 2),
      fmt: (v) => `${v} câu liên tiếp`,
    },
  ]
    .filter((a) => a.p && a.p.v > -Infinity)
    .map((a) => ({
      icon: a.icon,
      title: a.title,
      player: a.p,
      value: a.fmt(a.p.v),
    }));
}

const endPayload = (room, p) => ({
  ...room.result,
  me: p && {
    score: p.score,
    rank: room.final.indexOf(p) + 1,
    correct: p.correct,
    wrong: p.wrong,
    best: p.best,
    missed: [...p.missed].map((i) => {
      const q = QUESTIONS[i];
      return { q: q.q, right: q.options[q.answer], explain: q.explain, cite: q.cite };
    }),
  },
});

function endGame(room) {
  clearInterval(room.timer);
  room.state = "ended";
  room.final = ranked(room);
  room.result = {
    top3: room.final.slice(0, 3).map(pub),
    total: room.final.length,
    awards: awards(room.final),
    answered: room.answered,
    correct: room.correct,
  };
  io.to("h" + room.code).emit("end", room.result);
  room.final.forEach(
    (p) => p.sid && io.to(p.sid).emit("end", endPayload(room, p)),
  );
}

const sendLobby = (room) =>
  io.to("r" + room.code).emit("lobby", [...room.players.values()].map(pub));

io.on("connection", (socket) => {
  const hostRoom = () => {
    const r = rooms.get(socket.data.code);
    return r && r.hostSid === socket.id ? r : null;
  };

  socket.on("host:create", async (opts, ack) => {
    if (typeof ack !== "function") return; // gói tin lỗi/thiếu callback không được làm sập server
    let { origin, code } = opts || {};
    let room = rooms.get(code);
    if (!room) {
      do code = String(100000 + crypto.randomInt(900000));
      while (rooms.has(code));
      room = {
        code,
        state: "lobby",
        players: new Map(),
        count: 0,
        answered: 0,
        correct: 0,
      };
      rooms.set(code, room);
      setTimeout(() => rooms.delete(code), 3 * 3600e3);
    }
    room.hostSid = socket.id;
    socket.data.code = code;
    socket.join(["h" + code, "r" + code]);
    const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(origin);
    const base =
      process.env.PUBLIC_URL || (local ? `http://${lanIp()}:${PORT}` : origin);
    const url = `${base}/play.html?code=${code}`;
    ack({
      code,
      base,
      url,
      qr: await QR.toDataURL(url, { margin: 1, width: 360 }),
      info: { questions: QUESTIONS.length, minutes: GAME_MS / 60000, maxPlayers: MAX_PLAYERS },
      state: room.state,
      players: [...room.players.values()].map(pub),
      result: room.result,
    });
  });

  socket.on("host:start", () => {
    const room = hostRoom();
    if (!room || room.state !== "lobby" || !room.players.size) return;
    room.state = "playing";
    room.endsAt = Date.now() + COUNTDOWN_MS + GAME_MS;
    for (const p of room.players.values()) {
      const q = nextQ(p, COUNTDOWN_MS);
      p.sid && io.to(p.sid).emit("start", { q });
    }
    io.to("h" + room.code).emit("countdown", { startIn: COUNTDOWN_MS });
    room.timer = setInterval(() => tickBoard(room), 500);
    room.endT = setTimeout(() => endGame(room), COUNTDOWN_MS + GAME_MS);
  });

  // làm mới phòng: giữ mã phòng, xoá hết người chơi và kết quả, về sảnh chờ
  socket.on("host:reset", () => {
    const room = hostRoom();
    if (!room) return;
    clearInterval(room.timer);
    clearTimeout(room.endT);
    Object.assign(room, {
      state: "lobby",
      players: new Map(),
      count: 0,
      answered: 0,
      correct: 0,
      result: null,
      final: null,
    });
    io.to("r" + room.code).emit("reset");
  });

  socket.on("join", (opts, ack) => {
    if (typeof ack !== "function") return; // gói tin lỗi/thiếu callback không được làm sập server
    let { code, name, skin, token } = opts || {};
    const room = rooms.get(String(code));
    if (!room) return ack({ err: "Mã phòng không tồn tại" });
    let p = typeof token === "string" && room.players.get(token);
    if (!p) {
      name = String(name || "")
        .trim()
        .slice(0, 16);
      if (!name) return ack({ err: "Hãy nhập tên nhóm" });
      if (room.state !== "lobby")
        return ack({ err: "Game đã bắt đầu, không thể vào muộn" });
      if (room.players.size >= MAX_PLAYERS) return ack({ err: `Phòng đã đủ ${MAX_PLAYERS} nhóm` });
      if (
        [...room.players.values()].some(
          (x) => x.name.toLowerCase() === name.toLowerCase(),
        )
      )
        return ack({ err: "Tên nhóm đã có người dùng" });
      token = crypto.randomUUID();
      p = {
        token,
        n: ++room.count,
        name,
        skin: cleanSkin(skin),
        score: 0,
        scoredAt: 0,
        deck: [],
        correct: 0,
        wrong: 0,
        streak: 0,
        best: 0,
        fastest: Infinity,
        stolen: 0,
        sinceChest: 0,
        missed: new Set(), // chỉ số câu đã trả lời sai, để xem lại ở màn kết thúc
      };
      room.players.set(token, p);
    } else if (room.state === "lobby" && skin) {
      p.skin = cleanSkin(skin); // còn ở sảnh chờ thì cho đổi nhân vật
    }
    p.sid = socket.id;
    socket.data = { code: room.code, token: p.token };
    socket.join("r" + room.code);
    const res = { token: p.token, skin: p.skin, state: room.state };
    if (room.state === "playing") {
      res.left = leftMs(room);
      if (p.chest)
        res.chest = true; // rớt mạng lúc đang chọn rương -> mở lại rương
      else if (p.swapPick)
        res.swapPick = swapList(room, p); // rớt mạng lúc đang chọn người hoán đổi
      else res.q = { ...p.view, delay: Math.max(0, p.cur.sentAt - Date.now()) };
    }
    if (room.state === "ended") res.result = endPayload(room, p);
    ack(res);
    if (room.state === "lobby") sendLobby(room);
  });

  socket.on("answer", (pick, ack) => {
    if (typeof ack !== "function") return; // gói tin lỗi/thiếu callback không được làm sập server
    const room = rooms.get(socket.data.code),
      p = room?.players.get(socket.data.token);
    const now = Date.now();
    if (!p || room.state !== "playing" || now > room.endsAt)
      return ack({ err: "closed" });
    if (p.chest || p.swapPick || now < p.cur.sentAt || !Number.isInteger(pick))
      return ack({ err: "early" }); // chặn trả lời khi chưa hiện câu / đang mở rương
    const ok = pick === p.cur.correctPos,
      correctPos = p.cur.correctPos,
      t = now - p.cur.sentAt;
    let gained = 0;
    room.answered++;
    if (ok) {
      gained = 100 + Math.round(100 * Math.max(0, 1 - t / 10000));
      p.score += gained;
      p.scoredAt = now;
      p.correct++;
      room.correct++;
      p.streak++;
      p.best = Math.max(p.best, p.streak);
      p.fastest = Math.min(p.fastest, t);
      if (p.streak === 5 || p.streak === 10)
        feed(room, {
          kind: "streak",
          actor: p.name,
          text: `${p.name} đúng ${p.streak} câu liên tiếp!`,
        });
      // trúng rương: món đồ được xáo sẵn ở server, câu kế tiếp chỉ gửi sau khi chọn rương
      // 3 rương = 1 rương xui + 2 món tốt ngẫu nhiên
      if (++p.sinceChest > CHEST_GAP && Math.random() < CHEST_CHANCE) {
        p.sinceChest = 0;
        p.chest = shuffle([
          "lose",
          ...shuffle(["steal", "swap", "shield"]).slice(0, 2),
        ]);
      }
    } else {
      p.wrong++;
      p.streak = 0;
      p.missed.add(p.cur.qi);
    }
    const why = !ok && {
      explain: QUESTIONS[p.cur.qi].explain,
      cite: QUESTIONS[p.cur.qi].cite,
    };
    const chest = !!p.chest,
      next = chest ? null : nextQ(p, ok ? 800 : 4000); // sai: nghỉ 4 giây để đọc giải thích
    ack({
      ok,
      correctPos,
      gained,
      chest,
      score: p.score,
      streak: p.streak,
      next,
      ...why,
    });
  });

  socket.on("chest", (pick, ack) => {
    const room = rooms.get(socket.data.code),
      p = room?.players.get(socket.data.token);
    if (typeof ack !== "function") return;
    if (!p || !p.chest || room.state !== "playing" || Date.now() > room.endsAt)
      return ack({ err: "closed" });
    if (!Number.isInteger(pick) || pick < 0 || pick > 2)
      return ack({ err: "bad" });
    const item = p.chest[pick];
    p.chest = null;
    if (item === "swap" && above(room, p).length) {
      p.swapPick = true;
      return ack({ item, pick: swapList(room, p) });
    } // câu kế tiếp gửi sau khi chọn người
    const event = runEvent(room, p, item);
    feed(room, event);
    ack({ item, event, score: p.score, next: nextQ(p, 1800) }); // 1.8s để xem hào quang món đồ
  });

  socket.on("swap", (name, ack) => {
    if (typeof ack !== "function") return;
    const room = rooms.get(socket.data.code),
      p = room?.players.get(socket.data.token);
    if (
      !p ||
      !p.swapPick ||
      room.state !== "playing" ||
      Date.now() > room.endsAt
    )
      return ack({ err: "closed" });
    p.swapPick = false;
    // người được chọn phải còn đứng trên mình; điểm đã đổi trong lúc chọn thì để runEvent tự chọn
    const target = above(room, p).find((v) => v.name === name);
    const event = runEvent(room, p, "swap", target);
    feed(room, event);
    ack({ event, score: p.score, next: nextQ(p, 1500) });
  });

  socket.on("disconnect", () => {
    const room = rooms.get(socket.data.code),
      p = room?.players.get(socket.data.token);
    if (!p || p.sid !== socket.id) return;
    if (room.state === "lobby") {
      room.players.delete(p.token);
      sendLobby(room);
    } else p.sid = null;
  });
});

server.listen(PORT, () => {
  console.log(`Host:  http://localhost:${PORT}/host.html`);
  console.log(
    `LAN:   http://${lanIp()}:${PORT}/host.html  (đặt PUBLIC_URL nếu dùng tunnel/deploy)`,
  );
  if (process.env.PUBLIC_URL)
    console.log(
      `Tunnel: ${process.env.PUBLIC_URL}/host.html  (mã QR trỏ về địa chỉ này)`,
    );
});
