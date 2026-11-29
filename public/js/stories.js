/* Sosmed SMPN 2 Dukuhwaru – Story (bar, penampil, pembuat) */
(function () {
  'use strict';
  var bar = document.getElementById('storyBar');
  if (!bar) return;
  var ME = window.ME, groups = [], gIdx = 0, sIdx = 0, tween = null, timer = null, ov = null, vid = null;
  var colors = ['bg-brand-blue', 'bg-brand-red', 'bg-amber-500', 'bg-emerald-600', 'bg-violet-600'];
  var animOn = function () { return window.motion && window.motion.on(); };

  function av(u, cls) {
    var w;
    if (u.avatar) { w = document.createElement('img'); w.src = u.avatar; w.alt = ''; w.className = cls + ' rounded-full object-cover bg-slate-200'; w.onerror = function () { w.replaceWith(ini()); }; return w; }
    return ini();
    function ini() { var s = document.createElement('span'); s.className = cls + ' rounded-full inline-flex items-center justify-center font-bold text-white ' + colors[u.name.charCodeAt(0) % colors.length]; s.textContent = u.name.charAt(0).toUpperCase(); return s; }
  }
  function ago(iso) { var m = Math.floor((Date.now() - new Date(iso)) / 60000); return m < 1 ? 'baru saja' : m < 60 ? m + ' mnt' : Math.floor(m / 60) + ' jam'; }

  function load() {
    fetch('/api/stories', { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (d) { groups = Array.isArray(d) ? d : []; render(); }).catch(render);
  }
  function tile(g, isOwnAdd) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'shrink-0 w-[76px] text-center group';
    var user = isOwnAdd ? { name: ME.name, avatar: ME.avatar } : g.user;
    var has = !!g;
    var ring = document.createElement('div'); ring.className = has ? 'story-ring' + (g.seen ? ' seen' : '') : 'p-[3px] rounded-full border-2 border-dashed border-slate-300 dark:border-slate-600';
    var inner = document.createElement('div'); inner.className = 'relative'; inner.appendChild(av(user, 'w-16 h-16'));
    if (isOwnAdd) {
      var plus = document.createElement('span'); plus.className = 'absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-brand-blue text-white grid place-items-center text-xs ring-2 ring-white dark:ring-slate-900'; plus.innerHTML = '<i class="fa-solid fa-plus"></i>';
      plus.setAttribute('data-add', '1'); inner.appendChild(plus);
    }
    ring.appendChild(inner); b.appendChild(ring);
    var l = document.createElement('span'); l.className = 'block text-xs mt-1 truncate'; l.textContent = isOwnAdd ? 'Ceritamu' : g.user.name.split(' ')[0]; b.appendChild(l);
    b.addEventListener('click', function (e) {
      if (isOwnAdd && (!has || (e.target.closest('[data-add]')))) return openCreator();
      openViewer(groups.indexOf(g));
    });
    return b;
  }
  function render() {
    bar.innerHTML = '';
    var own = groups.filter(function (g) { return g.user.id === ME.id; })[0];
    bar.appendChild(tile(own, true));
    groups.forEach(function (g) { if (g.user.id !== ME.id) bar.appendChild(tile(g, false)); });
    if (animOn()) window.gsap.from(bar.children, { x: 20, opacity: 0, duration: .4, stagger: .05, ease: 'power2.out' });
  }

  /* ── Penampil ── */
  function cleanup() {
    if (tween) { tween.kill(); tween = null; } if (timer) { clearTimeout(timer); timer = null; }
    if (vid) { vid.pause(); vid = null; }
  }
  function openViewer(i) {
    if (i < 0) return;
    gIdx = i; var g = groups[i]; sIdx = Math.max(0, g.stories.findIndex(function (s) { return !s.seen; }));
    ov = document.createElement('div'); ov.className = 'fixed inset-0 z-[96] bg-black/95 flex items-center justify-center select-none';
    ov.innerHTML = '<div class="relative w-full max-w-[430px] h-full sm:h-[92vh] sm:rounded-2xl overflow-hidden bg-slate-900" id="sv-box">' +
      '<div id="sv-bars" class="absolute top-0 inset-x-0 z-20 flex gap-1 p-2 pt-3"></div>' +
      '<div class="absolute top-4 inset-x-0 z-20 flex items-center gap-2 px-3 pt-3 text-white"><span id="sv-av"></span><div class="leading-tight flex-1 min-w-0"><p id="sv-name" class="text-sm font-semibold truncate"></p><p id="sv-time" class="text-xs text-white/70"></p></div>' +
      '<button type="button" id="sv-del" class="hidden w-9 h-9 rounded-full bg-black/30" aria-label="Hapus story"><i class="fa-regular fa-trash-can"></i></button>' +
      '<button type="button" id="sv-close" class="w-9 h-9 rounded-full bg-black/30" aria-label="Tutup"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div id="sv-media" class="absolute inset-0 grid place-items-center"></div>' +
      '<div class="absolute inset-x-0 bottom-0 z-20 p-4 pb-6 bg-gradient-to-t from-black/70 to-transparent text-white"><p id="sv-cap" class="text-sm break-words"></p><p id="sv-views" class="text-xs text-white/70 mt-1"></p></div></div>';
    document.body.appendChild(ov);
    if (animOn()) { window.gsap.from(ov, { opacity: 0, duration: .2 }); window.gsap.from(ov.firstChild, { scale: .92, y: 20, duration: .35, ease: 'power3.out' }); }
    var down = 0, box = ov.querySelector('#sv-media');
    box.addEventListener('pointerdown', function () { down = Date.now(); if (tween) tween.pause(); if (vid) vid.pause(); });
    box.addEventListener('pointerup', function (e) {
      if (tween) tween.resume(); if (vid) { var p = vid.play(); if (p && p.catch) p.catch(function () {}); }
      if (Date.now() - down < 220) { var r = ov.firstChild.getBoundingClientRect(); (e.clientX - r.left < r.width * .35) ? prev() : next(); }
    });
    ov.querySelector('#sv-close').onclick = close;
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('#sv-del').onclick = function () {
      var s = groups[gIdx].stories[sIdx]; if (!confirm('Hapus story ini?')) return;
      window.postJSON('/api/stories/' + s.id + '/delete').then(function () { cleanup(); groups[gIdx].stories.splice(sIdx, 1); if (!groups[gIdx].stories.length) { groups.splice(gIdx, 1); close(); } else { sIdx = Math.min(sIdx, groups[gIdx].stories.length - 1); show(); } }).catch(function (er) { window.toast(er.message, 'error'); });
    };
    document.addEventListener('keydown', keys);
    show();
  }
  function keys(e) { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft') prev(); }
  function show() {
    cleanup();
    var g = groups[gIdx], s = g.stories[sIdx], isOwn = g.user.id === ME.id;
    var bars = ov.querySelector('#sv-bars'); bars.innerHTML = '';
    g.stories.forEach(function (_, i) { var t = document.createElement('div'); t.className = 'h-[3px] flex-1 rounded bg-white/30 overflow-hidden'; var f = document.createElement('div'); f.className = 'h-full bg-white'; f.style.width = i < sIdx ? '100%' : '0%'; t.appendChild(f); bars.appendChild(t); });
    var fill = bars.children[sIdx].firstChild;
    var a = ov.querySelector('#sv-av'); a.innerHTML = ''; a.appendChild(av(g.user, 'w-9 h-9'));
    ov.querySelector('#sv-name').textContent = g.user.name; ov.querySelector('#sv-time').textContent = ago(s.createdAt);
    ov.querySelector('#sv-cap').textContent = s.caption || '';
    ov.querySelector('#sv-views').textContent = isOwn ? 'Dilihat ' + (s.views || 0) + ' orang' : '';
    ov.querySelector('#sv-del').classList.toggle('hidden', !(isOwn || ME.isAdmin));
    var m = ov.querySelector('#sv-media'); m.innerHTML = '';
    function run(sec) {
      if (window.gsap) tween = window.gsap.fromTo(fill, { width: '0%' }, { width: '100%', duration: sec, ease: 'none', onComplete: next });
      else timer = setTimeout(next, sec * 1000);
    }
    if (s.media.kind === 'video') {
      vid = document.createElement('video'); vid.src = s.media.url; vid.playsInline = true; vid.autoplay = true; vid.className = 'w-full h-full object-contain';
      vid.addEventListener('loadedmetadata', function () { run(Math.min(30, vid.duration || 8)); }, { once: true });
      m.appendChild(vid); var p = vid.play(); if (p && p.catch) p.catch(function () { vid.muted = true; vid.play().catch(function () {}); });
    } else {
      var im = document.createElement('img'); im.src = s.media.url; im.alt = 'Story ' + g.user.name; im.className = 'w-full h-full object-contain';
      m.appendChild(im); run(5);
      if (animOn()) window.gsap.from(im, { scale: 1.06, opacity: 0, duration: .35 });
    }
    if (!s.seen && !isOwn) { s.seen = true; window.postJSON('/api/stories/' + s.id + '/view').catch(function () {}); }
    g.seen = g.stories.every(function (x) { return x.seen; });
  }
  function next() { var g = groups[gIdx]; if (sIdx < g.stories.length - 1) { sIdx++; show(); } else if (gIdx < groups.length - 1) { gIdx++; sIdx = 0; show(); } else close(); }
  function prev() { if (sIdx > 0) { sIdx--; show(); } else if (gIdx > 0) { gIdx--; sIdx = 0; show(); } else show(); }
  function close() { cleanup(); document.removeEventListener('keydown', keys); if (ov) { ov.remove(); ov = null; } render(); }

  /* ── Pembuat story ── */
  function openCreator() {
    var d = document.createElement('dialog');
    d.className = 'w-[92vw] max-w-sm rounded-2xl p-0 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100';
    d.innerHTML = '<div class="p-5 space-y-4"><div class="flex items-center"><h2 class="font-display text-xl font-bold flex-1">Buat story</h2><button type="button" data-x class="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Tutup"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<label class="block aspect-[9/12] rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-600 grid place-items-center text-center text-slate-500 cursor-pointer overflow-hidden relative" id="sc-drop"><span id="sc-hint"><i class="fa-regular fa-image text-3xl mb-2 block"></i>Pilih foto atau video dari galeri</span><input type="file" accept="image/*,video/*" class="sr-only" id="sc-file"></label>' +
      '<input id="sc-cap" maxlength="150" placeholder="Tambahkan keterangan (opsional)" class="w-full h-11 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 outline-none">' +
      '<div class="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden hidden" id="sc-bar"><div class="h-full w-0 bg-brand-blue" id="sc-fill"></div></div>' +
      '<button type="button" id="sc-go" class="w-full h-11 rounded-xl bg-brand-blue text-white font-semibold hover:bg-blue-700 disabled:opacity-50" disabled>Bagikan story</button></div>';
    document.body.appendChild(d); d.showModal();
    if (animOn()) window.gsap.from(d.firstChild, { y: 24, opacity: 0, duration: .3, ease: 'power3.out' });
    var file = null, q = function (s) { return d.querySelector(s); };
    var done = function () { d.close(); d.remove(); };
    q('[data-x]').onclick = done; d.addEventListener('click', function (e) { if (e.target === d) done(); });
    q('#sc-file').onchange = function (e) {
      file = e.target.files[0]; if (!file) return;
      var url = URL.createObjectURL(file), drop = q('#sc-drop'); q('#sc-hint').remove();
      var el = document.createElement(file.type.indexOf('video/') === 0 ? 'video' : 'img'); el.src = url; el.className = 'absolute inset-0 w-full h-full object-cover';
      if (el.tagName === 'VIDEO') { el.muted = true; el.autoplay = true; el.loop = true; el.playsInline = true; }
      drop.appendChild(el); q('#sc-go').disabled = false;
    };
    q('#sc-go').onclick = function () {
      if (!file) return; var go = q('#sc-go'); go.disabled = true; go.textContent = 'Mengunggah…'; q('#sc-bar').classList.remove('hidden');
      window.uploadFile(file, function (p) { q('#sc-fill').style.width = Math.round(p * 100) + '%'; })
        .then(function (m) { return window.postJSON('/api/stories', { media: m, caption: q('#sc-cap').value }); })
        .then(function () { done(); window.toast('Story dibagikan'); load(); })
        .catch(function (er) { window.toast(er.message, 'error'); go.disabled = false; go.textContent = 'Bagikan story'; });
    };
  }

  if (window.socket) window.socket.on('story:new', load);
  load();
})();
