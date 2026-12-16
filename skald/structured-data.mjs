// Small extractors for the site's existing, static HTML (no dependencies).
export const origin = 'https://skald.mannamila.com/';
export const organization = { '@type': 'Organization', name: 'MannaMila LLC', url: 'https://www.mannamila.com/' };
export function decode(text) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', middot: '·', hellip: '…' };
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, key) => {
    if (key.startsWith('#')) return String.fromCodePoint(parseInt(key.slice(key[1].toLowerCase() === 'x' ? 2 : 1), key[1].toLowerCase() === 'x' ? 16 : 10));
    if (!(key in entities)) throw new Error(`Unknown entity ${entity}`);
    return entities[key];
  });
}
export const plain = (html) => decode(html.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
export function attrs(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m => [m[1], decode(m[2] ?? m[3])]));
}
export function meta(html, key) {
  const tag = [...html.matchAll(/<meta\b[^>]*>/g)].map(m => attrs(m[0])).find(a => (a.name ?? a.property) === key);
  if (!tag) throw new Error(`Missing meta ${key}`);
  return tag.content;
}
export function faq(html) {
  const section = html.match(/<section\b[^>]*\bid="faq"[^>]*>([\s\S]*?)<\/section>/)[1];
  return [...section.matchAll(/<details\b[^>]*>([\s\S]*?)<\/details>/g)].map(m => {
    const question = m[1].match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/);
    return { '@type': 'Question', name: plain(question[1]), acceptedAnswer: { '@type': 'Answer', text: plain(m[1].replace(question[0], '')) } };
  });
}
export function posts(html) {
  return [...html.matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article>/g)].filter(m => attrs(m[1]).class?.split(/\s+/).includes('post')).map(m => {
    const id = attrs(m[1]).id;
    if (!id) throw new Error('Post without id');
    const post = { '@type': 'BlogPosting', headline: plain(m[2].match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/)[1]), datePublished: attrs(m[2].match(/<time\b[^>]*>/)[0]).datetime, url: `${origin}updates/#${id}`, author: organization, publisher: organization };
    const image = m[2].match(/<img\b[^>]*>/);
    if (image) post.image = new URL(attrs(image[0]).src, `${origin}updates/`).href;
    return post;
  });
}
export const blocks = html => [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
export const script = data => `    <script type="application/ld+json">\n${JSON.stringify(data, null, 2).replace(/</g, '\\u003c').split('\n').map(s => '    ' + s).join('\n')}\n    </script>\n`;
