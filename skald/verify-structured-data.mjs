import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blocks, faq, posts, meta, decode, origin } from './structured-data.mjs';
const root = resolve(process.argv[2] ?? dirname(fileURLToPath(import.meta.url)));
// The sitemap lives in the deploy repo (skald-web): pass its checkout as the second argument or
// SKALD_WEB_DIR; the default is a sibling skald-web checkout.
const deployArg = process.argv[3] ?? process.env.SKALD_WEB_DIR ?? (existsSync(join(root, 'sitemap.xml')) ? root : join(root, '../../skald-web'));
const deploy = resolve(deployArg);
const read = file => readFileSync(join(root, file), 'utf8');
let count = 0;
for (const file of ['index.html', 'updates/index.html', 'translations/index.html', 'support/index.html', 'privacy/index.html', 'waitlist-privacy/index.html']) {
  if (!existsSync(join(root, file))) continue;
  const html = read(file), data = blocks(html);
  count += data.length;
  const graph = data.flatMap(d => d['@graph'] ?? [d]);
  if (file === 'index.html') {
    assert.equal(data.length, 1);
    assert.deepEqual(graph.find(d => d['@type'] === 'FAQPage')?.mainEntity, faq(html), 'FAQ drift');
    assert.ok(faq(html).length > 0);
    assert.equal(graph.find(d => d['@type'] === 'MobileApplication')?.description, meta(html, 'description'));
  }
  if (file === 'updates/index.html') {
    const blog = graph.find(d => d['@type'] === 'Blog');
    assert.ok(blog, 'Missing Blog');
    assert.deepEqual(blog.blogPost, posts(html), 'BlogPosting headline/id/date/image drift');
  }
  if (file === 'translations/index.html') {
    assert.equal(graph.find(d => d['@type'] === 'Dataset')?.description, meta(html, 'description'));
  }
}
// Strict parser for the sitemap's XML subset. Full input consumption rejects
// malformed nesting, duplicate children, stray attributes, unescaped entities,
// invalid dates and trailing content; do not silently extract just valid <loc>s.
const xml = readFileSync(join(deploy, 'sitemap.xml'), 'utf8');
const body = xml.match(/^\s*<\?xml version="1\.0" encoding="UTF-8"\?>\s*<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">([\s\S]*)<\/urlset>\s*$/);
assert.ok(body, 'Malformed sitemap root/declaration');
let remaining = body[1].trim(), urls = new Set();
while (remaining) {
  const item = remaining.match(/^<url>\s*<loc>([^<]+)<\/loc>\s*<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>\s*<\/url>\s*/);
  assert.ok(item, 'Malformed sitemap url/loc/lastmod');
  assert.doesNotMatch(item[1], /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[\da-f]+;)/i, 'Unescaped XML entity');
  assert.ok(!Number.isNaN(Date.parse(item[2])) && new Date(item[2]).toISOString().slice(0, 10) === item[2], 'Invalid date');
  const loc = decode(item[1]), url = new URL(loc);
  assert.equal(url.origin + '/', origin);
  assert.ok(!urls.has(loc), 'Duplicate URL'); urls.add(loc);
  const relative = decodeURIComponent(url.pathname).replace(/^\//, '');
  const target = resolve(deploy, relative, url.pathname.endsWith('/') ? 'index.html' : '');
  assert.ok(target.startsWith(deploy + '/'), 'URL outside deploy root');
  assert.ok(existsSync(target), `Missing sitemap target ${target}`);
  remaining = remaining.slice(item[0].length).trim();
}
assert.ok(urls.size > 0);
console.log(`PASS: ${count} JSON-LD blocks parse; all ${faq(read('index.html')).length} FAQs match; all ${posts(read('updates/index.html')).length} BlogPostings match article headlines/ids/dates/images; sitemap XML valid, ${urls.size} URLs have dates and existing DEPLOY files.`);
