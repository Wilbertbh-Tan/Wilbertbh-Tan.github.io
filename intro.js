// Intro: a 3D point-cloud brain assembles, a few neurons fire, then it dissolves into the page.
// Plays once per session; skipped for prefers-reduced-motion; click or any key skips it.
// The inline script in <head> adds html.intro-active before first paint when the intro will play.
(() => {
  const root = document.documentElement;
  if (!root.classList.contains("intro-active")) return;

  const ASSEMBLE_MS = 1500;
  const HOLD_MS = 1300;
  const EXIT_MS = 700;
  const N_POINTS = window.innerWidth < 700 ? 3000 : 5200;
  const FIRE_COLORS = ["#2F6FD6", "#C2337A"];

  const overlay = document.createElement("div");
  overlay.className = "intro";
  overlay.setAttribute("aria-hidden", "true");
  const canvas = document.createElement("canvas");
  overlay.appendChild(canvas);
  document.body.prepend(overlay);
  const ctx = canvas.getContext("2d");

  let width = 0;
  let height = 0;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener("resize", resize);

  // ---- Brain geometry (unit-ish coordinates; +z is the front, +y is up) ----
  const rand = (a, b) => a + Math.random() * (b - a);
  function unitVector() {
    const u = rand(-1, 1);
    const t = rand(0, Math.PI * 2);
    const s = Math.sqrt(1 - u * u);
    return [s * Math.cos(t), u, s * Math.sin(t)];
  }
  // Gyri: a smooth bumpy field that displaces the surface along its normal.
  const folds = (x, y, z) =>
    0.65 * Math.sin(17 * z + 3 * Math.sin(6 * y + 2 * x)) + 0.45 * Math.sin(15 * y + 3 * Math.sin(5 * z - 3 * x));

  function cerebrumPoint() {
    let [x, y, z] = unitVector();
    let px = x * 0.6;
    let py = y * 0.58;
    let pz = z * 1.02;
    if (py < -0.2) py = -0.2 + (py + 0.2) * 0.45; // flatter underside
    if (pz > 0.15 && py < -0.08) py -= 0.08 * (pz - 0.15); // temporal pole dips forward
    // Longitudinal fissure: a groove along the top midline between the hemispheres.
    const groove = Math.exp(-((px / 0.07) ** 2)) * Math.max(0, py + 0.1);
    py -= 0.22 * groove;
    px += Math.sign(px || 1) * 0.04 * groove;
    // Lateral (Sylvian) fissure: a shallow notch low on each side.
    const sylvian = Math.exp(-(((py + 0.02 - 0.35 * pz) / 0.05) ** 2)) * Math.max(0, Math.abs(px) - 0.4);
    const f = folds(px, py, pz) - 1.5 * sylvian;
    const k = 1 + 0.05 * f;
    return { p: [px * k, py * k, pz * k], shade: f };
  }
  function cerebellumPoint() {
    const [x, y, z] = unitVector();
    const py = -0.42 + y * 0.2;
    const k = 1 + 0.03 * Math.sin(70 * py); // folia: thin horizontal ridges
    return { p: [x * 0.5 * k, py, -0.62 + z * 0.3 * k], shade: Math.sin(70 * py) };
  }
  function brainstemPoint() {
    const t = Math.random();
    const a = rand(0, Math.PI * 2);
    const r = 0.11 - 0.03 * t;
    return { p: [Math.cos(a) * r, -0.35 - t * 0.6, -0.35 - t * 0.05 + Math.sin(a) * r], shade: 0 };
  }

  const points = [];
  for (let i = 0; i < N_POINTS; i++) {
    const roll = Math.random();
    const target = roll < 0.88 ? cerebrumPoint() : roll < 0.97 ? cerebellumPoint() : brainstemPoint();
    const [dx, dy, dz] = unitVector();
    const far = rand(2.2, 4.5);
    points.push({
      target: target.p,
      start: [dx * far, dy * far, dz * far],
      delay: rand(0, 0.35),
      shade: target.shade,
      fire: 0,
      color: FIRE_COLORS[0],
    });
  }

  // Nearest neighbours, computed only for neurons that fire.
  function nearest(i, k) {
    const [x, y, z] = points[i].target;
    const best = [];
    for (let j = 0; j < points.length; j++) {
      if (j === i) continue;
      const [a, b, c] = points[j].target;
      const d = (a - x) ** 2 + (b - y) ** 2 + (c - z) ** 2;
      if (d > 0.06) continue;
      best.push([d, j]);
    }
    best.sort((m, n) => m[0] - n[0]);
    return best.slice(0, k).map((e) => e[1]);
  }
  const firing = []; // {i, born, links}

  // ---- Animation ----
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const start = performance.now();
  let exitAt = start + ASSEMBLE_MS + HOLD_MS;
  let done = false;
  let lastFire = 0;

  function skip() {
    const now = performance.now();
    if (now < exitAt) exitAt = now;
  }
  window.addEventListener("pointerdown", skip, { once: true });
  window.addEventListener("keydown", skip, { once: true });
  window.addEventListener("wheel", skip, { once: true, passive: true });
  window.addEventListener("touchstart", skip, { once: true, passive: true });

  function project(p, rotY, rotX, scale) {
    const cy = Math.cos(rotY), sy = Math.sin(rotY);
    const cx = Math.cos(rotX), sx = Math.sin(rotX);
    let x = p[0] * cy + p[2] * sy;
    let z = -p[0] * sy + p[2] * cy;
    let y = p[1] * cx - z * sx;
    z = p[1] * sx + z * cx;
    const cam = 3.2;
    const f = 2.6 / (cam - z * scale);
    const size = Math.min(width, height) * 0.5;
    return [width / 2 + x * scale * f * size, height / 2 - y * scale * f * size, z];
  }

  function frame(now) {
    if (done) return;
    const t = now - start;
    const exitT = Math.max(0, Math.min(1, (now - exitAt) / EXIT_MS));
    const rotY = -2.1 + t * 0.00035; // mostly a side view, turning slowly
    const rotX = 0.16;
    const scale = 1 + 0.35 * easeInOut(exitT);

    ctx.clearRect(0, 0, width, height);

    // Fire a few neurons once the brain has mostly formed.
    if (t > ASSEMBLE_MS * 0.7 && exitT === 0 && now - lastFire > 70) {
      lastFire = now;
      const i = Math.floor(Math.random() * points.length);
      points[i].color = FIRE_COLORS[Math.random() < 0.5 ? 0 : 1];
      firing.push({ i, born: now, links: nearest(i, 4) });
    }

    const assemble = (pt) => {
      const local = Math.max(0, Math.min(1, (t / ASSEMBLE_MS - pt.delay) / (1 - pt.delay)));
      const e = easeOut(local);
      return [
        pt.start[0] + (pt.target[0] - pt.start[0]) * e,
        pt.start[1] + (pt.target[1] - pt.start[1]) * e,
        pt.start[2] + (pt.target[2] - pt.start[2]) * e,
      ];
    };

    // Points: darker and larger when nearer; fold crests slightly darker.
    for (const pt of points) {
      const [sx, sy, z] = project(assemble(pt), rotY, rotX, scale);
      const depth = (z + 1) / 2; // ~0 back, ~1 front
      const ridge = 0.3 + 0.7 * (0.5 + 0.5 * Math.tanh(2.5 * pt.shade));
      const alpha = (0.08 + 0.85 * depth ** 1.4) * ridge * (1 - exitT);
      if (alpha <= 0.01) continue;
      const r = 0.8 + 1.2 * depth;
      ctx.fillStyle = `rgba(15, 15, 15, ${alpha.toFixed(3)})`;
      ctx.fillRect(sx - r / 2, sy - r / 2, r, r);
    }

    // Firing neurons: a glow and brief links to their neighbours.
    for (let k = firing.length - 1; k >= 0; k--) {
      const f = firing[k];
      const age = (now - f.born) / 650;
      if (age >= 1) {
        firing.splice(k, 1);
        continue;
      }
      const pulse = Math.sin(Math.PI * age) * (1 - exitT);
      const pt = points[f.i];
      const [sx, sy] = project(pt.target, rotY, rotX, scale);
      ctx.strokeStyle = pt.color;
      ctx.globalAlpha = 0.55 * pulse;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const j of f.links) {
        const [tx, ty] = project(points[j].target, rotY, rotX, scale);
        ctx.moveTo(sx, sy);
        ctx.lineTo(tx, ty);
      }
      ctx.stroke();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.2 + 2.5 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    overlay.style.opacity = String(1 - easeInOut(exitT));

    if (exitT >= 1) {
      finish();
      return;
    }
    requestAnimationFrame(frame);
  }

  function finish() {
    done = true;
    window.removeEventListener("resize", resize);
    overlay.remove();
    root.classList.remove("intro-active");
    try {
      sessionStorage.setItem("introSeen", "1");
    } catch (e) {}
    document.dispatchEvent(new Event("intro:done"));
  }

  requestAnimationFrame(frame);
})();
