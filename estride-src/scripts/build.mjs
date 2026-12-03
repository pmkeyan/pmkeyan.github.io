// eStride site build. Zero dependencies: needs only Node 18+.
// Reads content/, writes dist/. Every page is complete HTML before any script runs.
//   node scripts/build.mjs                 build the real site
//   node scripts/build.mjs --stress 300000 build with N synthetic people into dist-stress/ (load test only)
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = process.argv.indexOf('--stress');
const STRESS = arg > -1 ? Number(process.argv[arg + 1]) : 0;
const OUT = join(ROOT, STRESS ? 'dist-stress' : 'dist');
const SHARD = 5000;          // people per data file; the browser never loads more than it needs
const WORK_IN_HTML = 200;    // projects written into the page; the rest stay searchable from data/work.json
const LEADS_IN_HTML = 60;
const t0 = Date.now();

// ---------- read ----------
const json = f => JSON.parse(readFileSync(join(ROOT, 'content', f), 'utf8'));
const site = json('site.json'), services = json('services.json'), work = json('work.json');
const people = parseCSV(readFileSync(join(ROOT, 'content', 'people.csv'), 'utf8')).map(r => ({
  name: r.name, role: r.role, discipline: r.discipline, lead: /^(yes|y|true|1)$/i.test(r.lead || ''), city: r.city || ''
}));
if (STRESS) {
  const first = ['Arun','Divya','Kavin','Meena','Rahul','Sneha','Vikram','Anitha','Joseph','Fathima','Ravi','Lakshmi'];
  const last = ['Kumar','Raj','Iyer','Nair','Das','Pillai','Khan','Reddy','Menon','Shah'];
  const cities = ['Chennai','Coimbatore','Bengaluru','Hyderabad','Mumbai','Austin','London','Singapore'];
  for (let i = 0; i < STRESS; i++) {
    const s = services[i % services.length];
    people.push({ name: `${first[i % 12]} ${last[(i * 7) % 10]} ${i}`, role: s.name, discipline: s.id, lead: i % 500 === 0, city: cities[i % 8] });
  }
}

// ---------- validate: a broken content file stops the build, it never reaches the site ----------
const errors = [];
const ids = new Set();
services.forEach((s, i) => {
  if (!/^[a-z][a-z0-9-]*$/.test(s.id || '')) errors.push(`services.json #${i + 1}: id must be lowercase letters, numbers or dashes`);
  if (ids.has(s.id)) errors.push(`services.json: duplicate id "${s.id}"`); ids.add(s.id);
  ['name', 'summary'].forEach(k => !s[k] && errors.push(`services.json "${s.id}": missing ${k}`));
});
work.forEach((w, i) => {
  if (!w.client || !w.what) errors.push(`work.json #${i + 1}: needs client and what`);
  if (!(w.year >= 2000 && w.year <= new Date().getFullYear() + 1)) errors.push(`work.json #${i + 1}: year looks wrong (${w.year})`);
  (w.services || []).forEach(s => !ids.has(s) && errors.push(`work.json #${i + 1}: unknown service "${s}"`));
});
people.forEach((p, i) => {
  if (!p.name) errors.push(`people.csv row ${i + 2}: missing name`);
  if (!ids.has(p.discipline)) errors.push(`people.csv row ${i + 2}: unknown discipline "${p.discipline}"`);
});
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(site.mail)) errors.push('site.json: mail is not an email address');
if (errors.length) { console.error('Build stopped. Fix these in content/:\n- ' + errors.slice(0, 40).join('\n- ')); process.exit(1); }

// ---------- derive ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = n => n.toLocaleString('en-IN');
const words = ['', 'One person', 'Two people', 'Three people', 'Four people', 'Five people', 'Six people', 'Seven people', 'Eight people', 'Nine people'];
const headcount = words[people.length] || `${nf(people.length)} people`;
const bySvc = Object.fromEntries(services.map(s => [s.id, { n: 0, leads: [] }]));
people.forEach(p => { const g = bySvc[p.discipline]; g.n++; if (p.lead) g.leads.push(p.name); });
const leadsOf = id => bySvc[id].leads;
const workSorted = [...work].sort((a, b) => b.year - a.year);
const leads = people.filter(p => p.lead);

// ---------- assets, named by content hash so browsers cache forever and never serve a stale copy ----------
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'assets'), { recursive: true });
const asset = (file, ext) => {
  const body = readFileSync(join(ROOT, 'src', file), 'utf8');
  const name = `${file.split('.')[0]}.${createHash('sha256').update(body).digest('hex').slice(0, 10)}.${ext}`;
  writeFileSync(join(OUT, 'assets', name), body); return 'assets/' + name;
};
const CSS = asset('styles.css', 'css'), JS = asset('app.js', 'js');

// ---------- data shards for search at any size ----------
mkdirSync(join(OUT, 'data', 'people'), { recursive: true });
const shards = Math.ceil(people.length / SHARD);
for (let i = 0; i < shards; i++)
  writeFileSync(join(OUT, 'data', 'people', `${i}.json`), JSON.stringify(people.slice(i * SHARD, (i + 1) * SHARD).map(p => [p.name, p.role, p.city])));
writeFileSync(join(OUT, 'data', 'work.json'), JSON.stringify(workSorted.map(w => [w.year, w.client, w.what, w.services])));

// ---------- page shell ----------
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action mailto:; base-uri 'none'; object-src 'none'";
const ld = {
  '@context': 'https://schema.org', '@type': 'Organization', name: site.name, url: site.url, email: site.mail,
  numberOfEmployees: { '@type': 'QuantitativeValue', value: people.length },
  address: { '@type': 'PostalAddress', addressLocality: site.city, addressCountry: 'IN' },
  makesOffer: services.map(s => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: s.name, description: s.summary } }))
};
const page = ({ base, title, desc, path, body }) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="color-scheme" content="light dark">
<link rel="canonical" href="${esc(site.url + path)}">
<link rel="stylesheet" href="${base}${CSS}">
<link rel="alternate" type="text/plain" href="${base}llms.txt" title="Plain-text summary for AI assistants">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<script src="${base}${JS}" defer></script>
</head>
<body data-base="${base}" data-tz="${esc(site.timezone)}" data-days="${site.hours.days.join(',')}" data-open="${site.hours.open}" data-close="${site.hours.close}" data-city="${esc(site.city)}" data-mail="${esc(site.mail)}" data-people="${people.length}" data-shards="${shards}" data-work="${work.length}" data-work-html="${Math.min(work.length, WORK_IN_HTML)}">
<a class="skip" href="#main">Skip to content</a>
<header>
  <div class="w">
    <a class="mark" href="${base}">${esc(site.name)}</a>
    <nav aria-label="Sections">
      <a href="${base}#services">Services</a><a href="${base}#work">Work</a><a href="${base}#how">How we work</a><a href="${base}#team">Team</a><a href="${base}#brief">Start a brief</a>
    </nav>
    <span class="live"><i class="dot" id="dot"></i><span id="clock">${esc(site.city)}</span></span>
  </div>
</header>
<main id="main">
${body}
</main>
<footer>
  <div class="w g">
    <div><p>${esc(site.name)}</p><p>${esc(site.city)}, India. Working with clients in India and the US.</p></div>
    <div><p>Using an AI assistant?</p><p>It can read <a href="${base}llms.txt">our plain-text summary</a>.</p></div>
    <div><p>This page loads no fonts, trackers or outside scripts.</p><p>It works without JavaScript, prints cleanly and follows your dark-mode setting.</p></div>
  </div>
</footer>
<div class="toast" id="toast" role="status"></div>
</body>
</html>
`;

const svcRows = (base, hit) => services.map(s => `<li id="s-${s.id}" data-k="${esc(s.keywords || '')}" data-name="${esc(s.name)}" data-owner="${esc(leadsOf(s.id).slice(0, 2).join(', ') || 'Studio team')}"${hit === s.id ? ' class="hit"' : ''}><a class="n" href="${base}services/${s.id}/">${esc(s.name)}</a><span class="d">${esc(s.summary)}</span><span class="o">${esc(leadsOf(s.id).slice(0, 2).join(', ') || 'Studio team')}</span></li>`).join('\n        ');
const workRows = list => list.slice(0, WORK_IN_HTML).map(w => `<tr data-s="${w.services.join(' ')}"><td>${w.year}</td><td>${esc(w.client)}</td><td class="what hidesm">${esc(w.what)}</td></tr>`).join('\n          ');
const briefForm = (pre = '') => `<form id="bf" action="mailto:${esc(site.mail)}" method="post" enctype="text/plain">
        <div class="f"><label for="bn">Your name</label><input id="bn" name="name" autocomplete="name" required></div>
        <div class="f"><label for="bc">Company</label><input id="bc" name="company" autocomplete="organization"></div>
        <div class="f full"><label for="bw">What do you need?</label><textarea id="bw" name="need" required></textarea></div>
        <div class="f"><label for="bs">Service</label><select id="bs" name="service"><option value="">Not sure yet</option>${services.map(s => `<option value="${s.id}"${pre === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
        <div class="f"><label for="bt">When do you need it?</label><select id="bt" name="when"><option>Flexible</option><option>This week</option><option>Within a month</option><option>Ongoing every month</option></select></div>
        <div class="acts">
          <button class="btn" type="submit">Email this brief</button>
          <button class="btn ghost" type="button" id="copy" hidden>Copy brief</button>
          <span class="note" id="reply">We reply within one working day.</span>
        </div>
      </form>`;

// ---------- home ----------
const home = page({
  base: '', path: '', title: `${site.name}: design, video, copy and growth`, desc: site.lead.replace('{count}', headcount),
  body: `<section class="hero" id="top">
  <div class="w">
    <h1>${esc(site.headline)}</h1>
    <p class="lead">${esc(site.lead.replace('{count}', headcount))}</p>
    <form class="ask" action="#brief" role="search" id="askf">
      <label for="q">${esc(site.askLabel)}</label>
      <div class="askrow"><input id="q" name="q" type="text" autocomplete="off" placeholder="${esc(site.askPlaceholder)}"><kbd aria-hidden="true">/</kbd></div>
      <div class="chips js" aria-label="Examples">${site.examples.map(e => `<button class="chip" type="button">${esc(e)}</button>`).join('')}</div>
      <div class="answer" id="ans" aria-live="polite"></div>
    </form>
  </div>
</section>

<section id="services">
  <div class="w g">
    <h2 class="lab">Services</h2>
    <div class="body">
      <ul class="idx" id="idx">
        ${svcRows('')}
      </ul>
    </div>
  </div>
</section>

<section id="work">
  <div class="w g">
    <h2 class="lab">Selected work</h2>
    <div class="body">
      <div class="find js"><label for="wq">Search work</label><input id="wq" type="search" autocomplete="off" placeholder="Client type, industry or deliverable"></div>
      <div class="filter js" id="filter" role="group" aria-label="Filter by discipline"><button type="button" data-f="" aria-pressed="true">All</button>${services.map(s => `<button type="button" data-f="${s.id}" aria-pressed="false">${esc(s.name)}</button>`).join('')}</div>
      <table>
        <thead><tr><th scope="col">Year</th><th scope="col">Client</th><th scope="col" class="hidesm">What we did</th></tr></thead>
        <tbody id="work-rows">
          ${workRows(workSorted)}
        </tbody>
      </table>
      <p class="more"><span id="wcount" class="note">${nf(work.length)} project${work.length === 1 ? '' : 's'}</span> <button class="btn ghost" id="wmore" type="button" hidden>Show more</button></p>
    </div>
  </div>
</section>

<section id="how">
  <div class="w g">
    <h2 class="lab">How we work</h2>
    <div class="body">
      <ol class="steps">
        ${site.steps.map(s => `<li><b>${esc(s.t)}</b><span>${esc(s.d)}</span></li>`).join('\n        ')}
      </ol>
    </div>
  </div>
</section>

<section id="team">
  <div class="w g">
    <h2 class="lab">Team</h2>
    <div class="body">
      <p class="count">${nf(people.length)} ${people.length === 1 ? 'person' : 'people'} across ${services.length} disciplines.</p>
      <ul class="idx">
        ${services.map(s => { const g = bySvc[s.id]; return `<li><a class="n" href="services/${s.id}/">${esc(s.name)}</a><span class="d">${g.n ? 'Led by ' + esc(g.leads.slice(0, 3).join(', ') || 'the studio') : 'Hiring'}</span><span class="o">${nf(g.n)} ${g.n === 1 ? 'person' : 'people'}</span></li>`; }).join('\n        ')}
      </ul>
      <div class="find js"><label for="pq">Find a person or a skill</label><input id="pq" type="search" autocomplete="off" placeholder="Name, skill or city"></div>
      <ul class="people" id="people" aria-live="polite">
        ${leads.slice(0, LEADS_IN_HTML).map(p => `<li><b>${esc(p.name)}</b><span>${esc(p.role)}${p.city ? ', ' + esc(p.city) : ''}</span></li>`).join('\n        ')}
      </ul>
    </div>
  </div>
</section>

<section id="brief">
  <div class="w g">
    <h2 class="lab">Start a brief</h2>
    <div class="body">
      ${briefForm()}
    </div>
  </div>
</section>`
});
writeFileSync(join(OUT, 'index.html'), home);

// ---------- one page per service: linkable, indexable, quotable by AI assistants ----------
for (const s of services) {
  const own = workSorted.filter(w => w.services.includes(s.id)), g = bySvc[s.id];
  mkdirSync(join(OUT, 'services', s.id), { recursive: true });
  writeFileSync(join(OUT, 'services', s.id, 'index.html'), page({
    base: '../../', path: `services/${s.id}/`, title: `${s.name}, ${site.name}`, desc: s.summary,
    body: `<section class="hero">
  <div class="w">
    <p class="crumb"><a href="../../#services">Services</a></p>
    <h1>${esc(s.name)}</h1>
    <p class="lead">${esc(s.summary)}</p>
    <p class="lead">${g.n ? `${nf(g.n)} ${g.n === 1 ? 'person' : 'people'}, led by ${esc(g.leads.slice(0, 3).join(', ') || 'the studio')}.` : 'We are hiring for this team.'}</p>
  </div>
</section>
<section>
  <div class="w g">
    <h2 class="lab">Work</h2>
    <div class="body">${own.length ? `<table><thead><tr><th scope="col">Year</th><th scope="col">Client</th><th scope="col" class="hidesm">What we did</th></tr></thead><tbody>${workRows(own)}</tbody></table>` : '<p class="note">Projects for this service will be listed here.</p>'}</div>
  </div>
</section>
<section id="brief">
  <div class="w g">
    <h2 class="lab">Start a brief</h2>
    <div class="body">${briefForm(s.id)}</div>
  </div>
</section>`
  }));
}

// ---------- 404, llms.txt, sitemap, robots ----------
writeFileSync(join(OUT, '404.html'), page({ base: '/estride/', path: '404', title: `Page not found, ${site.name}`, desc: 'Page not found',
  body: `<section class="hero"><div class="w"><h1>This page isn't here.</h1><p class="lead">It may have moved. Start from the <a href="/estride/">home page</a> or tell us what you need below.</p></div></section>` }));
writeFileSync(join(OUT, 'llms.txt'), `# ${site.name}

> ${site.lead.replace('{count}', headcount)}

Contact: ${site.mail}
Location: ${site.city}, India. Studio hours ${site.hours.open}:00 to ${site.hours.close}:00, ${site.timezone}, Monday to Friday.

## Services
${services.map(s => `- [${s.name}](${site.url}services/${s.id}/): ${s.summary}`).join('\n')}

## Recent work
${workSorted.slice(0, 20).map(w => `- ${w.year}, ${w.client}: ${w.what}`).join('\n')}

## How we work
${site.steps.map((s, i) => `${i + 1}. ${s.t}: ${s.d}`).join('\n')}
`);
writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', ...services.map(s => `services/${s.id}/`)].map(p => `  <url><loc>${esc(site.url + p)}</loc></url>`).join('\n')}
</urlset>
`);
writeFileSync(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${site.url}sitemap.xml\n`);

const size = f => readFileSync(join(OUT, f)).length;
console.log(`Built ${1 + services.length + 1} pages, ${nf(people.length)} people in ${shards} shard${shards === 1 ? '' : 's'}, ${nf(work.length)} projects in ${Date.now() - t0} ms`);
console.log(`Home page: ${(size('index.html') / 1024).toFixed(1)} KB html + ${(size(CSS) / 1024).toFixed(1)} KB css + ${(size(JS) / 1024).toFixed(1)} KB js`);

// ---------- tiny CSV reader (quotes and commas inside quotes) ----------
function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(x => x.trim())) rows.push(row); row = []; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows; const keys = head.map(h => h.trim().toLowerCase());
  return body.map(r => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}
