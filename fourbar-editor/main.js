const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
const angEl = document.getElementById('ang');
const angNum = document.getElementById('angNum');
const playEl = document.getElementById('play');
const trailChk = document.getElementById('trailChk');
const rockerOut = document.getElementById('rockerOut');
const grashofOut = document.getElementById('grashofOut');
const graph = document.getElementById('graph');
const errEl = document.getElementById('err');
const lenEls = {
  a: document.getElementById('lenA'),
  b: document.getElementById('lenB'),
  c: document.getElementById('lenC'),
  d: document.getElementById('lenD'),
};
const ptLink = document.getElementById('ptLink');
const ptPos = document.getElementById('ptPos');
const gndAngEl = document.getElementById('gndAng');
const axEl = document.getElementById('axPos');
const ayEl = document.getElementById('ayPos');
const presetEl = document.getElementById('preset');

// 단위 mm, φ는 도(°). 링크: AB=주동절, BC=커플러, CD=종동절, AD=고정절, φ=고정절 방향
// D = A + d·(cosφ, sinφ). A·D는 캔버스에서 드래그로 이동 가능
const G = { a: 40, b: 80, c: 40, d: 80, phi: 0 };
const A = { x: 0, y: 0 };
const D = { x: G.d, y: 0 };
// 표시 범위(mm). 기구가 커지면 10mm 단위로 자동 확장
let VIEW = { x0: -50, x1: 120, y0: -50, y1: 100 };

let deg = 60;                       // 현재 주동절 각(°) 0~360. 가능 여부와 무관하게 항상 자유
let playing = false;
let drag = null;
let xf = { s: 1, ox: 0, oy: 0 };
let psiMin = 0, psiMax = 0;
let pPath = [];  // 부착점 P 궤적

// 크랭크 각 t(rad) -> B(크랭크 끝), C(로커 끝). y는 위가 양수.
// 두 원 교점 중 B→D 왼쪽 가지 고정 (Grashof 무관, 연속)
function solve(t) {
  const B = { x: A.x + G.a * Math.cos(t), y: A.y + G.a * Math.sin(t) };
  const dx = D.x - B.x, dy = D.y - B.y;
  const L = Math.hypot(dx, dy);
  if (L === 0 || L > G.b + G.c + 1e-9 || L < Math.abs(G.b - G.c) - 1e-9) return { B, C: null };
  const a1 = (G.b * G.b - G.c * G.c + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(0, G.b * G.b - a1 * a1));
  const px = B.x + a1 * dx / L, py = B.y + a1 * dy / L;
  return { B, C: { x: px - dy / L * h, y: py + dx / L * h } };
}

const rockerDeg = C => mod360(Math.atan2(C.y - D.y, C.x - D.x) * 180 / Math.PI);

// 부착점 P: 선택 링크 연장선 위 위치 비율(%)
function attachPoint(B, C) {
  const t = (+ptPos.value || 0) / 100;
  const k = ptLink.value;
  const P0 = k === 'crank' ? A : k === 'coupler' ? B : D;
  const P1 = k === 'crank' ? B : C;
  return { x: P0.x + (P1.x - P0.x) * t, y: P0.y + (P1.y - P0.y) * t };
}

// P점 궤적: 크랭크 1° 간격으로 계산 (360회 해석). 드래그 중에도 호출
function updatePPath() {
  pPath = [];
  for (let i = 0; i < 360; i += 1) {
    const { B, C } = solve(i * Math.PI / 180);
    if (C) pPath.push(attachPoint(B, C));
  }
}

const mod360 = v => ((v % 360) + 360) % 360;
const polarDeg = p => Math.atan2(p.y, p.x) * 180 / Math.PI;

// D를 A, d, φ로부터 배치
function placeD() {
  const r = G.phi * Math.PI / 180;
  D.x = A.x + G.d * Math.cos(r);
  D.y = A.y + G.d * Math.sin(r);
}
// A·D 위치에서 d, φ 역산
function syncFromAD() {
  G.d = Math.hypot(D.x - A.x, D.y - A.y);
  G.phi = mod360(polarDeg({ x: D.x - A.x, y: D.y - A.y }));
}

function lengthError() {
  const v = [G.a, G.b, G.c, G.d];
  if (v.some(x => !Number.isFinite(x) || x < 5)) return '링크 길이는 5mm 이상이어야 함';
  return '';
}

function showErr(msg) { errEl.textContent = msg; errEl.hidden = false; }
function hideErr() { errEl.hidden = true; }

// 프리셋: 링크 길이(a,b,c,d mm), φ(°), A 위치, P(링크, 위치%), θ(°)
const PRESETS = {
  // 직사각형 1:2 (40×80). θ=90°, ψ=90°에서 정확히 직사각형
  p1: { a: 40, b: 80, c: 40, d: 80, phi: 0, ax: 0, ay: 0, link: 'coupler', pos: 100, deg: 90 },
  // 이미지: AB 20, BC 50, CD 50, AD 40, 커플러 P 200%, θ=60°
  p2: { a: 20, b: 50, c: 50, d: 40, phi: 0, ax: 0, ay: 0, link: 'coupler', pos: 200, deg: 60 },
};
function applyPreset(key) {
  const p = PRESETS[key];
  if (!p) return;
  Object.assign(G, { a: p.a, b: p.b, c: p.c, d: p.d, phi: p.phi });
  A.x = p.ax; A.y = p.ay;
  placeD();
  ptLink.value = p.link;
  ptPos.value = p.pos;
  deg = p.deg;
  presetEl.value = key;
  hideErr();
  buildAll();
}

function grashofHtml() {
  const L = [G.a, G.b, G.c, G.d].map(x => +x.toFixed(1)).sort((x, y) => x - y);
  const s = L[0], p = L[1], q = L[2], l = L[3];
  const ok = s + l <= p + q;
  const verdict = !ok ? '비Grashof → 주동절 왕복' : Math.abs(s - G.a) < 0.05 ? '최단 링크 = 주동절 → 완전 회전' : 'Grashof → 주동절 왕복';
  return `${s} + ${l} ≤ ${p} + ${q}<br>${+(s + l).toFixed(1)} ≤ ${+(p + q).toFixed(1)} ${ok ? '✓' : '✗'}<br>${verdict}`;
}

// ψ-θ 그래프. x: 크랭크각 0~720°, y: 로커각(자동 범위)
const GL = 44, GR = 628, GT = 14, GB = 164;
let gLo = 60, gHi = 150;
const gx = d => GL + d / 720 * (GR - GL);
const gy = p => GT + (gHi - p) / (gHi - gLo) * (GB - GT);
const gcd = (a, b) => b ? gcd(b, a % b) : a;
const piFrac = deg => {
  if (deg === 0) return '0';
  const g = gcd(deg, 180), n = deg / g, d = 180 / g;
  return (n === 1 ? '' : n) + 'π' + (d === 1 ? '' : '/' + d);
};
const piLabel = d => {
  if (d === 0) return '0';
  const n = d / 90;
  return n % 2 === 0 ? (n === 2 ? '' : n / 2) + 'π' : (n === 1 ? '' : n) + 'π/2';
};

function buildGraph() {
  let curve = '', pen = false;
  for (let d = 0; d <= 720; d += 2) {
    const C = solve(d * Math.PI / 180).C;
    if (!C) { pen = false; continue; }
    curve += (pen ? 'L' : 'M') + gx(d).toFixed(1) + ' ' + gy(rockerDeg(C)).toFixed(1);
    pen = true;
  }
  let lines = '', text = '';
  for (let p = Math.ceil(gLo / 10) * 10; p <= gHi; p += 10) {
    const major = p % 30 === 0;
    lines += `<line x1="${GL}" x2="${GR}" y1="${gy(p)}" y2="${gy(p)}" stroke="${major ? '#dbe3ee' : '#f1f5f9'}" stroke-width="${major ? 1.5 : 1}"/>`;
    if (major) text += `<text x="${GL - 6}" y="${gy(p) + 4}" text-anchor="end" font-size="11" fill="#6b7280">${piFrac(p)}</text>`;
  }
  for (let d = 90; d < 720; d += 90) {
    const major = d % 180 === 0;
    lines += `<line x1="${gx(d)}" x2="${gx(d)}" y1="${GT}" y2="${GB}" stroke="${major ? '#dbe3ee' : '#f3f6fa'}" stroke-width="${major ? 1.5 : 1}"/>`;
  }
  for (let d = 0; d <= 720; d += 90) {
    text += `<text x="${gx(d)}" y="${GB + 17}" text-anchor="${d === 0 ? 'start' : d === 720 ? 'end' : 'middle'}" font-size="11" fill="#6b7280">${piLabel(d)}</text>`;
  }
  graph.innerHTML =
    `<rect x="${GL}" y="${GT}" width="${GR - GL}" height="${GB - GT}" fill="#fff" stroke="#cdd7e3"/>` +
    lines + text +
    `<path d="${curve}" fill="none" stroke="#111827" stroke-width="2"/>` +
    `<line id="gLine" y1="${GT}" y2="${GB}" stroke="#dc2626" stroke-width="1.5" stroke-dasharray="4 3"/>` +
    `<circle id="gDot" r="4" fill="#dc2626"/>`;
}

// 파라미터 변경 시 전체 재계산: 범위, P 궤적, 그래프, 뷰
function buildAll() {
  syncFromAD();
  syncFields();
  psiMin = Infinity; psiMax = -Infinity;
  let minX = -50, maxX = 120, minY = -50, maxY = 100;
  const grow = p => {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  };
  grow(A); grow(D);
  for (let i = 0; i < 360; i += 0.05) {
    const { B, C } = solve(i * Math.PI / 180);
    if (!C) continue;
    const psi = rockerDeg(C);
    psiMin = Math.min(psiMin, psi); psiMax = Math.max(psiMax, psi);
    grow(B); grow(C); grow(attachPoint(B, C));
  }
  if (!Number.isFinite(psiMin)) { psiMin = 0; psiMax = 90; }
  VIEW = {
    x0: Math.floor(minX / 10) * 10, x1: Math.ceil(maxX / 10) * 10,
    y0: Math.floor(minY / 10) * 10, y1: Math.ceil(maxY / 10) * 10,
  };
  cv.style.aspectRatio = `${VIEW.x1 - VIEW.x0} / ${VIEW.y1 - VIEW.y0}`;

  updatePPath();

  gLo = Math.floor((psiMin - 10) / 10) * 10;
  gHi = Math.ceil((psiMax + 10) / 10) * 10;
  grashofOut.innerHTML = grashofHtml();
  buildGraph();
  fit();
  update();
  draw();
}

function fit() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const r = cv.getBoundingClientRect();
  cv.width = Math.round(r.width * dpr);
  cv.height = Math.round(r.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function draw() {
  const w = cv.clientWidth, h = cv.clientHeight;
  const s = Math.min(w / (VIEW.x1 - VIEW.x0), h / (VIEW.y1 - VIEW.y0));
  const ox = (w - (VIEW.x1 - VIEW.x0) * s) / 2;
  const oy = (h - (VIEW.y1 - VIEW.y0) * s) / 2;
  xf = { s, ox, oy };
  const X = p => [ox + (p.x - VIEW.x0) * s, oy + (VIEW.y1 - p.y) * s];
  const gx0 = g => ox + (g - VIEW.x0) * s;
  const gy0 = g => oy + (VIEW.y1 - g) * s;

  const text = (str, x, y) => {
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fff';
    ctx.strokeText(str, x, y);
    ctx.fillText(str, x, y);
  };

  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);

  // 모눈: 10mm 칸, 5칸마다 중간 굵기, x·y축 굵게
  const seg = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#e6ebf2';
  for (let g = VIEW.x0; g <= VIEW.x1; g += 10) if (g % 50 && g !== 0) seg(gx0(g), 0, gx0(g), h);
  for (let g = VIEW.y0; g <= VIEW.y1; g += 10) if (g % 50 && g !== 0) seg(0, gy0(g), w, gy0(g));
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#cdd7e3';
  for (let g = VIEW.x0; g <= VIEW.x1; g += 10) if (g % 50 === 0 && g !== 0) seg(gx0(g), 0, gx0(g), h);
  for (let g = VIEW.y0; g <= VIEW.y1; g += 10) if (g % 50 === 0 && g !== 0) seg(0, gy0(g), w, gy0(g));
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#64748b';
  seg(0, gy0(0), w, gy0(0));
  seg(gx0(0), 0, gx0(0), h);

  // 축 눈금 숫자(cm): 5단위만. x는 축 아래, y는 축 왼쪽
  ctx.fillStyle = '#64748b';
  ctx.font = `500 ${Math.max(10, Math.min(12, 10 * s * 0.5))}px ui-monospace, Consolas, monospace`;
  ctx.textBaseline = 'top';
  for (let g = VIEW.x0; g <= VIEW.x1; g += 50) {
    if (g === 0) continue;
    ctx.textAlign = g === VIEW.x0 ? 'left' : 'center';
    text(String(g / 10), gx0(g), gy0(0) + 16);
  }
  for (let g = VIEW.y0; g <= VIEW.y1; g += 50) {
    if (g === 0) continue;
    const y = gy0(g);
    ctx.textAlign = 'right';
    ctx.textBaseline = y < 14 ? 'top' : y > h - 14 ? 'bottom' : 'middle';
    text(String(g / 10), gx0(0) - 6, y);
  }

  const { B, C } = solve(deg * Math.PI / 180);

  // P점 궤적: 등시간 간격 점
  if (trailChk.checked) {
    const dot = (p, color, r) => {
      const [tx, ty] = X(p);
      ctx.beginPath();
      ctx.arc(tx, ty, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    };
    for (const p of pPath) dot(p, '#9ca3af', 1.5);
  }

  // 각도 호: 주동절 θ (A), 종동절 ψ (D)
  const arc = (P, r, a, color) => {
    const [px, py] = X(P);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, r * s, 0, -a, true);
    ctx.stroke();
  };
  const theta = deg * Math.PI / 180;
  arc(A, 16, theta, '#2563eb');
  if (C) arc(D, 20, Math.atan2(C.y - D.y, C.x - D.x), '#dc2626');

  const [ax, ay] = X(A), [dx, dy] = X(D), [bx, by] = X(B);
  const lw = Math.max(6, Math.min(10, w * 0.012));
  const jr = lw * 0.8;

  // 고정절 빗금: A→D 선을 따라 45° 짧은 선
  ctx.strokeStyle = '#9ca3af';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const gLen = Math.hypot(dx - ax, dy - ay) || 1;
  const ux = (dx - ax) / gLen, uy = (dy - ay) / gLen;
  const nx = -uy, ny = ux;
  for (let i = 0; i <= gLen; i += 10) {
    const px = ax + ux * i, py = ay + uy * i;
    ctx.moveTo(px, py);
    ctx.lineTo(px + ux * 6 + nx * 10, py + uy * 6 + ny * 10);
  }
  ctx.stroke();

  // 링크: 주동절 파랑, 커플러 검정, 종동절 빨강
  const link = (p, q, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
    ctx.stroke();
  };
  link([ax, ay], [bx, by], '#2563eb');
  let cpx = 0, cpy = 0, P = null;
  if (C) {
    [cpx, cpy] = X(C);
    link([bx, by], [cpx, cpy], '#111827');
    link([cpx, cpy], [dx, dy], '#dc2626');
    P = attachPoint(B, C);
    // P가 링크 밖이면 해당 링크 색으로 P까지 연장
    const pt = (+ptPos.value || 0) / 100;
    if (pt > 1 || pt < 0) {
      const k = ptLink.value;
      const col = k === 'crank' ? '#2563eb' : k === 'coupler' ? '#111827' : '#dc2626';
      const [ex, ey] = X(P);
      if (pt > 1) link(k === 'crank' ? [ax, ay] : k === 'coupler' ? [bx, by] : [dx, dy], [ex, ey], col);
      else link([ex, ey], k === 'crank' ? [bx, by] : [cpx, cpy], col);
    }
  }

  // 관절
  const joint = (p, fixed) => {
    ctx.beginPath();
    ctx.arc(p[0], p[1], jr, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    if (fixed) {
      ctx.beginPath();
      ctx.arc(p[0], p[1], jr * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = '#111827';
      ctx.fill();
    }
  };
  joint([ax, ay], true);
  joint([dx, dy], true);
  joint([bx, by], false);
  if (C) joint([cpx, cpy], false);
  let ppx = 0, ppy = 0;
  if (P) {
    [ppx, ppy] = X(P);
    joint([ppx, ppy], false);
  }

  // 점 라벨
  ctx.fillStyle = '#374151';
  ctx.font = `600 ${Math.max(12, Math.round(w * 0.022))}px ui-monospace, Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  text('A', ax, ay + jr + 18);
  text('D', dx, dy + jr + 18);
  text('B', bx, by - jr - 14);
  if (C) text('C', cpx, cpy - jr - 14);
  if (P) text('P', ppx, ppy + jr + 14);

  // 각도 값 라벨
  const tag = (Pt, r, a, color, str) => {
    const [tx, ty] = X({ x: Pt.x + r * Math.cos(a), y: Pt.y + r * Math.sin(a) });
    ctx.fillStyle = color;
    ctx.font = `600 ${Math.max(11, Math.round(w * 0.02))}px ui-monospace, Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    text(str, tx, ty);
  };
  tag(A, 25, theta / 2, '#2563eb', `θ ${deg.toFixed(1)}°`);
  if (C) {
    // 호는 atan2 원값(−π..π) 기준으로 그리므로 라벨 위치도 원값/2. 표시값만 0~360 정규화
    const psiRad = Math.atan2(C.y - D.y, C.x - D.x);
    tag(D, 31, psiRad / 2, '#dc2626', `ψ ${mod360(psiRad * 180 / Math.PI).toFixed(1)}°`);
  }

  if (!C) {
    ctx.fillStyle = '#6b7280';
    text('조립 불가', w / 2, h - 24);
  }
}

function update() {
  const { C } = solve(deg * Math.PI / 180);
  angEl.value = deg;
  if (document.activeElement !== angNum) angNum.value = +deg.toFixed(1);
  if (C) {
    const rocker = rockerDeg(C);
    rockerOut.textContent = rocker.toFixed(1) + '°';
    const gLine = document.getElementById('gLine'), gDot = document.getElementById('gDot');
    gLine.setAttribute('x1', gx(deg));
    gLine.setAttribute('x2', gx(deg));
    gDot.setAttribute('cx', gx(deg));
    gDot.setAttribute('cy', gy(rocker));
  } else {
    rockerOut.textContent = '–';
  }
}

function toScreen(p) {
  return [xf.ox + (p.x - VIEW.x0) * xf.s, xf.oy + (VIEW.y1 - p.y) * xf.s];
}

// 가장 가까운 관절 선택 (A·D·B·C·P)
function pickJoint(e) {
  const { B, C } = solve(deg * Math.PI / 180);
  const P = C && attachPoint(B, C);
  let best = null, bd = 24;
  for (const [k, p] of [['A', A], ['D', D], ['B', B], ['C', C], ['P', P]]) {
    if (!p) continue;
    const r = cv.getBoundingClientRect();
    const [sx, sy] = toScreen(p);
    const d = Math.hypot(e.clientX - r.left - sx, e.clientY - r.top - sy);
    if (d <= 24 && (best === null || d < bd)) { bd = d; best = k; }
  }
  return best;
}

let snap = null;
const syncFields = () => {
  for (const k of ['a', 'b', 'c', 'd']) lenEls[k].value = +G[k].toFixed(1);
  gndAngEl.value = +G.phi.toFixed(1);
  axEl.value = +A.x.toFixed(1);
  ayEl.value = +A.y.toFixed(1);
};

cv.addEventListener('pointerdown', e => {
  drag = pickJoint(e);
  if (!drag) return;
  snap = { A: { ...A }, D: { ...D }, G: { ...G }, deg };
  playing = false;
  playEl.textContent = '▶ 재생';
  try { cv.setPointerCapture(e.pointerId); } catch {}
  cv.style.cursor = 'grabbing';
});

cv.addEventListener('pointermove', e => {
  const r = cv.getBoundingClientRect();
  const m = {
    x: VIEW.x0 + (e.clientX - r.left - xf.ox) / xf.s,
    y: VIEW.y1 - (e.clientY - r.top - xf.oy) / xf.s,
  };
  if (drag === 'A') {
    A.x = m.x; A.y = m.y;
  } else if (drag === 'D') {
    D.x = m.x; D.y = m.y;
  } else if (drag === 'B') {
    G.a = Math.max(5, Math.hypot(m.x - A.x, m.y - A.y));
    deg = mod360(Math.atan2(m.y - A.y, m.x - A.x) * 180 / Math.PI);
  } else if (drag === 'C') {
    // C는 포인터에 고정. B는 그대로 두고 커플러·종동절 길이만 갱신
    const { B } = solve(deg * Math.PI / 180);
    G.c = Math.max(5, Math.hypot(m.x - D.x, m.y - D.y));
    G.b = Math.max(5, Math.hypot(m.x - B.x, m.y - B.y));
  } else if (drag === 'P') {
    // P는 선택 링크 연장선 위 자유 이동: 포인터를 직선에 정사영해 위치(%) 갱신. 0~100% 제한 없음
    const { B, C } = solve(deg * Math.PI / 180);
    const k = ptLink.value;
    const P0 = k === 'crank' ? A : k === 'coupler' ? B : D;
    const P1 = k === 'crank' ? B : C;
    const vx = P1.x - P0.x, vy = P1.y - P0.y;
    const t = ((m.x - P0.x) * vx + (m.y - P0.y) * vy) / (vx * vx + vy * vy || 1);
    ptPos.value = Math.round(t * 100);
  } else {
    cv.style.cursor = pickJoint(e) ? 'grab' : 'default';
    return;
  }
  syncFromAD();
  syncFields();
  updatePPath();
  update();
  draw();
});

// 드래그 종료 시 검증. 조건 불만족이면 드래그 시작 상태로 되돌림
const endDrag = () => {
  if (!drag) return;
  const err = lengthError();
  if (err) {
    A.x = snap.A.x; A.y = snap.A.y;
    D.x = snap.D.x; D.y = snap.D.y;
    Object.assign(G, snap.G);
    deg = snap.deg;
    showErr(err);
  } else {
    hideErr();
  }
  drag = null;
  snap = null;
  cv.style.cursor = 'default';
  syncFields();
  buildAll();
};
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);

let last = 0, acc = 0;
function tick(ts) {
  if (!playing) return;
  const dt = Math.min(0.05, (ts - last) / 1000 || 0);
  last = ts;
  acc += dt * 60;                 // 60°/s, 도 단위 누적 후 1도씩
  const n = Math.floor(acc);
  if (n > 0) {
    acc -= n;
    deg = (deg + n) % 360;
    update();
    draw();
  }
  requestAnimationFrame(tick);
}

function setDeg(v) {
  if (!Number.isFinite(v)) return;
  deg = Math.max(0, Math.min(360, v));
  update();
  draw();
}
angEl.addEventListener('input', () => setDeg(+angEl.value));
angNum.addEventListener('input', () => { if (angNum.value !== '') setDeg(+angNum.value); });
angNum.addEventListener('change', () => { angNum.value = +deg.toFixed(1); });

playEl.addEventListener('click', () => {
  playing = !playing;
  playEl.textContent = playing ? '❚❚ 정지' : '▶ 재생';
  if (playing) {
    deg = Math.floor(deg);        // 재생 시작 시 소수점 버리고 정수로
    acc = 0;
    update();
    draw();
    last = performance.now();
    requestAnimationFrame(tick);
  }
});

trailChk.addEventListener('change', draw);
presetEl.addEventListener('change', () => applyPreset(presetEl.value));

for (const k of ['a', 'b', 'c', 'd']) {
  lenEls[k].addEventListener('change', () => {
    const prev = G[k];
    const v = +lenEls[k].value;
    G[k] = v;
    const err = lengthError();
    if (err) {
      G[k] = prev;
      lenEls[k].value = prev;
      showErr(err);
      return;
    }
    hideErr();
    if (k === 'd') placeD();
    buildAll();
  });
}

gndAngEl.addEventListener('change', () => {
  const v = +gndAngEl.value;
  if (!Number.isFinite(v)) { syncFields(); return; }
  G.phi = mod360(v);
  placeD();
  hideErr();
  buildAll();
});

for (const [el, key] of [[axEl, 'x'], [ayEl, 'y']]) {
  el.addEventListener('change', () => {
    const v = +el.value;
    if (!Number.isFinite(v)) { syncFields(); return; }
    A[key] = v;
    hideErr();
    buildAll();
  });
}

for (const el of [ptLink, ptPos]) {
  el.addEventListener('change', () => {
    if (!Number.isFinite(+ptPos.value)) {
      ptPos.value = 50;
    }
    buildAll();
  });
}

// 자체 점검: 기본 파라미터가 전 각도에서 조립되고 링크 길이가 보존되는지
(function selfCheck() {
  for (let i = 0; i < 360; i += 15) {
    const { B, C } = solve(i * Math.PI / 180);
    if (!C) throw new Error('crank-rocker should always assemble at ' + i);
    if (Math.abs(Math.hypot(B.x - C.x, B.y - C.y) - G.b) > 1e-6) throw new Error('coupler length broken');
    if (Math.abs(Math.hypot(C.x - D.x, C.y - D.y) - G.c) > 1e-6) throw new Error('rocker length broken');
  }
})();

applyPreset('p1');
new ResizeObserver(() => { fit(); draw(); }).observe(cv);
