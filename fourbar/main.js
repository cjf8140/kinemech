const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
const angEl = document.getElementById('ang');
const angNum = document.getElementById('angNum');
const playEl = document.getElementById('play');
const trailChk = document.getElementById('trailChk');
const rockerOut = document.getElementById('rockerOut');
const grashofOut = document.getElementById('grashofOut');
const graph = document.getElementById('graph');

// 단위 mm. a=주동절, b=커플러, c=종동절, d=고정절
const G = { a: 30, b: 90, c: 70, d: 80 };
const A = { x: 0, y: 0 };
const D = { x: G.d, y: 0 };
const VIEW = { x0: -50, x1: 120, y0: -50, y1: 100 };

let deg = 60;
let playing = false;
let drag = null;
let xf = { s: 1, ox: 0, oy: 0 };
let psiMin = 0, psiMax = 0;
let tMin = 0, tMax = 0;
let trailF = []; // 반시계 방향
let trailR = []; // 시계 방향

// 크랭크 각 t(rad) -> B(크랭크 끝), C(로커 끝). y는 위가 양수. 원 두 교점 중 위쪽 선택
function solve(t) {
  const B = { x: G.a * Math.cos(t), y: G.a * Math.sin(t) };
  const dx = D.x - B.x, dy = D.y - B.y;
  const L = Math.hypot(dx, dy);
  if (L > G.b + G.c || L < Math.abs(G.b - G.c)) return { B, C: null };
  const a1 = (G.b * G.b - G.c * G.c + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(0, G.b * G.b - a1 * a1));
  const px = B.x + a1 * dx / L, py = B.y + a1 * dy / L;
  const c1 = { x: px - dy / L * h, y: py + dx / L * h };
  const c2 = { x: px + dy / L * h, y: py - dx / L * h };
  return { B, C: c1.y >= c2.y ? c1 : c2 };
}

const rockerDeg = C => Math.atan2(C.y - D.y, C.x - D.x) * 180 / Math.PI;

function grashofHtml() {
  const L = [G.a, G.b, G.c, G.d].sort((x, y) => x - y);
  const s = L[0], p = L[1], q = L[2], l = L[3];
  const ok = s + l <= p + q;
  const verdict = !ok ? '비Grashof' : Math.abs(s - G.a) < 1e-9 ? '최단 링크 = 주동절 → 완전 회전' : '완전 회전 불가';
  return `${s} + ${l} ≤ ${p} + ${q}<br>${s + l} ≤ ${p + q} ${ok ? '✓' : '✗'}<br>${verdict}`;
}

// ψ-θ 그래프. x: 크랭크각 0~720°, y: 로커각 60~150°
const GL = 44, GR = 628, GT = 14, GB = 164;
const gx = d => GL + d / 720 * (GR - GL);
const gy = p => GT + (150 - p) / 90 * (GB - GT);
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
  let curve = '';
  for (let d = 0; d <= 720; d += 2) {
    const C = solve(d * Math.PI / 180).C;
    curve += (d ? 'L' : 'M') + gx(d).toFixed(1) + ' ' + gy(rockerDeg(C)).toFixed(1);
  }
  let lines = '', text = '';
  for (let p = 60; p <= 150; p += 10) {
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

  // C점 자취: 등시간 간격 점. 주황 = 반시계, 보라 = 시계
  if (trailChk.checked) {
    const dot = (p, color, r) => {
      const [tx, ty] = X(p);
      ctx.beginPath();
      ctx.arc(tx, ty, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    };
    for (const p of trailF) dot(p, '#f59e0b', 2);
    for (const p of trailR) dot(p, '#7c3aed', 2);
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

  // 고정절 빗금
  ctx.strokeStyle = '#9ca3af';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const groundLen = G.d * s;
  for (let i = 0; i <= groundLen; i += 10) {
    ctx.moveTo(ax + i, ay + 4);
    ctx.lineTo(ax + i + 6, ay + 12);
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
  let cpx = 0, cpy = 0;
  if (C) {
    [cpx, cpy] = X(C);
    link([bx, by], [cpx, cpy], '#111827');
    link([cpx, cpy], [dx, dy], '#dc2626');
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

  // 점 라벨
  ctx.fillStyle = '#374151';
  ctx.font = `600 ${Math.max(12, Math.round(w * 0.022))}px ui-monospace, Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  text('A', ax, ay + jr + 18);
  text('D', dx, dy + jr + 18);
  text('B', bx, by - jr - 14);
  if (C) text('C', cpx, cpy - jr - 14);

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
    const psi = Math.atan2(C.y - D.y, C.x - D.x);
    tag(D, 31, psi / 2, '#dc2626', `ψ ${(psi * 180 / Math.PI).toFixed(1)}°`);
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

function setFromRocker(psi) {
  const { B } = solve(deg * Math.PI / 180);
  psi = Math.max(psiMin * Math.PI / 180, Math.min(psiMax * Math.PI / 180, psi));
  const Cc = { x: D.x + G.c * Math.cos(psi), y: D.y + G.c * Math.sin(psi) };
  const dx = Cc.x - A.x, dy = Cc.y - A.y, d = Math.hypot(dx, dy);
  if (d > G.a + G.b || d < Math.abs(G.b - G.a)) return;
  const a1 = (G.a * G.a - G.b * G.b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, G.a * G.a - a1 * a1));
  const px = A.x + a1 * dx / d, py = A.y + a1 * dy / d;
  const b1 = { x: px - dy / d * h, y: py + dx / d * h };
  const b2 = { x: px + dy / d * h, y: py - dx / d * h };
  const Bn = Math.hypot(b1.x - B.x, b1.y - B.y) < Math.hypot(b2.x - B.x, b2.y - B.y) ? b1 : b2;
  deg = (Math.atan2(Bn.y, Bn.x) * 180 / Math.PI + 360) % 360;
}

function toScreen(p) {
  return [xf.ox + (p.x - VIEW.x0) * xf.s, xf.oy + (VIEW.y1 - p.y) * xf.s];
}

function nearJoint(e, p) {
  const r = cv.getBoundingClientRect();
  const [sx, sy] = toScreen(p);
  return Math.hypot(e.clientX - r.left - sx, e.clientY - r.top - sy) <= 24;
}

cv.addEventListener('pointerdown', e => {
  const { B, C } = solve(deg * Math.PI / 180);
  drag = C && nearJoint(e, C) ? 'C' : nearJoint(e, B) ? 'B' : null;
  if (!drag) return;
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
  if (drag === 'B') deg = (Math.atan2(m.y - A.y, m.x - A.x) * 180 / Math.PI + 360) % 360;
  else if (drag === 'C') setFromRocker(Math.atan2(m.y - D.y, m.x - D.x));
  else {
    const { B, C } = solve(deg * Math.PI / 180);
    cv.style.cursor = (C && nearJoint(e, C)) || nearJoint(e, B) ? 'grab' : 'default';
    return;
  }
  update();
  draw();
});

const endDrag = () => {
  drag = null;
  cv.style.cursor = 'default';
};
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);

let last = 0;
function tick(ts) {
  if (!playing) return;
  const dt = Math.min(0.05, (ts - last) / 1000 || 0);
  last = ts;
  deg = (deg + dt * 60) % 360;
  update();
  draw();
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
    last = performance.now();
    requestAnimationFrame(tick);
  }
});

trailChk.addEventListener('change', draw);

// 자체 점검: 기본 파라미터가 전 각도에서 조립되고 링크 길이가 보존되는지
(function selfCheck() {
  for (let i = 0; i < 360; i += 15) {
    const { B, C } = solve(i * Math.PI / 180);
    if (!C) throw new Error('crank-rocker should always assemble at ' + i);
    if (Math.abs(Math.hypot(B.x - C.x, B.y - C.y) - G.b) > 1e-6) throw new Error('coupler length broken');
    if (Math.abs(Math.hypot(C.x - D.x, C.y - D.y) - G.c) > 1e-6) throw new Error('rocker length broken');
  }
})();

// 로커 최소·최대각(양 끝단)과 그때의 크랭크 각을 0.05° 샘플링으로 찾음
for (let i = 0; i < 360; i += 0.05) {
  const C = solve(i * Math.PI / 180).C;
  const psi = Math.atan2(C.y - D.y, C.x - D.x);
  if (psi < psiMin) { psiMin = psi; tMin = i; }
  if (psi > psiMax) { psiMax = psi; tMax = i; }
}
// 등시간(0.1초 = 크랭크 6°) 자취. 반시계는 C 궤적 바깥(+4mm), 시계는 안쪽(-4mm)으로 띄워 두 궤적을 분리
const cAt = (t, dr) => {
  const C = solve(t * Math.PI / 180).C;
  const psi = Math.atan2(C.y - D.y, C.x - D.x);
  return { x: D.x + (G.c + dr) * Math.cos(psi), y: D.y + (G.c + dr) * Math.sin(psi) };
};
for (let t = tMin; t < tMax; t += 6) trailF.push(cAt(t, 4));
for (let t = tMax; t < tMin + 360; t += 6) trailR.push(cAt(t, -4));

grashofOut.innerHTML = grashofHtml();
buildGraph();
update();
draw();
new ResizeObserver(() => { fit(); draw(); }).observe(cv);
