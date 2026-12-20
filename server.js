// CineVerse 3D server. No npm install needed: Node.js 18+ only.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA, 'bookings.json');

// ---------- config (.env) ----------
try {
  for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2] && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* .env is optional */ }

const TMDB = process.env.TMDB_API_KEY || '';
const GOOGLE = process.env.GOOGLE_PLACES_API_KEY || '';
const RZP_ID = process.env.RAZORPAY_KEY_ID || '';
const RZP_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
// Test keys only: shows and seats here are demo data, so real money must never be taken.
const RZP_ON = RZP_ID.startsWith('rzp_test_') && !!RZP_SECRET;
if (RZP_ID && !RZP_ID.startsWith('rzp_test_')) {
  console.log('! Only Razorpay TEST keys (rzp_test_...) are accepted. Using demo payment.');
}
const BASE_PORT = Number(process.env.PORT) || 3000;
const UA = 'CineVerse3D-demo/1.0 (local student/demo project)';

// ---------- storage ----------
let bookings = [];
try { bookings = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
catch (e) {
  if (e.code !== 'ENOENT') {
    console.log('! bookings.json was unreadable; keeping a copy as bookings.broken.json');
    fs.copyFileSync(DB_FILE, path.join(DATA, 'bookings.broken.json'));
  }
}
function save() {
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(bookings, null, 2));
  fs.renameSync(DB_FILE + '.tmp', DB_FILE);
}
const shows = new Map();   // showId -> show
const holds = new Map();   // holdId -> {showId, seats, expires, total, orderId}
const HOLD_MS = 5 * 60 * 1000;

// ---------- helpers ----------
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg, status = 400) => { throw new HttpError(status, msg); };

function seeded(str) {
  let h = crypto.createHash('sha256').update(str).digest().readUInt32LE(0);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
async function getJSON(url, opts = {}, ms = 12000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(ms), headers: { 'User-Agent': UA, Accept: 'application/json', ...opts.headers } });
  if (!res.ok) throw new Error(`${new URL(url).host} replied ${res.status}`);
  return res.json();
}
function km(a, b, c, d) {
  const r = (x) => (x * Math.PI) / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ---------- theatres ----------
const theatreCache = new Map();

async function googleTheatres(lat, lon) {
  const data = await getJSON('https://places.googleapis.com/v1/places:searchNearby', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': GOOGLE,
      'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.rating',
    },
    body: JSON.stringify({
      includedTypes: ['movie_theater'], maxResultCount: 20, rankPreference: 'DISTANCE',
      locationRestriction: { circle: { center: { latitude: lat, longitude: lon }, radius: 25000 } },
    }),
  });
  return (data.places || []).map((p) => ({
    id: 'g-' + p.id, name: p.displayName?.text || 'Cinema', address: p.formattedAddress || '',
    lat: p.location.latitude, lon: p.location.longitude, rating: p.rating || null,
  }));
}

async function osmTheatres(lat, lon) {
  const mirrors = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ];
  let lastError, answered = false;
  for (const radius of [8000, 25000, 60000]) {
    const q = `[out:json][timeout:20];nwr["amenity"="cinema"](around:${radius},${lat},${lon});out center tags 60;`;
    for (const url of mirrors) {
      try {
        const data = await getJSON(url, { method: 'POST', body: new URLSearchParams({ data: q }) }, 22000);
        answered = true;
        const list = (data.elements || []).filter((e) => e.tags?.name).map((e) => {
          const t = e.tags;
          return {
            id: `o-${e.type}-${e.id}`, name: t['name:en'] || t.name,
            address: [t['addr:housenumber'], t['addr:street'], t['addr:suburb'], t['addr:city']].filter(Boolean).join(', '),
            lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon, rating: null,
          };
        });
        if (list.length) return list;
        break; // empty result: widen the radius
      } catch (e) { lastError = e; }
    }
  }
  if (!answered && lastError) throw lastError;
  return [];
}

async function theatres(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) bad('Invalid location');
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const hit = theatreCache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.value;
  let list, source;
  if (GOOGLE) {
    try { list = await googleTheatres(lat, lon); source = 'Google Places'; }
    catch (e) { console.log('! Google Places failed:', e.message); }
  }
  if (!list?.length) {
    try { list = await osmTheatres(lat, lon); source = 'OpenStreetMap'; }
    catch (e) { bad('Theatre search is unreachable right now (' + e.message + '). Try again, or use the sample theatres.', 502); }
  }
  list = list.map((t) => ({ ...t, km: Math.round(km(lat, lon, t.lat, t.lon) * 10) / 10 })).sort((a, b) => a.km - b.km).slice(0, 25);
  const value = { source, theatres: list };
  if (list.length) theatreCache.set(key, { at: Date.now(), value });
  return value;
}

// ---------- movies ----------
const SAMPLE_MOVIES = [
  { id: 's1', title: 'Neon Monsoon', lang: 'Hindi', rating: 8.1, overview: 'A courier races across a flooded city with a secret drive.', hue: 265 },
  { id: 's2', title: 'The Last Projectionist', lang: 'English', rating: 7.8, overview: 'An old cinema hides one reel nobody was meant to see.', hue: 20 },
  { id: 's3', title: 'Kadal Kural', lang: 'Tamil', rating: 8.4, overview: 'A fisherman follows a mysterious radio voice out to sea.', hue: 195 },
  { id: 's4', title: 'Orbit Nine', lang: 'English', rating: 7.2, overview: 'A repair crew finds their station is no longer alone.', hue: 225 },
  { id: 's5', title: 'Vetagadu Returns', lang: 'Telugu', rating: 7.6, overview: 'A retired tracker is pulled back into the forest.', hue: 130 },
  { id: 's6', title: 'Paper Kites', lang: 'Malayalam', rating: 8.0, overview: 'Three friends reunite for one unfinished summer.', hue: 340 },
];
let movieCache = null;

async function tmdb(pathName, params = {}) {
  const url = new URL('https://api.themoviedb.org/3' + pathName);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const headers = {};
  if (TMDB.startsWith('eyJ')) headers.Authorization = 'Bearer ' + TMDB; // v4 token
  else url.searchParams.set('api_key', TMDB);
  return getJSON(url.href, { headers });
}

async function movies() {
  const today = localDate();
  if (movieCache && movieCache.date === today) return movieCache.value;
  let value = { source: 'sample', movies: SAMPLE_MOVIES };
  if (TMDB) {
    try {
      const from = new Date(); from.setDate(from.getDate() - 45);
      const langs = { hi: 'Hindi', en: 'English', ta: 'Tamil', te: 'Telugu', ml: 'Malayalam', kn: 'Kannada' };
      const pages = await Promise.all(Object.keys(langs).map((l) => tmdb('/discover/movie', {
        region: process.env.REGION || 'IN', with_original_language: l, with_release_type: '2|3',
        'release_date.gte': localDate(from), 'release_date.lte': today, sort_by: 'popularity.desc',
      })));
      const list = pages.flatMap((p) => (p.results || []).filter((m) => m.poster_path).slice(0, 4).map((m) => ({
        id: 't' + m.id, title: m.title, lang: langs[m.original_language] || m.original_language,
        rating: Math.round(m.vote_average * 10) / 10, overview: m.overview,
        poster: 'https://image.tmdb.org/t/p/w342' + m.poster_path,
        backdrop: m.backdrop_path ? 'https://image.tmdb.org/t/p/w1280' + m.backdrop_path : null,
      })));
      if (list.length) value = { source: 'TMDB', movies: list };
    } catch (e) { console.log('! TMDB failed, using sample movies:', e.message); return value; }
  }
  movieCache = { date: today, value };
  return value;
}

async function trailer(id) {
  if (!TMDB || !/^t\d+$/.test(id)) return { key: null };
  const data = await tmdb(`/movie/${id.slice(1)}/videos`);
  const v = (data.results || []).find((x) => x.site === 'YouTube' && x.type === 'Trailer') || (data.results || []).find((x) => x.site === 'YouTube');
  return { key: v?.key || null };
}

// ---------- shows & seats ----------
const ROWS = 'ABCDEFGHIJKL';
const PER_ROW = 16;
const tierOf = (row) => (row < 4 ? 'classic' : row < 9 ? 'prime' : 'recliner'); // row A is nearest the screen
const SLOTS = ['09:15', '10:45', '12:30', '14:15', '16:00', '17:45', '19:15', '20:30', '21:45', '22:45', '23:30'];

async function showsFor(theatre, day) {
  const id = String(theatre?.id || '').slice(0, 120);
  const name = String(theatre?.name || '').slice(0, 120);
  if (!id || !name) bad('Theatre missing');
  const d = new Date(); if (day === 1) d.setDate(d.getDate() + 1);
  const date = localDate(d);
  const { movies: all, source } = await movies();
  const rnd = seeded(id + date);
  const picked = [...all].sort((a, b) => seeded(id + date + a.id)() - seeded(id + date + b.id)()).slice(0, 5);
  const bump = Math.floor(rnd() * 4) * 10;
  const out = picked.map((movie, i) => {
    let times = SLOTS.filter((_, s) => (s + i) % picked.length === 0 || (s + i * 2) % 7 === 0);
    if (!times.includes(SLOTS[SLOTS.length - 1 - i])) times.push(SLOTS[SLOTS.length - 1 - i]);
    times.sort();
    return {
      movie,
      shows: times.map((time) => {
        const showId = crypto.createHash('sha1').update([id, date, time, movie.id].join('|')).digest('hex').slice(0, 16);
        const show = {
          id: showId, theatreId: id, theatreName: name, movieId: movie.id, movieTitle: movie.title, date, time,
          screen: 'Screen ' + (1 + (i % 4)), format: ['2D', '3D', 'IMAX 2D', '2D', '4K Laser'][i % 5],
          startsAt: new Date(`${date}T${time}:00`).getTime(),
          prices: { classic: 160 + bump, prime: 230 + bump, recliner: 370 + bump },
        };
        shows.set(showId, show);
        return { ...show, past: show.startsAt <= Date.now() };
      }),
    };
  });
  return { date, movieSource: source, listings: out };
}

function getShow(id) {
  const s = shows.get(String(id));
  if (!s) bad('This show has expired. Please pick the theatre again.', 404);
  if (s.startsAt <= Date.now()) bad('This show has already started.', 409);
  return s;
}

function takenSeats(showId, ignoreHold) {
  const taken = new Set();
  const rnd = seeded(showId);
  const fill = 0.12 + rnd() * 0.3; // demo "already sold" seats
  for (const r of ROWS) for (let n = 1; n <= PER_ROW; n++) if (rnd() < fill) taken.add(r + n);
  for (const b of bookings) if (b.showId === showId && b.status === 'CONFIRMED') b.seats.forEach((s) => taken.add(s));
  for (const [hid, h] of holds) {
    if (h.expires < Date.now()) holds.delete(hid);
    else if (h.showId === showId && hid !== ignoreHold) h.seats.forEach((s) => taken.add(s));
  }
  return taken;
}

function quote(show, seats) {
  const tickets = seats.reduce((sum, s) => sum + show.prices[tierOf(ROWS.indexOf(s[0]))], 0);
  const fee = seats.length * 30;
  const gst = Math.round(fee * 0.18 * 100) / 100;
  return { tickets, fee, gst, total: Math.round((tickets + fee + gst) * 100) / 100 };
}

async function createHold(body) {
  const show = getShow(body.showId);
  const seats = [...new Set(Array.isArray(body.seats) ? body.seats.map(String) : [])];
  if (!seats.length || seats.length > 10) bad('Choose between 1 and 10 seats');
  if (!seats.every((s) => /^[A-L]([1-9]|1[0-6])$/.test(s))) bad('Invalid seat');
  const old = String(body.holdId || '');
  const taken = takenSeats(show.id, old);
  const gone = seats.filter((s) => taken.has(s));
  if (gone.length) bad('Seat ' + gone.join(', ') + ' was just taken. Please choose another.', 409);
  holds.delete(old);
  const holdId = crypto.randomUUID();
  const price = quote(show, seats);
  const hold = { showId: show.id, seats, expires: Date.now() + HOLD_MS, price, orderId: null };
  holds.set(holdId, hold);
  let razorpay = null;
  if (RZP_ON) {
    try {
      const order = await getJSON('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(`${RZP_ID}:${RZP_SECRET}`).toString('base64') },
        body: JSON.stringify({ amount: Math.round(price.total * 100), currency: 'INR', receipt: holdId.slice(0, 36) }),
      });
      hold.orderId = order.id;
      razorpay = { key: RZP_ID, orderId: order.id, amount: order.amount };
    } catch (e) {
      holds.delete(holdId);
      bad('Razorpay test order failed: ' + e.message + '. Check the keys in .env.', 502);
    }
  }
  return { holdId, expires: hold.expires, price, razorpay };
}

function confirm(body) {
  const holdId = String(body.holdId || '');
  const hold = holds.get(holdId);
  if (!hold || hold.expires < Date.now()) bad('Your 5 minute seat hold expired. Please select seats again.', 410);
  const show = getShow(hold.showId);
  const name = String(body.name || '').trim().slice(0, 60);
  const contact = String(body.contact || '').trim().slice(0, 80);
  if (name.length < 2) bad('Enter your name');
  if (!/^\S+@\S+\.\S+$/.test(contact) && !/^\+?[0-9 ]{10,15}$/.test(contact)) bad('Enter a valid email or phone number');
  let payment = { mode: 'demo' };
  if (hold.orderId) {
    const expected = crypto.createHmac('sha256', RZP_SECRET).update(`${hold.orderId}|${body.paymentId}`).digest('hex');
    const got = Buffer.from(String(body.signature || ''));
    if (got.length !== expected.length || !crypto.timingSafeEqual(got, Buffer.from(expected))) bad('Payment could not be verified', 402);
    payment = { mode: 'razorpay-test', paymentId: String(body.paymentId) };
  }
  const booking = {
    id: 'CV' + crypto.randomBytes(5).toString('hex').toUpperCase(),
    token: crypto.randomBytes(16).toString('hex'),
    status: 'CONFIRMED', demo: true, createdAt: new Date().toISOString(),
    showId: show.id, theatre: show.theatreName, movie: show.movieTitle, date: show.date, time: show.time,
    startsAt: show.startsAt, screen: show.screen, format: show.format,
    seats: hold.seats, price: hold.price, name, contact, payment,
  };
  bookings.push(booking);
  try { save(); } catch (e) { bookings.pop(); throw e; }
  holds.delete(holdId);
  return booking;
}

// Bookings are only readable/cancellable with the secret token given to the browser that made them.
function findBooking(ref) {
  const b = bookings.find((x) => x.id === ref?.id && x.token === ref?.token);
  if (!b) bad('Booking not found', 404);
  return b;
}

// ---------- HTTP ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.txt': 'text/plain', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.png': 'image/png' };

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  // Requiring JSON blocks other websites from posting to this local server.
  if (!String(req.headers['content-type']).startsWith('application/json')) bad('JSON required', 415);
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 1e5) { reject(new HttpError(413, 'Too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(raw || '{}') || {}); } catch { reject(new HttpError(400, 'Bad JSON')); } });
    req.on('error', reject);
  });
}

async function api(req, res, url) {
  const p = url.pathname, q = url.searchParams;
  if (req.method === 'GET') {
    if (p === '/api/config') return send(res, 200, { payment: RZP_ON ? 'razorpay-test' : 'demo', tmdb: !!TMDB, google: !!GOOGLE });
    if (p === '/api/theatres') return send(res, 200, await theatres(parseFloat(q.get('lat')), parseFloat(q.get('lon'))));
    if (p === '/api/geocode') {
      const text = (q.get('q') || '').slice(0, 100);
      if (text.length < 2) bad('Type a city or area');
      const data = await getJSON('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(text));
      if (!data.length) bad('Place not found', 404);
      return send(res, 200, { lat: +data[0].lat, lon: +data[0].lon, label: data[0].display_name });
    }
    if (p === '/api/trailer') return send(res, 200, await trailer(q.get('id') || ''));
    if (p === '/api/seats') {
      const show = getShow(q.get('show'));
      return send(res, 200, { taken: [...takenSeats(show.id, q.get('hold'))] });
    }
  }
  if (req.method === 'POST') {
    const body = await readBody(req);
    if (p === '/api/shows') return send(res, 200, await showsFor(body.theatre, body.day));
    if (p === '/api/hold') return send(res, 200, await createHold(body));
    if (p === '/api/release') { holds.delete(String(body.holdId)); return send(res, 200, { ok: true }); }
    if (p === '/api/book') return send(res, 200, confirm(body));
    if (p === '/api/mybookings') {
      const refs = Array.isArray(body.refs) ? body.refs.slice(0, 100) : [];
      return send(res, 200, bookings.filter((b) => refs.some((r) => r?.id === b.id && r?.token === b.token)));
    }
    if (p === '/api/cancel') {
      const b = findBooking(body);
      if (b.startsAt <= Date.now()) bad('The show has already started', 409);
      if (b.status !== 'CANCELLED') { b.status = 'CANCELLED'; save(); }
      return send(res, 200, b);
    }
  }
  bad('Not found', 404);
}

const server = http.createServer(async (req, res) => {
  try {
    const host = String(req.headers.host || '').replace(/:\d+$/, '');
    if (host !== 'localhost' && host !== '127.0.0.1') bad('Forbidden', 403);
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).slice(1);
    const file = path.resolve(PUBLIC, rel);
    if (!file.startsWith(PUBLIC + path.sep)) bad('Forbidden', 403);
    const stat = await fs.promises.stat(file).catch(() => null);
    if (!stat?.isFile()) bad('Not found', 404);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    if (!e.status) console.error(e);
    if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Server error: ' + e.message });
  }
});

let port = BASE_PORT;
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && port < BASE_PORT + 20) server.listen(++port, '127.0.0.1');
  else throw e;
});
server.on('listening', () => {
  const url = `http://localhost:${port}`;
  console.log('\n  CineVerse 3D is running:  ' + url);
  console.log('  Movies   : ' + (TMDB ? 'TMDB (live)' : 'sample titles (add TMDB_API_KEY in .env)'));
  console.log('  Theatres : ' + (GOOGLE ? 'Google Places' : 'OpenStreetMap (no key needed)'));
  console.log('  Payment  : ' + (RZP_ON ? 'Razorpay TEST mode' : 'demo (no money)'));
  console.log('  Keep this window open. Close it to stop.\n');
  if (process.argv.includes('--open')) {
    exec(process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open ${url}` : `xdg-open ${url}`);
  }
});
server.listen(port, '127.0.0.1');
