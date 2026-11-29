/* Sosmed SMPN 2 Dukuhwaru – Chat realtime (Socket.IO) */
(function () {
  'use strict';
  window.__chatPage = true;
  var D = JSON.parse(document.getElementById('chat-data').textContent);
  var ME = D.me, contacts = D.contacts, active = null, msgs = [], socket = window.socket;
  var $ = function (id) { return document.getElementById(id); };
  var colors = ['bg-brand-blue', 'bg-brand-red', 'bg-amber-500', 'bg-emerald-600', 'bg-violet-600'];
  var animOn = function () { return window.motion && window.motion.on(); };
  var byId = function (id) { return contacts.filter(function (c) { return c.id === id; })[0]; };
  var hhmm = function (t) { return new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }); };
  var KIND = { image: 'Foto', video: 'Video', audio: 'Audio', file: 'File' };

  function avatarEl(c, size) {
    var box = document.createElement('div'); box.className = 'relative shrink-0';
    var base = size + ' rounded-full ';
    function ini() { var s = document.createElement('span'); s.className = base + 'inline-flex items-center justify-center font-bold text-white ' + colors[c.name.charCodeAt(0) % colors.length]; s.textContent = c.name.charAt(0).toUpperCase(); return s; }
    if (c.avatar) { var img = document.createElement('img'); img.src = c.avatar; img.alt = ''; img.className = base + 'object-cover bg-slate-200'; img.onerror = function () { img.replaceWith(ini()); }; box.appendChild(img); } else box.appendChild(ini());
    var dot = document.createElement('span'); dot.dataset.dot = c.id;
    dot.className = 'absolute bottom-0 right-0 w-3 h-3 rounded-full ring-2 ring-white dark:ring-slate-900 ' + (c.online ? 'bg-emerald-500' : 'bg-slate-400');
    box.appendChild(dot); return box;
  }
  function check() { var i = document.createElement('i'); i.className = 'fa-solid fa-circle-check text-sky-500 ml-1'; return i; }
  function preview(c) { var l = c.last; if (!l) return 'Belum ada pesan'; return (l.mine ? 'Kamu: ' : '') + (l.kind ? KIND[l.kind] : l.text); }

  function renderList() {
    var term = $('contactSearch').value.trim().toLowerCase(), ul = $('contactList'); ul.textContent = '';
    contacts.sort(function (a, b) { return new Date(b.last ? b.last.at : 0) - new Date(a.last ? a.last.at : 0); });
    var shown = contacts.filter(function (c) { return !term || c.name.toLowerCase().indexOf(term) > -1 || c.username.indexOf(term) > -1; });
    if (!shown.length) { var li0 = document.createElement('li'); li0.className = 'p-4 text-sm text-slate-500'; li0.textContent = 'Kontak tidak ditemukan.'; ul.appendChild(li0); }
    shown.forEach(function (c) {
      var li = document.createElement('li'), b = document.createElement('button'); b.type = 'button';
      b.className = 'w-full flex items-center gap-3 px-3 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800 ' + (active && active.id === c.id ? 'bg-brand-blue/10 dark:bg-brand-blue/20' : '');
      b.appendChild(avatarEl(c, 'w-11 h-11'));
      var t = document.createElement('div'); t.className = 'min-w-0 flex-1 leading-tight';
      var n = document.createElement('p'); n.className = 'font-semibold truncate'; n.textContent = c.name; if (c.isVerified) n.appendChild(check());
      var p = document.createElement('p'); p.className = 'text-xs truncate ' + (c.unread ? 'text-slate-900 dark:text-white font-semibold' : 'text-slate-500'); p.textContent = preview(c);
      t.appendChild(n); t.appendChild(p); b.appendChild(t);
      if (c.unread) { var u = document.createElement('span'); u.className = 'min-w-[1.25rem] h-5 px-1.5 rounded-full bg-brand-red text-white text-[11px] font-bold grid place-items-center'; u.textContent = c.unread; b.appendChild(u); }
      b.addEventListener('click', function () { openChat(c.id); });
      li.appendChild(b); ul.appendChild(li);
    });
  }

  function attachmentEl(a) {
    var el;
    if (a.kind === 'image') { el = document.createElement('img'); el.src = a.url; el.alt = a.name; el.loading = 'lazy'; el.className = 'rounded-xl max-h-64 w-auto cursor-zoom-in'; el.setAttribute('data-lightbox', ''); }
    else if (a.kind === 'video') { el = document.createElement('video'); el.src = a.url; el.controls = true; el.playsInline = true; el.preload = 'metadata'; el.className = 'rounded-xl max-h-64 w-full bg-black'; }
    else if (a.kind === 'audio') { el = document.createElement('div'); el.className = 'aplayer w-64 max-w-full'; el.dataset.src = a.url; el.dataset.title = a.name; }
    else {
      el = document.createElement('a'); el.href = a.url; el.download = a.name; el.className = 'flex items-center gap-3 p-2 rounded-xl bg-black/10 dark:bg-white/10';
      var ic = document.createElement('i'); ic.className = 'fa-solid fa-file-arrow-down text-lg'; var tx = document.createElement('span'); tx.className = 'min-w-0 text-sm font-medium truncate'; tx.textContent = a.name; el.appendChild(ic); el.appendChild(tx);
    }
    return el;
  }
  function bubble(m, animate) {
    var mine = m.from === ME, row = document.createElement('div'); row.className = 'flex ' + (mine ? 'justify-end' : 'justify-start'); row.dataset.mid = m.id;
    var b = document.createElement('div'); b.className = 'max-w-[82%] px-3 py-2 rounded-2xl text-sm break-words space-y-1.5 ' + (mine ? 'bg-brand-blue text-white rounded-br-sm' : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-bl-sm');
    if (m.attachment) b.appendChild(attachmentEl(m.attachment));
    if (m.text) { var t = document.createElement('p'); t.className = 'whitespace-pre-line'; t.textContent = m.text; b.appendChild(t); }
    var meta = document.createElement('p'); meta.className = 'text-[10px] text-right opacity-70 flex justify-end items-center gap-1'; meta.textContent = hhmm(m.at);
    if (mine) { var tk = document.createElement('i'); tk.dataset.tick = m.id; tk.className = 'fa-solid ' + (m.readAt ? 'fa-check-double text-sky-200' : 'fa-check'); meta.appendChild(tk); }
    b.appendChild(meta); row.appendChild(b);
    return row;
  }
  function scrollDown() { var box = $('messages'); box.scrollTop = box.scrollHeight; }
  function add(m, animate) {
    var box = $('messages'), typing = $('typingRow'), row = bubble(m);
    if (typing) box.insertBefore(row, typing); else box.appendChild(row);
    if (window.AudioStudio) window.AudioStudio.mountAll(row);
    if (animate && animOn()) window.gsap.from(row, { y: 14, opacity: 0, scale: .96, duration: .28, ease: 'power2.out' });
    scrollDown();
  }

  function setStatus() {
    if (!active) return;
    var st = $('roomStatus'); st.textContent = active.online ? 'Online' : 'Offline'; st.className = 'text-xs ' + (active.online ? 'text-emerald-600' : 'text-slate-400');
  }
  function openChat(id) {
    var c = byId(id); if (!c) return;
    active = c; history.replaceState(null, '', '/chat?u=' + id);
    $('emptyRoom').classList.add('hidden'); $('room').classList.remove('hidden'); $('room').classList.add('flex');
    $('roomPane').classList.remove('max-md:hidden'); $('listPane').classList.add('max-md:hidden');
    $('roomAvatar').textContent = ''; $('roomAvatar').appendChild(avatarEl(c, 'w-10 h-10'));
    var nm = $('roomName'); nm.textContent = c.name; if (c.isVerified) nm.appendChild(check());
    $('roomProfile').href = '/profile/' + c.username; setStatus();
    $('messages').textContent = '';
    fetch('/api/chat/' + id, { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (list) {
      if (!active || active.id !== id) return;
      msgs = list; msgs.forEach(function (m) { add(m, false); }); scrollDown();
      markRead();
    });
    renderList();
    if (animOn()) window.gsap.from('#room', { x: 20, opacity: 0, duration: .3, ease: 'power2.out' });
  }
  function markRead() {
    if (!active) return;
    if (active.unread) { window.bumpChat(-active.unread); active.unread = 0; renderList(); }
    socket.emit('chat:read', { with: active.id });
  }

  $('backBtn').addEventListener('click', function () {
    active = null; history.replaceState(null, '', '/chat');
    $('roomPane').classList.add('max-md:hidden'); $('listPane').classList.remove('max-md:hidden');
    $('room').classList.add('hidden'); $('room').classList.remove('flex'); $('emptyRoom').classList.remove('hidden'); renderList();
  });
  $('contactSearch').addEventListener('input', renderList);

  /* ── Kirim ── */
  function send(payload) {
    if (!active) return;
    payload.to = active.id;
    socket.emit('chat:send', payload, function (res) { if (res && res.error) window.toast(res.error, 'error'); });
  }
  $('sendForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var text = $('msgInput').value.trim(); if (!text) return;
    send({ text: text }); $('msgInput').value = ''; stopTyping();
  });
  function sendFile(file) {
    var target = active; if (!target) return;
    var tmp = document.createElement('div'); tmp.className = 'flex justify-end';
    tmp.innerHTML = '<div class="max-w-[82%] px-3 py-2 rounded-2xl bg-brand-blue/70 text-white text-sm"><p class="truncate font-medium"></p><div class="h-1.5 mt-1.5 rounded-full bg-white/30 overflow-hidden"><div class="h-full w-0 bg-white"></div></div></div>';
    tmp.querySelector('p').textContent = 'Mengirim ' + file.name; $('messages').appendChild(tmp); scrollDown();
    var fill = tmp.querySelector('.bg-white');
    window.uploadFile(file, function (p) { fill.style.width = Math.round(p * 100) + '%'; }).then(function (media) {
      tmp.remove(); if (active && active.id === target.id) send({ attachment: media }); else { socket.emit('chat:send', { to: target.id, attachment: media }); }
    }).catch(function (er) { tmp.remove(); window.toast(file.name + ': ' + er.message, 'error'); });
  }
  $('attachInput').addEventListener('change', function (e) { Array.prototype.forEach.call(e.target.files, sendFile); e.target.value = ''; });

  /* ── Pesan suara ── */
  var rec = null, chunks = [], recT = 0, recInt = null;
  function recUI(on) {
    $('recBar').classList.toggle('hidden', !on); $('recBar').classList.toggle('flex', on); $('sendForm').classList.toggle('hidden', on);
    clearInterval(recInt);
    if (on) { recT = Date.now(); recInt = setInterval(function () { var s = Math.floor((Date.now() - recT) / 1000); $('recTime').textContent = Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }, 250); }
  }
  $('micBtn').addEventListener('click', function () {
    if (!navigator.mediaDevices || !window.MediaRecorder) { window.toast('Perangkat ini belum mendukung rekam suara', 'error'); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : (MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '');
      rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); chunks = [];
      rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        var cancel = rec._cancel, type = rec.mimeType || 'audio/webm'; rec = null;
        if (cancel || !chunks.length) return;
        sendFile(new File([new Blob(chunks, { type: type })], 'pesan-suara.' + (type.indexOf('mp4') > -1 ? 'm4a' : 'webm'), { type: type }));
      };
      rec.start(); recUI(true);
    }).catch(function () { window.toast('Izin mikrofon ditolak', 'error'); });
  });
  $('recSend').addEventListener('click', function () { if (rec) { rec.stop(); recUI(false); } });
  $('recCancel').addEventListener('click', function () { if (rec) { rec._cancel = true; rec.stop(); recUI(false); } });

  /* ── Emoji ── */
  var EMOJI = '😀 😂 😍 🥰 😎 🤩 😭 😡 👍 👏 🙏 💪 🎉 🔥 ❤️ 💙 ⭐ 📚 ✏️ ⚽ 🎵 🎮 😴 🤔 🥳 😅 😇 🙌 👋 🌟 ✅ 💯'.split(' ');
  var pop = $('emojiPop');
  EMOJI.forEach(function (e) { var b = document.createElement('button'); b.type = 'button'; b.textContent = e; b.className = 'rounded hover:bg-slate-100 dark:hover:bg-slate-700'; b.onclick = function () { $('msgInput').value += e; $('msgInput').focus(); }; pop.appendChild(b); });
  $('emojiBtn').addEventListener('click', function (e) { e.stopPropagation(); pop.classList.toggle('hidden'); });
  document.addEventListener('click', function (e) { if (!pop.contains(e.target)) pop.classList.add('hidden'); });

  /* ── Mengetik ── */
  var typing = false, typeTimer = null;
  function stopTyping() { if (typing && active) socket.emit('chat:typing', { to: active.id, typing: false }); typing = false; clearTimeout(typeTimer); }
  $('msgInput').addEventListener('input', function () {
    if (!active) return;
    if (!typing) { typing = true; socket.emit('chat:typing', { to: active.id, typing: true }); }
    clearTimeout(typeTimer); typeTimer = setTimeout(stopTyping, 1500);
  });
  var remoteTimer = null;
  function showTyping(on) {
    var old = $('typingRow'); if (old) old.remove();
    $('roomStatus').textContent = on ? 'sedang mengetik…' : (active && active.online ? 'Online' : 'Offline');
    if (!on) return;
    var row = document.createElement('div'); row.id = 'typingRow'; row.className = 'flex';
    row.innerHTML = '<div class="typing flex gap-1 px-3.5 py-3 rounded-2xl rounded-bl-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"><span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span><span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span><span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span></div>';
    $('messages').appendChild(row); scrollDown();
  }

  /* ── Event realtime ── */
  socket.on('presence:list', function (ids) { contacts.forEach(function (c) { c.online = ids.indexOf(c.id) > -1; }); refreshDots(); });
  socket.on('presence', function (d) { var c = byId(d.userId); if (c) { c.online = d.online; refreshDots(); } });
  function refreshDots() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-dot]'), function (dot) { var c = byId(dot.dataset.dot); if (c) dot.className = 'absolute bottom-0 right-0 w-3 h-3 rounded-full ring-2 ring-white dark:ring-slate-900 ' + (c.online ? 'bg-emerald-500' : 'bg-slate-400'); });
    setStatus();
  }
  socket.on('chat:typing', function (d) {
    if (!active || d.from !== active.id) return;
    showTyping(d.typing); clearTimeout(remoteTimer); if (d.typing) remoteTimer = setTimeout(function () { showTyping(false); }, 4000);
  });
  socket.on('chat:message', function (m) {
    var other = m.from === ME ? m.to : m.from, c = byId(other); if (!c) return;
    c.last = { text: m.text, kind: m.attachment ? m.attachment.kind : '', mine: m.from === ME, at: m.at };
    if (active && active.id === other) {
      if (!msgs.some(function (x) { return x.id === m.id; })) { msgs.push(m); showTyping(false); add(m, true); }
      if (m.from !== ME) socket.emit('chat:read', { with: other });
    } else if (m.from !== ME) { c.unread = (c.unread || 0) + 1; window.bumpChat(1); window.toast('Pesan baru dari ' + c.name); }
    renderList();
  });
  socket.on('chat:read', function (d) {
    if (!active || d.by !== active.id) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-tick]'), function (t) { t.className = 'fa-solid fa-check-double text-sky-200'; });
  });

  renderList();
  var pre = D.open || location.hash.slice(1);
  if (pre && byId(pre)) openChat(pre);
})();
