'use strict';
/**
 * Sosmed SMPN 2 Dukuhwaru v2
 * Express + EJS + Socket.IO + penyimpanan JSON. Animasi: GSAP (lokal dari node_modules).
 */
const express = require('express');
const session = require('express-session');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const ejs = require('ejs');
const multer = require('multer');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e6 });
const PORT = process.env.PORT || 3000;
const MAX_MB = Number(process.env.UPLOAD_MAX_MB) || 60;
const DATA_DIR = path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
const TAGS = ['#InfoSekolah', '#OSIS', '#Ekskul', '#Prestasi', '#Santai'];
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* ───────────── JSON helper (atomik + backup bila rusak) ───────────── */
function readJSON(file, fallback = []) {
  const target = path.join(DATA_DIR, file);
  try {
    const raw = fs.readFileSync(target, 'utf8');
    return raw.trim() ? JSON.parse(raw) : fallback;
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    console.error(`[readJSON] ${file}:`, err.message);
    try { fs.copyFileSync(target, target + '.rusak.bak'); } catch (_) { /* abaikan */ }
    return fallback;
  }
}
function writeJSON(file, data) {
  const target = path.join(DATA_DIR, file);
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, target);
}

/* ───────────── Password (scrypt bawaan Node) ───────────── */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(pw, salt, 64);
  const real = Buffer.from(hash, 'hex');
  return real.length === test.length && crypto.timingSafeEqual(real, test);
}
const uid = (p) => p + crypto.randomBytes(5).toString('hex');

/* ───────────── Data awal: hanya akun admin ───────────── */
if (!fs.existsSync(path.join(DATA_DIR, 'users.json'))) {
  writeJSON('users.json', [{
    id: 'u1', username: 'admin', password: hashPassword('admin123'), name: 'Admin Sosmed', role: 'Admin / OSIS',
    bio: 'Akun resmi Sosmed SMPN 2 Dukuhwaru. Cerdas, Maju, Kompetitif.', avatar: '', banner: '',
    isVerified: true, isAdmin: true, saved: [], createdAt: new Date().toISOString()
  }]);
}
['posts.json', 'stories.json', 'messages.json'].forEach((f) => { if (!fs.existsSync(path.join(DATA_DIR, f))) writeJSON(f, []); });

/* ───────────── Helper tampilan ───────────── */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const INITIAL_BG = ['bg-brand-blue', 'bg-brand-red', 'bg-amber-500', 'bg-emerald-600', 'bg-violet-600'];
function avatar(u, cls = 'w-10 h-10 text-sm') {
  const name = (u && u.name) || '?';
  const ini = esc(name.trim().charAt(0).toUpperCase());
  const base = `${cls} rounded-full items-center justify-center font-bold text-white ${INITIAL_BG[name.charCodeAt(0) % INITIAL_BG.length]}`;
  if (u && u.avatar) {
    return `<img src="${esc(u.avatar)}" alt="" class="${cls} rounded-full object-cover bg-slate-200 shrink-0" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"><span class="${base} shrink-0" style="display:none">${ini}</span>`;
  }
  return `<span class="${base} shrink-0 inline-flex">${ini}</span>`;
}
const verified = (u) => (u && u.isVerified ? '<i class="fa-solid fa-circle-check text-sky-500 ml-1" title="Terverifikasi"></i>' : '');
function timeAgo(iso) {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'baru saja';
  if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  if (s < 604800) return `${Math.floor(s / 86400)} hari lalu`;
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}
function fmtSize(n) {
  n = Number(n) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}
const H = { avatar, verified, timeAgo, esc, fmtSize, TAGS };
const publicUser = (u) => ({ id: u.id, username: u.username, name: u.name, role: u.role, avatar: u.avatar || '', banner: u.banner || '', isVerified: !!u.isVerified });

/* ───────────── Upload (multer) ───────────── */
const KIND_EXT = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp'],
  video: ['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv', '3gp'],
  audio: ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus', 'weba']
};
const BLOCKED_EXT = new Set(['html', 'htm', 'xhtml', 'svg', 'js', 'mjs', 'cjs', 'php', 'exe', 'bat', 'cmd', 'sh', 'msi', 'com', 'scr', 'jar', 'vbs', 'ps1', 'dll']);
const extKind = (ext) => Object.keys(KIND_EXT).find((k) => KIND_EXT[k].includes(ext)) || 'file';
function safeExt(file) {
  let ext = path.extname(file.originalname || '').slice(1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
  if (file.mimetype === 'audio/webm') ext = 'weba';
  else if (file.mimetype === 'audio/mp4') ext = 'm4a';
  return ext || 'bin';
}
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + '.' + safeExt(file))
});
const upload = multer({
  storage, limits: { fileSize: MAX_MB * 1048576, files: 1 },
  fileFilter: (req, file, cb) => (BLOCKED_EXT.has(safeExt(file)) ? cb(new Error('Jenis file ini tidak diizinkan.')) : cb(null, true))
}).single('file');
const imageUpload = multer({
  storage, limits: { fileSize: 8 * 1048576, files: 2 },
  fileFilter: (req, file, cb) => (KIND_EXT.image.includes(safeExt(file)) && /^image\//.test(file.mimetype) ? cb(null, true) : cb(new Error('Hanya gambar JPG, PNG, WEBP, atau GIF.')))
}).fields([{ name: 'avatar', maxCount: 1 }, { name: 'banner', maxCount: 1 }]);

function fixName(name) {
  const fixed = Buffer.from(String(name || 'file'), 'latin1').toString('utf8');
  return (fixed.includes('\uFFFD') ? String(name) : fixed).slice(0, 120);
}
function cleanMedia(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 6).map((m) => {
    const mm = m && typeof m.url === 'string' && /^\/uploads\/([a-z0-9]{6,40})\.([a-z0-9]{1,8})$/i.exec(m.url);
    if (!mm || !fs.existsSync(path.join(UPLOAD_DIR, `${mm[1]}.${mm[2]}`))) return null;
    return { url: m.url, kind: extKind(mm[2].toLowerCase()), name: String(m.name || 'file').slice(0, 120), size: Number(m.size) || 0 };
  }).filter(Boolean);
}

/* ───────────── Middleware ───────────── */
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');
app.use(express.urlencoded({ extended: false, limit: '50kb' }));
app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => { req.body = req.body || {}; next(); });
app.use('/vendor/gsap', express.static(path.join(__dirname, 'node_modules', 'gsap', 'dist')));
app.use('/uploads', express.static(UPLOAD_DIR, {
  maxAge: '7d',
  setHeaders: (res, filePath) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const ext = path.extname(filePath).slice(1).toLowerCase();
    if (extKind(ext) === 'file') res.setHeader('Content-Disposition', 'attachment');
  }
}));
app.use(express.static(path.join(__dirname, 'public')));

const sessionMiddleware = session({
  name: 'sosmed.sid',
  secret: process.env.SESSION_SECRET || 'ganti-rahasia-ini-saat-produksi',
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 7 }
});
app.use(sessionMiddleware);
app.use((req, res, next) => {
  Object.assign(res.locals, H, { me: null, notifications: [], unreadChat: 0, active: '', q: '', error: null });
  next();
});

function buildNotifications(me, users, posts, limit = 6) {
  const find = (id) => users.find((u) => u.id === id) || { name: 'Seseorang' };
  const items = [];
  posts.filter((p) => p.userId === me.id).forEach((p) => {
    p.comments.filter((c) => c.userId !== me.id).forEach((c) => items.push({ at: c.createdAt, icon: 'fa-comment', text: `${find(c.userId).name} mengomentari postinganmu`, postId: p.id }));
    const others = p.likes.filter((id) => id !== me.id);
    if (others.length) items.push({ at: p.createdAt, icon: 'fa-heart', text: `${find(others[0]).name}${others.length > 1 ? ` dan ${others.length - 1} lainnya` : ''} menyukai postinganmu`, postId: p.id });
  });
  return items.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, limit);
}
function decoratePosts(list, users, me) {
  const find = (id) => users.find((u) => u.id === id) || { id, name: 'Pengguna dihapus', username: 'dihapus', role: '', isVerified: false };
  return list.map((p) => ({
    ...p, media: p.media || [], author: find(p.userId), liked: p.likes.includes(me.id), saved: (me.saved || []).includes(p.id),
    comments: p.comments.map((c) => ({ ...c, author: find(c.userId) }))
  }));
}
function renderPosts(list, users, me, backUrl = '/feed') {
  return Promise.all(decoratePosts(list, users, me).map((p) =>
    ejs.renderFile(path.join(__dirname, 'views/partials/post.ejs'), { ...H, p, me, backUrl })
  )).then((parts) => parts.join(''));
}
function selectPosts(o, me, users) {
  let list = readJSON('posts.json').sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  if (o.tag) list = list.filter((p) => p.tag === o.tag);
  if (o.user) list = list.filter((p) => p.userId === o.user);
  if (o.saved) list = list.filter((p) => (me.saved || []).includes(p.id));
  if (o.q) {
    const ql = o.q.toLowerCase();
    list = list.filter((p) => {
      const a = users.find((u) => u.id === p.userId);
      return p.text.toLowerCase().includes(ql) || (p.tag || '').toLowerCase().includes(ql) || (a && (a.name.toLowerCase().includes(ql) || a.username.includes(ql)));
    });
  }
  return list;
}
const parseOpts = (q) => ({
  q: String(q.q || '').trim().slice(0, 60),
  tag: TAGS.includes(q.tag) ? q.tag : '',
  user: String(q.user || '').slice(0, 30),
  saved: q.saved === '1'
});
const PAGE = 6;

function requireAuth(req, res, next) {
  const users = readJSON('users.json');
  const user = req.session.userId && users.find((u) => u.id === req.session.userId);
  if (!user) {
    const wantsJson = req.path.startsWith('/api/') || req.path === '/feed/more';
    return req.session.destroy(() => (wantsJson ? res.status(401).json({ error: 'Silakan login dulu.' }) : res.redirect('/login')));
  }
  req.user = user;
  res.locals.me = user;
  res.locals.notifications = buildNotifications(user, users, readJSON('posts.json'));
  res.locals.unreadChat = readJSON('messages.json').filter((m) => m.to === user.id && !m.readAt).length;
  next();
}
const requireAdmin = (req, res, next) => (req.user.isAdmin ? next() : res.status(403).render('error', { title: 'Akses ditolak', message: 'Halaman ini khusus admin.' }));
const attempts = new Map();
function loginLimited(ip) {
  const now = Date.now();
  const rec = (attempts.get(ip) || []).filter((t) => now - t < 10 * 60000);
  attempts.set(ip, rec);
  return rec.length >= 10;
}
const safeBack = (b, fb) => (typeof b === 'string' && b.startsWith('/') && !b.startsWith('//') ? b : fb);

/* ───────────── Autentikasi ───────────── */
app.get('/', (req, res) => res.redirect(req.session.userId ? '/feed' : '/login'));
app.get('/login', (req, res) => (req.session.userId ? res.redirect('/feed') : res.render('login', { title: 'Masuk', values: {} })));
app.post('/login', (req, res) => {
  const username = String(req.body.username || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (loginLimited(req.ip)) return res.status(429).render('login', { title: 'Masuk', values: { username }, error: 'Terlalu banyak percobaan. Coba lagi dalam 10 menit.' });
  const user = readJSON('users.json').find((u) => u.username === username);
  if (!user || !verifyPassword(password, user.password)) {
    attempts.get(req.ip).push(Date.now());
    return res.status(401).render('login', { title: 'Masuk', values: { username }, error: 'Username atau kata sandi salah.' });
  }
  req.session.regenerate((err) => {
    if (err) return res.redirect('/login');
    req.session.userId = user.id;
    res.redirect('/feed');
  });
});
app.get('/register', (req, res) => (req.session.userId ? res.redirect('/feed') : res.render('register', { title: 'Daftar', values: {} })));
app.post('/register', (req, res) => {
  const v = { username: String(req.body.username || '').trim().toLowerCase(), name: String(req.body.name || '').trim(), role: String(req.body.role || '').trim() || 'Siswa' };
  const password = String(req.body.password || '');
  const fail = (error) => res.status(400).render('register', { title: 'Daftar', values: v, error });
  if (!/^[a-z0-9_.]{3,20}$/.test(v.username)) return fail('Username 3–20 karakter: huruf kecil, angka, titik, atau garis bawah.');
  if (v.name.length < 2 || v.name.length > 40) return fail('Nama lengkap harus 2–40 karakter.');
  if (v.role.length > 30) return fail('Kelas/status maksimal 30 karakter.');
  if (password.length < 6) return fail('Kata sandi minimal 6 karakter.');
  if (password !== String(req.body.confirm || '')) return fail('Konfirmasi kata sandi tidak sama.');
  const users = readJSON('users.json');
  if (users.some((u) => u.username === v.username)) return fail('Username sudah dipakai. Pilih username lain.');
  const user = { id: uid('u'), username: v.username, password: hashPassword(password), name: v.name, role: v.role, bio: '', avatar: '', banner: '', isVerified: false, isAdmin: false, saved: [], createdAt: new Date().toISOString() };
  users.push(user);
  writeJSON('users.json', users);
  req.session.regenerate(() => { req.session.userId = user.id; res.redirect('/feed'); });
});
app.post('/logout', (req, res) => req.session.destroy(() => res.redirect('/login')));
app.get('/logout', (req, res) => req.session.destroy(() => res.redirect('/login')));

/* ───────────── Halaman utama ───────────── */
app.get('/feed', requireAuth, async (req, res) => {
  const users = readJSON('users.json');
  const o = parseOpts(req.query);
  const all = selectPosts(o, req.user, users);
  const first = all.slice(0, PAGE);
  const counts = {};
  readJSON('posts.json').forEach((p) => { if (p.tag) counts[p.tag] = (counts[p.tag] || 0) + 1; });
  res.render('feed', {
    title: 'Beranda', active: 'feed', q: o.q, tag: o.tag,
    postsHtml: await renderPosts(first, users, req.user), next: first.length, done: first.length >= all.length, total: all.length,
    foundUsers: o.q ? users.filter((u) => u.name.toLowerCase().includes(o.q.toLowerCase()) || u.username.includes(o.q.toLowerCase())).slice(0, 6) : [],
    trending: Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5),
    suggestions: users.filter((u) => u.id !== req.user.id).sort((a, b) => Number(b.isVerified) - Number(a.isVerified)).slice(0, 4),
    queryString: new URLSearchParams(Object.entries({ q: o.q, tag: o.tag }).filter(([, v]) => v)).toString()
  });
});
app.get('/feed/more', requireAuth, async (req, res) => {
  const users = readJSON('users.json');
  const all = selectPosts(parseOpts(req.query), req.user, users);
  const off = Math.max(0, parseInt(req.query.offset, 10) || 0);
  const slice = all.slice(off, off + PAGE);
  res.json({ html: await renderPosts(slice, users, req.user, safeBack(req.query.back, '/feed')), next: off + slice.length, done: off + slice.length >= all.length });
});

app.get('/explore', requireAuth, (req, res) => {
  const users = readJSON('users.json');
  const q = String(req.query.q || '').trim().slice(0, 60).toLowerCase();
  let list = readJSON('posts.json').filter((p) => (p.media || []).some((m) => m.kind === 'image' || m.kind === 'video'));
  if (q) list = list.filter((p) => p.text.toLowerCase().includes(q) || (p.tag || '').toLowerCase().includes(q));
  list = list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 60);
  const items = list.map((p) => ({ id: p.id, m: p.media.find((m) => m.kind === 'image' || m.kind === 'video'), likes: p.likes.length, comments: p.comments.length, multi: p.media.length > 1 }));
  const people = users.filter((u) => !q || u.name.toLowerCase().includes(q) || u.username.includes(q)).slice(0, 12);
  res.render('explore', { title: 'Jelajah', active: 'explore', items, people, searchTerm: q });
});

app.get('/reels', requireAuth, (req, res) => {
  const users = readJSON('users.json');
  const list = readJSON('posts.json').filter((p) => (p.media || []).some((m) => m.kind === 'video')).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 30);
  res.render('reels', { title: 'Reels', active: 'reels', reels: decoratePosts(list, users, req.user).map((p) => ({ ...p, video: p.media.find((m) => m.kind === 'video') })) });
});

app.get('/notifications', requireAuth, (req, res) => {
  res.render('notifications', { title: 'Notifikasi', active: 'notifications', items: buildNotifications(req.user, readJSON('users.json'), readJSON('posts.json'), 60) });
});
app.get('/saved', requireAuth, async (req, res) => {
  const users = readJSON('users.json');
  const all = selectPosts({ saved: true }, req.user, users);
  const first = all.slice(0, PAGE);
  res.render('saved', { title: 'Tersimpan', active: 'saved', postsHtml: await renderPosts(first, users, req.user, '/saved'), next: first.length, done: first.length >= all.length, total: all.length });
});
app.get('/post/:id', requireAuth, async (req, res) => {
  const users = readJSON('users.json');
  const post = readJSON('posts.json').find((p) => p.id === req.params.id);
  if (!post) return res.status(404).render('error', { title: 'Tidak ditemukan', message: 'Postingan sudah dihapus atau tidak ada.' });
  res.render('postdetail', { title: 'Postingan', active: '', postHtml: await renderPosts([post], users, req.user, `/post/${post.id}`) });
});
app.get('/settings', requireAuth, (req, res) => res.render('settings', { title: 'Pengaturan', active: 'settings', ok: req.query.ok || '', pwError: req.query.err || '' }));
app.post('/settings/password', requireAuth, (req, res) => {
  const cur = String(req.body.current || ''), next = String(req.body.next || '');
  if (!verifyPassword(cur, req.user.password)) return res.redirect('/settings?err=' + encodeURIComponent('Kata sandi lama salah.'));
  if (next.length < 6) return res.redirect('/settings?err=' + encodeURIComponent('Kata sandi baru minimal 6 karakter.'));
  const users = readJSON('users.json');
  users.find((u) => u.id === req.user.id).password = hashPassword(next);
  writeJSON('users.json', users);
  res.redirect('/settings?ok=1');
});

/* ───────────── Admin ───────────── */
app.get('/admin', requireAuth, requireAdmin, (req, res) => {
  const users = readJSON('users.json'), posts = readJSON('posts.json');
  res.render('admin', { title: 'Admin', active: 'admin', users, stats: { users: users.length, posts: posts.length, stories: readJSON('stories.json').length, messages: readJSON('messages.json').length, online: online.size } });
});
app.post('/admin/users/:id/verify', requireAuth, requireAdmin, (req, res) => {
  const users = readJSON('users.json');
  const u = users.find((x) => x.id === req.params.id);
  if (u) { u.isVerified = !u.isVerified; writeJSON('users.json', users); }
  res.redirect('/admin');
});
app.post('/admin/users/:id/delete', requireAuth, requireAdmin, (req, res) => {
  const id = req.params.id;
  if (id !== req.user.id) {
    writeJSON('users.json', readJSON('users.json').filter((u) => u.id !== id));
    writeJSON('posts.json', readJSON('posts.json').filter((p) => p.userId !== id));
    writeJSON('stories.json', readJSON('stories.json').filter((s) => s.userId !== id));
    writeJSON('messages.json', readJSON('messages.json').filter((m) => m.from !== id && m.to !== id));
  }
  res.redirect('/admin');
});

/* ───────────── Upload & Postingan (API) ───────────── */
app.post('/api/upload', requireAuth, (req, res) => {
  upload(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? `Ukuran file maksimal ${MAX_MB} MB.` : (err.message || 'Upload gagal.') });
    if (!req.file) return res.status(400).json({ error: 'Tidak ada file.' });
    const ext = path.extname(req.file.filename).slice(1);
    res.json({ url: '/uploads/' + req.file.filename, kind: extKind(ext), name: fixName(req.file.originalname), size: req.file.size });
  });
});

app.post('/api/posts', requireAuth, async (req, res) => {
  const text = String(req.body.text || '').trim();
  const tag = TAGS.includes(req.body.tag) ? req.body.tag : '';
  const media = cleanMedia(req.body.media);
  if (text.length > 500) return res.status(400).json({ error: 'Teks maksimal 500 karakter.' });
  if (!text && !media.length) return res.status(400).json({ error: 'Tulis sesuatu atau lampirkan media.' });
  const post = { id: uid('p'), userId: req.user.id, text, tag, media, likes: [], comments: [], createdAt: new Date().toISOString() };
  const posts = readJSON('posts.json'); posts.push(post); writeJSON('posts.json', posts);
  io.emit('feed:new', { id: post.id, userId: req.user.id });
  res.json({ ok: true, html: await renderPosts([post], readJSON('users.json'), req.user) });
});
app.post('/api/posts/:id/delete', requireAuth, (req, res) => {
  const posts = readJSON('posts.json');
  const post = posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Tidak ditemukan.' });
  if (post.userId !== req.user.id && !req.user.isAdmin) return res.status(403).json({ error: 'Bukan postinganmu.' });
  writeJSON('posts.json', posts.filter((p) => p.id !== post.id));
  res.json({ ok: true });
});
app.post('/api/posts/:id/like', requireAuth, (req, res) => {
  const posts = readJSON('posts.json');
  const post = posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Tidak ditemukan.' });
  const i = post.likes.indexOf(req.user.id);
  if (i === -1) post.likes.push(req.user.id); else post.likes.splice(i, 1);
  writeJSON('posts.json', posts);
  if (i === -1 && post.userId !== req.user.id) io.to('u:' + post.userId).emit('notify', { text: `${req.user.name} menyukai postinganmu`, postId: post.id, icon: 'fa-heart' });
  res.json({ liked: i === -1, count: post.likes.length });
});
app.post('/api/posts/:id/save', requireAuth, (req, res) => {
  const users = readJSON('users.json');
  const u = users.find((x) => x.id === req.user.id);
  u.saved = u.saved || [];
  const i = u.saved.indexOf(req.params.id);
  if (i === -1) u.saved.push(req.params.id); else u.saved.splice(i, 1);
  writeJSON('users.json', users);
  res.json({ saved: i === -1 });
});
app.post('/api/posts/:id/comment', requireAuth, async (req, res) => {
  const text = String(req.body.text || '').trim();
  const posts = readJSON('posts.json');
  const post = posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Tidak ditemukan.' });
  if (!text || text.length > 300) return res.status(400).json({ error: 'Komentar 1–300 karakter.' });
  const c = { id: uid('c'), userId: req.user.id, text, createdAt: new Date().toISOString() };
  post.comments.push(c); writeJSON('posts.json', posts);
  if (post.userId !== req.user.id) io.to('u:' + post.userId).emit('notify', { text: `${req.user.name} mengomentari postinganmu`, postId: post.id, icon: 'fa-comment' });
  const html = await ejs.renderFile(path.join(__dirname, 'views/partials/comment.ejs'), { ...H, c: { ...c, author: req.user } });
  res.json({ ok: true, html, count: post.comments.length });
});

/* ───────────── Story ───────────── */
const DAY = 864e5;
function liveStories() {
  const all = readJSON('stories.json');
  const live = all.filter((s) => Date.now() - new Date(s.createdAt) < DAY);
  if (live.length !== all.length) writeJSON('stories.json', live);
  return live;
}
app.get('/api/stories', requireAuth, (req, res) => {
  const users = readJSON('users.json');
  const groups = {};
  liveStories().sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)).forEach((s) => {
    const u = users.find((x) => x.id === s.userId);
    if (!u) return;
    (groups[u.id] = groups[u.id] || { user: publicUser(u), stories: [] }).stories.push({
      id: s.id, media: s.media, caption: s.caption, createdAt: s.createdAt, seen: s.viewers.includes(req.user.id), views: s.userId === req.user.id ? s.viewers.length : null
    });
  });
  const out = Object.values(groups).map((g) => ({ ...g, seen: g.stories.every((s) => s.seen), latest: g.stories[g.stories.length - 1].createdAt }));
  out.sort((a, b) => (b.user.id === req.user.id) - (a.user.id === req.user.id) || Number(a.seen) - Number(b.seen) || new Date(b.latest) - new Date(a.latest));
  res.json(out);
});
app.post('/api/stories', requireAuth, (req, res) => {
  const media = cleanMedia([req.body.media])[0];
  if (!media || !['image', 'video'].includes(media.kind)) return res.status(400).json({ error: 'Story harus berupa foto atau video.' });
  const stories = readJSON('stories.json');
  stories.push({ id: uid('s'), userId: req.user.id, media, caption: String(req.body.caption || '').trim().slice(0, 150), viewers: [], createdAt: new Date().toISOString() });
  writeJSON('stories.json', stories);
  io.emit('story:new', { userId: req.user.id });
  res.json({ ok: true });
});
app.post('/api/stories/:id/view', requireAuth, (req, res) => {
  const stories = readJSON('stories.json');
  const s = stories.find((x) => x.id === req.params.id);
  if (s && s.userId !== req.user.id && !s.viewers.includes(req.user.id)) { s.viewers.push(req.user.id); writeJSON('stories.json', stories); }
  res.json({ ok: true });
});
app.post('/api/stories/:id/delete', requireAuth, (req, res) => {
  const stories = readJSON('stories.json');
  const s = stories.find((x) => x.id === req.params.id);
  if (s && (s.userId === req.user.id || req.user.isAdmin)) writeJSON('stories.json', stories.filter((x) => x.id !== s.id));
  io.emit('story:new', {});
  res.json({ ok: true });
});

/* ───────────── Profil ───────────── */
app.get('/profile', requireAuth, (req, res) => res.redirect(`/profile/${req.user.username}`));
app.get('/profile/:username', requireAuth, async (req, res) => {
  const users = readJSON('users.json');
  const profile = users.find((u) => u.username === String(req.params.username).toLowerCase());
  if (!profile) return res.status(404).render('error', { title: 'Tidak ditemukan', message: 'Pengguna tidak ditemukan.' });
  const all = selectPosts({ user: profile.id }, req.user, users);
  const first = all.slice(0, PAGE);
  const mediaItems = all.filter((p) => p.media.some((m) => m.kind === 'image' || m.kind === 'video')).slice(0, 60)
    .map((p) => ({ id: p.id, m: p.media.find((m) => m.kind === 'image' || m.kind === 'video') }));
  res.render('profile', {
    title: profile.name, active: profile.id === req.user.id ? 'profile' : '', profile, isOwn: profile.id === req.user.id,
    postsHtml: await renderPosts(first, users, req.user, `/profile/${profile.username}`), next: first.length, done: first.length >= all.length,
    count: all.length, likesReceived: all.reduce((n, p) => n + p.likes.length, 0), mediaItems, err: req.query.err || ''
  });
});
app.post('/profile/edit', requireAuth, (req, res) => {
  imageUpload(req, res, (err) => {
    const back = `/profile/${req.user.username}`;
    if (err) return res.redirect(`${back}?err=${encodeURIComponent(err.code === 'LIMIT_FILE_SIZE' ? 'Gambar maksimal 8 MB.' : err.message)}`);
    const users = readJSON('users.json');
    const u = users.find((x) => x.id === req.user.id);
    const name = String(req.body.name || '').trim();
    if (name.length >= 2 && name.length <= 40) u.name = name;
    u.role = String(req.body.role || '').trim().slice(0, 30) || u.role;
    u.bio = String(req.body.bio || '').trim().slice(0, 200);
    const f = req.files || {};
    if (f.avatar && f.avatar[0]) u.avatar = '/uploads/' + f.avatar[0].filename; else if (req.body.removeAvatar) u.avatar = '';
    if (f.banner && f.banner[0]) u.banner = '/uploads/' + f.banner[0].filename; else if (req.body.removeBanner) u.banner = '';
    writeJSON('users.json', users);
    res.redirect(back);
  });
});

/* ───────────── Chat ───────────── */
const online = new Map(); // userId -> Set(socket.id)
app.get('/chat', requireAuth, (req, res) => {
  const msgs = readJSON('messages.json');
  const contacts = readJSON('users.json').filter((u) => u.id !== req.user.id).map((u) => {
    const mine = msgs.filter((m) => (m.from === u.id && m.to === req.user.id) || (m.from === req.user.id && m.to === u.id));
    const last = mine[mine.length - 1];
    return { ...publicUser(u), online: online.has(u.id), unread: mine.filter((m) => m.from === u.id && !m.readAt).length, last: last ? { text: last.text, kind: last.attachment ? last.attachment.kind : '', mine: last.from === req.user.id, at: last.at } : null };
  }).sort((a, b) => new Date(b.last ? b.last.at : 0) - new Date(a.last ? a.last.at : 0));
  res.render('chat', { title: 'Chat', active: 'chat', chatData: JSON.stringify({ me: req.user.id, contacts, open: String(req.query.u || '') }).replace(/</g, '\\u003c') });
});
app.get('/api/chat/:id', requireAuth, (req, res) => {
  const me = req.user.id, other = req.params.id;
  const list = readJSON('messages.json').filter((m) => (m.from === me && m.to === other) || (m.from === other && m.to === me));
  res.json(list.slice(-100));
});

io.engine.use(sessionMiddleware);
io.use((socket, next) => {
  const sess = socket.request.session;
  const user = sess && sess.userId && readJSON('users.json').find((u) => u.id === sess.userId);
  if (!user) return next(new Error('unauthorized'));
  socket.userId = user.id;
  next();
});
io.on('connection', (socket) => {
  const me = socket.userId;
  socket.join('u:' + me);
  if (!online.has(me)) { online.set(me, new Set()); io.emit('presence', { userId: me, online: true }); }
  online.get(me).add(socket.id);
  socket.emit('presence:list', [...online.keys()]);

  socket.on('chat:send', (data, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const to = String((data && data.to) || '');
    const text = String((data && data.text) || '').trim().slice(0, 1000);
    const att = data && data.attachment ? cleanMedia([data.attachment])[0] : null;
    if (to === me || !readJSON('users.json').some((u) => u.id === to)) return reply({ error: 'Penerima tidak valid.' });
    if (!text && !att) return reply({ error: 'Pesan kosong.' });
    const msg = { id: uid('m'), from: me, to, text, attachment: att || null, at: new Date().toISOString(), readAt: null };
    const all = readJSON('messages.json'); all.push(msg); writeJSON('messages.json', all);
    io.to('u:' + to).to('u:' + me).emit('chat:message', msg);
    reply({ ok: true });
  });
  socket.on('chat:typing', (d) => { if (d && d.to) io.to('u:' + String(d.to)).emit('chat:typing', { from: me, typing: !!d.typing }); });
  socket.on('chat:read', (d) => {
    const other = String((d && d.with) || '');
    const all = readJSON('messages.json');
    let changed = false;
    all.forEach((m) => { if (m.from === other && m.to === me && !m.readAt) { m.readAt = new Date().toISOString(); changed = true; } });
    if (changed) { writeJSON('messages.json', all); io.to('u:' + other).emit('chat:read', { by: me }); }
  });
  socket.on('disconnect', () => {
    const set = online.get(me);
    if (!set) return;
    set.delete(socket.id);
    if (!set.size) { online.delete(me); io.emit('presence', { userId: me, online: false }); }
  });
});

/* ───────────── 404 & error ───────────── */
app.use((req, res) => res.status(404).render('error', { title: 'Tidak ditemukan', message: 'Halaman yang kamu cari tidak ada.' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.error(err);
  if (req.path.startsWith('/api/')) return res.status(500).json({ error: 'Terjadi kesalahan di server.' });
  res.status(500).render('error', { title: 'Terjadi kesalahan', message: 'Ada masalah di server. Coba lagi sebentar.' });
});

server.listen(PORT, () => console.log(`Sosmed SMPN 2 Dukuhwaru berjalan di http://localhost:${PORT}`));
