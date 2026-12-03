// Progressive enhancement only. Every page is already complete without this file.
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const B = document.body.dataset;
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = n => n.toLocaleString('en-IN');
  document.documentElement.classList.add('has-js');

  // ---- live studio clock, from the studio's own timezone and hours ----
  const days = B.days.split(',').map(Number), open = +B.open, close = +B.close;
  const local = () => new Date(new Date().toLocaleString('en-US', { timeZone: B.tz }));
  const tick = () => {
    const d = local(), h = d.getHours(), on = days.includes(d.getDay()) && h >= open && h < close;
    $('#clock').textContent = `${B.city} ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}, ${on ? 'in the studio' : 'studio closed'}`;
    $('#dot').classList.toggle('on', on);
    const r = $('#reply'); if (!r) return;
    let next = new Date(d); next.setHours(open, 0, 0, 0);
    if (on) r.textContent = "We're working now. Expect a reply today.";
    else { if (h >= open) next.setDate(next.getDate() + 1); while (!days.includes(next.getDay())) next.setDate(next.getDate() + 1);
      r.textContent = `We'll reply ${next.getDate() === d.getDate() ? 'this morning' : next.getDate() - d.getDate() === 1 ? 'tomorrow morning' : 'on ' + next.toLocaleDateString('en-IN', { weekday: 'long' }) + ' morning'}, ${B.city} time.`; }
  };
  tick(); setInterval(tick, 30000);

  // ---- toast ----
  const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200); };

  // ---- ask: plain words to a service, tolerant of typos ----
  const lev = (a, b) => { if (Math.abs(a.length - b.length) > 2) return 9; const d = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i;
      for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } }
    return d[b.length]; };
  const svcs = $$('#idx li').map(li => ({ li, id: li.id.slice(2), name: li.dataset.name, owner: li.dataset.owner, k: li.dataset.k.split(' ') }));
  const match = q => {
    const ws = (q.toLowerCase().match(/[a-z0-9-]+/g) || []).filter(w => w.length > 2);
    return svcs.map(s => ({ s, sc: ws.reduce((a, w) => a + (s.k.includes(w) ? 2 : s.k.some(k => k.length > 3 && (k.startsWith(w) || lev(w, k) <= (w.length > 5 ? 2 : 1))) ? 1 : 0), 0) }))
      .filter(x => x.sc).sort((a, b) => b.sc - a.sc).map(x => x.s);
  };
  const ask = q => {
    const a = $('#ans'); if (!a) return;
    svcs.forEach(s => s.li.classList.remove('hit'));
    q = q.trim(); if (!q) { a.className = 'answer'; return; }
    const m = match(q).slice(0, 2);
    m.forEach(s => s.li.classList.add('hit'));
    a.innerHTML = m.length
      ? `<p class="who">${m.map(s => esc(s.name)).join(' with ')}</p><p>Handled by ${m.map(s => esc(s.owner)).join(' and ')}. We'll confirm scope and a date within one working day.</p><a class="btn" href="#brief" data-fill data-s="${m[0].id}">Turn this into a brief</a>`
      : `<p class="who">We'll read this one ourselves.</p><p>It doesn't fit a single service, which usually means it needs two teams. Send it as a brief and a client lead will reply.</p><a class="btn" href="#brief" data-fill>Turn this into a brief</a>`;
    a.className = 'answer show';
  };
  const q = $('#q');
  if (q) {
    let t; q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => ask(q.value), 160); });
    $('#askf').addEventListener('submit', e => { e.preventDefault(); ask(q.value); const b = $('#ans [data-fill]'); b && b.focus(); });
    $$('.chip').forEach(c => c.addEventListener('click', () => { q.value = c.textContent; ask(q.value); }));
    $('#ans').addEventListener('click', e => { const b = e.target.closest('[data-fill]'); if (!b) return;
      $('#bw').value = q.value; if (b.dataset.s) $('#bs').value = b.dataset.s; setTimeout(() => $('#bn').focus({ preventScroll: true }), 400); });
    document.addEventListener('keydown', e => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); } });
  }

  // ---- work: filter, search and paging over rows already in the page; the rest load only if searched ----
  const tbody = $('#work-rows');
  if (tbody) {
    const PAGE = 12; let f = '', words = [], shown = PAGE, extra = null;
    const inHtml = $$('#work-rows tr').map(tr => ({ tr, s: tr.dataset.s.split(' '), text: tr.textContent.toLowerCase() }));
    const total = +B.work, more = total > +B.workHtml;
    const loadRest = async () => { if (extra || !more) return; const all = await (await fetch(B.base + 'data/work.json')).json();
      extra = all.slice(+B.workHtml).map(([y, c, w, s]) => { const tr = document.createElement('tr'); tr.innerHTML = `<td>${y}</td><td>${esc(c)}</td><td class="what hidesm">${esc(w)}</td>`; tbody.append(tr); return { tr, s, text: `${y} ${c} ${w}`.toLowerCase() }; }); };
    const render = () => {
      const rows = [...inHtml, ...(extra || [])], hits = rows.filter(r => (!f || r.s.includes(f)) && words.every(w => r.text.includes(w)));
      rows.forEach(r => r.tr.hidden = true); hits.slice(0, shown).forEach(r => r.tr.hidden = false);
      const n = extra || !more ? hits.length : total;
      $('#wcount').textContent = !hits.length ? 'Nothing matches. Try fewer words.' : hits.length > shown ? `Showing ${shown} of ${nf(n)}` : `${nf(hits.length)} project${hits.length === 1 ? '' : 's'}`;
      $('#wmore').hidden = hits.length <= shown && !(more && !extra);
      $$('#filter button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === f)));
    };
    $('#filter').addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return; f = b.dataset.f; shown = PAGE; await loadRest(); render(); });
    $('#wq').addEventListener('input', async e => { words = e.target.value.toLowerCase().split(/\s+/).filter(Boolean); shown = PAGE; if (words.length) await loadRest(); render(); });
    $('#wmore').addEventListener('click', async () => { await loadRest(); shown += PAGE; render(); });
    render();
  }

  // ---- people: searches data shards one at a time and stops as soon as it has enough ----
  const pq = $('#pq');
  if (pq) {
    const list = $('#people'), initial = list.innerHTML, shards = +B.shards, cache = [];
    const get = async i => cache[i] || (cache[i] = (await fetch(`${B.base}data/people/${i}.json`)).json());
    let run = 0;
    pq.addEventListener('input', async () => {
      const id = ++run, words = pq.value.toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) { list.innerHTML = initial; return; }
      const hits = []; let scanned = 0;
      for (let i = 0; i < shards && hits.length < 31; i++) {
        const rows = await get(i); if (id !== run) return;
        for (const p of rows) { if (words.every(w => p.join(' ').toLowerCase().includes(w))) { hits.push(p); if (hits.length > 30) break; } }
        scanned = Math.min((i + 1) * 5000, +B.people);
      }
      list.innerHTML = hits.slice(0, 30).map(([n, r, c]) => `<li><b>${esc(n)}</b><span>${esc(r)}${c ? ', ' + esc(c) : ''}</span></li>`).join('')
        + (hits.length > 30 ? `<li class="wide"><span>More match. Add a word to narrow it down.</span></li>` : '')
        + (!hits.length ? `<li class="wide"><span>No one matches "${esc(pq.value)}" among ${nf(scanned)} people.</span></li>` : '');
    });
  }

  // ---- brief: mailto still works without this; with it we validate and offer copy ----
  const bf = $('#bf');
  if (bf) {
    const text = () => { const d = new FormData(bf), s = $('#bs').selectedOptions[0];
      return `Name: ${d.get('name') || '-'}\nCompany: ${d.get('company') || '-'}\nService: ${s ? s.textContent : 'Not sure yet'}\nWhen: ${d.get('when')}\n\n${d.get('need') || ''}`; };
    $('#copy').hidden = !navigator.clipboard;
    bf.addEventListener('submit', e => { e.preventDefault();
      const miss = ['#bn', '#bw'].find(s => !$(s).value.trim());
      if (miss) { toast(miss === '#bn' ? 'Add your name' : 'Add what you need'); $(miss).focus(); return; }
      location.href = `mailto:${B.mail}?subject=${encodeURIComponent('Brief from ' + $('#bn').value.trim())}&body=${encodeURIComponent(text())}`; });
    $('#copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(text()); toast('Brief copied'); } catch { toast("Your browser didn't allow copying"); } });
  }

  // ---- current section in the nav ----
  const links = $$('nav a'); if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && links.forEach(a => a.toggleAttribute('aria-current', a.hash === '#' + e.target.id))), { rootMargin: '-45% 0px -50% 0px' });
    $$('main section[id]').forEach(s => io.observe(s));
  }
})();
