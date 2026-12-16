// Run with a site-root argument; source owns shared pages, deploy owns translations.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { origin, organization, meta, plain, attrs, faq, posts, script } from './structured-data.mjs';
const root = resolve(process.argv[2] ?? new URL('.', import.meta.url).pathname);
function amend(file, build) {
  const target = join(root, file);
  if (!existsSync(target)) return;
  const html = readFileSync(target, 'utf8').replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>\n/g, '\n');
  writeFileSync(target, html.replace(/([ \t]*)<\/head>/, (_, indent) => build(html) + indent + '</head>'));
}
function twitter(html) {
  return [['card', 'summary_large_image'], ...['title', 'description', 'image'].map(key => [key, meta(html, `og:${key}`)])].filter(([key]) => !html.includes(`name="twitter:${key}"`)).map(([key, value]) => `    <meta name="twitter:${key}" content="${value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">\n`).join('');
}
amend('index.html', html => {
  const links = [...new Set([...html.matchAll(/<a\b[^>]*data-store-link[^>]*>/g)].map(m => attrs(m[0]).href))];
  const appId = links.find(s => s.includes('apps.apple.com')).match(/id(\d+)/)[1];
  const free = plain(html.match(/<p class="microcopy">([\s\S]*?)<\/p>/)[1]);
  const version = plain(html.match(/Inside version ([\d.]+)/)[1]);
  return (!html.includes('name="apple-itunes-app"') ? `    <meta name="apple-itunes-app" content="app-id=${appId}">\n` : '') + script({ '@context': 'https://schema.org', '@graph': [organization, { '@type': 'WebSite', name: 'Skald: the Greeks', url: origin }, { '@type': 'MobileApplication', name: 'Skald: the Greeks', applicationCategory: 'Books', operatingSystem: ['Android', 'iPhone', 'iPad'], softwareVersion: version, description: meta(html, 'description'), installUrl: links, downloadUrl: links, image: meta(html, 'og:image'), offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', description: free } }, { '@type': 'FAQPage', mainEntity: faq(html) }] });
});
amend('updates/index.html', html => twitter(html) + script({ '@context': 'https://schema.org', '@graph': [{ '@type': 'Blog', name: plain(html.match(/<title>(.*?)<\/title>/)[1]), url: `${origin}updates/`, publisher: organization, blogPost: posts(html) }] }));
amend('translations/index.html', html => twitter(html) + script({ '@context': 'https://schema.org', '@type': 'Dataset', name: plain(html.match(/<title>(.*?)<\/title>/)[1]), description: meta(html, 'description'), url: `${origin}translations/`, creator: organization, isAccessibleForFree: true }));
console.log(`Generated structured data from HTML in ${root}`);
