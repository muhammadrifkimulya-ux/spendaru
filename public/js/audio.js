/* Sosmed SMPN 2 Dukuhwaru – Pemutar audio kustom + Studio Audio (Web Audio API) */
(function () {
  'use strict';
  var BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  var LABELS = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
  var PRESETS = {
    'Datar': [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 'Bass Boost': [8, 7, 5, 3, 1, 0, 0, 0, 0, 0], 'Treble': [0, 0, 0, 0, 0, 1, 3, 5, 7, 8],
    'Vokal': [-3, -2, 0, 2, 4, 4, 3, 1, -1, -2], 'Pop': [-1, 2, 4, 4, 2, 0, -1, -1, -1, -1], 'Rock': [5, 4, 2, -1, -2, -1, 2, 4, 5, 5],
    'Jazz': [3, 2, 1, 2, -2, -2, 0, 1, 2, 3], 'Klasik': [0, 0, 0, 0, 0, 0, -2, -2, -2, -4], 'Elektronik': [6, 5, 2, 0, -2, 2, 1, 3, 5, 6], 'Malam': [4, 3, 2, 0, -1, -1, 0, -1, -2, -3]
  };
  var MODES = { bars: 'Batang', mirror: 'Cermin', wave: 'Gelombang', circle: 'Lingkaran', led: 'LED' };
  var PALETTES = { logo: 'Logo sekolah', neon: 'Neon', sunset: 'Senja', aqua: 'Laut', mono: 'Putih' };
  var DEF = { gains: PRESETS.Datar.slice(), preset: 'Datar', preamp: 0, pan: 0, reverb: 0, comp: false, speed: 1, volume: 1, mode: 'bars', palette: 'logo', smooth: 0.8, loop: false };
  var S;
  try { S = Object.assign({}, DEF, JSON.parse(localStorage.getItem('audioStudio') || '{}')); } catch (e) { S = Object.assign({}, DEF); }
  if (!Array.isArray(S.gains) || S.gains.length !== 10) S.gains = DEF.gains.slice();
  function save() { try { localStorage.setItem('audioStudio', JSON.stringify(S)); } catch (e) {} }
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var fmt = function (t) { if (!isFinite(t)) return '0:00'; t = Math.floor(t); return Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2); };
  var animOn = function () { return window.motion && window.motion.on(); };

  /* ── Mesin audio ── */
  var ctx, pre, filters = [], pan, comp, dry, wet, conv, master, analyser, freq, tdata, current = null;
  function impulse() {
    var len = ctx.sampleRate * 2, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var c = 0; c < 2; c++) { var d = buf.getChannelData(c); for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5); }
    return buf;
  }
  function ensure() {
    if (ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    ctx = new AC(); pre = ctx.createGain();
    var prev = pre;
    BANDS.forEach(function (f, i) {
      var b = ctx.createBiquadFilter(); b.type = i === 0 ? 'lowshelf' : i === BANDS.length - 1 ? 'highshelf' : 'peaking';
      b.frequency.value = f; b.Q.value = 1.1; prev.connect(b); prev = b; filters.push(b);
    });
    pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); prev.connect(pan);
    comp = ctx.createDynamicsCompressor(); pan.connect(comp);
    dry = ctx.createGain(); wet = ctx.createGain(); conv = ctx.createConvolver(); conv.buffer = impulse();
    comp.connect(dry); comp.connect(conv); conv.connect(wet);
    master = ctx.createGain(); dry.connect(master); wet.connect(master);
    analyser = ctx.createAnalyser(); analyser.fftSize = 2048; master.connect(analyser); analyser.connect(ctx.destination);
    freq = new Uint8Array(analyser.frequencyBinCount); tdata = new Uint8Array(analyser.fftSize);
    apply(); return true;
  }
  function apply() {
    if (!ctx) return;
    pre.gain.value = Math.pow(10, S.preamp / 20);
    filters.forEach(function (f, i) { f.gain.value = S.gains[i]; });
    if (pan.pan) pan.pan.value = S.pan;
    if (S.comp) { comp.threshold.value = -26; comp.knee.value = 28; comp.ratio.value = 6; } else { comp.threshold.value = 0; comp.knee.value = 0; comp.ratio.value = 1; }
    dry.gain.value = 1 - S.reverb * 0.35; wet.gain.value = S.reverb * 0.9;
    analyser.smoothingTimeConstant = S.smooth;
  }
  function attach(el) { if (!el._node) { el._node = ctx.createMediaElementSource(el); el._node.connect(pre); } }
  function playEl(el) {
    if (!ensure()) { el.play(); return; }
    if (ctx.state === 'suspended') ctx.resume();
    try { attach(el); } catch (e) { /* sudah terpasang */ }
    if (current && current !== el) current.pause();
    current = el; el.playbackRate = S.speed; el.loop = S.loop; el.volume = S.volume;
    var p = el.play(); if (p && p.catch) p.catch(function () {});
    startLoop();
  }

  /* ── Visualizer ── */
  function color(t, v) {
    switch (S.palette) {
      case 'neon': return 'hsl(' + (170 + t * 150) + ',100%,' + (48 + v * 18) + '%)';
      case 'sunset': return 'hsl(' + ((350 + t * 70) % 360) + ',95%,' + (50 + v * 12) + '%)';
      case 'aqua': return 'hsl(' + (165 + t * 55) + ',90%,' + (45 + v * 18) + '%)';
      case 'mono': return 'rgba(255,255,255,' + (0.35 + v * 0.65) + ')';
      default: return 'hsl(' + (t < .5 ? 210 - 158 * (t / .5) : 52 - 52 * ((t - .5) / .5)) + ',95%,' + (52 + v * 10) + '%)';
    }
  }
  function size(cv) {
    var dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  }
  function draw(cv, mode, mini) {
    size(cv);
    var g = cv.getContext('2d'), W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
    if (!analyser) return;
    var max = Math.floor(freq.length * 0.7), N = mini ? 32 : (W > 700 ? 72 : 48), i, v, t, x, bw;
    var bin = function (k) { return freq[Math.min(max, Math.floor(Math.pow(k / N, 1.7) * max))] / 255; };
    if (mode === 'wave') {
      analyser.getByteTimeDomainData(tdata);
      var grad = g.createLinearGradient(0, 0, W, 0); for (i = 0; i <= 4; i++) grad.addColorStop(i / 4, color(i / 4, .5));
      g.lineWidth = (mini ? 1.5 : 3) * (W / cv.clientWidth); g.strokeStyle = grad; g.lineJoin = 'round'; g.beginPath();
      for (i = 0; i < 256; i++) { x = i / 255 * W; v = tdata[Math.floor(i / 255 * (tdata.length - 1))] / 255; if (i) g.lineTo(x, v * H); else g.moveTo(x, v * H); }
      g.stroke(); return;
    }
    if (mode === 'circle') {
      var cx = W / 2, cy = H / 2, m = Math.min(W, H), r0 = m * .2, M = 90, bass = bin(1);
      g.lineCap = 'round'; g.lineWidth = Math.max(2, m * .014);
      for (i = 0; i < M; i++) {
        v = freq[Math.floor(Math.pow(i / M, 1.6) * max)] / 255; t = i / M; var a = t * Math.PI * 2 - Math.PI / 2, len = v * m * .3 + 2;
        g.strokeStyle = color(t, v); g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len)); g.stroke();
      }
      g.fillStyle = color(.5, bass); g.globalAlpha = .35; g.beginPath(); g.arc(cx, cy, r0 * (.8 + bass * .3), 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; return;
    }
    bw = W / N;
    for (i = 0; i < N; i++) {
      v = bin(i); t = i / N; x = i * bw; g.fillStyle = color(t, v);
      if (mode === 'mirror') { var h2 = Math.max(2, v * H * .5); g.fillRect(x + 1, H / 2 - h2, bw - 2, h2 * 2); }
      else if (mode === 'led') { var rows = mini ? 6 : 14, rh = H / rows, lit = Math.round(v * rows); for (var r = 0; r < lit; r++) g.fillRect(x + 1, H - (r + 1) * rh + 1, bw - 2, rh - 2); }
      else { var bh = Math.max(2, v * H); g.fillRect(x + 1, H - bh, Math.max(1, bw - 2), bh); }
    }
  }

  /* ── Loop animasi ── */
  var players = [], raf = 0, studio = null;
  function playing() { return current && !current.paused; }
  function startLoop() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame() {
    raf = 0;
    players = players.filter(function (p) { return document.body.contains(p.div) || p.el === current; });
    if (analyser) analyser.getByteFrequencyData(freq);
    players.forEach(function (p) {
      if (!document.body.contains(p.div)) return;
      if (p.el === current && !p.el.paused) { draw(p.cv, 'bars', true); p.clear = true; } else if (p.clear) { p.cv.getContext('2d').clearRect(0, 0, p.cv.width, p.cv.height); p.clear = false; }
    });
    if (studio && studio.dlg.open) { draw(studio.cv, S.mode, false); syncStudio(); }
    if (playing() || (studio && studio.dlg.open)) raf = requestAnimationFrame(frame);
  }

  /* ── Pemutar mini ── */
  function mount(div) {
    if (div._ap) return; div._ap = 1;
    div.classList.add('ap', 'flex', 'items-center', 'gap-3', 'p-3', 'rounded-2xl', 'bg-gradient-to-br', 'from-brand-ink', 'to-slate-800', 'text-white');
    div.innerHTML = '<button type="button" class="ap-play w-11 h-11 shrink-0 rounded-full bg-brand-gold text-brand-ink grid place-items-center hover:scale-105 transition" aria-label="Putar"><i class="fa-solid fa-play"></i></button>' +
      '<div class="min-w-0 flex-1"><div class="flex items-center justify-between gap-2 text-xs"><span class="ap-title font-semibold truncate"></span><span class="ap-time tabular-nums text-slate-300">0:00</span></div>' +
      '<canvas class="ap-cv block w-full h-8"></canvas><input type="range" class="ap-seek fancy w-full" min="0" max="1000" value="0" aria-label="Posisi audio"></div>' +
      '<button type="button" class="ap-eq w-9 h-9 shrink-0 rounded-full bg-white/10 hover:bg-white/20" aria-label="Buka Studio Audio"><i class="fa-solid fa-sliders"></i></button>';
    var title = div.dataset.title || 'Audio';
    $('.ap-title', div).textContent = title;
    var el = new Audio(); el.preload = 'metadata'; el.src = div.dataset.src;
    var p = { div: div, el: el, cv: $('.ap-cv', div), clear: false, title: title };
    players.push(p);
    var btn = $('.ap-play', div), seek = $('.ap-seek', div), time = $('.ap-time', div), drag = false;
    var icon = function () { btn.firstChild.className = 'fa-solid ' + (el.paused ? 'fa-play' : 'fa-pause'); btn.setAttribute('aria-label', el.paused ? 'Putar' : 'Jeda'); };
    btn.addEventListener('click', function () { if (el.paused) playEl(el); else el.pause(); });
    ['play', 'pause', 'ended'].forEach(function (ev) { el.addEventListener(ev, icon); });
    el.addEventListener('loadedmetadata', function () { time.textContent = fmt(el.duration); });
    el.addEventListener('timeupdate', function () { if (!drag && el.duration) seek.value = el.currentTime / el.duration * 1000; time.textContent = fmt(el.currentTime) + ' / ' + fmt(el.duration); });
    seek.addEventListener('input', function () { drag = true; if (el.duration) el.currentTime = seek.value / 1000 * el.duration; });
    seek.addEventListener('change', function () { drag = false; });
    $('.ap-eq', div).addEventListener('click', function () { open(p); });
  }
  function mountAll(root) {
    root = root || document;
    if (root.matches && root.matches('.aplayer')) mount(root);
    Array.prototype.forEach.call(root.querySelectorAll('.aplayer'), mount);
  }

  /* ── Studio Audio ── */
  var target = null, local = null;
  function chips(map, cur, attr) { return Object.keys(map).map(function (k) { return '<button type="button" data-' + attr + '="' + k + '" class="px-3 py-1.5 rounded-full text-sm font-medium border border-slate-300 dark:border-slate-600 ' + (k === cur ? 'chip-on' : '') + '">' + map[k] + '</button>'; }).join(''); }
  function range(label, id, min, max, step, val) { return '<label class="block text-sm font-medium">' + label + ' <output data-out="' + id + '" class="text-slate-500 font-normal"></output><input type="range" id="st-' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" class="fancy w-full mt-1"></label>'; }
  function build() {
    var d = document.createElement('dialog');
    d.className = 'w-[96vw] max-w-4xl max-h-[94dvh] rounded-3xl p-0 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 overflow-hidden';
    d.innerHTML = '<div class="flex flex-col max-h-[94dvh]">' +
      '<div class="flex items-center gap-3 px-5 py-3 border-b border-slate-200 dark:border-slate-800"><i class="fa-solid fa-sliders text-brand-blue"></i><h2 class="font-display font-bold text-lg flex-1">Studio Audio</h2><button type="button" id="st-close" class="w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Tutup"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="overflow-y-auto p-5 space-y-6">' +
      '<section><div class="rounded-2xl bg-gradient-to-br from-brand-ink to-slate-900 p-3"><canvas id="st-cv" class="block w-full h-48 sm:h-60"></canvas></div>' +
      '<p id="st-title" class="mt-3 font-semibold truncate">Belum ada audio. Pilih file dari perangkat atau putar audio dari beranda.</p>' +
      '<div class="mt-2 flex items-center gap-3"><button type="button" id="st-back" class="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800" aria-label="Mundur 10 detik"><i class="fa-solid fa-rotate-left"></i></button>' +
      '<button type="button" id="st-play" class="w-12 h-12 rounded-full bg-brand-blue text-white" aria-label="Putar"><i class="fa-solid fa-play"></i></button>' +
      '<button type="button" id="st-fwd" class="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800" aria-label="Maju 10 detik"><i class="fa-solid fa-rotate-right"></i></button>' +
      '<input type="range" id="st-seek" min="0" max="1000" value="0" class="fancy flex-1" aria-label="Posisi"><span id="st-time" class="text-xs tabular-nums w-24 text-right">0:00 / 0:00</span></div>' +
      '<div class="mt-3 flex flex-wrap items-center gap-2"><label class="px-4 py-2 rounded-full bg-brand-gold text-brand-ink font-semibold text-sm cursor-pointer"><i class="fa-solid fa-folder-open mr-1.5"></i>Buka file audio<input id="st-file" type="file" accept="audio/*" class="sr-only"></label>' +
      '<button type="button" id="st-loop" class="px-4 py-2 rounded-full border border-slate-300 dark:border-slate-600 text-sm font-medium"><i class="fa-solid fa-repeat mr-1.5"></i>Ulangi</button>' +
      '<label class="text-sm font-medium">Kecepatan <select id="st-speed" class="ml-1 h-9 px-2 rounded-lg bg-slate-100 dark:bg-slate-800">' + [0.5, 0.75, 1, 1.25, 1.5, 2].map(function (s) { return '<option value="' + s + '">' + s + 'x</option>'; }).join('') + '</select></label>' +
      '<label class="text-sm font-medium flex items-center gap-2">Volume <input type="range" id="st-vol" min="0" max="1" step="0.01" class="fancy w-28"></label></div></section>' +
      '<section><h3 class="font-display font-bold mb-2">Tampilan visualizer</h3><div class="flex flex-wrap gap-2" id="st-modes">' + chips(MODES, S.mode, 'mode') + '</div><div class="flex flex-wrap gap-2 mt-2" id="st-pals">' + chips(PALETTES, S.palette, 'pal') + '</div><div class="mt-3 max-w-xs">' + range('Kehalusan gerak', 'smooth', 0, 0.95, 0.01, S.smooth) + '</div></section>' +
      '<section><div class="flex flex-wrap items-center gap-2 mb-3"><h3 class="font-display font-bold mr-auto">Equalizer 10 pita</h3><select id="st-preset" class="h-9 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-sm">' + Object.keys(PRESETS).map(function (k) { return '<option>' + k + '</option>'; }).join('') + '<option value="Kustom">Kustom</option></select><button type="button" id="st-reset" class="px-3 h-9 rounded-lg border border-slate-300 dark:border-slate-600 text-sm">Reset</button></div>' +
      '<div class="flex justify-between gap-1 overflow-x-auto pb-1">' + LABELS.map(function (l, i) { return '<div class="eq-col"><span class="text-[10px] tabular-nums" data-db="' + i + '">0</span><input type="range" class="eq-slider" min="-12" max="12" step="0.5" data-band="' + i + '" aria-label="Pita ' + l + ' Hz"><span class="text-[10px] text-slate-500">' + l + '</span></div>'; }).join('') + '</div></section>' +
      '<section><h3 class="font-display font-bold mb-2">Efek suara</h3><div class="grid sm:grid-cols-3 gap-4">' + range('Preamp (dB)', 'pre', -12, 12, 0.5, S.preamp) + range('Balans kiri-kanan', 'pan', -1, 1, 0.05, S.pan) + range('Gema (reverb)', 'rev', 0, 1, 0.01, S.reverb) + '</div>' +
      '<label class="mt-3 inline-flex items-center gap-2 text-sm font-medium"><input type="checkbox" id="st-comp" class="accent-[#0B79E8] w-4 h-4"> Kompresor (suara lebih rata)</label></section>' +
      '</div></div>';
    document.body.appendChild(d);
    var q = function (s) { return $(s, d); };
    studio = { dlg: d, cv: q('#st-cv') };
    q('#st-close').onclick = function () { d.close(); };
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
    var tgt = function () { return target && target.el; };
    q('#st-play').onclick = function () { var el = tgt(); if (!el || !el.src) { q('#st-file').click(); return; } if (el.paused) playEl(el); else el.pause(); startLoop(); };
    q('#st-back').onclick = function () { if (tgt()) tgt().currentTime = Math.max(0, tgt().currentTime - 10); };
    q('#st-fwd').onclick = function () { if (tgt()) tgt().currentTime += 10; };
    var drag = false, seek = q('#st-seek');
    seek.oninput = function () { drag = true; studio.drag = true; if (tgt() && tgt().duration) tgt().currentTime = seek.value / 1000 * tgt().duration; };
    seek.onchange = function () { drag = false; studio.drag = false; };
    q('#st-file').onchange = function (e) {
      var f = e.target.files[0]; if (!f) return;
      if (!local) local = { el: new Audio(), title: '' };
      local.el.src = URL.createObjectURL(f); local.title = f.name; target = local; playEl(local.el); startLoop();
    };
    q('#st-loop').onclick = function () { S.loop = !S.loop; save(); if (tgt()) tgt().loop = S.loop; syncStatic(); };
    q('#st-speed').onchange = function (e) { S.speed = parseFloat(e.target.value); save(); if (tgt()) tgt().playbackRate = S.speed; };
    q('#st-vol').oninput = function (e) { S.volume = parseFloat(e.target.value); save(); if (tgt()) tgt().volume = S.volume; };
    q('#st-modes').onclick = function (e) { var b = e.target.closest('[data-mode]'); if (b) { S.mode = b.dataset.mode; save(); rechip('#st-modes', 'mode', S.mode); } };
    q('#st-pals').onclick = function (e) { var b = e.target.closest('[data-pal]'); if (b) { S.palette = b.dataset.pal; save(); rechip('#st-pals', 'pal', S.palette); } };
    function rechip(sel, attr, val) { Array.prototype.forEach.call(d.querySelectorAll(sel + ' button'), function (b) { b.classList.toggle('chip-on', b.dataset[attr === 'pal' ? 'pal' : 'mode'] === val); }); }
    q('#st-smooth').oninput = function (e) { S.smooth = parseFloat(e.target.value); save(); apply(); syncStatic(); };
    Array.prototype.forEach.call(d.querySelectorAll('[data-band]'), function (sl) {
      sl.oninput = function () { S.gains[+sl.dataset.band] = parseFloat(sl.value); S.preset = 'Kustom'; q('#st-preset').value = 'Kustom'; save(); apply(); syncStatic(); };
    });
    q('#st-preset').onchange = function (e) { if (PRESETS[e.target.value]) { S.gains = PRESETS[e.target.value].slice(); S.preset = e.target.value; save(); apply(); syncStatic(); } };
    q('#st-reset').onclick = function () { Object.assign(S, { gains: PRESETS.Datar.slice(), preset: 'Datar', preamp: 0, pan: 0, reverb: 0, comp: false, smooth: .8 }); save(); apply(); syncStatic(); };
    q('#st-pre').oninput = function (e) { S.preamp = parseFloat(e.target.value); save(); apply(); syncStatic(); };
    q('#st-pan').oninput = function (e) { S.pan = parseFloat(e.target.value); save(); apply(); syncStatic(); };
    q('#st-rev').oninput = function (e) { S.reverb = parseFloat(e.target.value); save(); apply(); syncStatic(); };
    q('#st-comp').onchange = function (e) { S.comp = e.target.checked; save(); apply(); };
    syncStatic();
  }
  function syncStatic() {
    var d = studio.dlg, q = function (s) { return $(s, d); };
    Array.prototype.forEach.call(d.querySelectorAll('[data-band]'), function (sl) { var i = +sl.dataset.band; sl.value = S.gains[i]; $('[data-db="' + i + '"]', d).textContent = (S.gains[i] > 0 ? '+' : '') + S.gains[i]; });
    q('#st-preset').value = PRESETS[S.preset] ? S.preset : 'Kustom';
    q('#st-speed').value = String(S.speed); q('#st-vol').value = S.volume; q('#st-comp').checked = S.comp;
    q('#st-smooth').value = S.smooth; q('#st-pre').value = S.preamp; q('#st-pan').value = S.pan; q('#st-rev').value = S.reverb;
    q('[data-out="smooth"]').textContent = Math.round(S.smooth * 100) + '%'; q('[data-out="pre"]').textContent = (S.preamp > 0 ? '+' : '') + S.preamp;
    q('[data-out="pan"]').textContent = S.pan < -.05 ? 'Kiri ' + Math.round(-S.pan * 100) + '%' : S.pan > .05 ? 'Kanan ' + Math.round(S.pan * 100) + '%' : 'Tengah';
    q('[data-out="rev"]').textContent = Math.round(S.reverb * 100) + '%';
    q('#st-loop').classList.toggle('chip-on', S.loop);
  }
  function syncStudio() {
    var d = studio.dlg, el = target && target.el;
    $('#st-title', d).textContent = target && el && el.src ? target.title : 'Belum ada audio. Pilih file dari perangkat atau putar audio dari beranda.';
    if (!el) return;
    $('#st-play', d).firstChild.className = 'fa-solid ' + (el.paused ? 'fa-play' : 'fa-pause');
    $('#st-time', d).textContent = fmt(el.currentTime) + ' / ' + fmt(el.duration);
    if (!studio.drag && el.duration) $('#st-seek', d).value = el.currentTime / el.duration * 1000;
  }
  function open(entry) {
    if (!studio) build();
    if (entry) target = entry; else if (!target) { if (!local) local = { el: new Audio(), title: '' }; target = local; }
    ensure(); syncStatic();
    if (!studio.dlg.open) studio.dlg.showModal();
    if (animOn()) window.gsap.from(studio.dlg.firstChild, { y: 30, opacity: 0, scale: .97, duration: .35, ease: 'power3.out' });
    startLoop();
  }

  window.AudioStudio = { mount: mount, mountAll: mountAll, open: open };
  document.addEventListener('DOMContentLoaded', function () { mountAll(document); });
  if (document.readyState !== 'loading') mountAll(document);
})();
