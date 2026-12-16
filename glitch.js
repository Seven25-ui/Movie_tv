/* glitch.js (REALISTIC WINTER SNOW v1)
   Mo-gawas automatic 3 segundos human ma-abli ang page, molungtad og 18 segundos, dayon hinay-hinay mawala.
   Realistic nga snow: 3 ka layer (duol/tunga/layo) nga naay parallax, lain-laing gidak-on,
   hinay nga pag-uyog sa hangin (sway), gust sa hangin, blur sa duol nga flakes, gamay nga bugnaw nga asul nga tint,
   ug frost nga vignette sa kilid sa screen. Mo-pause kung nag-play ang video (body.playing).

   Gamita:  <script src="glitch.js" defer></script>  sa ubos sa imong index.html
   Options (ibutang sa dili pa i-load ang glitch.js):
     window.GLITCH_DELAY = 3000;       // unsa kadugay una mo-gawas (ms)
     window.GLITCH_DURATION = 18000;   // unsa kadugay mo-play (ms). Ibutang 0 = padayon dili mawala
     window.GLITCH_ONCE = true;        // mo-play kausa ra matag session (dili matag refresh)
     window.GLITCH_AUTO = false;       // dili auto, ikaw ra mo-tawag: glitch() o glitch(8000)
     window.GLITCH_DENSITY = 1;        // gidaghanon sa snow (0.5 = gamay, 2 = bagyo)
     window.GLITCH_FROST = false;      // tangtang ang frost vignette sa kilid
     window.GLITCH_IGNORE_REDUCED_MOTION = true; // mo-play bisan naka-"reduce motion" ang device
   Test:  idugang ang ?glitch (o ?snow) sa URL
   Manual: glitch() / snow()  ,  stop: glitchStop() */
(function () {
  if (window.__glitch) return;
  window.__glitch = 1;

  var running = false, stopNow = false;
  var qs = new URLSearchParams(location.search);
  var forced = qs.has('glitch') || qs.has('snow') || qs.has('lightning');
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------- sprites: humok nga flake (pre-render para light sa CPU) ---------- */
  function makeSprite(size, soft) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var x = c.getContext('2d'), r = size / 2;
    var g = x.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(soft ? .25 : .55, 'rgba(255,255,255,' + (soft ? .75 : .95) + ')');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, size, size);
    return c;
  }

  /* ---------- main ---------- */
  function play(ms) {
    if (running || !document.body) return;
    running = true; stopNow = false;
    if (ms == null || isNaN(ms)) ms = window.GLITCH_DURATION != null ? window.GLITCH_DURATION : 18000;
    var forever = ms <= 0;

    var body = document.body;
    var cv = document.createElement('canvas');
    cv.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:2147483000';
    body.appendChild(cv);
    var ctx = cv.getContext('2d'), W = 0, H = 0;

    var sharp = makeSprite(32, false);   // layo: tin-aw
    var soft = makeSprite(64, true);     // duol: blur/humok

    var flakes = [], target = 0, density = window.GLITCH_DENSITY || 1;

    function size() {
      W = cv.width = window.innerWidth;
      H = cv.height = window.innerHeight;
      var base = clamp(W * H / 9000, 70, 230);
      target = Math.round(base * density);
    }
    size();
    window.addEventListener('resize', size);

    function newFlake(top) {
      // z: 0 = layo, 1 = duol
      var z = Math.pow(Math.random(), 1.6);              // mas daghan ang layo kay sa duol
      return {
        x: rnd(-.1 * W, 1.1 * W),
        y: top ? rnd(-30, -4) : rnd(0, H),
        z: z,
        r: .9 + z * 4.2,                                 // radius
        vy: .35 + z * 1.9 + rnd(0, .4),                  // paubos nga tulin
        ph: rnd(0, Math.PI * 2),                         // sway phase
        sw: rnd(.4, 1.1),                                // sway speed
        sa: .15 + z * .8,                                // sway amount
        a: .35 + z * .55 + rnd(0, .1),                   // alpha
        born: 1
      };
    }
    for (var i = 0; i < target; i++) flakes.push(newFlake(false));

    var t0 = performance.now(), last = t0, raf = 0, wind = 0, gust = 0, nextGust = t0 + rnd(2500, 6000), gustT = 0;
    var oldOverflow = null;

    function frame(now) {
      if (stopNow) { cleanup(); return; }
      var dt = Math.min(50, now - last) / 16.67; last = now;   // normalize sa 60fps
      var el = now - t0;

      // intensity: fade-in 2.5s, fade-out 4s sa katapusan
      var inten = 1;
      if (el < 2500) inten = el / 2500;
      if (!forever) {
        var left = ms - el;
        if (left < 4000) inten = Math.min(inten, Math.max(0, left / 4000));
        if (left <= 0) { cleanup(); return; }
      }

      // pause kung nag-play ang video (para dili mabug-at)
      if (body.classList.contains('playing')) {
        ctx.clearRect(0, 0, W, H);
        raf = requestAnimationFrame(frame);
        return;
      }

      // hangin: hinay nga balhin-balhin + panagsa nga gust
      if (now > nextGust) { gustT = now; gust = rnd(.8, 2.2) * (Math.random() < .5 ? -1 : 1); nextGust = now + rnd(4000, 9000); }
      var gustEnv = Math.exp(-(now - gustT) / 1400) * (1 - Math.exp(-(now - gustT) / 250));
      wind = Math.sin(now / 4200) * .45 + .15 + gust * gustEnv;

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);

      // bugnaw nga tint sa tibuok screen (hinay ra)
      ctx.fillStyle = 'rgba(120,150,210,' + (.05 * inten) + ')';
      ctx.fillRect(0, 0, W, H);

      // frost vignette sa kilid
      if (window.GLITCH_FROST !== false) {
        var rad = Math.max(W, H) * .75;
        var vg = ctx.createRadialGradient(W / 2, H / 2, rad * .45, W / 2, H / 2, rad);
        vg.addColorStop(0, 'rgba(190,215,255,0)');
        vg.addColorStop(1, 'rgba(190,215,255,' + (.16 * inten) + ')');
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, W, H);
      }

      // i-adjust ang gidaghanon base sa intensity
      var want = Math.round(target * inten);
      while (flakes.length < want) flakes.push(newFlake(true));

      for (var i = flakes.length - 1; i >= 0; i--) {
        var f = flakes[i];
        f.ph += .012 * f.sw * dt;
        f.y += f.vy * dt;
        f.x += (Math.sin(f.ph) * f.sa + wind * (.25 + f.z * .9)) * dt;

        // kung gawas na sa screen
        if (f.y > H + 10 || f.x < -40 || f.x > W + 40) {
          if (flakes.length > want) { flakes.splice(i, 1); continue; }
          flakes[i] = newFlake(true);
          if (f.x < -40) flakes[i].x = W + rnd(0, 30);
          else if (f.x > W + 40) flakes[i].x = -rnd(0, 30);
          continue;
        }

        var spr = f.z > .55 ? soft : sharp;
        var d = f.r * (spr === soft ? 3.2 : 2.6);
        // gamay nga pag-flicker sa gilayon nga flakes
        var tw = 1 - .12 * Math.sin(f.ph * 3);
        ctx.globalAlpha = clamp(f.a * tw, 0, 1);
        ctx.drawImage(spr, f.x - d / 2, f.y - d / 2, d, d);
      }

      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    }

    function cleanup() {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
      if (cv.parentNode) cv.parentNode.removeChild(cv);
      running = false; stopNow = false;
    }
    raf = requestAnimationFrame(frame);
  }

  window.glitch = play;
  window.snow = play;
  window.lightning = play;                       // alias para dili mag-error ang daan nga tawag
  window.glitchStop = function () { if (running) stopNow = true; };

  function seen() { try { return sessionStorage.getItem('glitchSeen'); } catch (e) { return null; } }
  function mark() { try { sessionStorage.setItem('glitchSeen', '1'); } catch (e) {} }
  function auto() {
    var delay = window.GLITCH_DELAY != null ? window.GLITCH_DELAY : 3000;
    if (forced) { setTimeout(play, delay); return; }
    if (window.GLITCH_AUTO === false || (reduce && !window.GLITCH_IGNORE_REDUCED_MOTION)) return;
    if (window.GLITCH_ONCE && seen()) return;
    mark(); setTimeout(play, delay);
  }
  if (document.body) auto(); else document.addEventListener('DOMContentLoaded', auto);
})();
