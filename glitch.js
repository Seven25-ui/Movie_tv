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
     window.GLITCH_MUSIC_FILE = 'media/music.mp3'; // MP3 gikan sa repo (default). '' = synth music box ra
     window.GLITCH_SOUND = false;      // tangtang ang tanang music
     window.GLITCH_VOLUME = 0.5;       // kusog sa music (0 hangtod 1)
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

  /* ---------- tunog: Christmas music box (WebAudio, gi-synthesize, walay file) ---------- */
  var ac = null, master = null, bus = null, verb = null, noiseBuf = null;
  var musicWanted = false, musicOn = false, musicTimer = 0, songIdx = 0, noteIdx = 0, nextT = 0;

  function parse(str) {
    var semi = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, out = [];
    str.split(/\s+/).forEach(function (tok) {
      var m = /^([A-GR])(#|b)?(\d)?:([\d.]+)$/.exec(tok);
      if (!m) return;
      if (m[1] === 'R') { out.push([null, +m[4]]); return; }
      var acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
      out.push([12 * (+m[3] + 1) + semi[m[1]] + acc, +m[4]]);
    });
    return out;
  }

  // We Wish You a Merry Christmas (public domain nga kanta)
  var SONGS = [
    { beat: .5, bells: false, seq: parse(
      'D5:1 G5:1 G5:.5 A5:.5 G5:.5 F#5:.5 E5:1 E5:1 E5:1 A5:1 A5:.5 B5:.5 A5:.5 G5:.5 ' +
      'F#5:1 D5:1 D5:1 B5:1 B5:.5 C6:.5 B5:.5 A5:.5 G5:1 E5:1 D5:.5 D5:.5 E5:1 A5:1 F#5:1 G5:2') }
  ];

  function makeIR(secs) { // reverb: gamay nga eko sa bugnaw nga hangin
    var len = Math.floor(ac.sampleRate * secs), b = ac.createBuffer(2, len, ac.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = b.getChannelData(c);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4);
    }
    return b;
  }

  function initAudio() {
    if (ac || window.GLITCH_SOUND === false) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = 0;
    var comp = ac.createDynamicsCompressor();
    master.connect(comp); comp.connect(ac.destination);
    bus = ac.createGain(); bus.connect(master);
    verb = ac.createConvolver(); verb.buffer = makeIR(2.8);
    var send = ac.createGain(); send.gain.value = .5;
    bus.connect(send); send.connect(verb); verb.connect(master);
    var len = ac.sampleRate, nb = ac.createBuffer(1, len, ac.sampleRate), nd = nb.getChannelData(0);
    for (var i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;
    noiseBuf = nb;
  }

  function audioReady() { return window.GLITCH_SOUND !== false && !!ac && ac.state === 'running'; }

  var audioEl = null, fileFailed = false;
  // MP3 gikan sa imong repo. Default: media/music.mp3  (ibutang '' para synth music box ra)
  function fileSrc() {
    if (fileFailed) return null;
    return window.GLITCH_MUSIC_FILE === undefined ? 'media/music.mp3' : (window.GLITCH_MUSIC_FILE || null);
  }

  function unlock() {
    if (window.GLITCH_SOUND === false) return;
    try {
      if (fileSrc()) { if (musicWanted && !musicOn) musicStart(); return; }
      initAudio();
      if (ac && ac.state === 'suspended') ac.resume().then(function () { if (musicWanted) musicStart(); });
      else if (musicWanted) musicStart();
    } catch (e) {}
  }
  ['pointerdown', 'touchstart', 'touchend', 'keydown', 'click'].forEach(function (ev) {
    document.addEventListener(ev, unlock, { passive: true });
  });

  // music box / glockenspiel nga nota
  function bell(m, t, g) {
    var f = 440 * Math.pow(2, (m - 69) / 12);
    var parts = [[1, 1, 1.8], [2, .28, 1.1], [2.76, .12, .5], [5.4, .04, .2]];
    for (var i = 0; i < parts.length; i++) {
      var o = ac.createOscillator(), gn = ac.createGain();
      o.type = 'sine'; o.frequency.value = f * parts[i][0];
      gn.gain.setValueAtTime(.0001, t);
      gn.gain.linearRampToValueAtTime(.32 * parts[i][1] * g, t + .004);
      gn.gain.exponentialRampToValueAtTime(.0001, t + parts[i][2]);
      o.connect(gn); gn.connect(bus);
      o.start(t); o.stop(t + parts[i][2] + .05);
    }
  }

  // sleigh bells: kusog nga jingle sa taas nga frequency
  function jingle(t) {
    var s = ac.createBufferSource(); s.buffer = noiseBuf;
    var hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4800;
    var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 7200; bp.Q.value = 1.2;
    var g = ac.createGain(); g.gain.setValueAtTime(.0001, t);
    for (var k = 0; k < 4; k++) {
      var tk = t + k * .035;
      g.gain.setValueAtTime(.05 * (1 - k * .2), tk);
      g.gain.setTargetAtTime(.0001, tk + .002, .018);
    }
    s.connect(hp); hp.connect(bp); bp.connect(g); g.connect(bus);
    s.start(t, Math.random() * .5); s.stop(t + .25);
  }

  function tick() {
    if (!audioReady()) return;
    if (nextT < ac.currentTime - .5) nextT = ac.currentTime + .1;   // kung na-throttle ang tab
    var lim = ac.currentTime + .5;
    while (nextT < lim) {
      var s = SONGS[songIdx], n = s.seq[noteIdx];
      if (n[0] != null) bell(n[0], nextT, Math.min(1, .55 + n[1] * .15));
      if (s.bells && n[1] >= 1) jingle(nextT);
      nextT += n[1] * s.beat;
      noteIdx++;
      if (noteIdx >= s.seq.length) { noteIdx = 0; songIdx = (songIdx + 1) % SONGS.length; nextT += 2.2; }
    }
  }

  function startFile() {
    var el = new Audio(fileSrc());
    el.loop = true; el.preload = 'auto'; el.volume = 0;
    el.addEventListener('error', function () {          // wala ang file: mo-balik sa synth music box
      if (audioEl !== el) return;
      audioEl = null; musicOn = false; fileFailed = true;
      if (musicWanted) unlock();
    });
    audioEl = el; musicOn = true;
    var p = el.play();
    if (p && p.catch) p.catch(function (err) {
      if (audioEl !== el) return;
      audioEl = null; musicOn = false;                  // wala pa naka-tap: mo-try balik sa sunod nga tap
      if (err && err.name !== 'NotAllowedError') { fileFailed = true; if (musicWanted) unlock(); }
    });
  }

  function musicStart() {
    if (musicOn || window.GLITCH_SOUND === false) return;
    if (fileSrc()) { startFile(); return; }
    if (!audioReady()) return;
    musicOn = true; songIdx = 0; noteIdx = 0; nextT = ac.currentTime + .4;
    musicTimer = setInterval(tick, 100);
  }
  function musicSet(v) {
    var vol = window.GLITCH_VOLUME != null ? window.GLITCH_VOLUME : .5;
    if (audioEl) {
      try { audioEl.muted = v <= .01; audioEl.volume = clamp(v * vol, 0, 1); } catch (e) {}
      return;
    }
    if (!audioReady() || !master) return;
    try { master.gain.setTargetAtTime(Math.max(0, v) * vol, ac.currentTime, .4); } catch (e) {}
  }
  function musicStop() {
    musicWanted = false;
    if (audioEl) {
      var el = audioEl; audioEl = null; musicOn = false;
      try { el.pause(); } catch (e) {}
      return;
    }
    if (!musicOn) return;
    musicOn = false; clearInterval(musicTimer);
    try { master.gain.setTargetAtTime(0, ac.currentTime, .25); } catch (e) {}
  }

  /* ---------- main ---------- */
  function play(ms) {
    if (running || !document.body) return;
    running = true; stopNow = false;
    if (ms == null || isNaN(ms)) ms = window.GLITCH_DURATION != null ? window.GLITCH_DURATION : 18000;
    var forever = ms <= 0;
    musicWanted = true; musicStart();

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

      // volume sumpay sa snow (fade in/out), mu-mute kung nag-play ang video
      musicSet(body.classList.contains('playing') ? 0 : inten);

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
      musicStop();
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
