/* Sosmed SMPN 2 Dukuhwaru – skrip umum (tema, socket, interaksi feed, composer, animasi GSAP) */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var animOn = function () { return !!window.gsap && !reduce && localStorage.getItem('anim') !== 'off'; };
  window.motion = { on: animOn };
  var json = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
  function post(url, body) {
    return fetch(url, { method: 'POST', headers: json, body: JSON.stringify(body || {}) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || 'Terjadi kesalahan'); return d; });
    });
  }
  window.postJSON = post;

  /* ── Toast ── */
  window.toast = function (msg, kind) {
    var box = $('#toastBox'); if (!box) return;
    var el = document.createElement('div');
    el.className = 'pointer-events-auto max-w-[90vw] px-4 py-2 rounded-full text-sm font-medium shadow-lg text-white ' + (kind === 'error' ? 'bg-brand-red' : 'bg-brand-ink dark:bg-slate-700');
    el.textContent = msg; box.appendChild(el);
    if (animOn()) window.gsap.from(el, { y: 24, opacity: 0, scale: .9, duration: .3, ease: 'back.out(2)' });
    setTimeout(function () { el.remove(); }, 2800);
  };

  /* ── Tema & pengaturan animasi ── */
  function setTheme(dark) { document.documentElement.classList.toggle('dark', dark); try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch (e) {} }
  var tt = $('#themeToggle');
  if (tt) tt.addEventListener('click', function () { setTheme(!document.documentElement.classList.contains('dark')); });
  $$('[data-theme-set]').forEach(function (b) { b.addEventListener('click', function () { setTheme(b.dataset.themeSet === 'dark'); }); });
  var at = $('#animToggle');
  if (at) { at.checked = localStorage.getItem('anim') !== 'off'; at.addEventListener('change', function () { localStorage.setItem('anim', at.checked ? 'on' : 'off'); window.toast(at.checked ? 'Animasi dinyalakan' : 'Animasi dimatikan'); }); }

  /* ── Menu sheet mobile & Studio Audio ── */
  var sheet = $('#menuSheet');
  if (sheet) {
    $('#openMenu').addEventListener('click', function () { sheet.showModal(); if (animOn()) window.gsap.from(sheet.firstElementChild, { y: 60, opacity: 0, duration: .3, ease: 'power3.out' }); });
    sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.close(); });
  }
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-open-studio]')) { if (sheet && sheet.open) sheet.close(); if (window.AudioStudio) window.AudioStudio.open(); }
  });

  /* ── Notifikasi ── */
  var btn = $('#notifBtn'), menu = $('#notifMenu'), badge = $('#notifBadge');
  var total = 0, seen = 0, key = '';
  function paintBadge() { var n = Math.max(0, total - seen); badge.textContent = n; badge.classList.toggle('hidden', n === 0); badge.classList.toggle('flex', n > 0); }
  if (btn) {
    key = 'notifSeen:' + badge.dataset.uid; total = parseInt(badge.dataset.count, 10) || 0;
    try { seen = parseInt(localStorage.getItem(key), 10) || 0; } catch (e) {}
    paintBadge();
    var closeMenu = function () { menu.classList.add('hidden'); btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = menu.classList.toggle('hidden') === false;
      btn.setAttribute('aria-expanded', String(open));
      if (open) { if (animOn()) window.gsap.from(menu, { y: -8, opacity: 0, duration: .18 }); seen = total; try { localStorage.setItem(key, String(total)); } catch (er) {} paintBadge(); }
    });
    document.addEventListener('click', function (e) { if (!menu.contains(e.target)) closeMenu(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
  }

  /* ── Socket.IO (realtime) ── */
  var socket = window.io ? window.io() : null;
  window.socket = socket;
  function bumpChat(n) {
    $$('[data-chat-badge]').forEach(function (b) { var v = Math.max(0, (parseInt(b.textContent, 10) || 0) + n); b.textContent = v; b.classList.toggle('hidden', v === 0); });
  }
  window.bumpChat = bumpChat;
  if (socket) {
    socket.on('notify', function (n) { total++; if (badge) paintBadge(); window.toast(n.text); });
    socket.on('chat:message', function (m) { if (!window.__chatPage && m.to === window.ME.id) { bumpChat(1); window.toast('Pesan baru masuk'); } });
    var pill = $('#newPill'), pending = 0;
    socket.on('feed:new', function (d) {
      if (!pill || d.userId === window.ME.id) return;
      pending++; pill.querySelector('span').textContent = pending + ' postingan baru';
      if (pill.classList.contains('hidden')) { pill.classList.remove('hidden'); if (animOn()) window.gsap.from(pill, { y: -20, opacity: 0, duration: .3, ease: 'back.out(2)' }); }
    });
    if (pill) pill.addEventListener('click', function () { location.reload(); });
  }

  /* ── Lightbox gambar (ditunda sebentar agar ketuk dua kali = suka tidak membuka lightbox) ── */
  var lbTimer = null;
  function openLightbox(img) {
    var ov = document.createElement('div');
    ov.className = 'fixed inset-0 z-[95] bg-black/90 grid place-items-center p-4 cursor-zoom-out';
    ov.innerHTML = '<img class="max-w-full max-h-full rounded-lg" alt=""><button class="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white" aria-label="Tutup"><i class="fa-solid fa-xmark"></i></button>';
    ov.querySelector('img').src = img.currentSrc || img.src;
    document.body.appendChild(ov);
    if (animOn()) { window.gsap.from(ov, { opacity: 0, duration: .2 }); window.gsap.from(ov.firstChild, { scale: .85, duration: .3, ease: 'power3.out' }); }
    var close = function () { document.removeEventListener('keydown', esc); ov.remove(); };
    var esc = function (ev) { if (ev.key === 'Escape') close(); };
    document.addEventListener('keydown', esc); ov.addEventListener('click', close);
  }
  document.addEventListener('click', function (e) {
    var img = e.target.closest('[data-lightbox]');
    if (!img) return;
    clearTimeout(lbTimer); lbTimer = setTimeout(function () { openLightbox(img); }, 280);
  });

  /* ── Suka / simpan / bagikan / hapus / komentar ── */
  function popIcon(el) { if (animOn()) window.gsap.fromTo(el, { scale: .55 }, { scale: 1, duration: .45, ease: 'back.out(3)' }); }
  function likeBtn(b) {
    if (b.disabled) return Promise.resolve();
    b.disabled = true;
    return post('/api/posts/' + b.dataset.like + '/like').then(function (d) {
      var i = b.querySelector('i');
      i.className = (d.liked ? 'fa-solid text-brand-red' : 'fa-regular') + ' fa-heart' + (b.dataset.keepClass ? ' ' + b.dataset.keepClass : '');
      var c = b.querySelector('[data-like-count]'); if (c) c.textContent = d.count;
      b.setAttribute('aria-pressed', String(d.liked)); popIcon(i);
    }).catch(function () { window.toast('Gagal menyukai postingan.', 'error'); }).then(function () { b.disabled = false; });
  }
  document.addEventListener('click', function (e) {
    var l = e.target.closest('[data-like]'); if (l) { likeBtn(l); return; }
    var s = e.target.closest('[data-save]');
    if (s) {
      post('/api/posts/' + s.dataset.save + '/save').then(function (d) {
        var i = s.querySelector('i'); i.className = (d.saved ? 'fa-solid text-brand-gold' : 'fa-regular') + ' fa-bookmark'; popIcon(i);
        window.toast(d.saved ? 'Disimpan ke koleksi' : 'Dihapus dari koleksi');
      }).catch(function () { window.toast('Gagal menyimpan.', 'error'); });
      return;
    }
    var sh = e.target.closest('[data-share]');
    if (sh) {
      var url = location.origin + '/post/' + sh.dataset.share;
      (navigator.share ? navigator.share({ url: url }).catch(function () {}) : navigator.clipboard.writeText(url).then(function () { window.toast('Tautan disalin'); })).catch(function () { window.toast(url); });
      return;
    }
    var d = e.target.closest('[data-delete-post]');
    if (d && confirm('Hapus postingan ini? Tindakan ini tidak bisa dibatalkan.')) {
      post('/api/posts/' + d.dataset.deletePost + '/delete').then(function () {
        var a = d.closest('[data-post]');
        if (animOn()) window.gsap.to(a, { opacity: 0, height: 0, marginTop: 0, paddingTop: 0, duration: .35, onComplete: function () { a.remove(); } }); else a.remove();
        window.toast('Postingan dihapus');
      }).catch(function (er) { window.toast(er.message, 'error'); });
      return;
    }
    var f = e.target.closest('[data-focus-comment]');
    if (f) { var i2 = $('#post-' + f.dataset.focusComment + ' input[name=text]'); if (i2) i2.focus(); return; }
    var m = e.target.closest('[data-more-comments]');
    if (m) { $$('[data-old="1"]', m.closest('article')).forEach(function (n) { n.classList.remove('hidden'); }); m.remove(); }
  });
  document.addEventListener('submit', function (e) {
    var f = e.target.closest('[data-comment-form]'); if (!f) return;
    e.preventDefault();
    var input = f.elements.text, text = input.value.trim(); if (!text) return;
    post('/api/posts/' + f.dataset.commentForm + '/comment', { text: text }).then(function (d) {
      var wrap = document.createElement('div'); wrap.innerHTML = d.html;
      var list = $('[data-comments]', f.closest('article')); list.appendChild(wrap);
      var cc = $('[data-comment-count]', f.closest('article')); if (cc) cc.textContent = d.count;
      input.value = '';
      if (animOn()) window.gsap.from(wrap, { y: 10, opacity: 0, duration: .3 });
    }).catch(function (er) { window.toast(er.message, 'error'); });
  });

  /* Ketuk dua kali pada foto = suka (dengan ledakan hati) */
  var lastTap = 0;
  document.addEventListener('click', function (e) {
    var img = e.target.closest('[data-media] img'); if (!img) return;
    var now = Date.now();
    if (now - lastTap < 320) {
      clearTimeout(lbTimer);
      var wrap = img.closest('[data-media]'), art = img.closest('[data-post]'), b = $('[data-like]', art);
      var h = document.createElement('i'); h.className = 'fa-solid fa-heart heart-burst'; wrap.appendChild(h);
      if (animOn()) window.gsap.timeline({ onComplete: function () { h.remove(); } }).fromTo(h, { scale: .3, opacity: 0 }, { scale: 1.15, opacity: 1, duration: .25, ease: 'back.out(3)' }).to(h, { scale: 1.4, opacity: 0, duration: .35, delay: .15 }); else setTimeout(function () { h.remove(); }, 500);
      if (b && b.getAttribute('aria-pressed') !== 'true') likeBtn(b);
    }
    lastTap = now;
  });

  /* ── Perluasan elemen baru (video autoplay, audio, animasi) ── */
  var vidObs = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) {
    es.forEach(function (en) { var v = en.target; if (en.isIntersecting) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } else v.pause(); });
  }, { threshold: .6 }) : null;
  window.enhance = function (root) {
    root = root || document;
    $$('video[data-autoplay]', root).forEach(function (v) { if (vidObs && !v.dataset.obs) { v.dataset.obs = '1'; vidObs.observe(v); } });
    if (window.AudioStudio) window.AudioStudio.mountAll(root);
  };
  window.enhance();

  /* ── Scroll tanpa akhir (seperti Instagram) ── */
  $$('[data-infinite]').forEach(function (box) {
    var sentinel = document.createElement('div');
    sentinel.className = 'py-4 text-center text-sm text-slate-400';
    box.after(sentinel);
    var loading = false;
    function done() { sentinel.innerHTML = '<i class="fa-regular fa-circle-check mr-1"></i>Kamu sudah sampai akhir'; if (!box.children.length) sentinel.textContent = ''; obs && obs.disconnect(); }
    function skeleton() { sentinel.innerHTML = '<div class="skeleton h-40 rounded-2xl"></div>'; }
    function more() {
      if (loading || box.dataset.done === 'true') return;
      loading = true; skeleton();
      fetch('/feed/more?' + box.dataset.query + '&offset=' + box.dataset.next, { headers: { Accept: 'application/json' } })
        .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
        .then(function (d) {
          var before = box.children.length;
          box.insertAdjacentHTML('beforeend', d.html);
          var fresh = Array.prototype.slice.call(box.children, before);
          fresh.forEach(function (n) { window.enhance(n); });
          if (animOn() && fresh.length) window.gsap.from(fresh, { y: 24, opacity: 0, duration: .45, stagger: .08, ease: 'power2.out' });
          box.dataset.next = d.next; box.dataset.done = String(d.done);
          sentinel.textContent = ''; loading = false; if (d.done) done();
        }).catch(function () { loading = false; sentinel.innerHTML = '<button class="text-brand-blue font-semibold" type="button">Gagal memuat. Coba lagi</button>'; sentinel.firstChild.onclick = more; });
    }
    var obs = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) { if (es[0].isIntersecting) more(); }, { rootMargin: '700px' }) : null;
    if (box.dataset.done === 'true') { if (box.children.length) done(); } else if (obs) obs.observe(sentinel);
  });

  /* ── Upload dengan progres ── */
  window.uploadFile = function (file, onProgress) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('POST', '/api/upload'); x.setRequestHeader('Accept', 'application/json');
      x.upload.onprogress = function (e) { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
      x.onload = function () { var d = {}; try { d = JSON.parse(x.responseText); } catch (e) {} x.status === 200 ? resolve(d) : reject(new Error(d.error || 'Upload gagal')); };
      x.onerror = function () { reject(new Error('Koneksi terputus')); };
      var fd = new FormData(); fd.append('file', file, file.name); x.send(fd);
    });
  };

  /* ── Composer postingan ── */
  var comp = $('#composer');
  if (comp) {
    var attached = [], busy = 0, list = $('#attachList');
    var ICON = { image: 'fa-image', video: 'fa-film', audio: 'fa-music', file: 'fa-file' };
    $$('[data-pick]', comp).forEach(function (b) { b.addEventListener('click', function () { $('#pick-' + b.dataset.pick).click(); }); });
    $$('input[type=file]', comp).forEach(function (inp) {
      inp.addEventListener('change', function () { Array.prototype.forEach.call(inp.files, addFile); inp.value = ''; });
    });
    function addFile(file) {
      if (attached.length + busy >= 6) { window.toast('Maksimal 6 lampiran per postingan', 'error'); return; }
      var row = document.createElement('div');
      row.className = 'relative flex items-center gap-3 p-2 pr-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm';
      var kind = file.type.indexOf('image/') === 0 ? 'image' : file.type.indexOf('video/') === 0 ? 'video' : file.type.indexOf('audio/') === 0 ? 'audio' : 'file';
      var th = document.createElement('span'); th.className = 'w-12 h-12 shrink-0 rounded-lg grid place-items-center bg-brand-blue/10 text-brand-blue overflow-hidden';
      if (kind === 'image') { var im = document.createElement('img'); im.src = URL.createObjectURL(file); im.className = 'w-full h-full object-cover'; th.appendChild(im); } else th.innerHTML = '<i class="fa-solid ' + ICON[kind] + '"></i>';
      var info = document.createElement('div'); info.className = 'min-w-0 flex-1';
      var nm = document.createElement('p'); nm.className = 'truncate font-medium'; nm.textContent = file.name;
      var bar = document.createElement('div'); bar.className = 'h-1.5 mt-1.5 rounded-full bg-slate-300 dark:bg-slate-700 overflow-hidden';
      var fill = document.createElement('div'); fill.className = 'h-full w-0 bg-brand-blue transition-all'; bar.appendChild(fill);
      info.appendChild(nm); info.appendChild(bar);
      var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'absolute top-1/2 -translate-y-1/2 right-2 w-6 h-6 rounded-full text-slate-500 hover:text-brand-red'; rm.innerHTML = '<i class="fa-solid fa-xmark"></i>'; rm.setAttribute('aria-label', 'Hapus lampiran');
      row.appendChild(th); row.appendChild(info); row.appendChild(rm); list.appendChild(row);
      if (animOn()) window.gsap.from(row, { y: 8, opacity: 0, duration: .25 });
      var entry = null; busy++;
      rm.addEventListener('click', function () { row.remove(); if (entry) attached.splice(attached.indexOf(entry), 1); else row.dataset.cancel = '1'; });
      window.uploadFile(file, function (p) { fill.style.width = Math.round(p * 100) + '%'; }).then(function (m) {
        busy--; if (row.dataset.cancel) return; entry = m; attached.push(m); fill.style.width = '100%'; fill.classList.replace('bg-brand-blue', 'bg-emerald-500');
      }).catch(function (er) { busy--; row.remove(); window.toast(file.name + ': ' + er.message, 'error'); });
    }
    comp.addEventListener('submit', function (e) {
      e.preventDefault();
      if (busy) { window.toast('Tunggu sampai unggahan selesai', 'error'); return; }
      var text = comp.elements.text.value.trim();
      if (!text && !attached.length) { window.toast('Tulis sesuatu atau lampirkan media', 'error'); return; }
      var sub = $('[type=submit]', comp); sub.disabled = true;
      post('/api/posts', { text: text, tag: comp.elements.tag.value, media: attached }).then(function (d) {
        var box = $('#posts'), empty = $('#emptyFeed'); if (empty) empty.remove();
        var before = box.firstElementChild;
        box.insertAdjacentHTML('afterbegin', d.html);
        var n = box.firstElementChild; window.enhance(n);
        if (animOn()) window.gsap.from(n, { y: -24, opacity: 0, duration: .5, ease: 'power3.out' });
        comp.reset(); attached = []; list.innerHTML = ''; window.toast('Postingan terbit');
        void before;
      }).catch(function (er) { window.toast(er.message, 'error'); }).then(function () { sub.disabled = false; });
    });
  }

  /* ── Animasi masuk halaman + transisi antar halaman ── */
  if (animOn()) {
    var rev = $$('.reveal');
    if (rev.length) window.gsap.from(rev, { y: 16, opacity: 0, duration: .55, stagger: .05, ease: 'power2.out', delay: .4, clearProps: 'all' });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank' || a.hasAttribute('download')) return;
    var u; try { u = new URL(a.href, location.href); } catch (er) { return; }
    if (u.origin !== location.origin || u.pathname.indexOf('/uploads') === 0 || (u.pathname === location.pathname && u.search === location.search)) return;
    document.body.classList.add('leaving'); var l = $('#loader'); if (l) l.classList.remove('out');
  });
  document.addEventListener('submit', function (e) {
    if (e.defaultPrevented || e.target.hasAttribute('data-no-loader')) return;
    document.body.classList.add('leaving'); var l = $('#loader'); if (l) l.classList.remove('out');
  });
})();
