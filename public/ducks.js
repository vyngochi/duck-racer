// 40 nhân vật vịt có sẵn: assets/ducks/01.png ... 40.png. Dùng chung cho trình duyệt và server (validate).
const DUCK_COUNT = 40;
const cleanSkin = s => Number.isInteger(s) && s >= 1 && s <= DUCK_COUNT ? s : 1 + Math.floor(Math.random() * DUCK_COUNT);

// cls: 'run' (chạy), 'idle' (đứng nhún), 'win' (nhảy mừng) - xem style.css
function duckEl(skin, cls = '') {
  const d = document.createElement('div'), i = document.createElement('img');
  d.className = 'dk ' + cls;
  i.src = `assets/ducks/${String(skin).padStart(2, '0')}.png`; i.alt = ''; i.draggable = false;
  d.append(i);
  return d;
}

// Icon SVG (Phosphor duotone) từ sprite icons.svg - thay cho emoji của hệ điều hành
function icon(name, cls = '') {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use');
  s.setAttribute('class', 'ic ' + cls); s.setAttribute('aria-hidden', 'true');
  u.setAttribute('href', 'icons.svg#i-' + name);
  s.append(u);
  return s;
}

if (typeof module !== 'undefined') module.exports = { DUCK_COUNT, cleanSkin };
