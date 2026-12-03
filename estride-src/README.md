# eStride website

No framework, no packages, no database. Node is needed only to build; the site itself is plain HTML, CSS and JavaScript, so nothing can go out of date or stop installing.

## Change the content (no code)
| To change | Edit |
|---|---|
| Headline, email, hours, process steps | `content/site.json` |
| Services | `content/services.json` |
| People (HR can export this from a spreadsheet) | `content/people.csv` |
| Projects | `content/work.json` |

Then run:
```
node scripts/build.mjs     # writes dist/
node scripts/check.mjs     # stops if anything is broken
```
Upload `dist/` to any web host.

## What the build guarantees
- A typo in content (an unknown service, a missing name, a wrong year) stops the build with the exact file and row.
- Every page is complete HTML before any script runs: search engines, AI assistants, old phones and screen readers get the full content.
- Script and style files are named by their content, so visitors never get a stale copy.
- A strict security policy: no outside scripts, no inline code, forms can only send email.
- The home page stays under 60 KB. Today it is about 30 KB.
- One page per service, plus `llms.txt`, `sitemap.xml` and `robots.txt`, generated from the same content.

## Scale
People are split into files of 5,000 and searched one file at a time; search stops as soon as it has 30 matches.
`node scripts/build.mjs --stress 300000` builds with 3,00,000 people: build 0.25 s, home page 35 KB, a search that matches nothing scans everyone in under a second.
Beyond a few lakh people, or for private staff data, move people search to a server; the page markup does not change.

## Structure
```
content/   what the site says
src/       styles.css, app.js (enhancement only)
scripts/   build.mjs, check.mjs
dist/      output, never edit by hand
```
