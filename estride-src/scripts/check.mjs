// Quality gate. Runs after every build; any failure stops a deploy.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '..', process.argv[2] || 'dist');
const BUDGET_KB = 60; // first visit: html + css + js
const fails = [], walk = d => readdirSync(d).flatMap(f => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]);
const pages = walk(DIST).filter(f => f.endsWith('.html'));
for (const file of pages) {
  const h = readFileSync(file, 'utf8'), name = relative(DIST, file), isErr = name === '404.html';
  const need = [[/<html lang="/, 'lang attribute'], [/Content-Security-Policy/, 'security policy'], [/<title>[^<]+<\/title>/, 'title'], [/name="description"/, 'description'], [/<main id="main">/, 'main landmark']];
  need.forEach(([re, what]) => !re.test(h) && fails.push(`${name}: missing ${what}`));
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) fails.push(`${name}: needs exactly one h1`);
  if (/<script(?![^>]*(src=|application\/ld\+json))[^>]*>/.test(h)) fails.push(`${name}: inline script (blocked by the security policy)`);
  if (/ style="/.test(h)) fails.push(`${name}: inline style attribute`);
  for (const [, id] of h.matchAll(/<(?:input|select|textarea)[^>]*id="([^"]+)"/g)) if (!h.includes(`for="${id}"`)) fails.push(`${name}: field #${id} has no label`);
  for (const [, attr, url] of h.matchAll(/(href|src|action)="([^"]+)"/g)) {
    if (/^(mailto:|#)/.test(url) || attr === 'href' && h.includes(`rel="canonical" href="${url}"`)) continue;
    if (/^https?:/.test(url)) { fails.push(`${name}: outside ${attr} ${url}`); continue; }
    if (isErr) continue; // 404 uses absolute paths for the live host
    const target = resolve(dirname(file), url.split('#')[0] || '.');
    if (!existsSync(target) || (statSync(target).isDirectory() && !existsSync(join(target, 'index.html')))) fails.push(`${name}: broken link ${url}`);
  }
}
const home = readFileSync(join(DIST, 'index.html'), 'utf8');
const weight = [join(DIST, 'index.html'), ...[...home.matchAll(/(?:href|src)="(assets\/[^"]+)"/g)].map(m => join(DIST, m[1]))].reduce((a, f) => a + statSync(f).size, 0) / 1024;
if (weight > BUDGET_KB) fails.push(`home page is ${weight.toFixed(1)} KB, budget is ${BUDGET_KB} KB`);
['llms.txt', 'sitemap.xml', 'robots.txt', '404.html'].forEach(f => !existsSync(join(DIST, f)) && fails.push(`missing ${f}`));
const big = walk(join(DIST, 'data')).filter(f => statSync(f).size > 600 * 1024);
big.forEach(f => fails.push(`${relative(DIST, f)} is over 600 KB; lower the shard size`));
if (fails.length) { console.error(`Check failed (${fails.length}):\n- ` + fails.slice(0, 50).join('\n- ')); process.exit(1); }
console.log(`Check passed: ${pages.length} pages, home ${weight.toFixed(1)} KB of ${BUDGET_KB} KB budget, no outside requests, every field labelled, every link resolves.`);
