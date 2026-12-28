/* Tend: a local project time tracker. All data lives in localStorage. */
{
const KEY = 'tend.v1';
const COLORS = ['#3fbf88', '#f07c9b', '#9ac255', '#f59a7c', '#1f9a72', '#d4648e', '#c9ad84', '#e34f45'];
// Earlier, softer palette: projects saved with these colours get the punchier version
const OLD_COLORS = ['#7fbf9f', '#d99aa6', '#a3b38f', '#e3ab9f', '#5f9a80', '#b98896', '#b3a998', '#c2675c'];
const MIN = 6e4, HOUR = 36e5;

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const sod = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
const sow = t => { const d = new Date(sod(t)); return addDays(d.getTime(), -((d.getDay() + 6) % 7)); };
const clock = ms => { const s = Math.floor(Math.max(0, ms) / 1000); return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; };
const hm = ms => { if (ms > 0 && ms < MIN) return `${Math.round(ms / 1000)}s`; const m = Math.floor(Math.max(0, ms) / MIN); const h = Math.floor(m / 60); return h ? `${h}h ${pad(m % 60)}m` : `${m}m`; };
const tod = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dateLbl = t => new Date(t).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
const inDate = t => dayKey(t);
const inTime = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromInputs = (date, time) => { const [y, m, d] = date.split('-').map(Number); const [h, mi] = time.split(':').map(Number); return new Date(y, m - 1, d, h, mi).getTime(); };

/* A session: {id, pid, start, end|null, pause (ms), pausedAt|null, note} */
const dur = (s, now = Date.now()) => Math.max(0, (s.end ?? s.pausedAt ?? now) - s.start - (s.pause || 0));
/* Time inside [a, b). A session that crosses midnight (or into a new week) is split between the two,
   with its break spread evenly over its length. */
const overlap = (s, a, b, now = Date.now()) => {
  const e = s.end ?? s.pausedAt ?? now, lo = Math.max(a, s.start), hi = Math.min(b, e);
  if (hi <= lo) return 0;
  const wall = e - s.start;
  return wall > 0 ? dur(s, now) * (hi - lo) / wall : 0;
};
const sumIn = (a, b, pid, now = Date.now()) => S.sessions.reduce((t, s) => t + ((!pid || s.pid === pid) ? overlap(s, a, b, now) : 0), 0);
const proj = id => S.projects.find(p => p.id === id);
const running = pid => S.sessions.find(s => s.pid === pid && s.end == null);

/* ---------- feature settings (each extra can be switched off in Settings) ---------- */
const DEF_SET = { review: true, focus: true, idle: true, tags: true, hours: true, energy: true, remind: true, focusMin: 25, breakMin: 5, idleH: 2, remindMin: 30 };
const DEF_TAGS = ['Deep work', 'Meetings', 'Admin', 'Creative', 'Learning'];
const ENERGY = ['', 'Drained', 'Low', 'Okay', 'Good', 'In flow'];
function migrate(d) {
  (d.projects || []).forEach(p => { const i = OLD_COLORS.indexOf(p.color); if (i >= 0) p.color = COLORS[i]; });
  d.settings = { ...DEF_SET, ...(d.settings || {}) };
  if (!Array.isArray(d.tags)) d.tags = [...DEF_TAGS];
  if (!d.reviews || typeof d.reviews !== 'object') d.reviews = {};
  if (!d.deleted || typeof d.deleted !== 'object') d.deleted = {};
  return d;
}
const on = k => !!S.settings[k];

/* ---------- storage ---------- */
let S = load();
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && Array.isArray(d.projects) && Array.isArray(d.sessions)) return migrate(d); } catch (e) {}
  return seed();
}
/* Each project and session carries u = last-changed time, and deletions are remembered,
   so two devices can merge their copies without losing each other's work. */
let stampPrev = null;
const strip = x => JSON.stringify({ ...x, u: undefined });
function stampMap() {
  const m = {};
  S.projects.forEach(p => { m['p' + p.id] = strip(p); });
  S.sessions.forEach(x => { m['s' + x.id] = strip(x); });
  m._meta = JSON.stringify([S.settings, S.tags, S.reviews]);
  return m;
}
function stamp() {
  const now = Date.now(), cur = stampMap(), prev = stampPrev || cur;
  S.projects.forEach(p => { if (prev['p' + p.id] !== cur['p' + p.id] || !p.u) p.u = p.u && prev['p' + p.id] === cur['p' + p.id] ? p.u : now; });
  S.sessions.forEach(x => { if (prev['s' + x.id] !== cur['s' + x.id] || !x.u) x.u = x.u && prev['s' + x.id] === cur['s' + x.id] ? x.u : now; });
  Object.keys(prev).forEach(k => { if (k !== '_meta' && !(k in cur)) S.deleted[k.slice(1)] = now; });
  if (prev._meta !== cur._meta || !S.u) S.u = now;
  stampPrev = cur;
}
function save(opts = {}) {
  if (!opts.remote) stamp(); else stampPrev = stampMap();
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save: browser storage is unavailable'); }
  if (!opts.remote && typeof queuePush === 'function') queuePush();
}

function seed() {
  let x = 7741;
  const r = () => { x = (x + 0x6D2B79F5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const projects = [
    { id: 'p1', name: 'Brand refresh', color: COLORS[0], goal: 12 },
    { id: 'p2', name: 'Portfolio site', color: COLORS[1], goal: 8 },
    { id: 'p3', name: 'Deep reading', color: COLORS[3], goal: 5 },
    { id: 'p4', name: 'Halden studio client', color: COLORS[4], goal: 15 },
  ];
  const notes = ['Moodboard pass', 'Type pairing tests', 'Case study copy', 'Fixed nav on mobile', 'Chapter 4 notes', 'Client call and follow-up', 'Wireframes v2', 'Colour tokens', 'Invoice and admin', 'Research spike', ''];
  const rate = [0.55, 0.4, 0.5, 0.62];
  const sessions = [];
  const now = Date.now(), today = sod(now);
  for (let i = 182; i >= 1; i--) {
    const day = addDays(today, -i), wd = new Date(day).getDay(), wknd = wd === 0 || wd === 6;
    projects.forEach((p, j) => {
      if (r() < rate[j] * (wknd ? 0.35 : 1)) {
        const st = day + (8 + Math.floor(r() * 11)) * HOUR + Math.floor(r() * 4) * 15 * MIN;
        const len = Math.round(20 + r() * 150) * MIN, pause = r() < 0.3 ? Math.round(5 + r() * 20) * MIN : 0;
        const hr = new Date(st).getHours(), tagBias = [[3, 0], [3, 2], [4, 0], [1, 0, 2]][j];
        const energy = r() < 0.8 ? Math.max(1, Math.min(5, Math.round((hr < 13 ? 3.8 : 2.9) + (j === 3 ? -0.6 : j === 2 ? 0.5 : 0) + (r() - 0.5) * 2.4))) : null;
        sessions.push({ id: uid() + j + i, pid: p.id, start: st, end: st + len + pause, pause, pausedAt: null, note: notes[Math.floor(r() * notes.length)], tags: r() < 0.85 ? [DEF_TAGS[tagBias[Math.floor(r() * tagBias.length)]]] : [], energy });
      }
    });
  }
  const early = Math.max(today, now - 4 * HOUR);
  sessions.push({ id: uid() + 'a', pid: 'p4', start: early, end: early + 75 * MIN, pause: 0, pausedAt: null, note: 'Sprint planning', tags: ['Meetings'], energy: 3 });
  sessions.push({ id: uid() + 'b', pid: 'p1', start: now - 31 * MIN, end: null, pause: 3 * MIN, pausedAt: null, note: 'Logo lockups, round two', tags: ['Creative'] });
  return migrate({ projects, sessions, sample: true });
}

/* ---------- ui state ---------- */
const ui = { filter: '', range: 14, limit: 40 };
try { Object.assign(ui, JSON.parse(localStorage.getItem(KEY + '.ui')) || {}); } catch (e) {}
if (![7, 14, 30].includes(ui.range)) ui.range = 14;
const saveUi = () => { try { localStorage.setItem(KEY + '.ui', JSON.stringify({ filter: ui.filter, range: ui.range })); } catch (e) {} };

/* ---------- hero ---------- */
function renderHero() {
  const now = Date.now(), t0 = sod(now), w0 = sow(now);
  const today = sumIn(t0, now + 1, '', now);
  const week = sumIn(w0, now + 1, '', now);
  const lastWeek = sumIn(addDays(w0, -7), addDays(w0, -7) + (now - w0), '', now);
  const diff = week - lastWeek;
  let streak = 0;
  for (let d = sumIn(t0, now + 1) > 0 ? t0 : addDays(t0, -1); sumIn(d, addDays(d, 1)) > 0; d = addDays(d, -1)) streak++;
  const onTrack = S.projects.filter(p => p.goal > 0 && sumIn(w0, now + 1, p.id, now) >= p.goal * HOUR * Math.min(1, (now - w0) / (7 * 24 * HOUR))).length;
  const withGoal = S.projects.filter(p => p.goal > 0).length;

  $('#hero-date').textContent = new Date(now).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  $('#hero-title').textContent = `${hm(today)} tracked today`;
  $('#hero-week').innerHTML = `<b>${esc(hm(week))}</b> this week <span>since Monday</span>`;
  const figs = [
    ['This week', hm(week), `${diff >= 0 ? '+' : '−'}${hm(Math.abs(diff))} vs same point last week`, diff >= 0 ? 'up' : 'down'],
    ['Day streak', `${streak} ${streak === 1 ? 'day' : 'days'}`, 'Days in a row with tracked time', ''],
    ['Goals on pace', `${onTrack} of ${withGoal}`, 'Projects ahead of their weekly goal pace', ''],
    ['Sessions this week', String(S.sessions.filter(s => s.start >= w0).length), `${S.projects.length} active ${S.projects.length === 1 ? 'project' : 'projects'}`, ''],
  ];
  $('#figs').innerHTML = figs.map(([k, v, s, c]) => `<div><dt>${k}</dt><dd>${esc(v)}<small class="${c}">${esc(s)}</small></dd></div>`).join('');

  const live = S.sessions.filter(s => s.end == null && proj(s.pid));
  $('#live-row').innerHTML = live.length
    ? live.map(s => `<span class="pill"><span class="rec ${s.pausedAt ? 'off' : ''}"></span>${esc(proj(s.pid).name)} <b data-live="${s.id}">${clock(dur(s))}</b></span>`).join('')
    : `<span class="pill idle"><span class="rec off"></span>No timer running</span>`;
}

/* ---------- project cards ---------- */
const RR = 52, CIRC = 2 * Math.PI * RR;
function card(p) {
  const now = Date.now(), run = running(p.id);
  const wk = sumIn(sow(now), now + 1, p.id, now), td = sumIn(sod(now), now + 1, p.id, now);
  const frac = p.goal > 0 ? Math.min(1, wk / (p.goal * HOUR)) : 0;
  const pct = p.goal > 0 ? Math.round(wk / (p.goal * HOUR) * 100) : null;
  const st = run ? (run.pausedAt ? 'paused' : 'live') : '';
  return `<article class="card ${st}" style="--c:${esc(p.color)}" data-pid="${esc(p.id)}">
    ${run ? orbitSvg(p.color) : ''}
    <div class="card-top"><span class="swatch"></span><h3 title="${esc(p.name)}">${esc(p.name)}</h3>
      <button class="btn ghost sm" data-act="edit-project" aria-label="Edit ${esc(p.name)}">Edit</button></div>
    <div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="track" cx="60" cy="60" r="${RR}"/>
      <circle class="fill ${frac >= 1 ? 'done' : ''}" cx="60" cy="60" r="${RR}" stroke-dasharray="${CIRC.toFixed(2)}" stroke-dashoffset="${(CIRC * (1 - frac)).toFixed(2)}" data-ring="${esc(p.id)}"/></svg>
      <div class="ring-txt"><b data-week="${esc(p.id)}">${hm(wk)}</b><span>${p.goal > 0 ? `of ${p.goal}h goal` : 'no goal'}</span></div></div>
    ${run ? `<span class="state"><span class="rec ${run.pausedAt ? 'off' : ''}"></span>${run.pausedAt ? 'Paused' : 'Live'}</span>` : ''}
    <div class="timer" ${run ? `data-live="${esc(run.id)}"` : ''}>${run ? clock(dur(run)) : '0:00:00'}</div>
    <div class="ctrl">${run
      ? (run.focus && run.focus.phase !== 'work'
          ? `<button class="btn soft" data-act="next-block">${run.focus.phase === 'break' ? 'Skip break' : 'Next block'}</button><button class="btn stop" data-act="stop">Stop</button>`
          : `<button class="btn soft" data-act="${run.pausedAt ? 'resume' : 'pause'}">${run.pausedAt ? 'Resume' : 'Pause'}</button><button class="btn stop" data-act="stop">Stop</button><button class="btn ghost sm fix" data-act="fix-time" title="Change how much time this timer has counted">Fix time</button>`)
      : `<button class="btn go" data-act="start">Start</button>${on('focus') ? `<button class="btn soft" data-act="focus" title="Start a ${S.settings.focusMin} minute focus block">Focus ${S.settings.focusMin}m</button>` : ''}`}</div>
    ${run && run.focus ? focusStrip(run) : ''}
    ${run && on('tags') && S.tags.length ? `<div class="tagpick" role="group" aria-label="Kind of work">${S.tags.map(t => `<button class="tchip" data-tag="${esc(t)}" aria-pressed="${(run.tags || []).includes(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
    ${run ? `<input class="note" id="note-${esc(run.id)}" data-note="${esc(run.id)}" value="${esc(run.note)}" placeholder="Note for this session" aria-label="Note for this session">` : ''}
    <p class="meta"><span>Today <span data-today="${esc(p.id)}">${hm(td)}</span></span><span data-pct="${esc(p.id)}">${pct == null ? 'No weekly goal' : pct + '% of goal'}</span></p>
  </article>`;
}
function focusInfo(s, now = Date.now()) {
  const f = s.focus, len = (f.phase === 'work' ? S.settings.focusMin : S.settings.breakMin) * MIN;
  const left = Math.max(0, f.until - now);
  const txt = f.phase === 'work' ? `Focus block ${f.block} · ${clock(left).replace(/^0:/, '')} left`
    : f.phase === 'break' ? `Break · ${clock(left).replace(/^0:/, '')} left, not counted` : `Break's over. Ready for block ${f.block + 1}?`;
  return { txt, pct: f.phase === 'ready' ? 100 : (1 - left / len) * 100 };
}
function focusStrip(s) {
  const i = focusInfo(s);
  return `<div class="focus ${s.focus.phase}"><div class="fbar"><i data-fbar="${esc(s.id)}" style="width:${i.pct.toFixed(1)}%"></i></div><span data-ftxt="${esc(s.id)}">${esc(i.txt)}</span>${s.focus.done ? `<small>${s.focus.done} done</small>` : ''}</div>`;
}
/* Running light: a short comet in the project's own colour, fading to a soft tail.
   SVG can't grade colour along a stroke, so the tail is built from small segments. */
const ORBIT_LEN = 13.5, ORBIT_SEGS = 14, ORBIT_SECS = 7.2;
function orbitSvg(color) {
  const seg = ORBIT_LEN / ORBIT_SEGS, mix = (a, b, t) => Math.round(a + (b - a) * t);
  const hx = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#3fbf88';
  const head = [1, 3, 5].map(i => parseInt(hx.slice(i, i + 2), 16)), card = [251, 250, 247];
  const tail = head.map(v => mix(v, 255, 0.45));
  const rects = Array.from({ length: ORBIT_SEGS }, (_, i) => {
    const t = i / (ORBIT_SEGS - 1), f = t * 0.9, rgb = head.map((h, k) => mix(mix(h, tail[k], t), card[k], f));
    const c = `rgb(${rgb.join(',')})`;
    return `<rect class="o-seg" rx="22" ry="22" pathLength="100" style="animation-delay:${(-(ORBIT_LEN - seg * (i + 1)) / 100 * ORBIT_SECS).toFixed(3)}s;stroke:${c};stroke-width:${(3 - t * 1.6).toFixed(2)};stroke-linecap:butt;stroke-dasharray:${(seg + 0.25).toFixed(2)} ${(100 - seg - 0.25).toFixed(2)}"/>`;
  }).join('');
  return `<svg class="orbit" aria-hidden="true"><rect class="o-glow" rx="22" ry="22" pathLength="100"/>${rects}<rect class="o-head" rx="22" ry="22" pathLength="100" style="animation-delay:${(-ORBIT_LEN / 100 * ORBIT_SECS).toFixed(3)}s"/></svg>`;
}
function renderProjects() {
  $('#grid').classList.toggle('has-live', S.sessions.some(s => s.end == null && !s.pausedAt && proj(s.pid)));
  $('#grid').innerHTML = S.projects.map(card).join('') +
    `<button class="add-card" id="add-card"><span class="plus" aria-hidden="true">+</span>Add a project</button>`;
}

/* ---------- live tick (only touches numbers) ---------- */
function tick() {
  const now = Date.now();
  $$('[data-live]').forEach(el => { const s = S.sessions.find(x => x.id === el.dataset.live); if (s) el.textContent = clock(dur(s, now)); });
  focusTick(now); idleTick(now); remindTick(now);
  const anyLive = S.sessions.some(s => s.end == null && !s.pausedAt);
  if (!anyLive) return;
  $('#hero-title').textContent = `${hm(sumIn(sod(now), now + 1, '', now))} tracked today`;
  const hw = $('#hero-week b'); if (hw) hw.textContent = hm(sumIn(sow(now), now + 1, '', now));
  S.projects.forEach(p => {
    const run = running(p.id); if (!run || run.pausedAt) return;
    const wk = sumIn(sow(now), now + 1, p.id, now);
    const w = $(`[data-week="${CSS.escape(p.id)}"]`); if (w) w.textContent = hm(wk);
    const t = $(`[data-today="${CSS.escape(p.id)}"]`); if (t) t.textContent = hm(sumIn(sod(now), now + 1, p.id, now));
    if (p.goal > 0) {
      const ring = $(`[data-ring="${CSS.escape(p.id)}"]`); if (ring) ring.setAttribute('stroke-dashoffset', (CIRC * (1 - Math.min(1, wk / (p.goal * HOUR)))).toFixed(2));
      const pc = $(`[data-pct="${CSS.escape(p.id)}"]`); if (pc) pc.textContent = Math.round(wk / (p.goal * HOUR) * 100) + '% of goal';
    }
  });
}

/* ---------- insights ---------- */
function renderChips() {
  const items = [{ id: '', name: 'All projects', color: 'var(--ink)' }, ...S.projects];
  if (ui.filter && !proj(ui.filter)) ui.filter = '';
  $('#chips').innerHTML = $('#chips2').innerHTML = items.map(p => `<button class="chip" style="--c:${esc(p.color)}" data-chip="${esc(p.id)}" aria-pressed="${ui.filter === p.id}">${p.id ? '<i></i>' : ''}${esc(p.name)}</button>`).join('');
  $$('.seg [data-range]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.range === ui.range)));
}

function niceMax(h) { const steps = [1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 24]; return steps.find(s => s >= h) || Math.ceil(h); }

function renderBars() {
  const now = Date.now(), t0 = sod(now), n = ui.range;
  const ps = ui.filter ? S.projects.filter(p => p.id === ui.filter) : S.projects;
  const days = [];
  for (let i = n - 1; i >= 0; i--) {
    const a = addDays(t0, -i), b = addDays(a, 1);
    const parts = ps.map(p => ({ p, ms: sumIn(a, b, p.id, now) })).filter(x => x.ms > 0);
    days.push({ a, parts, total: parts.reduce((t, x) => t + x.ms, 0) });
  }
  const top = niceMax(Math.max(1, ...days.map(d => d.total / HOUR)));
  const ticks = [0, top / 2, top];
  const avg = days.reduce((t, d) => t + d.total, 0) / n;
  const best = days.reduce((m, d) => d.total > m.total ? d : m, days[0]);
  $('#bars-title').textContent = `Daily average ${hm(avg)}` + (best.total ? `, best ${dateLbl(best.a).replace(/,.*/, '')} ${hm(best.total)}` : '');
  const every = n > 14 ? 5 : n > 7 ? 2 : 1;
  $('#bars').innerHTML = `
    <div class="axis">${ticks.map(t => `<span style="bottom:${t / top * 100}%">${t}h</span>`).join('')}</div>
    <div class="plot">${ticks.slice(1).map(t => `<span class="gl" style="bottom:${t / top * 100}%"></span>`).join('')}
      ${days.map((d, i) => `<div class="col ${i === n - 1 ? 'today' : ''}" tabindex="0" aria-label="${esc(dateLbl(d.a))}: ${hm(d.total)}">
        <div class="stk" style="height:${d.total / HOUR / top * 100}%">${d.parts.map(x => `<i style="flex:${x.ms};background:${esc(x.p.color)}"></i>`).join('')}</div>
        <span class="tip">${esc(dateLbl(d.a))} · ${hm(d.total)}${d.parts.length > 1 ? '<br>' + d.parts.map(x => `${esc(x.p.name)} ${hm(x.ms)}`).join('<br>') : ''}</span></div>`).join('')}
    </div>
    <div class="xl">${days.map((d, i) => { const isT = i === n - 1; const show = isT || (n - 1 - i) % every === 0; const dt = new Date(d.a);
      return `<span class="${isT ? 't' : ''}">${show ? (isT ? 'Today' : n <= 7 ? dt.toLocaleDateString([], { weekday: 'short' }) : dt.getDate()) : ''}</span>`; }).join('')}</div>`;
}

function renderDelta() {
  const now = Date.now(), t0 = sod(now), n = ui.range;
  const ps = ui.filter ? S.projects.filter(p => p.id === ui.filter) : S.projects;
  const sign = ms => ms > 0 ? '+' : ms < 0 ? '−' : '±';
  const pctTxt = (a, b) => b > 0 ? ` (${sign(a - b)}${Math.round(Math.abs(a - b) / b * 100)}%)` : a > 0 ? ' (new)' : '';
  const short = t => new Date(t).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const rows = ps.map(p => {
    const days = [];
    for (let i = n; i >= 0; i--) { const a = addDays(t0, -i); days.push({ a, ms: sumIn(a, addDays(a, 1), p.id, now) }); }
    const ch = days.slice(1).map((d, i) => ({ a: d.a, ms: d.ms, prev: days[i].ms, d: d.ms - days[i].ms }));
    const max = Math.max(HOUR / 2, ...ch.map(c => Math.abs(c.d)));
    const up = ch.filter(c => c.d > 0), down = ch.filter(c => c.d < 0);
    const jump = up.reduce((m, c) => !m || c.d > m.d ? c : m, null), drop = down.reduce((m, c) => !m || c.d < m.d ? c : m, null);
    const td = ch[ch.length - 1], yd = ch[ch.length - 2];
    const cls = d => d > 0 ? 'inc' : d < 0 ? 'dec' : 'flat';
    const arrow = d => d > 0 ? '▲' : d < 0 ? '▼' : '•';
    return `<div class="drow" style="--c:${esc(p.color)}">
      <div class="dname"><span class="swatch"></span><b>${esc(p.name)}</b></div>
      <div class="dbars" role="img" aria-label="Daily change for ${esc(p.name)}, last ${n} days">${ch.map((c, i) => `<span class="db ${cls(c.d)} ${i === ch.length - 1 ? 'now' : ''}" title="${esc(short(c.a))}: ${hm(c.ms)}, ${sign(c.d)}${hm(Math.abs(c.d))} vs day before"><i style="height:${Math.abs(c.d) / max * 50}%"></i></span>`).join('')}</div>
      <div class="dnow">
        <span class="badge ${cls(td.d)}">${arrow(td.d)} ${sign(td.d)}${hm(Math.abs(td.d))}${pctTxt(td.ms, td.prev)}</span>
        <small>Today ${hm(td.ms)} so far vs ${hm(td.prev)} yesterday</small>
        <small>Yesterday <span class="${cls(yd.d)}">${sign(yd.d)}${hm(Math.abs(yd.d))}</span> vs the day before</small>
      </div>
      <p class="dstats"><span><b class="inc">${up.length}</b> days up</span><span><b class="dec">${down.length}</b> days down</span>
        <span>Biggest jump ${jump ? `<b class="inc">+${hm(jump.d)}</b> on ${esc(short(jump.a))}` : 'none'}</span>
        <span>Biggest drop ${drop ? `<b class="dec">−${hm(-drop.d)}</b> on ${esc(short(drop.a))}` : 'none'}</span>
        <span>Average day ${hm(days.slice(1).reduce((t, d) => t + d.ms, 0) / n)}</span></p>
    </div>`;
  });
  $('#delta-title').textContent = `Day over day, last ${n} days`;
  $('#delta').innerHTML = rows.join('') || '<p class="empty">Add a project to see how its daily time changes.</p>';
}

function renderHeat() {
  const now = Date.now(), t0 = sod(now), weeks = 26;
  const start = addDays(sow(now), -7 * (weeks - 1));
  const per = {};
  S.sessions.forEach(s => { if ((!ui.filter || s.pid === ui.filter) && s.start >= start) { const k = dayKey(s.start); per[k] = (per[k] || 0) + dur(s, now); } });
  const lvl = ms => !ms ? 0 : ms < HOUR ? 1 : ms < 2.5 * HOUR ? 2 : ms < 4.5 * HOUR ? 3 : 4;
  const dn = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];
  let html = `<span></span>` + dn.map(d => `<span class="d">${d}</span>`).join('');
  let lastM = -1, lastW = -9, active = 0, total = 0;
  for (let w = 0; w < weeks; w++) {
    const ws = addDays(start, w * 7), m = new Date(ws).getMonth();
    const lbl = m !== lastM && w - lastW >= 3 && w <= weeks - 2;
    html += `<span class="m">${lbl ? new Date(ws).toLocaleDateString([], { month: 'short' }) : ''}</span>`;
    if (lbl) lastW = w;
    lastM = m;
    for (let d = 0; d < 7; d++) {
      const day = addDays(ws, d), ms = per[dayKey(day)] || 0;
      if (day > t0) { html += `<span class="cell fut"></span>`; continue; }
      if (ms) { active++; total += ms; }
      html += `<span class="cell l${lvl(ms)} ${day === t0 ? 'today' : ''}" title="${esc(dateLbl(day))}: ${ms ? hm(ms) : 'nothing tracked'}"></span>`;
    }
  }
  $('#heat').innerHTML = html;
  const name = ui.filter ? proj(ui.filter)?.name : '';
  $('#heat-title').textContent = name ? `${name}, last 26 weeks` : 'Every day, last 26 weeks';
  $('#heat-note').innerHTML = `<b>${active}</b> active days and <b>${hm(total)}</b> in total. Darker mint means more time that day.`;
}

/* ---------- sessions table ---------- */
function filtered() {
  const pid = $('#f-proj').value, rng = $('#f-range').value;
  const t0 = sod(Date.now());
  const [from, to] = rng === 'all' ? [-Infinity, Infinity] : rng === 'today' ? [t0, Infinity] : rng === 'yday' ? [addDays(t0, -1), t0] : [addDays(t0, -(+rng - 1)), Infinity];
  return S.sessions.filter(s => (!pid || s.pid === pid) && s.start >= from && s.start < to && proj(s.pid)).sort((a, b) => b.start - a.start);
}
function renderFilters() {
  const cur = $('#f-proj').value;
  $('#f-proj').innerHTML = `<option value="">All projects</option>` + S.projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  $('#f-proj').value = proj(cur) ? cur : '';
}
function renderRows() {
  const list = filtered(), shown = list.slice(0, ui.limit);
  $('#rows').innerHTML = shown.length ? shown.map(s => {
    const p = proj(s.pid), live = s.end == null;
    return `<tr data-sid="${esc(s.id)}" class="${picked.has(s.id) ? 'picked' : ''}"><td class="pick"><input type="checkbox" data-pick="${esc(s.id)}" ${picked.has(s.id) ? 'checked' : ''} aria-label="Select session on ${esc(dateLbl(s.start))}"></td><td class="num">${esc(dateLbl(s.start))}</td>
      <td><span class="tag" style="--c:${esc(p.color)}"><i></i>${esc(p.name)}</span></td>
      <td class="num">${tod(s.start)} – ${live ? `<span class="run-tag">${s.pausedAt ? 'paused' : 'running'}</span>` : tod(s.end)}</td>
      <td class="num" ${live ? `data-live="${esc(s.id)}"` : ''}>${live ? clock(dur(s)) : hm(dur(s))}${s.pause ? `<span class="sr">, break ${hm(s.pause)}</span>` : ''}</td>
      <td class="note-c">${esc(s.note)}${(on('tags') && s.tags?.length) || (on('energy') && s.energy) ? `<span class="minis">${on('tags') ? (s.tags || []).map(t => `<span class="mini">${esc(t)}</span>`).join('') : ''}${on('energy') && s.energy ? `<span class="mini en e${+s.energy}" title="Energy ${+s.energy} of 5">Energy ${+s.energy}</span>` : ''}${s.blocks ? `<span class="mini">${+s.blocks} focus ${s.blocks === 1 ? 'block' : 'blocks'}</span>` : ''}</span>` : ''}</td>
      <td class="act"><button data-act="edit-session">Edit</button></td></tr>`;
  }).join('') : `<tr><td colspan="7" class="empty">No sessions in this range yet. Start a timer or add one by hand.</td></tr>`;
  const heads = $$('#list thead th').map(th => th.textContent);
  $$('#rows tr').forEach(tr => [...tr.cells].forEach((td, i) => { if (td.colSpan === 1) td.dataset.l = heads[i]; }));
  const total = list.reduce((t, s) => t + dur(s), 0);
  $('#list-sum').textContent = `${list.length} ${list.length === 1 ? 'session' : 'sessions'} · ${hm(total)}`;
  $('#more').hidden = list.length <= ui.limit;
  const ids = new Set(list.map(s => s.id));
  [...picked].forEach(id => { if (!ids.has(id)) picked.delete(id); });
  const all = $('#pick-all');
  all.checked = shown.length > 0 && shown.every(s => picked.has(s.id));
  all.indeterminate = !all.checked && shown.some(s => picked.has(s.id));
  $('#bulk').hidden = !picked.size;
  if (picked.size) {
    const sel = S.sessions.filter(s => picked.has(s.id));
    $('#bulk-t').textContent = `${sel.length} selected · ${hm(sel.reduce((t, s) => t + dur(s), 0))}`;
    $('#bulk-del').textContent = 'Delete selected'; $('#bulk-del').dataset.armed = '';
  }
}
const picked = new Set();
let undoBuf = null;
$('#rows').addEventListener('change', e => {
  const c = e.target.closest('[data-pick]'); if (!c) return;
  c.checked ? picked.add(c.dataset.pick) : picked.delete(c.dataset.pick); renderRows();
});
$('#pick-all').addEventListener('change', e => {
  const shown = filtered().slice(0, ui.limit);
  shown.forEach(s => e.target.checked ? picked.add(s.id) : picked.delete(s.id)); renderRows();
});
$('#bulk-clear').addEventListener('click', () => { picked.clear(); renderRows(); });
$('#bulk-del').addEventListener('click', e => {
  const b = e.currentTarget;
  if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = `Tap again to delete ${picked.size}`; return; }
  const gone = S.sessions.filter(s => picked.has(s.id));
  S.sessions = S.sessions.filter(s => !picked.has(s.id));
  picked.clear(); commit();
  undoBuf = gone;
  toast(`Deleted ${gone.length} ${gone.length === 1 ? 'session' : 'sessions'}`, 'Undo', () => {
    if (!undoBuf) return;
    undoBuf.forEach(s => { S.deleted[s.id] = 0; S.sessions.push(s); }); undoBuf = null; commit(); toast('Restored');
  });
});

function renderAll() {
  $('#sample').hidden = !S.sample;
  $('#review').hidden = !on('review');
  $('#nav-review').hidden = !on('review');
  $('#hours-panel').hidden = !on('hours');
  renderSunday(); if (on('review')) renderReview(); if (on('hours')) renderHours();
  renderHero(); renderProjects(); renderChips(); renderBars(); renderDelta(); renderHeat(); renderFilters(); renderRows();
}
const commit = () => { save(); renderAll(); };

/* ---------- timer actions ---------- */
function act(kind, pid) {
  const now = Date.now(), run = running(pid);
  if ((kind === 'start' || kind === 'focus') && !run) askNotify();
  if (kind === 'start' && !run) S.sessions.push({ id: uid(), pid, start: now, end: null, pause: 0, pausedAt: null, note: '', tags: [] });
  if (kind === 'focus' && !run) { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  if (kind === 'focus' && !run) S.sessions.push({ id: uid(), pid, start: now, end: null, pause: 0, pausedAt: null, note: '', tags: [], focus: { phase: 'work', until: now + S.settings.focusMin * MIN, block: 1, done: 0 } });
  if (kind === 'next-block' && run && run.focus) {
    if (run.pausedAt) { run.pause += now - run.pausedAt; run.pausedAt = null; }
    run.focus = { ...run.focus, phase: 'work', until: now + S.settings.focusMin * MIN, block: run.focus.block + 1 };
  }
  if (kind === 'pause' && run && !run.pausedAt) { run.pausedAt = now; if (run.focus) { run.focus = null; toast('Focus block ended. The timer is paused.'); } }
  if (kind === 'resume' && run && run.pausedAt) { run.pause += now - run.pausedAt; run.pausedAt = null; }
  if (kind === 'stop' && run) {
    if (run.pausedAt) { run.pause += now - run.pausedAt; run.pausedAt = null; }
    run.end = now;
    if (run.focus) { run.blocks = run.focus.done || 0; delete run.focus; }
    delete run.checkedAt;
    if (dur(run) < 1000) S.sessions = S.sessions.filter(s => s !== run);
    else { toast(`Saved ${hm(dur(run))} on ${proj(pid).name}`); if (on('energy')) setTimeout(() => openEnergy(run), 50); }
  }
  commit();
}

/* ---------- dialogs ---------- */
let editing = null, editingP = null;
function openSession(s) {
  editing = s || null;
  const now = Date.now();
  const base = s || { pid: ui.filter || S.projects[0]?.id, start: now - HOUR, end: now, pause: 0, note: '' };
  if (!S.projects.length) { toast('Add a project first'); return; }
  $('#s-title').textContent = s ? 'Edit session' : 'Add a session';
  $('#s-p').innerHTML = S.projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  $('#s-p').value = base.pid;
  $('#s-d').value = inDate(base.start);
  $('#s-a').value = inTime(base.start);
  const live = s && s.end == null;
  $('#s-b').disabled = live;
  $('#s-b').value = live ? '' : inTime(base.end);
  $('#s-b').placeholder = live ? 'Running' : '';
  $('#s-x').value = Math.round((base.pause || 0) / MIN);
  const w = Math.round(dur(base, now) / MIN); $('#s-wh').value = Math.floor(w / 60); $('#s-wm').value = w % 60;
  $('#fs').dataset.w = String(w);
  $('#s-stop-wrap').hidden = !live; $('#s-stop').checked = true;
  $('#s-x').disabled = live && !!s.pausedAt;
  $('#s-n').value = base.note || '';
  $('#s-tags-wrap').hidden = !on('tags') || !S.tags.length;
  $('#s-tags').innerHTML = S.tags.map(t => `<button type="button" class="tchip" data-tag="${esc(t)}" aria-pressed="${(base.tags || []).includes(t)}">${esc(t)}</button>`).join('');
  $('#s-e-wrap').hidden = !on('energy');
  $('#s-e').value = base.energy ? String(base.energy) : '';
  $('#s-err').textContent = '';
  $('#s-del').hidden = !s; $('#s-del').textContent = 'Delete'; delete $('#s-del').dataset.armed;
  $('#dlg-s').showModal();
}
$('#fs').addEventListener('submit', e => {
  e.preventDefault();
  const d = $('#s-d').value, a = $('#s-a').value, b = $('#s-b').value, err = $('#s-err');
  if (!d || !a) { err.textContent = 'Pick a date and a start time.'; return; }
  const start = fromInputs(d, a), live = editing && editing.end == null;
  let end = null;
  if (!live) {
    if (!b) { err.textContent = 'Pick an end time.'; return; }
    end = fromInputs(d, b);
    if (end <= start) end = addDays(end, 1); // crossed midnight
  }
  const pause = Math.max(0, (+$('#s-x').value || 0) * MIN);
  const wMin = Math.max(0, Math.round((+$('#s-wh').value || 0) * 60 + (+$('#s-wm').value || 0)));
  if (editing && String(wMin) !== $('#fs').dataset.w) {
    if (wMin <= 0) { err.textContent = 'Time worked must be at least 1 minute. To remove the session, use Delete.'; return; }
    const keepPause = live && editing.pausedAt ? editing.pause || 0 : pause;
    const base = { pid: $('#s-p').value, start, note: $('#s-n').value.trim() };
    if (live && !$('#s-stop').checked) {
      const upTo = editing.pausedAt || Date.now();
      if (start + wMin * MIN > upTo) { err.textContent = 'That is more time than has passed since it started.'; return; }
      Object.assign(editing, base, { pause: upTo - start - wMin * MIN });
    } else {
      const endAt = start + keepPause + wMin * MIN;
      if (endAt > Date.now()) { err.textContent = 'That would end in the future. Pick an earlier start or less time.'; return; }
      Object.assign(editing, base, { end: endAt, pause: keepPause, pausedAt: null, checkedAt: undefined });
      if (editing.focus) { editing.blocks = editing.focus.done || 0; editing.focus = undefined; }
    }
    if (on('tags')) editing.tags = $$('#s-tags [aria-pressed=true]').map(b => b.dataset.tag);
    if (on('energy')) editing.energy = +$('#s-e').value || null;
    $('#dlg-s').close(); commit();
    toast(`Saved ${hm(wMin * MIN)} on ${proj(editing.pid).name}${editing.end == null ? ', still running' : ''}`);
    return;
  }
  if (live && start > Date.now()) { err.textContent = 'A running session cannot start in the future.'; return; }
  if (!live && end - start - pause <= 0) { err.textContent = 'The break is longer than the session.'; return; }
  if (!live && end - start > 24 * HOUR) { err.textContent = 'Sessions can be at most 24 hours.'; return; }
  const fields = { pid: $('#s-p').value, start, note: $('#s-n').value.trim() };
  if (on('tags')) fields.tags = $$('#s-tags [aria-pressed=true]').map(b => b.dataset.tag);
  if (on('energy')) fields.energy = +$('#s-e').value || null;
  if (!live) Object.assign(fields, { end, pause });
  else if (!editing.pausedAt) fields.pause = pause;
  if (editing) Object.assign(editing, fields);
  else S.sessions.push({ id: uid(), pausedAt: null, ...fields });
  $('#dlg-s').close(); commit(); toast(editing ? 'Session updated' : 'Session added');
});
$('#s-del').addEventListener('click', e => {
  const b = e.currentTarget;
  if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again to delete'; return; }
  S.sessions = S.sessions.filter(s => s !== editing);
  $('#dlg-s').close(); commit(); toast('Session deleted');
});

function openProject(p) {
  editingP = p || null;
  $('#p-title').textContent = p ? 'Edit project' : 'New project';
  $('#p-n').value = p ? p.name : '';
  $('#p-g').value = p ? p.goal : 10;
  const used = S.projects.map(x => x.color);
  const pick = p ? p.color : (COLORS.find(c => !used.includes(c)) || COLORS[0]);
  $('#p-c').innerHTML = COLORS.map((c, i) => `<label style="--c:${c}"><input type="radio" name="pc" value="${c}" ${c === pick ? 'checked' : ''} aria-label="Colour ${i + 1}"><span></span></label>`).join('');
  $('#p-err').textContent = '';
  $('#p-del').hidden = !p; $('#p-del').textContent = 'Delete project'; delete $('#p-del').dataset.armed;
  $('#dlg-p').showModal();
  $('#p-n').focus();
}
$('#fp').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#p-n').value.trim();
  if (!name) { $('#p-err').textContent = 'Give the project a name.'; return; }
  const goal = Math.max(0, Math.min(168, +$('#p-g').value || 0));
  const color = ($('input[name=pc]:checked') || {}).value || COLORS[0];
  if (editingP) Object.assign(editingP, { name, goal, color });
  else S.projects.push({ id: uid(), name, goal, color });
  $('#dlg-p').close(); commit();
});
$('#p-del').addEventListener('click', e => {
  const b = e.currentTarget, n = S.sessions.filter(s => s.pid === editingP.id).length;
  if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = `Tap again: removes ${n} ${n === 1 ? 'session' : 'sessions'}`; return; }
  S.projects = S.projects.filter(p => p !== editingP);
  S.sessions = S.sessions.filter(s => s.pid !== editingP.id);
  $('#dlg-p').close(); commit(); toast('Project deleted');
});
$$('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

/* ---------- CSV + backup ---------- */
function csv() {
  const q = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const rows = filtered().map(s => {
    const p = proj(s.pid);
    return [inDate(s.start), p.name, inTime(s.start), s.end ? inTime(s.end) : '', (dur(s) / HOUR).toFixed(2), Math.round((s.pause || 0) / MIN), s.end ? 'done' : (s.pausedAt ? 'paused' : 'running'), s.note || '', (s.tags || []).join('; '), s.energy || ''].map(q).join(',');
  });
  return ['Date,Project,Start,End,Hours,Break (min),Status,Note,Tags,Energy (1-5)', ...rows].join('\n');
}
function download(name, text, type) {
  try {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (e) { toast('Download blocked here. Use Copy CSV instead.'); }
}
$('#dl-csv').addEventListener('click', () => download(`tend-sessions-${dayKey(Date.now())}.csv`, csv(), 'text/csv'));
$('#copy-csv').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(csv()); toast('CSV copied to clipboard'); } catch (e) { toast('Clipboard is blocked here'); }
});
$('#backup').addEventListener('click', () => download(`tend-backup-${dayKey(Date.now())}.json`, JSON.stringify(S, null, 2), 'application/json'));
$('#restore').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!Array.isArray(d.projects) || !Array.isArray(d.sessions)) throw 0;
    S = migrate({ ...d, sample: false }); commit(); toast('Backup restored');
  } catch (err) { toast('That file is not a Tend backup'); }
  e.target.value = '';
});

/* ---------- events ---------- */
let tt;
function toast(msg, label, fn) {
  const t = $('#toast'); t.textContent = msg;
  if (label) { const b = document.createElement('button'); b.type = 'button'; b.className = 'toast-act'; b.textContent = label; b.addEventListener('click', () => { t.classList.remove('show'); fn(); }); t.append(' ', b); }
  t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), label ? 8000 : 2600);
}

$('#grid').addEventListener('click', e => {
  if (e.target.closest('#add-card')) return openProject();
  const tg = e.target.closest('[data-tag]');
  if (tg) { const s = running(tg.closest('[data-pid]').dataset.pid); if (s) { s.tags = s.tags || []; s.tags = s.tags.includes(tg.dataset.tag) ? s.tags.filter(t => t !== tg.dataset.tag) : [...s.tags, tg.dataset.tag]; tg.setAttribute('aria-pressed', String(s.tags.includes(tg.dataset.tag))); save(); renderRows(); } return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const pid = b.closest('[data-pid]').dataset.pid;
  if (b.dataset.act === 'edit-project') openProject(proj(pid));
  else if (b.dataset.act === 'fix-time') openSession(running(pid));
  else act(b.dataset.act, pid);
});
$('#grid').addEventListener('input', e => {
  const id = e.target.dataset.note; if (!id) return;
  const s = S.sessions.find(x => x.id === id); if (s) { s.note = e.target.value; save(); }
});
$('#grid').addEventListener('change', e => { if (e.target.dataset.note) renderRows(); });
$('#new-project').addEventListener('click', () => openProject());
['#chips', '#chips2'].forEach(id => $(id).addEventListener('click', e => { const c = e.target.closest('[data-chip]'); if (!c) return; ui.filter = c.dataset.chip; saveUi(); renderChips(); renderBars(); renderDelta(); renderHeat(); if (on('hours')) renderHours(); }));
$$('.seg [data-range]').forEach(b => b.addEventListener('click', () => { ui.range = +b.dataset.range; saveUi(); renderChips(); renderBars(); renderDelta(); }));
$('#f-proj').addEventListener('change', () => { ui.limit = 40; renderRows(); });
$('#f-range').addEventListener('change', () => { ui.limit = 40; renderRows(); });
$('#more').addEventListener('click', () => { ui.limit += 40; renderRows(); });
$('#rows').addEventListener('click', e => { const b = e.target.closest('[data-act=edit-session]'); if (b) openSession(S.sessions.find(s => s.id === b.closest('tr').dataset.sid)); });
$('#add-session').addEventListener('click', () => openSession());
$('#clear-sample').addEventListener('click', () => { S = migrate({ projects: [], sessions: [], sample: false, settings: S.settings, tags: S.tags }); commit(); toast('Sample data cleared. Add your first project.'); });

// Keep tabs in sync, and refresh day-based views after midnight
addEventListener('storage', e => { if (e.key === KEY) { S = load(); stampPrev = stampMap(); renderAll(); } });
let lastDay = dayKey(Date.now());
setInterval(() => { if (dayKey(Date.now()) !== lastDay) { lastDay = dayKey(Date.now()); renderAll(); } else tick(); }, 1000);
setInterval(() => { if (S.sessions.some(s => s.end == null && !s.pausedAt)) { renderHero(); renderBars(); renderDelta(); if (on('review')) renderReview(); } }, 60000);

// Markdown export of the full session list
addEventListener('claude:export', e => e.detail?.setRows?.('#list', filtered().map(s => ({ Date: dateLbl(s.start), Project: proj(s.pid).name, Start: tod(s.start), End: s.end ? tod(s.end) : 'running', Duration: hm(dur(s)), Note: s.note || '' }))));

/* ================= extras: each can be switched off in Settings ================= */

/* ---------- sound + notices ---------- */
let actx = null;
function chime() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t = actx.currentTime;
    [660, 880].forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain(), at = t + i * 0.18;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.12, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.6);
      o.connect(g).connect(actx.destination); o.start(at); o.stop(at + 0.65);
    });
  } catch (e) {}
}
function notify(msg) {
  toast(msg); chime();
  if (document.hidden) { document.title = '● ' + msg; addEventListener('focus', () => { document.title = 'Tend time tracker'; }, { once: true }); }
}

/* ---------- focus mode ---------- */
function focusTick(now) {
  let changed = false;
  S.sessions.forEach(s => {
    if (s.end != null || !s.focus) return;
    const f = s.focus;
    if (f.phase === 'work' && now >= f.until) {
      s.pausedAt = f.until; f.done = (f.done || 0) + 1; f.phase = 'break'; f.until += S.settings.breakMin * MIN; changed = true;
      notify(`${proj(s.pid)?.name || 'Focus'}: block ${f.block} done. Take a ${S.settings.breakMin} minute break.`);
    } else if (f.phase === 'break' && now >= f.until) {
      f.phase = 'ready'; changed = true;
      notify(`Break's over. Ready for block ${f.block + 1}?`);
    }
  });
  if (changed) { save(); renderAll(); return; }
  $$('[data-ftxt]').forEach(el => {
    const s = S.sessions.find(x => x.id === el.dataset.ftxt); if (!s || !s.focus) return;
    const i = focusInfo(s, now); el.textContent = i.txt;
    const bar = $(`[data-fbar="${CSS.escape(s.id)}"]`); if (bar) bar.style.width = i.pct.toFixed(1) + '%';
  });
}

/* ---------- idle nudge ---------- */
let nudgeId = null;
function hideNudge() { nudgeId = null; $('#nudge').hidden = true; }
function idleTick(now) {
  if (!on('idle')) { if (nudgeId) hideNudge(); return; }
  if (nudgeId) { const s = S.sessions.find(x => x.id === nudgeId); if (!s || s.end != null || s.pausedAt) hideNudge(); return; }
  const s = S.sessions.find(x => x.end == null && !x.pausedAt && !x.focus && proj(x.pid) && now - (x.checkedAt || x.start) > S.settings.idleH * HOUR);
  if (!s) return;
  nudgeId = s.id;
  $('#nudge-t').textContent = `${proj(s.pid).name} has been running for ${hm(dur(s, now))}. Still working on it?`;
  $('#nudge').hidden = false; chime();
}
$('#nudge').addEventListener('click', e => {
  const b = e.target.closest('[data-nudge]'); if (!b) return;
  const s = S.sessions.find(x => x.id === nudgeId); hideNudge();
  if (!s || s.end != null) return;
  const v = b.dataset.nudge;
  if (v === 'fix') { openSession(s); return; }
  if (v === 'keep') { s.checkedAt = Date.now(); save(); return; }
  if (v === 'now') { act('stop', s.pid); return; }
  const back = Date.now() - (+v) * MIN;
  if (back - s.start - (s.pause || 0) <= 0) { S.sessions = S.sessions.filter(x => x !== s); commit(); toast('Removed the session: nothing was left after taking that time off'); return; }
  s.end = back; delete s.checkedAt; commit();
  toast(`Stopped at ${tod(back)} and saved ${hm(dur(s))}`);
  if (on('energy')) openEnergy(s);
});

/* ---------- energy rating ---------- */
let energyFor = null;
function openEnergy(s) {
  energyFor = s;
  $('#e-sub').textContent = `${proj(s.pid)?.name || ''}, ${hm(dur(s))}. Over time this shows what drains you and what flows.`;
  if (!$('#dlg-e').open) $('#dlg-e').showModal();
}
$('#e-btns').addEventListener('click', e => {
  const b = e.target.closest('[data-e]'); if (!b || !energyFor) return;
  energyFor.energy = +b.dataset.e; energyFor = null;
  $('#dlg-e').close(); commit();
});
$('#s-tags').addEventListener('click', e => { const b = e.target.closest('[data-tag]'); if (b) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); });

/* ---------- time-of-day heatmap ---------- */
const DN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hLbl = h => `${h % 12 || 12} ${h % 24 < 12 ? 'AM' : 'PM'}`;
function hourGrid(from, to, pid) {
  const g = Array.from({ length: 7 }, () => new Array(24).fill(0)), now = Date.now();
  S.sessions.forEach(s => {
    if ((pid && s.pid !== pid) || !proj(s.pid)) return;
    const e = s.end ?? s.pausedAt ?? now; if (e <= from || s.start >= to || e <= s.start) return;
    const ratio = dur(s, now) / (e - s.start), end = Math.min(e, to);
    let t = Math.max(s.start, from);
    while (t < end) {
      const d = new Date(t), next = Math.min(new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime(), end);
      g[(d.getDay() + 6) % 7][d.getHours()] += (next - t) * ratio; t = next;
    }
  });
  return g;
}
function bestWindow(g) {
  const hrs = new Array(24).fill(0); g.forEach(r => r.forEach((v, h) => { hrs[h] += v; }));
  const tot = hrs.reduce((a, b) => a + b, 0); let best = 0, bh = 9;
  for (let h = 0; h <= 21; h++) { const v = hrs[h] + hrs[h + 1] + hrs[h + 2]; if (v > best) { best = v; bh = h; } }
  return { h: bh, pct: tot ? Math.round(best / tot * 100) : 0, tot };
}
function renderHours() {
  const now = Date.now(), g = hourGrid(addDays(sow(now), -49), now + 1, ui.filter);
  const max = Math.max(1, ...g.flat());
  const short = h => h === 0 ? '12a' : h < 12 ? h + 'a' : h === 12 ? '12p' : (h - 12) + 'p';
  let html = '<span></span>' + Array.from({ length: 24 }, (_, h) => `<span class="hl">${h % 3 === 0 ? short(h) : ''}</span>`).join('');
  g.forEach((row, d) => {
    html += `<span class="d">${DN[d]}</span>` + row.map((v, h) => {
      const r = v / max, l = !v ? 0 : r < 0.25 ? 1 : r < 0.5 ? 2 : r < 0.75 ? 3 : 4;
      return `<span class="hc l${l}" title="${DN[d]} ${hLbl(h)} to ${hLbl(h + 1)}: ${hm(v)} over 8 weeks"></span>`;
    }).join('');
  });
  $('#hours').innerHTML = html;
  const b = bestWindow(g); let bd = 0, bh = 0, bv = 0;
  g.forEach((r, d) => r.forEach((v, h) => { if (v > bv) { bv = v; bd = d; bh = h; } }));
  const name = ui.filter ? proj(ui.filter)?.name : '';
  $('#hours-title').textContent = name ? `When you work on ${name}, last 8 weeks` : 'When you work, last 8 weeks';
  $('#hours-note').innerHTML = b.tot
    ? `Your strongest window is <b>${hLbl(b.h)} to ${hLbl(b.h + 3)}</b>, holding <b>${b.pct}%</b> of your time. Busiest single hour: <b>${DN[bd]} ${hLbl(bh)}</b>. Plan your hardest work there.`
    : 'Track a few sessions to see when you work best.';
}

/* ---------- weekly review ---------- */
ui.rweek = new Date().getDay() === 1 ? -1 : 0;
function reviewData(off) {
  const now = Date.now(), a = addDays(sow(now), 7 * off), cur = off === 0, end = cur ? now + 1 : addDays(a, 7);
  const pace = cur ? Math.min(1, (now - a) / (7 * 24 * HOUR)) : 1;
  const inWeek = s => s.start >= a && s.start < end && proj(s.pid);
  const total = sumIn(a, end, '', now);
  const prev = sumIn(addDays(a, -7), cur ? addDays(a, -7) + (now - a) : a, '', now);
  const rows = S.projects.map(p => {
    const ms = sumIn(a, end, p.id, now), g = p.goal * HOUR, r = g ? ms / g : null;
    const ss = S.sessions.filter(s => s.pid === p.id && inWeek(s) && s.energy);
    const en = ss.length ? ss.reduce((t, s) => t + s.energy, 0) / ss.length : null;
    const status = !g ? 'nogoal' : ms === 0 ? 'none' : r >= 1 ? 'met' : r >= pace * 0.9 ? 'pace' : r >= pace * 0.5 ? 'behind' : 'neglected';
    return { p, ms, g, r, en, status };
  });
  const tagMs = {}, tagEn = {};
  S.sessions.forEach(s => {
    if (!inWeek(s)) return;
    const d = dur(s, now), ts = s.tags && s.tags.length ? s.tags : ['Untagged'];
    ts.forEach(t => { tagMs[t] = (tagMs[t] || 0) + d / ts.length; if (s.energy) { (tagEn[t] = tagEn[t] || []).push(s.energy); } });
  });
  return { a, end, cur, pace, total, prev, rows, tagMs, tagEn, hours: hourGrid(a, end, '') };
}
function shifts(R) {
  const out = [], days = R.cur ? 'the rest of the week' : 'next week';
  R.rows.filter(x => x.g).forEach(x => {
    const name = `<b>${esc(x.p.name)}</b>`;
    if (x.status === 'none') out.push([3, `${name} got no time${R.cur ? ' yet' : ''}. Put a first block in the calendar for Monday morning, even 45 minutes.`]);
    else if (x.status === 'neglected') out.push([2, `${name} got ${hm(x.ms)} of its ${x.p.goal}h goal. That's about ${hm((x.g - x.ms) / 5)} a day over five days to catch up ${days}.`]);
    else if (x.r > 1.25) out.push([1, `${name} ran ${hm(x.ms - x.g)} over its goal. If something else slipped, move time from here, or raise its goal to ${Math.round(x.ms / HOUR)}h.`]);
  });
  if (on('tags')) {
    const tot = Object.values(R.tagMs).reduce((a, b) => a + b, 0), shallow = (R.tagMs.Meetings || 0) + (R.tagMs.Admin || 0);
    if (tot > 2 * HOUR && shallow / tot > 0.35) out.push([2, `Meetings and admin took <b>${Math.round(shallow / tot * 100)}%</b> of your tracked time. Protect two or three deep work mornings.`]);
  }
  if (on('energy')) {
    const low = R.rows.filter(x => x.en && x.en < 2.8).sort((a, b) => a.en - b.en)[0];
    if (low) out.push([1, `<b>${esc(low.p.name)}</b> averaged ${low.en.toFixed(1)} energy. Try shorter blocks, or move it to your strongest hours.`]);
  }
  if (on('hours')) { const b = bestWindow(R.hours); if (b.tot > 3 * HOUR) out.push([0, `Your best window was <b>${hLbl(b.h)} to ${hLbl(b.h + 3)}</b>. Keep it free for the hardest work.`]); }
  if (!out.length) out.push([0, R.total ? 'Every project with a goal is on track. Keep the same rhythm.' : 'Nothing tracked in this week yet.']);
  return out.sort((a, b) => b[0] - a[0]).slice(0, 5).map(x => x[1]);
}
function renderReview() {
  const R = reviewData(ui.rweek), key = dayKey(R.a);
  const fmt = t => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
  $('#rv-range').textContent = `${R.cur ? 'This week' : ui.rweek === -1 ? 'Last week' : `${-ui.rweek} weeks ago`}: ${fmt(R.a)} to ${fmt(addDays(R.a, 6))}`;
  $('#rv-next').disabled = ui.rweek >= 0;
  $('#rv-now').setAttribute('aria-pressed', String(ui.rweek === 0));
  const diff = R.total - R.prev;
  $('#rv-title').textContent = `${hm(R.total)} tracked ${R.cur ? 'so far' : 'that week'}`;
  $('#rv-sub').innerHTML = `<span class="${diff >= 0 ? 'inc' : 'dec'}">${diff >= 0 ? '+' : '−'}${hm(Math.abs(diff))}</span> compared with the week before${R.cur ? ' at the same point' : ''}.`;
  const scale = Math.max(HOUR, ...R.rows.map(x => Math.max(x.g, x.ms)));
  const lbl = { met: 'Goal met', pace: 'On pace', behind: 'Behind', neglected: 'Neglected', none: 'Not touched', nogoal: 'No goal' };
  $('#rv-rows').innerHTML = R.rows.length ? R.rows.sort((a, b) => b.ms - a.ms).map(x => `<div class="rv-row" style="--c:${esc(x.p.color)}">
      <div class="rv-name"><span class="swatch"></span><b>${esc(x.p.name)}</b><span class="st ${x.status}">${lbl[x.status]}</span></div>
      <div class="rv-bar"><i style="width:${x.ms / scale * 100}%"></i>${x.g ? `<span class="goal" style="left:${x.g / scale * 100}%" title="Goal ${x.p.goal}h"></span>` : ''}</div>
      <div class="rv-fig">${hm(x.ms)}${x.g ? ` <small>of ${x.p.goal}h · ${Math.round(x.r * 100)}%</small>` : ''}${on('energy') && x.en ? ` <small class="en-txt">energy ${x.en.toFixed(1)}</small>` : ''}</div>
    </div>`).join('') : '<p class="empty">Add a project to start reviewing your weeks.</p>';
  $('#rv-shift').innerHTML = shifts(R).map(t => `<li>${t}</li>`).join('');
  const note = $('#rv-note'); if (document.activeElement !== note) note.value = S.reviews[key] || '';
  note.dataset.week = key;
  $('#rv-tags-panel').hidden = !on('tags');
  if (on('tags')) {
    const ent = Object.entries(R.tagMs).sort((a, b) => b[1] - a[1]), tmax = Math.max(1, ...ent.map(e => e[1])), tot = ent.reduce((t, e) => t + e[1], 0);
    $('#rv-tags').innerHTML = ent.length ? ent.map(([t, ms]) => { const en = R.tagEn[t]; return `<div class="tg-row"><span>${esc(t)}</span><div class="tg-bar"><i style="width:${ms / tmax * 100}%"></i></div><span class="num">${hm(ms)} <small>${Math.round(ms / tot * 100)}%${on('energy') && en ? ` · energy ${(en.reduce((a, b) => a + b, 0) / en.length).toFixed(1)}` : ''}</small></span></div>`; }).join('') : '<p class="sub sm">No sessions this week.</p>';
  }
  renderReport(R);
  renderCompare();
}
function reportParts(R) {
  const goalRows = R.rows.filter(x => x.g);
  const met = goalRows.filter(x => x.ms >= x.g);
  const missed = goalRows.filter(x => x.ms < x.g).sort((a, b) => (b.g - b.ms) - (a.g - a.ms));
  const gap = missed.reduce((t, x) => t + x.g - x.ms, 0);
  const days = Array.from({ length: 7 }, (_, d) => { const a = addDays(R.a, d); return { a, ms: a > Date.now() ? null : sumIn(a, addDays(a, 1)) }; });
  const best = days.reduce((m, d) => d.ms > (m?.ms || 0) ? d : m, null);
  return { goalRows, met, missed, gap, days, best };
}
function renderReport(R) {
  const P = reportParts(R), wk = t => new Date(t).toLocaleDateString([], { weekday: 'long' });
  $('#rv-stats').innerHTML = [
    ['Goals met', `${P.met.length} of ${P.goalRows.length}`, ''],
    [R.cur ? 'Still to reach goals' : 'Goal gap', hm(P.gap), P.gap ? 'dec' : 'inc'],
    ['Best day', P.best ? wk(P.best.a) : '—', '', P.best ? hm(P.best.ms) : ''],
    ['Active days', String(P.days.filter(d => d.ms).length) + ' of 7', ''],
  ].map(([k, v, c, sub]) => `<div><span>${k}</span><b class="${c}">${esc(v)}</b>${sub ? `<small>${sub}</small>` : ''}</div>`).join('');
  const dmax = Math.max(HOUR, ...P.days.map(d => d.ms || 0));
  $('#rv-days').innerHTML = P.days.map(d => `<div class="rd ${d.ms == null ? 'fut' : ''} ${d.a === sod(Date.now()) ? 'today' : ''}" title="${esc(dateLbl(d.a))}: ${d.ms == null ? 'still to come' : hm(d.ms)}">
      <span class="rd-v">${d.ms ? hm(d.ms) : d.ms == null ? '' : '0m'}</span><div class="rd-b"><i style="height:${(d.ms || 0) / dmax * 100}%"></i></div><span class="rd-l">${new Date(d.a).toLocaleDateString([], { weekday: 'short' })}</span></div>`).join('');
  const item = (x, kind) => `<li class="${kind}" style="--c:${esc(x.p.color)}"><span class="swatch"></span><span><b>${esc(x.p.name)}</b> ${hm(x.ms)} of ${x.p.goal}h${kind === 'miss' ? `, <span class="dec">gap ${hm(x.g - x.ms)}</span>` : kind === 'done' && x.ms > x.g ? `, <span class="inc">+${hm(x.ms - x.g)} over</span>` : ''}</span></li>`;
  $('#rv-dm').innerHTML = (P.met.length ? `<h4 class="mini-h inc">Done</h4><ul>${P.met.map(x => item(x, 'done')).join('')}</ul>` : '') +
    (P.missed.length ? `<h4 class="mini-h dec">${R.cur ? 'Still short' : 'Missed'}</h4><ul>${P.missed.map(x => item(x, 'miss')).join('')}</ul>` : '') +
    (!P.goalRows.length ? '<p class="sub sm">Set weekly goals on your projects to see what was done and missed.</p>' : '');
}
function reportText() {
  const R = reviewData(ui.rweek), P = reportParts(R), f = t => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
  const strip = t => t.replace(/<[^>]+>/g, '');
  const L = [`# Tend weekly report: ${f(R.a)} to ${f(addDays(R.a, 6))}${R.cur ? ' (in progress)' : ''}`, '',
    `Total: ${hm(R.total)} (${R.total >= R.prev ? '+' : '-'}${hm(Math.abs(R.total - R.prev))} vs the week before)`,
    `Goals met: ${P.met.length} of ${P.goalRows.length}. Goal gap: ${hm(P.gap)}.`,
    P.best ? `Best day: ${dateLbl(P.best.a)}, ${hm(P.best.ms)}` : '', '', '## Projects',
    ...R.rows.map(x => `- ${x.p.name}: ${hm(x.ms)}${x.g ? ` of ${x.p.goal}h (${Math.round(x.r * 100)}%)` : ''}${x.g && x.ms < x.g ? `, gap ${hm(x.g - x.ms)}` : ''}`),
    '', '## Day by day', ...P.days.map(d => `- ${dateLbl(d.a)}: ${d.ms == null ? '-' : hm(d.ms)}`),
    '', '## What to shift next week', ...shifts(R).map(t => '- ' + strip(t))];
  const note = S.reviews[dayKey(R.a)]; if (note) L.push('', '## Note to self', note);
  return L.filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
}
function renderCompare() {
  const now = Date.now(), weeks = [];
  for (let k = -7; k <= 0; k++) {
    const a = addDays(sow(now), 7 * k), end = k === 0 ? now + 1 : addDays(a, 7);
    const per = S.projects.map(p => ({ p, ms: sumIn(a, end, p.id, now) }));
    const total = per.reduce((t, x) => t + x.ms, 0);
    const goals = per.filter(x => x.p.goal > 0);
    weeks.push({ k, a, per, total, met: goals.filter(x => x.ms >= x.p.goal * HOUR).length, ng: goals.length, gap: goals.reduce((t, x) => t + Math.max(0, x.p.goal * HOUR - x.ms), 0) });
  }
  const tmax = Math.max(HOUR, ...weeks.map(w => w.total));
  const hd = w => new Date(w.a).toLocaleDateString([], { month: 'short', day: 'numeric' });
  const sel = w => w.k === ui.rweek ? ' sel' : '';
  const hrs = ms => ms ? (ms / HOUR).toFixed(ms < 10 * HOUR ? 1 : 0) + 'h' : '–';
  $('#cmp').innerHTML = `<thead><tr><th>Project</th>${weeks.map(w => `<th class="wk${sel(w)}"><button data-week="${w.k}" aria-label="Open report for week of ${hd(w)}"><span class="wb"><i style="height:${w.total / tmax * 100}%"></i></span>${w.k === 0 ? 'This week' : hd(w)}</button></th>`).join('')}</tr></thead>
    <tbody>${S.projects.map((p, i) => `<tr style="--c:${esc(p.color)}"><th><span class="swatch"></span>${esc(p.name)}${p.goal ? ` <small>${p.goal}h goal</small>` : ''}</th>${weeks.map(w => { const ms = w.per[i].ms, r = p.goal ? Math.min(1, ms / (p.goal * HOUR)) : 0;
      return `<td class="c${sel(w)} ${p.goal && ms >= p.goal * HOUR ? 'hit' : ''}" style="--f:${Math.round(r * 70)}%" title="${esc(p.name)}, week of ${hd(w)}: ${hm(ms)}${p.goal ? ` of ${p.goal}h` : ''}">${hrs(ms)}</td>`; }).join('')}</tr>`).join('')}
      <tr class="tot"><th>Total</th>${weeks.map((w, i) => { const pv = weeks[i - 1]; const d = pv ? w.total - pv.total : 0; return `<td class="${sel(w).trim()}">${hrs(w.total)}${pv && w.k !== 0 ? `<small class="${d >= 0 ? 'inc' : 'dec'}">${d >= 0 ? '▲' : '▼'} ${hrs(Math.abs(d))}</small>` : ''}</td>`; }).join('')}</tr>
      <tr class="tot"><th>Goals met</th>${weeks.map(w => `<td class="${sel(w).trim()}">${w.met}/${w.ng}</td>`).join('')}</tr>
      <tr class="tot"><th>Goal gap</th>${weeks.map(w => `<td class="${sel(w).trim()} ${w.gap ? 'dec' : 'inc'}">${w.k === 0 && w.gap ? '<small>left </small>' : ''}${hm(w.gap)}</td>`).join('')}</tr></tbody>`;
}
$('#cmp').addEventListener('click', e => { const b = e.target.closest('[data-week]'); if (!b) return; ui.rweek = +b.dataset.week; renderReview(); $('#review').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); });
$('#rv-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(reportText()); toast('Weekly report copied'); } catch (e) { toast('Clipboard is blocked here'); } });
$('#rv-dl').addEventListener('click', () => { const R = reviewData(ui.rweek); download(`tend-week-${dayKey(R.a)}.md`, reportText(), 'text/markdown'); });

function renderSunday() {
  const d = new Date().getDay(), wk = d === 1 ? -1 : 0, key = dayKey(addDays(sow(Date.now()), 7 * wk));
  const show = on('review') && (d === 0 || d === 1) && !S.reviews[key] && S.projects.length > 0;
  $('#sunday').hidden = !show;
  if (show) $('#sunday-t').textContent = d === 0 ? "It's Sunday. Two minutes on your weekly review will set up next week." : 'New week. Take two minutes to review last week before you start.';
}
$('#rv-prev').addEventListener('click', () => { ui.rweek--; renderReview(); });
$('#rv-next').addEventListener('click', () => { ui.rweek = Math.min(0, ui.rweek + 1); renderReview(); });
$('#rv-now').addEventListener('click', () => { ui.rweek = 0; renderReview(); });
$('#rv-note').addEventListener('input', e => { const k = e.target.dataset.week; if (!k) return; const v = e.target.value; if (v.trim()) S.reviews[k] = v; else delete S.reviews[k]; save(); });
$('#rv-note').addEventListener('change', renderSunday);
$('#sunday-go').addEventListener('click', () => { ui.rweek = new Date().getDay() === 1 ? -1 : 0; renderReview(); $('#review').scrollIntoView(); setTimeout(() => $('#rv-note').focus({ preventScroll: true }), 400); });

/* ---------- settings ---------- */
const FEATURES = [
  ['review', 'Weekly review', 'Where the hours went, which projects slipped, and what to shift next week'],
  ['focus', 'Focus mode', 'Pomodoro-style blocks, with breaks that are not counted'],
  ['idle', 'Idle nudge', 'Asks whether you are still working when a timer runs long'],
  ['tags', 'Kinds of work', 'Tag sessions as deep work, meetings, admin and so on'],
  ['hours', 'Time-of-day heatmap', 'Shows the hours of the week when you work most'],
  ['energy', 'Energy rating', 'Rate your energy from 1 to 5 when you stop a session'],
  ['remind', 'Still-running reminder', 'A pop-up on your computer while a timer runs, every few minutes you choose'],
];
function openSettings() {
  $('#set-toggles').innerHTML = FEATURES.map(([k, n, d]) => `<label class="tog"><input type="checkbox" id="set-${k}" ${on(k) ? 'checked' : ''}><span class="sw" aria-hidden="true"></span><span><b>${n}</b><small>${d}</small></span></label>`).join('');
  $('#set-fm').value = S.settings.focusMin; $('#set-bm').value = S.settings.breakMin; $('#set-ih').value = S.settings.idleH; $('#set-rm').value = S.settings.remindMin; renderNotifyState();
  $('#set-tags').value = S.tags.join(', ');
  $('#dlg-set').showModal();
}
$('#fset').addEventListener('submit', e => {
  e.preventDefault();
  FEATURES.forEach(([k]) => { S.settings[k] = $('#set-' + k).checked; });
  const num = (id, lo, hi, def) => { const v = +$(id).value; return v >= lo && v <= hi ? v : def; };
  S.settings.focusMin = Math.round(num('#set-fm', 5, 180, 25));
  S.settings.breakMin = Math.round(num('#set-bm', 1, 60, 5));
  S.settings.idleH = num('#set-ih', 0.5, 12, 2);
  S.settings.remindMin = Math.round(num('#set-rm', 5, 240, 30));
  S.tags = [...new Set($('#set-tags').value.split(',').map(t => t.trim()).filter(Boolean))].slice(0, 12);
  $('#dlg-set').close(); commit(); toast('Settings saved');
});
$('#open-settings').addEventListener('click', openSettings);


/* ================= erase old data ================= */
const ERASE = {
  before_today: ['Everything before today', () => sod(Date.now())],
  before_week: ['Everything before this week (Monday)', () => sow(Date.now())],
  all: ['All sessions, including today', () => Infinity],
};
function eraseList(kind) { const cut = ERASE[kind][1](); return S.sessions.filter(x => x.start < cut && (kind === 'all' || x.end != null)); }
function renderErase() {
  const kind = $('#er-k').value, list = eraseList(kind);
  $('#er-sum').textContent = list.length ? `This removes ${list.length} ${list.length === 1 ? 'session' : 'sessions'} (${hm(list.reduce((t, x) => t + dur(x), 0))}). Your projects stay.` : 'Nothing to erase for this choice.';
  const b = $('#er-go'); b.disabled = !list.length; b.textContent = 'Erase'; b.dataset.armed = '';
}
$('#erase-old').addEventListener('click', () => { $('#er-k').value = 'before_today'; renderErase(); $('#dlg-er').showModal(); });
$('#er-k').addEventListener('change', renderErase);
$('#er-go').addEventListener('click', e => {
  const b = e.currentTarget, kind = $('#er-k').value;
  if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again to erase'; return; }
  const gone = eraseList(kind), ids = new Set(gone.map(x => x.id));
  S.sessions = S.sessions.filter(x => !ids.has(x.id));
  $('#dlg-er').close(); picked.clear(); commit();
  undoBuf = gone;
  toast(`Erased ${gone.length} ${gone.length === 1 ? 'session' : 'sessions'}`, 'Undo', () => {
    if (!undoBuf) return;
    undoBuf.forEach(x => { S.deleted[x.id] = 0; S.sessions.push(x); }); undoBuf = null; commit(); toast('Restored');
  });
});

/* ================= still-running reminder ================= */
/* While a timer runs, Tend shows a system pop-up every few minutes (30 by default) with the time so far,
   keeps the time in the window title, and puts a badge on the app icon. Pop-ups only appear while Tend
   is open somewhere (a window or tab, even minimised) and the computer is awake. */
const remindSeen = new Map(); // session id -> number of reminders already shown (in memory, not synced)
const canNotify = () => 'Notification' in window;
function askNotify() {
  if (!on('remind') || !canNotify() || Notification.permission !== 'default') return;
  try { Notification.requestPermission().then(renderNotifyState); } catch (e) {}
}
function renderNotifyState() {
  const el = $('#set-notify'); if (!el) return;
  const st = canNotify() ? Notification.permission : 'unsupported';
  el.dataset.state = st;
  $('#set-notify-t').textContent = {
    granted: 'Pop-ups are allowed on this device.',
    denied: 'Pop-ups are blocked for Tend. Allow them in your browser\'s site settings, then reopen Tend. Until then the reminder shows inside Tend.',
    default: 'Pop-ups are not allowed yet on this device.',
    unsupported: 'This browser cannot show pop-ups, so the reminder shows inside Tend.',
  }[st];
  $('#set-notify-b').hidden = st !== 'default';
}
$('#set-notify-b').addEventListener('click', () => { try { Notification.requestPermission().then(renderNotifyState); } catch (e) {} });
function remindTick(now) {
  const live = S.sessions.filter(x => x.end == null && proj(x.pid));
  const runningNow = live.filter(x => !x.pausedAt);
  // window title and app-icon badge
  const lead = runningNow[0];
  document.title = lead ? `${clock(dur(lead, now))} · ${proj(lead.pid).name} · Tend` : 'Tend time tracker';
  if ('setAppBadge' in navigator) { const n = runningNow.length; if (n !== remindTick.badge) { remindTick.badge = n; (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); } }
  if (!on('remind')) return;
  const every = Math.max(5, +S.settings.remindMin || 30) * MIN;
  runningNow.forEach(x => {
    const count = Math.floor(dur(x, now) / every);
    if (!remindSeen.has(x.id)) { remindSeen.set(x.id, count); return; } // no burst of old reminders when Tend opens
    if (count <= remindSeen.get(x.id)) return;
    remindSeen.set(x.id, count);
    const p = proj(x.pid), msg = `${p.name} is still running: ${hm(dur(x, now))} so far.`;
    if (canNotify() && Notification.permission === 'granted') {
      try {
        const n = new Notification('Tend: timer still running', { body: `${msg} Click to stop it or fix the time.`, tag: 'tend-' + x.id, renotify: true, icon: 'icons/icon-192.png' });
        n.onclick = () => { window.focus(); n.close(); const c = $(`[data-pid="${CSS.escape(x.pid)}"]`); if (c) c.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
      } catch (e) { toast(msg); }
    } else toast(msg);
    chime();
  });
}

/* ================= sync between devices (Supabase) ================= */
const SUPA_URL = 'https://idlraroapnazrghmjzpu.supabase.co';
const SUPA_KEY = 'sb_publishable_fMswL3Dac_YGMPrZg4Vv9A_xhWwNSXs'; // publishable key: safe in the page, rows are protected by row-level security
const sync = { sb: null, user: null, state: 'off', last: 0, timer: null, busy: false, chan: null };
function mergeDocs(a, b) {
  const del = { ...(a.deleted || {}) };
  Object.entries(b.deleted || {}).forEach(([k, v]) => { del[k] = Math.max(del[k] || 0, v); });
  const pick = (xa, xb) => {
    const m = new Map();
    [...(xa || []), ...(xb || [])].forEach(x => { const o = m.get(x.id); if (!o || (x.u || 0) > (o.u || 0)) m.set(x.id, x); });
    return [...m.values()].filter(x => !(del[x.id] >= (x.u || 0)));
  };
  const [newer, older] = (a.u || 0) >= (b.u || 0) ? [a, b] : [b, a];
  return migrate({ projects: pick(a.projects, b.projects), sessions: pick(a.sessions, b.sessions), settings: newer.settings, tags: newer.tags,
    reviews: { ...(older.reviews || {}), ...(newer.reviews || {}) }, deleted: del, u: Math.max(a.u || 0, b.u || 0), sample: false });
}
const docKey = d => JSON.stringify([d.projects, d.sessions, d.settings, d.tags, d.reviews, d.deleted]);
function setSync(state) {
  sync.state = state;
  const lbl = { off: 'Sync', signedout: 'Sign in to sync', syncing: 'Syncing…', ok: 'Synced', error: 'Sync paused', unavailable: 'Sync' }[state] || 'Sync';
  $('#sync-btn').dataset.state = state; $('#sync-lbl').textContent = lbl;
  renderSyncDialog();
}
function localForUpload() { return S.sample ? migrate({ projects: [], sessions: [], settings: S.settings, tags: S.tags, reviews: {}, deleted: {}, u: 0 }) : S; }
function applyMerged(merged) {
  const changed = docKey(merged) !== docKey(S);
  if (changed) { S = merged; save({ remote: true }); renderAll(); }
  return changed;
}
async function syncNow() {
  if (!sync.sb || !sync.user || sync.busy) return;
  sync.busy = true; setSync('syncing');
  try {
    const { data, error } = await sync.sb.from('tend_state').select('data').eq('user_id', sync.user.id).maybeSingle();
    if (error) throw error;
    const local = localForUpload();
    const merged = data && data.data ? mergeDocs(local, data.data) : migrate({ ...local, sample: false });
    if (S.sample && data && data.data) toast('Signed in: your synced projects replaced the sample data');
    applyMerged(merged);
    if (!data || docKey(merged) !== docKey(migrate(data.data))) {
      const { error: e2 } = await sync.sb.from('tend_state').upsert({ user_id: sync.user.id, data: S, updated_at: new Date().toISOString() });
      if (e2) throw e2;
    }
    sync.last = Date.now(); setSync('ok');
  } catch (e) {
    console.warn('Tend sync:', e); sync.err = e.message || String(e); setSync('error');
  } finally { sync.busy = false; }
}
function queuePush() { if (!sync.user) return; clearTimeout(sync.timer); sync.timer = setTimeout(syncNow, 1500); }
function subscribe() {
  if (sync.chan) sync.sb.removeChannel(sync.chan);
  sync.chan = sync.sb.channel('tend-' + sync.user.id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tend_state', filter: 'user_id=eq.' + sync.user.id }, p => {
      if (!p.new || !p.new.data || sync.busy) return;
      const merged = mergeDocs(S, p.new.data);
      if (applyMerged(merged) && docKey(merged) !== docKey(migrate(p.new.data))) queuePush();
      sync.last = Date.now(); setSync('ok');
    }).subscribe();
}
function renderSyncDialog() {
  const box = $('#sync-body'); if (!box) return;
  const ago = sync.last ? new Date(sync.last).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  if (sync.state === 'unavailable') { box.innerHTML = '<p class="sub sm">Sync could not load here. Open Tend from its web link with an internet connection to sign in.</p>'; return; }
  if (!sync.user) {
    box.innerHTML = `<p class="sub sm">Sign in with your email on each device, and your projects, sessions and reports stay in step. Friends who sign in get their own separate space.</p>
      <label>Email<input type="email" id="sync-email" autocomplete="email" inputmode="email" placeholder="you@example.com"></label>
      <p class="err" id="sync-err" role="alert"></p>
      <div class="dlg-act"><span class="sp"></span><button type="button" class="btn ghost" data-close>Close</button><button type="submit" class="btn ink" id="sync-send">Email me a sign-in link</button></div>`;
  } else {
    box.innerHTML = `<p class="sync-who"><span class="sdot ${sync.state}"></span>Signed in as <b>${esc(sync.user.email || '')}</b></p>
      <p class="sub sm">${sync.state === 'error' ? `Last attempt failed: ${esc(sync.err || 'unknown error')}. Your changes are safe on this device and will sync when it works again.` : ago ? `Last synced at ${ago}. Changes on any signed-in device show up here within seconds.` : 'Syncing…'}</p>
      <div class="dlg-act"><button type="button" class="btn ghost danger" id="sync-out">Sign out</button><span class="sp"></span><button type="button" class="btn ghost" data-close>Close</button><button type="button" class="btn ink" id="sync-now">Sync now</button></div>`;
  }
  $$('#dlg-sync [data-close]').forEach(b => b.addEventListener('click', () => $('#dlg-sync').close()));
}
function initSync() {
  if (!window.supabase || !window.supabase.createClient) { setSync('unavailable'); return; }
  try {
    sync.sb = window.supabase.createClient(SUPA_URL, SUPA_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit', storageKey: 'tend.auth' } });
  } catch (e) { setSync('unavailable'); return; }
  setSync('signedout');
  sync.sb.auth.onAuthStateChange((ev, session) => {
    const was = sync.user && sync.user.id;
    sync.user = session ? session.user : null;
    if (location.hash.includes('access_token')) history.replaceState(null, '', location.pathname + location.search);
    if (!sync.user) { if (sync.chan) { sync.sb.removeChannel(sync.chan); sync.chan = null; } setSync('signedout'); return; }
    if (was !== sync.user.id) { if (ev === 'SIGNED_IN') toast('Signed in. Syncing your data…'); setTimeout(() => { syncNow(); subscribe(); }, 0); }
    else setSync(sync.state === 'signedout' ? 'ok' : sync.state);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  addEventListener('online', syncNow);
  setInterval(() => { if (!document.hidden) syncNow(); }, 120000);
}
$('#sync-btn').addEventListener('click', () => { renderSyncDialog(); $('#dlg-sync').showModal(); });
$('#fsync').addEventListener('submit', async e => {
  e.preventDefault();
  if (sync.user || !sync.sb) return;
  const email = ($('#sync-email')?.value || '').trim(), err = $('#sync-err');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { err.textContent = 'Enter a valid email address.'; return; }
  const btn = $('#sync-send'); btn.disabled = true; btn.textContent = 'Sending…';
  const { error } = await sync.sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: true } });
  if (error) { err.textContent = error.message; btn.disabled = false; btn.textContent = 'Email me a sign-in link'; return; }
  $('#sync-body').innerHTML = `<p class="sync-sent">Check <b>${esc(email)}</b> on this device and tap the link in the email. Tend will open here already signed in.</p><div class="dlg-act"><span class="sp"></span><button type="button" class="btn ink" data-close>OK</button></div>`;
  $$('#dlg-sync [data-close]').forEach(b => b.addEventListener('click', () => $('#dlg-sync').close()));
});
$('#dlg-sync').addEventListener('click', async e => {
  if (e.target.id === 'sync-now') syncNow();
  if (e.target.id === 'sync-out') { await sync.sb.auth.signOut(); toast('Signed out. Your data stays on this device.'); $('#dlg-sync').close(); }
});

/* ---------- motion: sections ease in as they scroll into view ---------- */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (!calm && 'IntersectionObserver' in window) {
  const revealObs = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); revealObs.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  $$('.block, .panel, .table-card').forEach(el => { el.classList.add('reveal'); revealObs.observe(el); });
}

stampPrev = stampMap();
renderAll();
initSync();
if (!calm) {
  $$('.ring .fill').forEach(c => { const to = c.getAttribute('stroke-dashoffset'); c.style.transition = 'none'; c.setAttribute('stroke-dashoffset', CIRC.toFixed(2)); requestAnimationFrame(() => requestAnimationFrame(() => { c.style.transition = ''; c.setAttribute('stroke-dashoffset', to); })); });
}
}
