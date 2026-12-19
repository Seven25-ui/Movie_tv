/* glitch.js (HACKER GLITCH v1)
   Mo-gawas automatic 3 segundos human ma-abli ang page, molungtad og 18 segundos, dayon hinay-hinay mawala.
   Hacker effect: matrix rain (katakana + 0/1 + ALOYGENE), scanlines, moving scan bar, random glitch bursts
   (RGB color bars, noise blocks, flicker, gamay nga pag-uyog sa page), ug terminal text nga "gi-type"
   (SYSTEM BREACH DETECTED ... ACCESS GRANTED) nga naay red/cyan nga chromatic split.
   Mo-pause kung nag-play ang video (body.playing). Ang sounds/music wala giusab.

   Gamita:  <script src="glitch.js" defer></script>  sa ubos sa imong index.html
   Options (ibutang sa dili pa i-load ang glitch.js):
     window.GLITCH_DELAY = 3000;       // unsa kadugay una mo-gawas (ms)
     window.GLITCH_DURATION = 18000;   // unsa kadugay mo-play (ms). Ibutang 0 = padayon dili mawala
     window.GLITCH_ONCE = true;        // mo-play kausa ra matag session (dili matag refresh)
     window.GLITCH_AUTO = false;       // dili auto, ikaw ra mo-tawag: glitch() o glitch(8000)
     window.GLITCH_DENSITY = 1;        // gidaghanon sa matrix rain (0.5 = gamay, 2 = daghan)
     window.GLITCH_MATRIX = false;     // tangtang ang matrix rain
     window.GLITCH_TEXT = false;       // tangtang ang terminal text (SYSTEM BREACH...)
     window.GLITCH_SHAKE = false;      // tangtang ang pag-uyog sa page
     window.GLITCH_MUSIC_FILE = 'media/music.mp3'; // MP3 gikan sa repo (default). '' = synth music box ra
     window.GLITCH_SOUND = false;      // tangtang ang tanang music
     window.GLITCH_VOLUME = 0.5;       // kusog sa music (0 hangtod 1)
     window.GLITCH_IGNORE_REDUCED_MOTION = true; // mo-play bisan naka-"reduce motion" ang device
   Test:  idugang ang ?glitch (o ?hack) sa URL
   Manual: glitch() / hack()  ,  stop: glitchStop() */
(function () {
  if (window.__glitch) return;
  window.__glitch = 1;

  var running = false, stopNow = false;
  var qs = new URLSearchParams(location.search);
  var forced = qs.has('glitch') || qs.has('hack') || qs.has('snow') || qs.has('lightning');
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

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

  /* ---------- main: HACKER GLITCH ---------- */
  var CHARS = ('ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ' + '010101010101ALOYGENE7SE7EN<>/\\{}[]#$%&*').split('');
  var MSGS = ['SYSTEM BREACH DETECTED', 'ROOT@SE7EN:~# sudo stream', 'FIREWALL BYPASSED', 'DECRYPTING STREAM...',
              'SE7EN CINEMA // ONLINE', 'INJECTING PAYLOAD', '0xDEADBEEF', 'ALOYGENE WAS HERE', 'ACCESSING MAINFRAME'];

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

    // matrix rain canvas (naay trail)
    var rc = document.createElement('canvas'), rx = rc.getContext('2d');
    var fs = 16, cols = 0, ys = [], sp = [], on = [], density = window.GLITCH_DENSITY || 1;
    function actProb() { return clamp(.5 * density, .05, 1); }

    // scanline pattern
    var sc = document.createElement('canvas'); sc.width = 4; sc.height = 4;
    var sx = sc.getContext('2d'); sx.fillStyle = 'rgba(0,0,0,.3)'; sx.fillRect(0, 2, 4, 2);
    var scanPat = ctx.createPattern(sc, 'repeat');

    function size() {
      W = cv.width = rc.width = window.innerWidth;
      H = cv.height = rc.height = window.innerHeight;
      fs = W < 600 ? 13 : 16;
      cols = Math.ceil(W / fs);
      for (var c = 0; c < cols; c++) { ys[c] = rnd(-40, H / fs); sp[c] = rnd(.5, 1.3); on[c] = Math.random() < actProb(); }
    }
    size();
    window.addEventListener('resize', size);

    function rainStep(burstOn) {
      rx.globalCompositeOperation = 'destination-out';
      rx.fillStyle = 'rgba(0,0,0,.14)';
      rx.fillRect(0, 0, W, H);
      rx.globalCompositeOperation = 'source-over';
      rx.font = fs + 'px monospace';
      for (var c = 0; c < cols; c++) {
        if (!on[c]) continue;
        if (ys[c] >= 0) {
          rx.fillStyle = burstOn && Math.random() < .05 ? '#ff2d55' : (Math.random() < .08 ? '#d8ffe4' : '#22ff77');
          rx.fillText(CHARS[(Math.random() * CHARS.length) | 0], c * fs, Math.floor(ys[c]) * fs);
        }
        ys[c] += sp[c];
        if (ys[c] * fs > H && Math.random() > .975) { ys[c] = 0; sp[c] = rnd(.5, 1.3); on[c] = Math.random() < actProb(); }
      }
    }

    // terminal text nga gi-type
    var msgs = [];
    function addMsg(txt, big) {
      var s = big ? clamp(W / 12, 26, 60) : clamp(W / 26, 14, 24);
      ctx.font = 'bold ' + s + 'px monospace';
      var w = ctx.measureText(txt).width;
      msgs.push({
        t: txt, s: s, w: w,
        x: big ? (W - w) / 2 : rnd(8, Math.max(9, W - w - 8)),
        y: big ? H * .42 : rnd(H * .15, H * .75),
        born: performance.now(), life: big ? 2800 : rnd(1000, 1600)
      });
    }
    function drawMsg(m, now) {
      var age = now - m.born;
      if (age > m.life) return false;
      var shown = Math.min(m.t.length, Math.floor(age / 35));
      var txt = m.t.slice(0, shown) + ((age % 400 < 200) ? '\u2588' : '');
      var fade = clamp((m.life - age) / 300, 0, 1);
      var jx = Math.random() < .15 ? rnd(-6, 6) : 0;
      ctx.font = 'bold ' + m.s + 'px monospace'; ctx.textBaseline = 'top';
      ctx.globalAlpha = .6 * fade; ctx.fillStyle = '#000';
      ctx.fillRect(m.x - 8, m.y - 6, m.w + 16, m.s + 12);
      ctx.globalAlpha = fade;
      ctx.fillStyle = 'rgba(255,0,70,.85)'; ctx.fillText(txt, m.x - 3 + jx, m.y);
      ctx.fillStyle = 'rgba(0,255,255,.85)'; ctx.fillText(txt, m.x + 3 + jx, m.y);
      ctx.shadowColor = '#00ff66'; ctx.shadowBlur = 12;
      ctx.fillStyle = '#eafff0'; ctx.fillText(txt, m.x + jx, m.y);
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      return true;
    }

    // glitch burst
    var burst = null, slices = [], lastSlice = 0, lastRain = 0;
    var t0 = performance.now(), raf = 0, nextBurst = t0 + 900, finalShown = false, firstMsg = true;
    var oldPos = body.style.position, oldLeft = body.style.left;

    function drawBurst(b, now) {
      if (now - lastSlice > 45) {
        slices = [];
        var n = 3 + ((Math.random() * 7) | 0);
        for (var k = 0; k < n; k++) slices.push({
          y: rnd(0, H), h: rnd(3, 60), dx: rnd(-40, 40),
          c: Math.random() < .5 ? 'rgba(255,0,80,.22)' : 'rgba(0,255,230,.2)'
        });
        lastSlice = now;
      }
      for (var i = 0; i < slices.length; i++) {
        var s = slices[i];
        ctx.fillStyle = s.c; ctx.fillRect(0, s.y, W, s.h);
        ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(Math.max(0, s.dx), s.y + s.h * .4, W, 2);
      }
      var nb = Math.round(14 * b.power);
      for (var j = 0; j < nb; j++) {
        ctx.fillStyle = Math.random() < .5 ? 'rgba(0,255,120,.35)' : 'rgba(255,255,255,.22)';
        ctx.fillRect(rnd(0, W), rnd(0, H), rnd(6, 70), rnd(1, 6));
      }
      var a = now - b.start;
      if (b.flick) {
        if (a < 60) { ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(0, 0, W, H); }
        else if (a < 120) { ctx.fillStyle = 'rgba(0,255,100,.07)'; ctx.fillRect(0, 0, W, H); }
      }
    }

    function frame(now) {
      if (stopNow) { cleanup(); return; }
      var el = now - t0;
      var inten = clamp(el / 1500, 0, 1);
      var left = forever ? 1e9 : ms - el;
      if (!forever) {
        if (left < 3000) inten = Math.min(inten, Math.max(0, left / 3000));
        if (left <= 0) { cleanup(); return; }
      }

      var playing = body.classList.contains('playing');
      musicSet(playing ? 0 : inten);

      if (playing) {                       // pause kung nag-play ang video
        ctx.clearRect(0, 0, W, H);
        body.style.left = oldLeft;
        raf = requestAnimationFrame(frame);
        return;
      }

      var inBurst = burst && now < burst.until;

      if (window.GLITCH_MATRIX !== false && now - lastRain > 40) { rainStep(inBurst); lastRain = now; }

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);

      if (window.GLITCH_MATRIX !== false) {
        ctx.globalAlpha = (inBurst ? .75 : .5) * inten;
        ctx.drawImage(rc, 0, 0);
      }

      // scanlines
      ctx.globalAlpha = .6 * inten; ctx.fillStyle = scanPat; ctx.fillRect(0, 0, W, H);

      // scan bar nga mo-ubos
      var by = ((now / 2600) % 1.3) * H - H * .15;
      var gr = ctx.createLinearGradient(0, by - 40, 0, by + 40);
      gr.addColorStop(0, 'rgba(0,255,120,0)'); gr.addColorStop(.5, 'rgba(0,255,120,' + (.08 * inten) + ')'); gr.addColorStop(1, 'rgba(0,255,120,0)');
      ctx.globalAlpha = 1; ctx.fillStyle = gr; ctx.fillRect(0, by - 40, W, 80);

      // schedule bag-ong glitch burst
      if (now > nextBurst && (forever || left > 2600)) {
        var prog = forever ? .5 : clamp(el / ms, 0, 1);
        burst = { start: now, until: now + rnd(150, 450), power: rnd(.5, 1) * Math.max(.4, inten), flick: Math.random() < .5 };
        nextBurst = now + rnd(700, 2000) * (1.6 - Math.sin(prog * Math.PI) * .8);
        if (window.GLITCH_TEXT !== false && (firstMsg || (Math.random() < .5 && msgs.length < 1))) {
          addMsg(firstMsg ? MSGS[0] : MSGS[(Math.random() * MSGS.length) | 0], false);
          firstMsg = false;
        }
        inBurst = true;
      }

      if (inBurst) {
        drawBurst(burst, now);
        if (window.GLITCH_SHAKE !== false && burst.power > .55) {
          body.style.position = 'relative';
          body.style.left = ((Math.random() - .5) * 12 * burst.power).toFixed(1) + 'px';
        } else body.style.left = oldLeft;
      } else body.style.left = oldLeft;

      // katapusan: ACCESS GRANTED
      if (!forever && window.GLITCH_TEXT !== false && !finalShown && left < 3800) {
        finalShown = true; addMsg('ACCESS GRANTED', true);
      }
      for (var i = msgs.length - 1; i >= 0; i--) if (!drawMsg(msgs[i], now)) msgs.splice(i, 1);

      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    }

    function cleanup() {
      cancelAnimationFrame(raf);
      musicStop();
      window.removeEventListener('resize', size);
      if (cv.parentNode) cv.parentNode.removeChild(cv);
      body.style.position = oldPos; body.style.left = oldLeft;
      running = false; stopNow = false;
    }
    raf = requestAnimationFrame(frame);
  }

  window.glitch = play;
  window.snow = play;                            // alias
  window.hack = play;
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
