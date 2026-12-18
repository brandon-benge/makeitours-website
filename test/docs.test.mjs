import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderSite, build } from '../scripts/render-docs.mjs';

function fixture(t, audience = 'public') {
  const root = mkdtempSync(join(tmpdir(), 'mio-docs-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'content/docs'), { recursive: true });
  mkdirSync(join(root, 'scripts/docs-assets'), { recursive: true });
  const doc = { id: 'vision', title: 'Vision', summary: 'Summary', audience, status: audience === 'public' ? 'released' : 'draft', updated: '2026-10-12', version: 'V1 planning', source: 'vision.md', workflow: 'flow.json' };
  const save = () => writeFileSync(join(root, 'content/docs/catalog.json'), JSON.stringify({ audience, documents: [doc] }));
  save();
  writeFileSync(join(root, 'content/docs/vision.md'), '## Example\n<script>alert(1)</script>\n\n[unsafe](javascript:alert(1))\n\n[safe](https://example.com)');
  writeFileSync(join(root, 'content/docs/flow.json'), JSON.stringify({ title: 'Example', steps: [{ title: 'One', description: 'Start' }, { title: 'Two', description: 'Finish' }] }));
  writeFileSync(join(root, 'scripts/docs-assets/docs.css'), 'body {}');
  writeFileSync(join(root, 'scripts/docs-assets/workflow.js'), '// trusted code');
  return { root, doc, save };
}

test('renders deterministic escaped prose, safe links and a static animated-workflow fallback', t => {
  const { root } = fixture(t);
  const pages = renderSite(root, 'public');
  assert.deepEqual(pages, renderSite(root, 'public'));
  const html = pages.get('vision/index.html');
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('href="javascript:'));
  assert.ok(html.includes('href="https://example.com"'));
  assert.ok(html.includes('class="controls" hidden'));
  assert.ok(html.includes('Illustrative workflow'));
  assert.ok(html.includes('<h3>One</h3>') && html.includes('<h3>Two</h3>'));
  assert.ok(html.includes('Revised 2026-10-12'));
  assert.ok(html.includes('href="../../index.html"'));
});

test('private renditions have distinct human/share links and private metadata', t => {
  const { root } = fixture(t, 'internal');
  const human = renderSite(root, 'internal').get('index.html');
  const shared = renderSite(root, 'internal', true).get('index.html');
  assert.ok(human.includes('href="/case-study/"'));
  assert.ok(shared.includes('href="/case-study/share/"'));
  assert.ok(!shared.includes('href="/case-study/"'));
  assert.ok(shared.includes('noindex,nofollow'));
  assert.throws(() => renderSite(root, 'public'), /audience/);
});

test('rejects unsafe paths, symlinks, invalid audience, reserved IDs and executable metadata', t => {
  const { root, doc, save } = fixture(t);
  for (const source of ['../secret.md', '/secret.md', 'a\\b.md']) {
    doc.source = source; save(); assert.throws(() => renderSite(root, 'public'), /path/);
  }
  doc.source = 'alias.md'; symlinkSync(join(root, 'content/docs/vision.md'), join(root, 'content/docs/alias.md')); save();
  assert.throws(() => renderSite(root, 'public'), /symlink/);
  doc.source = 'vision.md'; doc.audience = 'internal'; save();
  assert.throws(() => renderSite(root, 'public'), /audience/);
  doc.audience = 'public'; doc.id = 'share'; save(); assert.throws(() => renderSite(root, 'public'), /ID/);
  doc.id = 'vision'; doc.title = '<script>bad()</script>'; save();
  assert.ok(renderSite(root, 'public').get('vision/index.html').includes('&lt;script&gt;bad()&lt;/script&gt;'));
});

test('rejects duplicate IDs, invalid dates, missing sources and malformed workflows', t => {
  const { root, doc, save } = fixture(t);
  writeFileSync(join(root, 'content/docs/catalog.json'), JSON.stringify({ audience: 'public', documents: [doc, doc] }));
  assert.throws(() => renderSite(root, 'public'), /duplicate/);
  doc.updated = '2026-02-30'; save(); assert.throws(() => renderSite(root, 'public'), /date/);
  doc.updated = '2026-10-12'; doc.source = 'absent.md'; save(); assert.throws(() => renderSite(root, 'public'), /ENOENT/);
  doc.source = 'vision.md'; save(); writeFileSync(join(root, 'content/docs/flow.json'), '{"steps": []}');
  assert.throws(() => renderSite(root, 'public'), /workflow/);
});

test('unwritten entries are inventory text without broken document links', t => {
  const { root, doc, save } = fixture(t, 'internal');
  doc.status = 'not-yet-written'; delete doc.source; delete doc.workflow; save();
  const pages = renderSite(root, 'internal');
  assert.ok(!pages.has('vision/index.html'));
  assert.ok(!pages.get('index.html').includes('href="vision/'));
});

test('public documents carry a release label, never a working state', t => {
  const { root, doc, save } = fixture(t);
  for (const status of ['pre-release', 'pilot', 'released']) { doc.status = status; save(); assert.ok(renderSite(root, 'public').get('index.html').includes(`<p class="label">${status.replaceAll('-', ' ')}</p>`)); }
  for (const status of ['not-yet-written', 'draft', 'needs-review', 'approved']) { doc.status = status; save(); assert.throws(() => renderSite(root, 'public'), /status/); }
  const site = renderSite(fileURLToPath(new URL('..', import.meta.url)), 'public');
  for (const [name, html] of site) if (name.endsWith('.html')) assert.doesNotMatch(html, /needs[ -]review|\bdraft\b/i, name);
});

test('check detects stale outputs and build rejects output symlinks', t => {
  const { root } = fixture(t);
  build(root); build(root, { check: true });
  writeFileSync(join(root, 'docs/index.html'), 'stale');
  assert.throws(() => build(root, { check: true }), /differs/);
  build(root); build(root, { check: true });
  symlinkSync(join(root, 'content/docs/vision.md'), join(root, 'docs/leak.html'));
  assert.throws(() => build(root), /symlink/);
});

test('both private editions survive regeneration and pass drift checks', t => {
  const { root } = fixture(t, 'internal');
  build(root); build(root); build(root, { check: true });
});

test('planning assets are private and select the matching protected endpoint', t => {
  const publicFixture = fixture(t); publicFixture.doc.planning = true; publicFixture.save();
  assert.throws(() => renderSite(publicFixture.root, 'public'), /private/);
  const { root, doc, save } = fixture(t, 'internal'); doc.planning = true; save();
  writeFileSync(join(root, 'scripts/docs-assets/planning.js'), '// trusted planning view');
  const human = renderSite(root, 'internal'); const shared = renderSite(root, 'internal', true);
  assert.ok(human.get('vision/index.html').includes('data-planning-endpoint="/api/docs/planning"'));
  assert.ok(shared.get('vision/index.html').includes('data-planning-endpoint="/api/share/docs/planning"'));
  assert.ok(!shared.get('vision/index.html').includes('data-planning-endpoint="/api/docs/planning"'));
  assert.ok(shared.has('assets/planning.js'));
});

test('workflow steps render illustrated pointers and https step links, and reject unsafe ones', t => {
  const { root } = fixture(t);
  const flow = { title: 'Example', steps: [{ title: 'One', description: 'Start', pointer: { lookFor: 'Sign <up>', where: 'top right' }, link: { label: 'Open', url: 'https://github.com/signup' } }, { title: 'Two', description: 'Finish' }] };
  const save = () => writeFileSync(join(root, 'content/docs/flow.json'), JSON.stringify(flow));
  save();
  const html = renderSite(root, 'public').get('vision/index.html');
  assert.ok(html.includes('class="pointer"') && html.includes('Sign &lt;up&gt;') && html.includes('top right'));
  assert.ok(html.includes('aria-hidden="true">➜') && html.includes('Look for </span>'));
  assert.ok(html.includes('<a href="https://github.com/signup" rel="noopener">Open</a>'));
  flow.steps[0].link.url = 'javascript:alert(1)'; save();
  assert.throws(() => renderSite(root, 'public'), /link/);
  flow.steps[0].link = { label: 'Open', url: 'https://x.test/"onmouseover=' }; save();
  assert.throws(() => renderSite(root, 'public'), /link/);
  delete flow.steps[0].link; flow.steps[0].pointer = { lookFor: '' , where: 'x' }; save();
  assert.throws(() => renderSite(root, 'public'), /pointer/);
});

test('the support address renders as a mail link', t => {
  const { root } = fixture(t);
  writeFileSync(join(root, 'content/docs/vision.md'), '[help](mailto:makeitours-support@bengesoftwarellc.com) [bad](mailto:someone@example.com)');
  const html = renderSite(root, 'public').get('vision/index.html');
  assert.ok(html.includes('href="mailto:makeitours-support@bengesoftwarellc.com"'));
  assert.ok(!html.includes('href="mailto:someone@example.com"'));
});
