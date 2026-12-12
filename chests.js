const crypto = require("crypto");

const REWARDS = ["steal", "swap", "shield", "double", "bonus", "attack"];
const PENALTIES = ["lose", "half"];
const ranked = (room) => [...room.players.values()].sort(
  (a, b) => b.score - a.score || a.scoredAt - b.scoredAt,
);
const shuffle = (items) => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};
// Giữ 1 rương xui và 2 loại tốt khác nhau, chọn từ toàn bộ 6 loại tốt.
const chestChoices = () => shuffle([PENALTIES[crypto.randomInt(PENALTIES.length)], ...shuffle(REWARDS).slice(0, 2)]);
const targets = (room, p, kind) => {
  const list = ranked(room);
  return ["swap", "steal"].includes(kind) ? list.slice(0, list.indexOf(p)) : list.filter(v => v !== p);
};
const targetList = (room, p, kind) => {
  const names = new Set(targets(room, p, kind).map(v => v.name));
  return ranked(room)
    .map((v, i) => ({ name: v.name, skin: v.skin, score: v.score, rank: i + 1, shield: !!v.shield }))
    .filter(v => names.has(v.name));
};

function runEvent(room, p, kind, target) {
  if (kind === "double" || kind === "bonus") {
    const amt = kind === "double" ? p.score : Math.round(p.score * 0.1);
    p.score += amt;
    if (amt) p.scoredAt = Date.now();
    return { kind, amt, actor: p.name, text: kind === "double"
      ? `${p.name} nhân đôi điểm, nhận thêm ${amt} điểm!`
      : `${p.name} nhận thêm 10% điểm (+${amt})!` };
  }
  if (PENALTIES.includes(kind)) {
    const percent = kind === "half" ? 50 : 10;
    const amt = Math.round(p.score * percent / 100);
    p.score -= amt;
    return { kind, amt, actor: p.name, text: `${p.name} mở trúng rương xui, mất ${percent}% điểm (-${amt})!` };
  }
  const available = targets(room, p, kind);
  if (kind === "shield" || !available.length) {
    p.shield = true;
    return { kind: "shield", actor: p.name, text: kind === "shield"
      ? `${p.name} nhận Khiên bảo vệ!`
      : `${p.name} không có đối thủ phù hợp nên nhận Khiên bảo vệ!` };
  }
  const v = target || (kind === "steal" ? available[available.length - 1]
    : available[crypto.randomInt(available.length)]);
  if (v.shield) {
    v.shield = false;
    return { kind: "blocked", item: kind, actor: p.name, victim: v.name,
      text: `Khiên của ${v.name} đã chặn ${p.name}!` };
  }
  if (kind === "steal" || kind === "attack") {
    const amt = Math.round(v.score * 0.1);
    v.score -= amt;
    if (kind === "steal") { p.score += amt; p.stolen += amt; }
    return { kind, amt, actor: p.name, victim: v.name, text: kind === "steal"
      ? `${p.name} cướp ${amt} điểm của ${v.name}!`
      : `${p.name} khiến ${v.name} mất 10% điểm (-${amt})!` };
  }
  [p.score, v.score] = [v.score, p.score];
  p.scoredAt = v.scoredAt = Date.now();
  return { kind, actor: p.name, victim: v.name, text: `${p.name} hoán đổi điểm với ${v.name}!` };
}

module.exports = { REWARDS, PENALTIES, ranked, chestChoices, targets, targetList, runEvent };
