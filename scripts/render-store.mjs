// makeitours-website#40 (makeitours#199): renders store.html, the Hosted store preview, from
// content/store-sample.json. Phase 2 (#41): with `live` in content/store.json the page instead
// loads the live Hosted store from its API in the browser (assets/store.js).
// `--check` fails when store.html is out of date. `--live` and `--sample` render the live or
// sample page to stdout, for checks only; they never write store.html.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_REPORT_NOTE, REPORT_REASONS } from '../assets/store.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const store = JSON.parse(readFileSync(join(root, 'content', 'store-sample.json'), 'utf8'));
const config = JSON.parse(readFileSync(join(root, 'content', 'store.json'), 'utf8'));
const live = process.argv.includes('--sample') ? false : config.live === true || process.argv.includes('--live');
if (!/^https:\/\/[a-z0-9.-]+$/.test(config.api)) throw new Error('content/store.json api must be an https origin');
const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export const PAGE_SIZE = 50;

// Line drawings of each whole project, in the site's colours (blueprint lines, orange accents).
const pictures = {
  swing: `<path d="M20 110 L50 30 L80 110 M120 110 L150 30 L180 110 M50 30 H150" class="line"/>
      <path d="M80 30 V78 M96 30 V78 M112 30 V78 M128 30 V78" class="thin"/>
      <path d="M74 78 H102 M106 78 H134" class="accent"/>
      <rect x="196" y="88" width="40" height="22" class="line"/><path d="M192 88 L216 74 L240 88" class="thin"/>`,
  chair: `<path d="M70 110 L84 66 H150 L160 110 M84 66 L66 20 M98 66 L82 22 M112 66 L98 24 M126 66 L114 26" class="line"/>
      <path d="M60 60 H120 M136 60 H176" class="accent"/>
      <path d="M180 110 L186 88 H226 L232 110" class="thin"/>`,
  pergola: `<path d="M40 110 V40 M100 110 V34 M160 110 V40 M220 110 V34 M30 40 H170 M90 34 H230" class="line"/>
      <path d="M50 30 L60 44 M80 30 L90 44 M110 30 L120 44 M140 30 L150 44 M170 28 L180 42 M200 28 L210 42" class="thin"/>
      <path d="M60 92 H140 M60 92 V100 M140 92 V100" class="accent"/>`,
};

const picture = (p) => `<svg class="store-picture" viewBox="0 0 260 120" role="img" aria-label="Drawing of the whole ${escape(p.name)} project">
      <defs><pattern id="grid-${p.id}" width="13" height="13" patternUnits="userSpaceOnUse"><path d="M13 0 H0 V13" class="grid"/></pattern></defs>
      <rect width="260" height="120" fill="url(#grid-${p.id})"/>
      ${pictures[p.picture] ?? ''}
    </svg>`;

const tags = (list) => list.map((t) => `<li>${escape(t)}</li>`).join('');

const part = (p, x) => `        <li class="store-part" data-search="${escape([x.name, ...x.tags].join(' ').toLowerCase())}">
          <div class="store-part-head"><strong>${escape(x.name)}</strong><span class="muted">${escape(x.size)}</span></div>
          <ul class="store-tags" aria-label="Tags">${tags(x.tags)}</ul>
          <div class="store-part-actions">
            <code class="store-ref" title="Implementation reference (sample)">${escape(x.reference)}</code>
            <button type="button" class="btn secondary store-copy" data-reference="${escape(x.reference)}" aria-label="Copy the reference for ${escape(x.name)}">Copy reference</button>
            <button type="button" class="store-report" aria-label="Report ${escape(x.name)} for misuse">Report misuse</button>
          </div>
        </li>`;

const project = (p) => `  <article class="card store-project" id="${p.id}" data-search="${escape([p.name, p.creator, p.summary].join(' ').toLowerCase())}">
    ${picture(p)}
    <h3>${escape(p.name)}</h3>
    <p class="muted store-byline">By ${escape(p.creator)} · listed ${escape(p.listed)} · about ${escape(p.size)}</p>
    <p>${escape(p.summary)}</p>
    <h4>Parts you can add to your project</h4>
    <ul class="store-parts">
${p.parts.map((x) => part(p, x)).join('\n')}
    </ul>
  </article>`;

// First in, first out: the earliest listed project first (owner, 2026-11-14).
const projects = [...store.projects].sort((a, b) => a.listed.localeCompare(b.listed) || a.id.localeCompare(b.id));

const previewList = `  <p class="muted" id="store-count" aria-live="polite">${projects.length} projects, oldest listing first, ${PAGE_SIZE} per page.</p>
  <div id="store-projects" data-page-size="${PAGE_SIZE}">
${projects.map(project).join('\n')}
  </div>
  <p class="muted" id="store-empty" hidden>No projects or parts match that search.</p>
  <nav class="store-pages" aria-label="Store pages" hidden><button type="button" class="btn secondary" id="store-prev">Previous</button><span id="store-page"></span><button type="button" class="btn secondary" id="store-next">Next</button></nav>
`;

// makeitours-website#41: the live list starts empty and fills in the browser.
const liveList = `  <p class="muted" id="store-count" aria-live="polite"></p>
  <div id="store-projects" data-live="true" data-api="${escape(config.api)}" aria-busy="true"><p class="muted">Loading the store…</p></div>
  <noscript><p class="muted">The store needs JavaScript to load its listings.</p></noscript>
  <p class="muted" id="store-unavailable" role="status" hidden></p>
  <p class="muted" id="store-empty" hidden>No projects or parts match that search.</p>
  <button type="button" class="btn secondary" id="store-more" hidden>Show more projects</button>
`;

const reportDialog = `  <dialog id="store-report-dialog" aria-labelledby="store-report-title">
    <form method="dialog">
      <h3 id="store-report-title">Report <span id="store-report-name"></span></h3>
      <p class="muted">Tell the MakeItOurs team what's wrong. Reports don't include your name or account.</p>
      <label for="store-report-reason">Reason</label>
      <select id="store-report-reason" name="reason" required>
${REPORT_REASONS.map(([value, label]) => `        <option value="${value}">${label}</option>`).join('\n')}
      </select>
      <label for="store-report-note">Details <span class="muted">(optional)</span></label>
      <textarea id="store-report-note" name="note" rows="3" maxlength="${MAX_REPORT_NOTE}"></textarea>
      <p class="muted" id="store-report-status" role="status"></p>
      <div class="store-dialog-actions"><button type="submit" class="btn" value="send">Send report</button><button type="submit" class="btn secondary" value="cancel" formnovalidate>Cancel</button></div>
    </form>
  </dialog>
`;

// makeitours#253: the 3D viewer panel (the vendored python-cad-tools viewer in store mode).
const viewerDialog = `  <dialog id="store-viewer-dialog" aria-labelledby="store-viewer-title">
    <form method="dialog" class="store-viewer-head"><h3 id="store-viewer-title">Project</h3><button type="submit" class="btn secondary">Close</button></form>
    <p class="muted">Untick what you don't want; it leaves the view. Each part comes whole, with everything it is built from. Then choose Use these parts.</p>
    <iframe id="store-viewer-frame" title="Project in 3D" src="about:blank"></iframe>
    <div id="store-viewer-picked" class="store-viewer-picked" role="status" aria-live="polite" hidden></div>
  </dialog>
`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MakeItOurs Store${live ? '' : ' — preview'}</title>
<meta name="description" content="${live ? 'The MakeItOurs Store' : 'A preview of the MakeItOurs Store'}: browse shared Hosted projects and the parts inside them, copy a part's reference, and add it to your own project in the app.">
<link rel="icon" href="assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="styles.css">
<script type="module" src="assets/store.js"></script>
</head>
<body>
<!-- Generated by scripts/render-store.mjs from content/store.json${live ? '' : ' and content/store-sample.json'}. Do not edit by hand. -->
<header class="site"><div class="wrap"><a class="brand" href="index.html"><img src="assets/icon.svg" alt="MakeItOurs icon">MakeItOurs</a><nav class="site"><a href="docs/index.html">Docs</a><a href="docs/release-notes/index.html">Release notes</a><a href="getting-started.html">Getting Started</a><a href="hosted.html">Hosted</a><a href="roadmap.html">Roadmap</a><a href="support.html">Support</a><a href="privacy.html">Privacy</a><a href="security.html">Security</a></nav></div></header>
<main><div class="wrap">
${live ? '  <h1>MakeItOurs Store</h1>' : `  <h1>MakeItOurs Store <span class="store-label">Preview</span></h1>
  <div class="card"><strong>Coming soon to Hosted.</strong><p class="muted" style="margin: 8px 0 0;">This page previews the store with sample projects. Listings, references and the app flow below are not live yet.</p></div>`}
  <p>Hosted projects that share their designs appear here. Browse a whole project, pick one of its parts (a swing set, a chair, a planter box) and copy its reference. In the MakeItOurs app, paste the reference, choose one of your Hosted projects, and Sawyer asks where and how it should fit before the part is built into your design.</p>
  <ul>
    <li><strong>Anyone can browse.</strong> You don't need the app or an account to look.</li>
    <li><strong>Adding a part needs Hosted</strong> with MPUs in your balance. It runs as a normal Hosted change. Bring Your Own Infra projects can't add store parts.</li>
    <li><strong>A copy is yours.</strong> Once a part is in your project, its code belongs to your project.</li>
    <li><strong>Sharing decides what's listed.</strong> A Hosted project is listed while its design sharing is on; turning sharing off takes it out of the store.</li>${live ? `
    <li><strong>See something wrong?</strong> Use Report misuse on any part. Signed in to the MakeItOurs app, you can also block a maker so their projects stop showing for you.</li>` : ''}
  </ul>

  <h2 id="browse">Browse projects</h2>
  <form class="store-search" role="search">
    <label for="store-q">Search projects and parts</label>
    <input id="store-q" type="search" placeholder="Try swing, cedar or bench" autocomplete="off">
  </form>
${live ? liveList : previewList}  <p class="muted" id="store-toast" role="status" aria-live="polite"></p>
${live ? reportDialog + viewerDialog : ''}
  <h2 id="in-the-app">Adding a part in the app${live ? '' : ' <span class="store-label">Mockup</span>'}</h2>
  <p>How a copied reference becomes part of your design.${live ? '' : ' These screens are a mockup of the app flow, which is still being built.'}</p>
  <ol class="store-flow">
    <li class="card">
      <span class="step-num">1</span>
      <h3>Paste the reference</h3>
      <div class="mock-window" aria-hidden="true">
        <div class="mock-title">Use a Store Part</div>
        <div class="mock-field">MIO-3f9a1c07d2be-8c41e2a</div>
        <div class="mock-row"><strong>Swing set</strong><span>from Backyard Play Area</span></div>
        <div class="mock-tags">A-frame leg · Beam · Swing seat · Cedar</div>
      </div>
      <p class="muted">In Projects, choose Use a Store Part and paste what you copied here.</p>
    </li>
    <li class="card">
      <span class="step-num">2</span>
      <h3>Choose your project</h3>
      <div class="mock-window" aria-hidden="true">
        <div class="mock-title">Add to which project?</div>
        <div class="mock-option selected">● My Back Yard</div>
        <div class="mock-option">○ Lake Cabin</div>
        <div class="mock-field soft">Put it near the patio, facing the house.</div>
      </div>
      <p class="muted">Only your Hosted projects, or ones you can edit, are listed. Add a note if you know where it goes.</p>
    </li>
    <li class="card">
      <span class="step-num">3</span>
      <h3>Answer Sawyer's placement questions</h3>
      <div class="mock-window" aria-hidden="true">
        <div class="mock-bubble">Sawyer: Should the swing set sit on the lawn east of the patio, with the swings facing the house?</div>
        <div class="mock-bubble you">Yes, and keep 2 m clear of the fence.</div>
        <div class="mock-bubble">Sawyer: Got it. Adding the swing set now.</div>
        <div class="mock-done">✓ Version 5 published</div>
      </div>
      <p class="muted">Sawyer reads the part and your project, asks only what it still needs, then builds it in like any other change.</p>
    </li>
  </ol>
</div></main>
<footer class="site"><div class="wrap"><div class="links"><a href="getting-started.html">Getting Started</a><a href="hosted.html">Hosted plans</a><a href="roadmap.html">Roadmap</a><a href="support.html">Support</a><a href="privacy.html">Privacy Policy</a><a href="security.html">Security</a></div><div>&copy; 2026 Benge Software LLC · <a class="business-link" href="https://bengesoftwarellc.com" target="_blank" rel="noopener">bengesoftwarellc.com</a></div></div></footer>
</body>
</html>
`;

const file = join(root, 'store.html');
if (process.argv.includes('--live') || process.argv.includes('--sample')) {
  process.stdout.write(html);
} else if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8') !== html) {
    console.error('store.html is out of date: run node scripts/render-store.mjs');
    process.exit(1);
  }
} else {
  writeFileSync(file, html);
}
