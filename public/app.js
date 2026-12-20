const ROWS = 'ABCDEFGHIJKL';
const tierOf = (row) => (row < 4 ? 'classic' : row < 9 ? 'prime' : 'recliner');

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (n) => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const time12 = (t) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

async function api(path, body) {
  const res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined)
    .catch(() => { throw new Error('Cannot reach the server. Is the black run.bat window still open?'); });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

const state = { theatre: null, day: 0, show: null, movie: null, taken: new Set(), selected: new Set(), last: null, hold: null, view: 'vHall' };
let hall = null, hallLoading = null, config = { payment: 'demo' };
api('/api/config').then((c) => { config = c; }).catch(() => {});

function go(page) {
  for (const s of document.querySelectorAll('.page')) s.hidden = s.id !== page;
  $('#tip').hidden = true;
  window.scrollTo(0, 0);
}
document.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => go(b.dataset.go); });
$('#homeBtn').onclick = () => go('home');

// ---------- theatres ----------
let searchNo = 0;
function status(msg) { $('#status').textContent = msg; }

function listTheatres(list, note) {
  status(note);
  $('#theatreList').innerHTML = list.map((t, i) => `
    <button class="card" data-i="${i}"><strong>🎬 ${esc(t.name)}</strong>
      <small>${t.km != null ? t.km + ' km away' : 'Sample theatre'}${t.rating ? ' · ★ ' + t.rating : ''}</small>
      <small>${esc(t.address)}</small></button>`).join('');
  document.querySelectorAll('#theatreList .card').forEach((el) => { el.onclick = () => openTheatre(list[el.dataset.i]); });
}

async function findNear(lat, lon, label) {
  const n = ++searchNo;
  status('Searching for cinemas nearby… this can take a few seconds.');
  $('#theatreList').innerHTML = '';
  try {
    const data = await api(`/api/theatres?lat=${lat}&lon=${lon}`);
    if (n !== searchNo) return;
    listTheatres(data.theatres, data.theatres.length
      ? `${data.theatres.length} cinemas near ${label} · straight-line distance · data: ${data.source}`
      : `No cinemas mapped near ${label}. Try another area or the sample theatres.`);
  } catch (e) { if (n === searchNo) status(e.message); }
}

$('#locateBtn').onclick = () => {
  if (!navigator.geolocation) return status('This browser has no location support. Type your city instead.');
  status('Waiting for location permission…');
  const n = ++searchNo;
  navigator.geolocation.getCurrentPosition(
    (p) => { if (n === searchNo) findNear(p.coords.latitude, p.coords.longitude, 'you'); },
    (e) => { if (n === searchNo) status(e.code === 1 ? 'Location is blocked. Click the icon next to the address bar to allow it, or type your city.' : 'Could not get your location. Type your city instead.'); },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
  );
};
$('#searchForm').onsubmit = async (e) => {
  e.preventDefault();
  const q = $('#searchInput').value.trim();
  if (q.length < 2) return;
  const n = ++searchNo;
  status('Looking up ' + q + '…');
  try {
    const p = await api('/api/geocode?q=' + encodeURIComponent(q));
    if (n === searchNo) findNear(p.lat, p.lon, p.label.split(',')[0]);
  } catch (err) { if (n === searchNo) status(err.message); }
};
$('#sampleBtn').onclick = () => {
  ++searchNo;
  listTheatres([
    { id: 'demo-1', name: 'Sample Galaxy Cinemas', address: 'Fictional theatre for testing' },
    { id: 'demo-2', name: 'Sample Aurora Multiplex', address: 'Fictional theatre for testing' },
    { id: 'demo-3', name: 'Sample Regal Screens', address: 'Fictional theatre for testing' },
  ], 'Sample theatres (not real places)');
};

// ---------- shows ----------
let showNo = 0;
async function openTheatre(t) {
  state.theatre = t;
  state.day = 0;
  $('#theatreTitle').textContent = t.name;
  $('#theatreAddr').textContent = t.address || '';
  go('shows');
  loadShows();
}
document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => { state.day = Number(b.dataset.day); loadShows(); }; });

async function loadShows() {
  const n = ++showNo;
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', Number(b.dataset.day) === state.day));
  $('#showStatus').textContent = 'Loading shows…';
  $('#movieList').innerHTML = '';
  try {
    const data = await api('/api/shows', { theatre: state.theatre, day: state.day });
    if (n !== showNo) return;
    const anyLeft = data.listings.some((l) => l.shows.some((s) => !s.past));
    const d = new Date(data.date + 'T00:00');
    $('#showStatus').textContent = `${d.toDateString()} · demo showtimes${data.movieSource === 'sample' ? ' · sample movie titles' : ' · movie info: TMDB'}${anyLeft ? '' : ' · all shows have started, try Tomorrow'}`;
    $('#movieList').innerHTML = data.listings.map((l, i) => `
      <article class="movie">
        ${l.movie.poster ? `<img class="poster" src="${esc(l.movie.poster)}" alt="">`
          : `<div class="poster" style="background:linear-gradient(160deg,hsl(${l.movie.hue},70%,20%),hsl(${l.movie.hue + 60},75%,48%))">${esc(l.movie.title[0])}</div>`}
        <div><h3>${esc(l.movie.title)}</h3>
          <p class="muted">${esc(l.movie.lang)} · ★ ${l.movie.rating} · ${esc(l.shows[0].format)}</p>
          <p class="muted">${esc((l.movie.overview || '').slice(0, 150))}</p>
          <div class="times">${l.shows.map((s, j) => `<button data-m="${i}" data-s="${j}" ${s.past ? 'disabled' : ''}>${time12(s.time)}<small>${money(s.prices.classic)}+</small></button>`).join('')}</div>
        </div>
      </article>`).join('');
    document.querySelectorAll('.times button').forEach((b) => {
      b.onclick = () => { const l = data.listings[b.dataset.m]; openHall(l.movie, l.shows[b.dataset.s]); };
    });
  } catch (e) { if (n === showNo) $('#showStatus').textContent = e.message; }
}

// ---------- hall ----------
async function ensureHall() {
  if (hall) return;
  hallLoading ??= import('./hall.js').then(({ Hall }) => {
    hall = new Hall($('#three'), { onSeatClick: (id) => toggleSeat(id, true), onHover: showTip });
  });
  await hallLoading;
}

async function openHall(movie, show) {
  Object.assign(state, { movie, show, selected: new Set(), taken: new Set(), last: null, hold: null });
  $('#hallMovie').textContent = movie.title;
  $('#hallInfo').textContent = `${state.theatre.name} · ${show.screen} · ${new Date(show.date + 'T00:00').toDateString()} ${time12(show.time)}`;
  $('#trailerBtn').hidden = !movie.id.startsWith('t');
  for (const t of ['classic', 'prime', 'recliner']) $(`[data-price="${t}"]`).textContent = money(show.prices[t]);
  go('hall');
  let has3D = true;
  try {
    await ensureHall();
    hall.setMovie(movie);
    hall.overview();
  } catch (e) {
    console.error(e);
    has3D = false; // no WebGL: the 2D map still works
  }
  setView(has3D ? 'vHall' : 'vMap');
  await refreshSeats();
}

async function refreshSeats() {
  const show = state.show;
  try {
    const { taken } = await api(`/api/seats?show=${show.id}&hold=${state.hold || ''}`);
    if (show !== state.show) return;
    state.taken = new Set(taken);
    for (const s of [...state.selected]) if (state.taken.has(s)) state.selected.delete(s);
    render();
  } catch (e) { $('#selSub').textContent = e.message; }
}
setInterval(() => { if (!$('#hall').hidden && state.show && !$('#checkout').open) refreshSeats(); }, 15000);

function toggleSeat(id, fly) {
  if (state.taken.has(id)) return flash(`Seat ${id} is already sold`);
  if (state.selected.has(id)) {
    state.selected.delete(id);
    if (state.last === id) state.last = [...state.selected].pop() || null;
    render();
    if (!state.last) setView(state.view === 'vMap' ? 'vMap' : 'vHall');
    return;
  }
  if (state.selected.size >= 10) return flash('You can book up to 10 seats');
  state.selected.add(id);
  state.last = id;
  render();
  if (fly && state.view !== 'vMap' && state.selected.size === 1) setView('vSeat'); // fly in on the first pick, like the reference video
}

function flash(msg) { $('#selSub').textContent = msg; }

const totalOf = () => [...state.selected].reduce((n, s) => n + state.show.prices[tierOf(ROWS.indexOf(s[0]))], 0);

function render() {
  hall?.setState(state.taken, state.selected);
  const seats = [...state.selected];
  $('#selText').textContent = seats.length ? `${seats.length} seat${seats.length > 1 ? 's' : ''}: ${seats.join(', ')} · ${money(totalOf())}` : 'Click a seat to select it';
  $('#selSub').textContent = seats.length ? 'Click a selected seat again to remove it' : 'Drag to rotate · scroll or pinch to zoom';
  $('#payBtn').disabled = !seats.length;
  $('#vSeat').disabled = $('#vPov').disabled = !state.last || !hall;
  $('#vHall').disabled = $('#vScreen').disabled = !hall;
  renderMap();
}

function renderMap() {
  const colors = { classic: '#8a2231', prime: '#7a1c3c', recliner: '#66203f' };
  $('#map').innerHTML = '<div class="screenline">SCREEN THIS WAY</div>' + [...ROWS].map((r, ri) => `<div class="mrow"><b>${r}</b>${
    Array.from({ length: 16 }, (_, i) => {
      const id = r + (i + 1), sold = state.taken.has(id), sel = state.selected.has(id);
      return `<button data-seat="${id}" class="${i === 4 || i === 12 ? 'gap' : ''}" aria-label="Seat ${id}${sold ? ' sold' : ''}" aria-pressed="${sel}" ${sold ? 'disabled' : ''}
        style="background:${sel ? '#ffa51f' : sold ? '#2b2830' : colors[tierOf(ri)]}">${i + 1}</button>`;
    }).join('')}</div>`).join('');
}
$('#map').onclick = (e) => { const id = e.target.dataset?.seat; if (id) toggleSeat(id, false); };

function setView(v) {
  state.view = v;
  $('#map').hidden = v !== 'vMap';
  document.querySelectorAll('.views button').forEach((b) => b.classList.toggle('on', b.id === v));
  if (!hall) return;
  if (v === 'vHall') hall.overview();
  if (v === 'vSeat' && state.last) hall.focusSeat(state.last);
  if (v === 'vPov' && state.last) hall.pov(state.last);
  if (v === 'vScreen') hall.screenView();
}
for (const id of ['vHall', 'vSeat', 'vPov', 'vScreen', 'vMap']) $('#' + id).onclick = () => setView(id);

$('#vBest').onclick = () => {
  const want = Math.max(2, state.selected.size);
  let best = null;
  [...ROWS].forEach((r, ri) => {
    for (let start = 1; start + want - 1 <= 16; start++) {
      const ids = Array.from({ length: want }, (_, i) => r + (start + i));
      const sameBlock = [4, 12].every((a) => !(start <= a && start + want - 1 > a));
      if (!sameBlock && want <= 8) continue;
      if (ids.some((id) => state.taken.has(id))) continue;
      const score = Math.abs(ri - 7) * 2 + Math.abs(start + (want - 1) / 2 - 8.5);
      if (!best || score < best.score) best = { ids, score };
    }
  });
  if (!best) return flash(`No ${want} seats together are left`);
  state.selected = new Set(best.ids);
  state.last = best.ids[Math.floor((want - 1) / 2)];
  render();
  if (state.view !== 'vMap') setView('vHall');
};

function showTip(id, e) {
  const tip = $('#tip');
  if (!id || !state.show) { tip.hidden = true; return; }
  const tier = tierOf(ROWS.indexOf(id[0]));
  tip.textContent = `${id} · ${tier} · ${state.taken.has(id) ? 'SOLD' : money(state.show.prices[tier])}`;
  tip.style.left = e.clientX + 14 + 'px';
  tip.style.top = e.clientY + 14 + 'px';
  tip.hidden = false;
}

$('#trailerBtn').onclick = async () => {
  try {
    const { key } = await api('/api/trailer?id=' + state.movie.id);
    if (!key) return flash('No trailer available for this movie');
    $('#trailerBody').innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(key)}?autoplay=1" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
    $('#trailerDlg').showModal();
  } catch (e) { flash(e.message); }
};
$('#trailerClose').onclick = () => $('#trailerDlg').close();
$('#trailerDlg').onclose = () => { $('#trailerBody').innerHTML = ''; };

// ---------- checkout ----------
let timer = null, razorpay = null, paid = null;

$('#payBtn').onclick = async () => {
  $('#payBtn').disabled = true;
  try {
    const h = await api('/api/hold', { showId: state.show.id, seats: [...state.selected] });
    state.hold = h.holdId;
    razorpay = h.razorpay;
    paid = null;
    $('#coSummary').textContent = `${state.movie.title} · ${time12(state.show.time)} · Seats ${[...state.selected].join(', ')}`;
    $('#coPrice').innerHTML = `<tr><td>Tickets</td><td>${money(h.price.tickets)}</td></tr><tr><td>Convenience fee</td><td>${money(h.price.fee)}</td></tr>
      <tr><td>GST on fee (18%)</td><td>${money(h.price.gst)}</td></tr><tr class="total"><td>Total</td><td>${money(h.price.total)}</td></tr>`;
    $('#coNote').textContent = razorpay ? 'Razorpay TEST mode: no real money moves.' : 'Demo payment: no money is charged and no card details are asked.';
    $('#coPay').textContent = 'Pay ' + money(h.price.total);
    $('#coPay').disabled = false;
    $('#coError').textContent = '';
    $('#checkout').showModal();
    clearInterval(timer);
    const tick = () => {
      const left = Math.max(0, Math.round((h.expires - Date.now()) / 1000));
      $('#coTimer').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      if (!left) { clearInterval(timer); $('#coPay').disabled = true; $('#coError').textContent = 'Hold expired. Close this and book again.'; }
    };
    tick();
    timer = setInterval(tick, 1000);
  } catch (e) {
    await refreshSeats();
    flash(e.message);
  } finally { $('#payBtn').disabled = !state.selected.size; }
};

$('#coCancel').onclick = () => $('#checkout').close();
$('#checkout').onclose = () => {
  clearInterval(timer);
  if (state.hold) api('/api/release', { holdId: state.hold }).catch(() => {});
  state.hold = null;
};

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => { s.remove(); reject(new Error('Could not load Razorpay. Check your internet.')); };
    document.head.appendChild(s);
  });
}

async function payWithRazorpay(name, contact) {
  if (!window.Razorpay) await loadScript('https://checkout.razorpay.com/v1/checkout.js');
  // A modal <dialog> would sit above Razorpay's popup, so hide ours without releasing the hold.
  const dlg = $('#checkout'), onclose = dlg.onclose;
  dlg.onclose = null;
  dlg.close();
  const reopen = () => { dlg.showModal(); dlg.onclose = onclose; };
  return new Promise((resolve, reject) => {
    const popup = new window.Razorpay({
      key: razorpay.key, order_id: razorpay.orderId, amount: razorpay.amount, currency: 'INR',
      name: 'CineVerse 3D (test)', description: state.movie.title,
      prefill: { name, ...(contact.includes('@') ? { email: contact } : { contact }) },
      handler: (r) => { reopen(); resolve({ paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }); },
      modal: { ondismiss: () => { reopen(); reject(new Error('Payment cancelled')); } },
    });
    try { popup.open(); } catch (e) { reopen(); reject(e); }
  });
}

$('#payForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const name = f.get('name').trim(), contact = f.get('contact').trim();
  $('#coPay').disabled = true;
  $('#coError').textContent = '';
  try {
    if (name.length < 2 || !(/^\S+@\S+\.\S+$/.test(contact) || /^\+?[0-9 ]{10,15}$/.test(contact))) throw new Error('Enter your name and a valid email or phone number');
    if (razorpay && !paid) paid = await payWithRazorpay(name, contact);
    const booking = await api('/api/book', { holdId: state.hold, name, contact, ...paid });
    state.hold = null;
    saveRefs([...refs(), { id: booking.id, token: booking.token }]);
    $('#checkout').close();
    state.selected = new Set();
    state.last = null;
    setView('vHall');
    await refreshSeats();
    showTicket(booking);
  } catch (err) {
    $('#coError').textContent = err.message;
    $('#coPay').disabled = false;
  }
};

// ---------- tickets ----------
function refs() { try { return JSON.parse(localStorage.getItem('cv_tickets')) || []; } catch { return []; } }
function saveRefs(list) { try { localStorage.setItem('cv_tickets', JSON.stringify(list)); } catch { /* storage blocked */ } }

function showTicket(b) {
  const qr = window.qrcode(0, 'M');
  qr.addData(`CINEVERSE-DEMO|${b.id}|${b.date} ${b.time}|${b.seats.join(',')}`);
  qr.make();
  $('#ticketBody').innerHTML = `
    <div class="ticket">
      <div class="stamp">DEMO TICKET · NOT VALID FOR ENTRY</div>
      <h3>${esc(b.movie)}</h3><p>${esc(b.theatre)}</p>
      <p>${new Date(b.date + 'T00:00').toDateString()} · ${time12(b.time)} · ${esc(b.screen)} · ${esc(b.format)}</p>
      <p class="seats">Seats ${esc(b.seats.join(', '))}</p>
      ${qr.createImgTag(4, 8)}
      <p><b>${esc(b.id)}</b></p>
      <p>${esc(b.name)} · ${money(b.price.total)} (${b.payment.mode === 'demo' ? 'demo payment' : 'Razorpay test'})</p>
    </div>
    <div class="row end noprint"><button class="ghost" id="tPrint">Print / Save PDF</button><button class="primary" id="tClose">Done</button></div>`;
  $('#tPrint').onclick = () => window.print();
  $('#tClose').onclick = () => $('#ticketDlg').close();
  if (!$('#ticketDlg').open) $('#ticketDlg').showModal();
}

async function myTickets() {
  try {
    const list = await api('/api/mybookings', { refs: refs() });
    $('#ticketBody').innerHTML = '<h3>My tickets</h3>' + (list.length ? '' : '<p class="muted">No bookings yet.</p>') +
      list.slice().reverse().map((b) => `
        <div class="mine"><b>${esc(b.movie)}</b> · ${b.status}<br>${esc(b.theatre)}<br>${esc(b.date)} ${time12(b.time)} · ${esc(b.seats.join(', '))}<br>
        ${b.status === 'CONFIRMED' ? `<button class="link" data-view="${b.id}">View ticket</button>
          ${b.startsAt > Date.now() ? ` &nbsp; <button class="link" data-cancel="${b.id}">Cancel booking</button>` : ''}` : ''}</div>`).join('') +
      '<p class="err" id="mineErr"></p><div class="row end"><button class="ghost" id="tClose">Close</button></div>';
    $('#tClose').onclick = () => $('#ticketDlg').close();
    document.querySelectorAll('[data-view]').forEach((el) => { el.onclick = () => showTicket(list.find((b) => b.id === el.dataset.view)); });
    document.querySelectorAll('[data-cancel]').forEach((el) => {
      el.onclick = async () => {
        const b = list.find((x) => x.id === el.dataset.cancel);
        if (!confirm(`Cancel booking ${b.id}?`)) return;
        try {
          await api('/api/cancel', { id: b.id, token: b.token });
          if (state.show) refreshSeats();
          myTickets();
        } catch (e) { $('#mineErr').textContent = e.message; }
      };
    });
  } catch (e) {
    $('#ticketBody').textContent = e.message;
  }
  if (!$('#ticketDlg').open) $('#ticketDlg').showModal();
}
$('#myBtn').onclick = myTickets;
