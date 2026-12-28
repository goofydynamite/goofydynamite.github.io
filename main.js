(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const GOLD = [255, 92, 57], CREAM = [243, 239, 232], GREY = [150, 146, 138], DIM = [88, 85, 79];
  const FONT = '"Schibsted Grotesk", system-ui, sans-serif';
  const DPR = Math.min(devicePixelRatio || 1, 2);
  // frame-rate independent smoothing: move a fraction of the way each frame, based on real time
  const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

  // CV button: until the PDF is added, it asks for the CV by email instead.
  fetch("assets/Deepti_Singh_Kushwaha_CV.pdf", { method: "HEAD" }).then((r) => { if (!r.ok) throw 0; }).catch(() => {
    $$(".js-cv").forEach((a) => { a.removeAttribute("download"); a.href = "mailto:deepti.sngh.kushwaha@gmail.com?subject=CV%20request"; });
  });

  /* ---------- smooth scrolling ---------- */
  let lenis = null;
  if (window.Lenis && !reduce) {
    document.documentElement.style.scrollBehavior = "auto";
    lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9, smoothWheel: true });
    (function raf(t) { lenis.raf(t); requestAnimationFrame(raf); })(performance.now());
  }
  const goTo = (target, opts = {}) => {
    if (lenis) lenis.scrollTo(target, { offset: -64, duration: 1.4, easing: (x) => 1 - Math.pow(1 - x, 4), ...opts });
    else if (typeof target === "number") scrollTo({ top: target, behavior: opts.immediate ? "instant" : "smooth" });
    else target.scrollIntoView({ behavior: "smooth" });
  };
  $$('a[href^="#"]').forEach((a) => a.addEventListener("click", (e) => {
    const id = a.getAttribute("href"), el = id === "#top" ? 0 : $(id);
    if (el === null) return;
    e.preventDefault(); goTo(el);
  }));

  /* ---------- digit atlas: each digit is drawn once per colour, then stamped ---------- */
  function makeAtlas(px) {
    const keys = new Map(), list = [];
    const size = Math.ceil(px * 1.25);
    return {
      size,
      colour(r, g, b) { // quantise so a few dozen colours cover the whole photo
        const q = (v) => Math.min(255, Math.round(v / 24) * 24);
        const k = q(r) + "," + q(g) + "," + q(b);
        if (!keys.has(k)) { keys.set(k, list.length); list.push(k); }
        return keys.get(k);
      },
      build() {
        const c = document.createElement("canvas");
        c.width = size * 10; c.height = size * list.length;
        const x = c.getContext("2d");
        x.font = `600 ${px}px ${FONT}`; x.textAlign = "center"; x.textBaseline = "middle";
        list.forEach((k, row) => { x.fillStyle = `rgb(${k})`; for (let d = 0; d < 10; d++) x.fillText(d, d * size + size / 2, row * size + size / 2); });
        this.img = c;
        return this;
      },
      draw(ctx, idx, digit, x, y, w) { ctx.drawImage(this.img, digit * size, idx * size, size, size, x, y, w, w); },
    };
  }

  /* ---------- number portrait sampler (shared by intro and hero) ---------- */
  const photo = new Image();
  photo.src = "assets/photo.jpg";
  const photoReady = new Promise((r) => (photo.complete ? r() : (photo.onload = photo.onerror = r)));
  function sample(n, warm) {
    const off = document.createElement("canvas");
    off.width = off.height = n;
    const ctx = off.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(photo, 0, 0, n, n);
    const px = ctx.getImageData(0, 0, n, n).data, cells = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      let r = px[i], g = px[i + 1], b = px[i + 2];
      const lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
      // fade the busy background behind me so only the portrait stays
      const dx = x / n - 0.5, dy = y / n - 0.42, d = Math.sqrt(dx * dx * 1.6 + dy * dy) / 0.5;
      const keep = Math.max(0, 1 - Math.pow(d, 3));
      r = Math.min(255, 45 + (r * (1 - warm) + GOLD[0] * lum * warm) * 1.5);
      g = Math.min(255, 45 + (g * (1 - warm) + GOLD[1] * lum * warm) * 1.5);
      b = Math.min(255, 45 + (b * (1 - warm) + GOLD[2] * lum * warm) * 1.5);
      const a = Math.min(1, 0.32 + 1.3 * Math.pow(lum, 0.75)) * keep;
      if (a > 0.03) cells.push({ gx: x, gy: y, r, g, b, a, ch: (Math.random() * 10) | 0, sx: Math.random(), sy: Math.random(), seed: Math.random() });
    }
    return cells;
  }

  /* ---------- intro film, with a timeline you can drag back ---------- */
  const intro = $(".intro"), skip = $(".skip"), ic = $(".intro__canvas"), bar = $(".film__bar"), play = $(".film__play");
  const FLY = 1.5, LENGTH = 3.6, HOLD = 0.9;
  let film = null, raf = 0, hold = 0, startAt = 0, tNow = 0;

  function setupFilm() {
    const W = innerWidth, H = innerHeight;
    ic.width = W * DPR; ic.height = H * DPR;
    const ctx = ic.getContext("2d");
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const size = Math.min(W * 0.9, H * 0.8), n = Math.max(44, Math.min(64, Math.round(size / 10)));
    const cell = size / n, cells = sample(n, 0).map((c) => { const v = (c.r * 0.3 + c.g * 0.59 + c.b * 0.11) | 0; return { ...c, r: v, g: v, b: v }; });
    const atlas = makeAtlas(cell * DPR * 1.05), grey = atlas.colour(110, 110, 110);
    const ox = (W - size) / 2, oy = (H - size) / 2 - 24;
    cells.forEach((c) => {
      c.idx = atlas.colour(c.r, c.g, c.b);
      c.tx = ox + c.gx * cell; c.ty = oy + c.gy * cell;
      c.delay = Math.hypot(c.gx / n - 0.5, c.gy / n - 0.42) * 1.25 + c.seed * 0.35;
    });
    atlas.build();
    film = { ctx, W, H, cell, cells, atlas, grey, w: cell * 1.25 };
  }

  function drawFilm(t) {
    const { ctx, W, H, cells, atlas, grey, w } = film;
    ctx.globalAlpha = 1; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    for (const c of cells) {
      let p = Math.min(1, Math.max(0, (t - c.delay) / FLY));
      p = 1 - Math.pow(1 - p, 4);
      const x = c.sx * W + (c.tx - c.sx * W) * p, y = c.sy * H + (c.ty - c.sy * H) * p;
      const ch = p < 1 ? ((c.seed * 97 + t * 12) | 0) % 10 : c.ch; // seeded, so rewinding looks the same
      const a = c.a * (0.3 + 0.7 * p);
      ctx.globalAlpha = a; atlas.draw(ctx, p < 0.35 ? grey : c.idx, ch, x, y, w);
    }
    ctx.globalAlpha = 1;
    const k = t / LENGTH;
    bar.value = Math.round(k * 1000);
    bar.style.setProperty("--p", k * 100 + "%");
  }

  function stopFilm() { cancelAnimationFrame(raf); clearTimeout(hold); }
  function playFrom(t) {
    stopFilm();
    startAt = performance.now() - t * 1000;
    (function frame(now) {
      tNow = Math.min(LENGTH, (now - startAt) / 1000);
      drawFilm(tNow);
      if (tNow < LENGTH) raf = requestAnimationFrame(frame);
      else hold = setTimeout(() => endIntro(), HOLD * 1000);
    })(performance.now());
  }

  function openIntro() {
    if (reduce || !photo.naturalWidth) return endIntro(true);
    document.body.classList.add("intro-on"); lenis && lenis.stop();
    intro.style.transition = ""; intro.classList.remove("done", "leaving"); skip.classList.remove("done");
    setupFilm(); playFrom(0);
  }

  function endIntro(instant) {
    stopFilm();
    if (instant) intro.style.transition = "none";
    intro.classList.add("leaving", "done"); skip.classList.add("done");
    document.body.classList.remove("intro-on"); lenis && lenis.start();
    heroIn();
  }

  bar.addEventListener("input", () => { stopFilm(); tNow = (bar.value / 1000) * LENGTH; drawFilm(tNow); });
  bar.addEventListener("change", () => playFrom(tNow));
  play.addEventListener("click", () => playFrom(0));
  skip.addEventListener("click", () => endIntro());
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !intro.classList.contains("done")) endIntro(); });
  $(".js-replay").addEventListener("click", () => { goTo(0, { immediate: true }); openIntro(); });

  Promise.all([photoReady, document.fonts ? document.fonts.ready : 0]).then(() => {
    if (sessionStorage.getItem("seenIntro")) endIntro(true);
    else { sessionStorage.setItem("seenIntro", "1"); openIntro(); }
  });

  // hero entrance: lines draw, the name rises out of its mask, the photo uncovers from the bottom
  function heroIn() {
    const hero = $(".hero");
    if (reduce) { hero.classList.add("go"); return; }
    const at = (sel, ms, step = 0) => $$(sel).forEach((el, i) => (el.style.transitionDelay = ms + i * step + "ms"));
    at(".hero__kicker span", 0, 70);
    at(".hero__name .ln > span", 120, 110);
    at(".hero__photo picture, .hero__photo img", 250);
    at(".hero__lede", 650);
    at(".facts dt, .facts dd", 700, 45);
    at(".hero__links > *", 950, 60);
    at(".hero__photo figcaption", 1300);
    // the pseudo-element lines read their delay from a custom property
    $(".hero__kicker").style.setProperty("--d", "0ms");
    requestAnimationFrame(() => requestAnimationFrame(() => hero.classList.add("go")));
  }

  // gentle depth on scroll, desktop only
  if (!reduce && matchMedia("(min-width: 981px)").matches) {
    const pic = $(".hero__photo picture"), nm = $(".hero__name");
    let queued = false;
    addEventListener("scroll", () => {
      if (queued) return; queued = true;
      requestAnimationFrame(() => {
        queued = false;
        const y = Math.min(scrollY, innerHeight * 1.2);
        pic.style.translate = `0 ${(y * 0.14).toFixed(1)}px`;
        nm.style.translate = `0 ${(y * -0.05).toFixed(1)}px`;
      });
    }, { passive: true });
  }

  /* ---------- name: letters thin out and lift where you point or touch; a tap sends a ripple ---------- */
  (() => {
    const name = $(".hero__name");
    if (!name || reduce) return;
    $$(".ln > span", name).forEach((s) => {
      s.innerHTML = [...s.textContent].map((ch) => `<span class="ch">${ch}</span>`).join("");
    });
    const chars = $$(".ch", name).map((el) => ({ el, w: 800, y: 0, cx: 0, cy: 0 }));
    const measure = () => chars.forEach((c) => { const r = c.el.getBoundingClientRect(); c.cx = r.left + r.width / 2 + scrollX; c.cy = r.top + r.height / 2 + scrollY; });
    let px = null, py = null, ripple = null, running = false, measured = false;
    const fontPx = () => parseFloat(getComputedStyle(name).fontSize);

    function loop(now) {
      const R = fontPx() * 1.1;
      let moving = false;
      chars.forEach((c) => {
        let f = 0;
        if (px !== null) { const d = Math.hypot(c.cx - px, c.cy - py); f = Math.max(0, 1 - d / R); f = f * f * (3 - 2 * f); }
        if (ripple) { // a ring that travels outward from the tap
          const rad = (now - ripple.t) * 1.4, d = Math.hypot(c.cx - ripple.x, c.cy - ripple.y);
          const band = Math.max(0, 1 - Math.abs(d - rad) / (R * 0.7));
          f = Math.max(f, band * band * Math.max(0, 1 - (now - ripple.t) / 1400));
        }
        const tw = 800 - 470 * f, ty = -0.07 * f;
        c.w += (tw - c.w) * 0.16; c.y += (ty - c.y) * 0.16;
        if (Math.abs(tw - c.w) > 0.5 || Math.abs(ty - c.y) > 0.0005) moving = true;
        c.el.style.fontVariationSettings = `"wght" ${c.w.toFixed(1)}`;
        c.el.style.transform = `translateY(${c.y.toFixed(4)}em)`;
      });
      if (ripple && now - ripple.t > 1500) ripple = null;
      if (moving || px !== null || ripple) requestAnimationFrame(loop); else running = false;
    }
    const kick = () => { if (!measured) { measure(); measured = true; } if (!running) { running = true; requestAnimationFrame(loop); } };
    addEventListener("resize", () => { measured = false; });
    addEventListener("scroll", () => { measured = false; }, { passive: true });

    name.addEventListener("pointermove", (e) => { px = e.pageX; py = e.pageY; kick(); });
    name.addEventListener("pointerdown", (e) => {
      measured = false; px = e.pageX; py = e.pageY; kick();
      ripple = { x: e.pageX, y: e.pageY, t: performance.now() };
    });
    const release = (e) => { if (e.pointerType !== "mouse") { px = py = null; } };
    name.addEventListener("pointerup", release);
    name.addEventListener("pointercancel", () => { px = py = null; });
    name.addEventListener("pointerleave", () => { px = py = null; });
  })();

  /* ---------- nav ---------- */
  const nav = $(".nav");
  let lastY = scrollY;
  const onScroll = () => {
    const y = scrollY;
    nav.classList.toggle("solid", y > 30);
    if (Math.abs(y - lastY) > 6) { nav.classList.toggle("hide", y > lastY && y > innerHeight * 0.6); lastY = y; }
  };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();
  const links = $$(".nav__links a");
  const spy = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + e.target.id));
  }), { rootMargin: "-45% 0px -50% 0px" });
  $$("main section[id]").forEach((s) => spy.observe(s));

  /* ---------- reveal on scroll ---------- */
  $$(".h2, .exp__company").forEach((el) => { el.innerHTML = `<span class="mask"><span>${el.innerHTML}</span></span>`; el.classList.add("mreveal"); });
  $$(".eyebrow, .card, .exp__role, .exp__body, .edu__row, .skills__cols > div, .more, .contact__grid > *").forEach((el) => el.classList.add("reveal"));
  const rev = new IntersectionObserver((es) => {
    const entering = es.filter((e) => e.isIntersecting).map((e) => e.target);
    entering.forEach((el, i) => { // things arriving together come in one after another
      el.style.transitionDelay = i * 110 + "ms";
      setTimeout(() => { el.style.transitionDelay = ""; }, i * 110 + 1500);
      el.classList.add("in");
      $$(".pic", el).forEach((p) => setTimeout(() => startPic(p), i * 110 + 250));
      rev.unobserve(el);
    });
  }, { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });
  $$(".reveal, .mreveal").forEach((el) => rev.observe(el));

  // project cards: a soft gold light follows the pointer (updated once per frame)
  $$(".card").forEach((c) => {
    let pend = null;
    c.addEventListener("pointermove", (e) => {
      if (pend) return;
      pend = requestAnimationFrame(() => {
        const r = c.getBoundingClientRect();
        c.style.setProperty("--mx", e.clientX - r.left + "px"); c.style.setProperty("--my", e.clientY - r.top + "px");
        pend = null;
      });
    });
  });

  /* ---------- project pictograms ---------- */
  const grid = $(".pic--grid");
  for (let i = 0; i < 100; i++) { const d = document.createElement("i"); d.style.transitionDelay = i * 14 + "ms"; grid.appendChild(d); }
  function startPic(p) {
    p.classList.add("in");
    $$(".pic--grid i", p.parentElement).forEach((d) => d.classList.add("on"));
    $$(".count", p).forEach((el) => {
      const to = +el.dataset.to, dec = +el.dataset.dec || 0, t0 = performance.now(), dur = reduce ? 1 : 1900;
      (function tick(now) {
        const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 4);
        el.textContent = (to * e).toFixed(dec);
        if (k < 1) requestAnimationFrame(tick);
      })(t0);
    });
  }

  /* ---------- projects: tilt, and pictograms you can play with ---------- */
  (() => {
    const cards = $$(".card");

    // tilt toward the pointer (mouse only)
    if (!reduce) cards.forEach((c) => {
      let pend = null;
      c.addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse" || pend) return;
        pend = requestAnimationFrame(() => {
          pend = null;
          const r = c.getBoundingClientRect(), nx = (e.clientX - r.left) / r.width - 0.5, ny = (e.clientY - r.top) / r.height - 0.5;
          c.classList.add("tilting");
          c.style.setProperty("--rx", (-ny * 5).toFixed(2) + "deg"); c.style.setProperty("--ry", (nx * 6).toFixed(2) + "deg");
        });
      });
      c.addEventListener("pointerleave", () => { c.classList.remove("tilting"); c.style.setProperty("--rx", "0deg"); c.style.setProperty("--ry", "0deg"); });
    });

    // replay a pictogram's fill
    const replay = (p) => { if (!p.classList.contains("in")) return; p.classList.remove("in"); void p.offsetWidth; p.classList.add("in"); };
    const countTo = (el, from, to, dec, dur = 900) => {
      const t0 = performance.now();
      (function tick(now) { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = (from + (to - from) * e).toFixed(dec); if (k < 1) requestAnimationFrame(tick); })(t0);
    };

    // fraud grid: dots swell around the pointer
    const gridP = $(".pic--grid"), gridDots = $$("i", gridP);
    gridP.addEventListener("pointermove", (e) => {
      gridDots.forEach((d) => {
        const r = d.getBoundingClientRect(), dist = Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY);
        const f = Math.max(0, 1 - dist / 60);
        d.style.transitionDelay = "0ms";
        d.style.transform = f > 0 ? `scale(${(1.1 + f * 0.9).toFixed(2)})` : "";
      });
    });
    gridP.addEventListener("pointerleave", () => gridDots.forEach((d) => (d.style.transform = "")));

    // delivery gauge: show what the two fixes do
    const gaugeP = $(".pic--gauge"), gNum = $(".count", gaugeP), gWhat = $(".gauge__what", gaugeP);
    const gaugeOn = (on) => {
      if (gaugeP.classList.contains("after") === on || !gaugeP.classList.contains("in")) return;
      gaugeP.classList.toggle("after", on);
      countTo(gNum, on ? 42.7 : 60.3, on ? 60.3 : 42.7, 1, 800);
      gWhat.textContent = on ? "after two fixes" : "on time";
    };
    gaugeP.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") gaugeOn(true); });
    gaugeP.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") gaugeOn(false); });
    gaugeP.addEventListener("click", () => gaugeOn(!gaugeP.classList.contains("after")));

    // warehouse steps: name the step under the pointer
    const stack = $(".stack"), say = $(".stack__say"), sayText = say.textContent;
    $$("span", stack).forEach((s) => {
      const label = s.title || "Packing", text = { Picking: "Picking", Packing: "Packing: 63% of the time", Dispatch: "Dispatch", Delivery: "Delivery" }[label];
      const on = () => { stack.classList.add("hovering"); $$("span", stack).forEach((x) => x.classList.toggle("lit", x === s)); say.textContent = text; say.classList.add("lit"); };
      s.addEventListener("pointerenter", on); s.addEventListener("click", on);
    });
    stack.addEventListener("pointerleave", () => { stack.classList.remove("hovering"); $$("span", stack).forEach((x) => x.classList.remove("lit")); say.textContent = sayText; say.classList.remove("lit"); });

    // bitcoin line: a dot rides the line under the pointer, with the year
    const lineP = $(".pic--line"), path = $(".line", lineP), dot = $(".dot", lineP), scrub = $(".scrub", lineP), yearEl = $(".line__year", lineP), svg = $("svg", lineP);
    const L = path.getTotalLength();
    const atX = (x) => { let lo = 0, hi = L; for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (path.getPointAtLength(m).x < x) lo = m; else hi = m; } return path.getPointAtLength(lo); };
    const moveTo = (clientX) => {
      const r = svg.getBoundingClientRect(), x = Math.max(4, Math.min(296, ((clientX - r.left) / r.width) * 300)), p = atX(x);
      dot.setAttribute("cx", p.x); dot.setAttribute("cy", p.y); scrub.setAttribute("x1", p.x); scrub.setAttribute("x2", p.x);
      yearEl.textContent = Math.round(2012 + ((x - 4) / 292) * 14);
      yearEl.style.left = (p.x / 300) * r.width + "px";
      lineP.classList.add("scrubbing");
    };
    lineP.addEventListener("pointermove", (e) => { if (lineP.classList.contains("in")) moveTo(e.clientX); });
    lineP.addEventListener("pointerdown", (e) => { if (lineP.classList.contains("in")) moveTo(e.clientX); });
    lineP.addEventListener("pointerleave", () => { lineP.classList.remove("scrubbing"); dot.setAttribute("cx", 296); dot.setAttribute("cy", 8); });

    // stars and before/after bars refill when you come back to them
    [".pic--stars", ".pic--bars"].forEach((sel) => {
      const p = $(sel); let last = 0;
      const go = () => { if (performance.now() - last > 1200) { last = performance.now(); replay(p); } };
      p.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") go(); });
      p.addEventListener("click", go);
    });
    // on touch, a tap shows the comparison
    $(".pic--stars").addEventListener("click", (e) => { if (e.pointerType !== "mouse") e.currentTarget.classList.toggle("tapped"); });
  })();

  /* ---------- experience: dots that rearrange for each thing I did ---------- */
  const vc = $(".viz"), vctx = vc.getContext("2d"), labelsEl = $(".viz__labels");
  const N = 160, rnd = (a, b) => a + Math.random() * (b - a);
  const dots = Array.from({ length: N }, () => { const x = Math.random(), y = Math.random(); return { x, y, r: 3, c: GREY.slice(), a: 0, delay: 0, fx: x, fy: y, fr: 3, fc: GREY.slice() }; });
  const halo = document.createElement("canvas"); halo.width = halo.height = 64;
  (() => { const h = halo.getContext("2d"), g = h.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,92,57,.45)"); g.addColorStop(1, "rgba(255,92,57,0)"); h.fillStyle = g; h.fillRect(0, 0, 64, 64); })();
  function sunflower(cx, cy, count, spread) {
    return Array.from({ length: count }, (_, i) => {
      const rr = Math.sqrt(i / count) * spread, th = i * 2.39996;
      return [cx + rr * Math.cos(th) * 0.55, cy + rr * Math.sin(th)];
    });
  }
  const STATES = [
    () => {
      const t = [];
      for (let i = 0; i < 50; i++) t.push({ x: rnd(0.02, 0.3), y: rnd(0.08, 0.92), r: rnd(2.5, 5.5), c: GREY, drift: 5, tip: "Raw case, not checked yet" });
      for (let i = 0; i < 10; i++) t.push({ x: 0.4, y: 0.08 + i * 0.093, r: 2, c: DIM, tip: "Quality check" });
      for (let i = 0; i < 100; i++) {
        const col = i % 20, row = (i / 20) | 0, flagged = i === 27 || i === 73;
        t.push({ x: 0.5 + col * 0.025, y: 0.22 + row * 0.14, r: flagged ? 5 : 3.2, c: flagged ? GOLD : CREAM, pulse: flagged, tip: flagged ? "Problem caught and flagged" : "Checked answer", group: flagged ? "flag" : "ok" });
      }
      return { t, line: true, labels: [["Messy data in"], ["Quality checks"], ["Problems caught", 1], ["Clear answers"]] };
    },
    () => {
      const t = [];
      sunflower(0.24, 0.5, 88, 0.38).forEach(([x, y]) => t.push({ x, y, r: 3.6, c: GOLD, tip: "Recurring issue one", group: "i1" }));
      sunflower(0.62, 0.5, 58, 0.3).forEach(([x, y]) => t.push({ x, y, r: 3.6, c: GOLD, tip: "Recurring issue two", group: "i2" }));
      for (let i = 0; i < 14; i++) t.push({ x: rnd(0.84, 0.98), y: rnd(0.15, 0.85), r: 2.6, c: DIM, drift: 3, tip: "Everything else", group: "other" });
      return { t, labels: [["2,710 discarded tasks"], ["Issue one", 1], ["Issue two", 1], ["Other: 8.1%"]] };
    },
    () => {
      const t = [];
      for (let i = 0; i < 120; i++) t.push({ x: 0.02 + (i % 40) * 0.0245, y: 0.18 + ((i / 40) | 0) * 0.08, r: 3.2, c: GREY, tip: "Before: built by hand", group: "before" });
      for (let i = 0; i < 39; i++) t.push({ x: 0.02 + (i % 13) * 0.0245, y: 0.66 + ((i / 13) | 0) * 0.08, r: 3.2, c: GOLD, tip: "After: self-serve tool", group: "after" });
      t.push({ x: 0.5, y: 0.5, r: 0, c: DIM });
      return { t, labels: [["Before: hours each week"], ["After: minutes", 1]] };
    },
    () => {
      const t = [];
      for (let i = 0; i < 80; i++) { const x = rnd(0.03, 0.43); t.push({ x, y: 0.88 - (x - 0.03) * 1.8 + rnd(-0.3, 0.3), r: 3, c: GREY, drift: 4, tip: "Before the SOPs: all over the place", group: "before" }); }
      for (let i = 0; i < 80; i++) { const x = rnd(0.55, 0.97); t.push({ x, y: 0.88 - (x - 0.55) * 1.8 + rnd(-0.045, 0.045), r: 3, c: i % 9 ? CREAM : GOLD, tip: "After the SOPs: 85% fewer mismatches", group: "after" }); }
      return { t, labels: [["Before the SOPs"], ["After: 85% fewer mismatches", 1]] };
    },
  ];
  let target, stateAt = 0, manual = false;
  function setState(i) {
    target = STATES[i]();
    target.t.forEach((t) => { t.y = Math.min(0.96, Math.max(0.04, t.y)); });
    // dots leave in a quick wave from left to right instead of all at once
    dots.forEach((d, j) => { d.fx = d.x; d.fy = d.y; d.fr = d.r; d.fc = d.c.slice(); d.delay = target.t[j].x * 0.4 + Math.random() * 0.15; });
    stateAt = performance.now();
    labelsEl.classList.remove("show"); void labelsEl.offsetWidth;
    labelsEl.innerHTML = target.labels.map(([s, hot]) => `<span class="${hot ? "hot" : ""}">${s}</span>`).join("");
    labelsEl.classList.add("show");
    $$(".exp__list button").forEach((b) => b.setAttribute("aria-selected", String(+b.dataset.state === i)));
    restartTimer();
  }
  const expList = $(".exp__list");
  function restartTimer() { // the line above the open item fills up until the next switch
    expList.classList.remove("timed"); void expList.offsetWidth;
    if (!manual && !reduce) expList.classList.add("timed");
  }
  let vw = 0, vh = 0;
  function sizeViz() {
    vw = vc.clientWidth; vh = vc.clientHeight; vc.width = vw * DPR; vc.height = vh * DPR;
    vctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  sizeViz(); addEventListener("resize", sizeViz);
  setState(0);
  let vizVisible = false, vLast = performance.now(), lineA = 0;
  // pointer: dots lean away from it, the group under it lights up, a label follows it
  const tipEl = $(".viz__tip"), vizBox = $(".exp__viz");
  let px = -1e4, py = -1e4, hoverGroup = null, hoverTip = "", focus = 0;
  vc.addEventListener("pointermove", (e) => { const r = vc.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; vizBox.classList.add("touched"); });
  vc.addEventListener("pointerleave", () => { px = py = -1e4; });
  dots.forEach((d) => { d.ox = 0; d.oy = 0; d.glow = 0; });
  (function draw(now) {
    requestAnimationFrame(draw);
    const dt = Math.min(0.05, (now - vLast) / 1000); vLast = now;
    if (!vizVisible) return;
    vctx.clearRect(0, 0, vw, vh);
    lineA += ((target.line ? 1 : 0) - lineA) * ease(5, dt);
    if (lineA > 0.01) {
      vctx.strokeStyle = `rgba(255,255,255,${0.25 * lineA})`; vctx.setLineDash([2, 6]); vctx.lineDashOffset = reduce ? 0 : -now / 45;
      vctx.beginPath(); vctx.moveTo(0.4 * vw, 0); vctx.lineTo(0.4 * vw, vh); vctx.stroke(); vctx.setLineDash([]);
    }
    const since = (now - stateAt) / 1000, wob = now / 1100;
    // find the dot under the pointer (in its resting place, so it doesn't run away from the label)
    let best = null, bestD = 18 * 18;
    if (px > -1e3) dots.forEach((d, i) => { const dx = d.x * vw - px, dy = d.y * vh - py, dd = dx * dx + dy * dy; if (dd < bestD && target.t[i].tip) { bestD = dd; best = i; } });
    const bt = best !== null ? target.t[best] : null;
    hoverGroup = bt ? (bt.group || bt.tip) : null;
    focus += ((hoverGroup ? 1 : 0) - focus) * ease(8, dt);
    if (bt && bt.tip !== hoverTip) { hoverTip = bt.tip; tipEl.textContent = bt.tip; }
    if (bt) { const b = dots[best]; tipEl.style.left = 24 + b.x * vw + "px"; tipEl.style.top = 22 + b.y * vh + "px"; }
    tipEl.classList.toggle("on", !!bt);
    dots.forEach((d, i) => {
      const t = target.t[i];
      const p = reduce ? 1 : Math.min(1, Math.max(0, (since - d.delay) / 1.5));
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; // ease in and out
      d.x = d.fx + (t.x - d.fx) * e; d.y = d.fy + (t.y - d.fy) * e; d.r = d.fr + (t.r - d.fr) * e; d.a += (1 - d.a) * ease(3, dt);
      for (let j = 0; j < 3; j++) d.c[j] = d.fc[j] + (t.c[j] - d.fc[j]) * e;
      if (d.r < 0.3) return;
      const amp = reduce ? 0 : 0.7 + (t.drift || 0) * e;
      // lean away from the pointer, softly
      let tx = 0, ty = 0;
      if (px > -1e3 && !reduce) {
        const dx = d.x * vw - px, dy = d.y * vh - py, dist = Math.hypot(dx, dy), R = 80;
        if (dist < R && dist > 0.1) { const f = Math.pow(1 - dist / R, 2) * 16; tx = (dx / dist) * f; ty = (dy / dist) * f; }
      }
      d.ox += (tx - d.ox) * ease(10, dt); d.oy += (ty - d.oy) * ease(10, dt);
      const inGroup = hoverGroup && (t.group || t.tip) === hoverGroup;
      d.glow += ((inGroup ? 1 : 0) - d.glow) * ease(9, dt);
      const x = d.x * vw + Math.sin(wob * 0.6 + i * 1.7) * amp + d.ox, y = d.y * vh + Math.cos(wob * 0.8 + i * 2.3) * amp + d.oy;
      const r = (t.pulse && !reduce ? d.r * (1 + 0.22 * Math.sin(now / 380)) : d.r) * (1 + 0.35 * d.glow);
      const dimBy = 1 - focus * 0.6 * (1 - d.glow);
      const goldness = Math.max(0, 1 - (Math.abs(d.c[0] - GOLD[0]) + Math.abs(d.c[2] - GOLD[2])) / 60);
      if (goldness > 0.05) { vctx.globalAlpha = goldness * d.a * dimBy * (t.pulse ? 0.75 + 0.25 * Math.sin(now / 380) : 1); const s = r * 6.5; vctx.drawImage(halo, x - s / 2, y - s / 2, s, s); }
      vctx.globalAlpha = d.a * dimBy;
      vctx.fillStyle = `rgb(${d.c[0] | 0},${d.c[1] | 0},${d.c[2] | 0})`;
      vctx.beginPath(); vctx.arc(x, y, r, 0, 6.283); vctx.fill();
    });
    vctx.globalAlpha = 1;
  })(performance.now());
  // auto-play steps through the list in the order it's shown, not the order STATES is written in
  const tabs = $$(".exp__list button");
  let current = 0, timer;
  const advance = () => { if (!manual && vizVisible) { current = (current + 1) % tabs.length; setState(+tabs[current].dataset.state); } };
  new IntersectionObserver(([e]) => {
    vizVisible = e.isIntersecting; clearInterval(timer);
    if (vizVisible && !reduce && !manual) { timer = setInterval(advance, 6500); restartTimer(); }
  }, { threshold: 0.25 }).observe(vc);
  tabs.forEach((b, i) => b.addEventListener("click", () => { manual = true; clearInterval(timer); current = i; setState(+b.dataset.state); }));
  tabs.forEach((b, i) => b.addEventListener("keydown", (e) => {
    const k = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!k) return;
    e.preventDefault(); const n = (i + k + tabs.length) % tabs.length; tabs[n].focus(); tabs[n].click();
  }));
  vc.addEventListener("click", () => { manual = true; clearInterval(timer); current = (current + 1) % tabs.length; setState(+tabs[current].dataset.state); });
  vizBox.addEventListener("pointerenter", (e) => { if (e.pointerType !== "mouse" || manual) return; clearInterval(timer); expList.classList.add("paused"); });
  vizBox.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse" || manual) return;
    expList.classList.remove("paused"); clearInterval(timer);
    if (vizVisible && !reduce) { timer = setInterval(advance, 6500); restartTimer(); }
  });

  /* ---------- contact form: no server, it writes the email for you ---------- */
  $(".form").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target, v = (n) => f.elements[n].value.trim();
    let ok = true;
    ["name", "email", "message"].forEach((n) => {
      const bad = !v(n) || (n === "email" && !/^\S+@\S+\.\S+$/.test(v(n)));
      f.elements[n].closest(".field").classList.toggle("bad", bad);
      if (bad) ok = false;
    });
    if (!ok) return;
    const subject = `${v("reason")}: ${v("name")}${v("company") ? " (" + v("company") + ")" : ""}`;
    const body = `${v("message")}\n\n${v("name")}${v("company") ? ", " + v("company") : ""}\n${v("email")}`;
    location.href = `mailto:deepti.sngh.kushwaha@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  });
})();
