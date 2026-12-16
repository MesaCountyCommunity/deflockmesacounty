import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { buildNews, parseRss, cleanTitle, mountainDate, matchesSection } from '../scraper/fetch-news.js';

const rss = (items) => `<?xml version="1.0"?><rss><channel>${items
  .map(([title, source, date, link]) => `<item><title>${title} - ${source}</title><link>${link ?? `https://news.example/${encodeURIComponent(title)}`}</link><pubDate>${date}</pubDate><source url="https://x">${source}</source></item>`)
  .join('')}</channel></rss>`;

const TODAY = '2026-11-29';

test('parseRss strips the " - Outlet" suffix and dates items in Colorado time', () => {
  const [item] = parseRss(rss([['Golden ends Flock contract', 'KDVR', 'Tue, 17 Nov 2026 05:00:00 GMT']]));
  assert.equal(item.title, 'Golden ends Flock contract');
  assert.equal(item.source, 'KDVR');
  // 05:00 UTC on the 17th is still the evening of the 16th in Colorado.
  assert.equal(item.date, '2026-11-16');
});

test('cleanTitle leaves a title alone when the suffix is not the outlet', () => {
  assert.equal(cleanTitle('Cameras - a debate', 'KJCT'), 'Cameras - a debate');
  assert.equal(mountainDate('not a date'), null);
});

test('filters out "flock to" headlines, old items, and excluded ones; newest first', async () => {
  const cfg = {
    sections: [{ id: 'national', label: 'National', query: 'q', maxAgeDays: 14, max: 10 }],
    exclude: ['Hide me'],
  };
  const feed = rss([
    ['People continue to flock to Weld County', 'KUNC', 'Mon, 23 Nov 2026 18:00:00 GMT'],
    ['Older Flock story', 'X', 'Mon, 02 Nov 2026 18:00:00 GMT'],
    ['Hide me: Flock op-ed', 'Y', 'Mon, 23 Nov 2026 18:00:00 GMT'],
    ['City votes on license plate readers', 'Z', 'Tue, 24 Nov 2026 18:00:00 GMT'],
    ['Town ends Flock contract', 'W', 'Wed, 25 Nov 2026 18:00:00 GMT'],
  ]);
  const out = await buildNews(cfg, async () => feed, { today: TODAY });
  assert.deepEqual(out.sections[0].items.map((i) => i.title), ['Town ends Flock contract', 'City votes on license plate readers']);
});

test('a story listed in an earlier section is not repeated in a later one', async () => {
  const cfg = {
    sections: [
      { id: 'local', label: 'Local', query: 'local', maxAgeDays: 365, max: 10 },
      { id: 'national', label: 'National', query: 'national', maxAgeDays: 14, max: 10 },
    ],
  };
  const shared = ['Grand Junction to discuss Flock cameras', 'KJCT', 'Tue, 24 Nov 2026 18:00:00 GMT'];
  const feeds = {
    local: rss([shared]),
    national: rss([shared, ['Texas weighs Flock ban', 'KHOU', 'Tue, 24 Nov 2026 18:00:00 GMT']]),
  };
  const out = await buildNews(cfg, async (url) => feeds[new URL(url).searchParams.get('q')], { today: TODAY });
  assert.deepEqual(out.sections[1].items.map((i) => i.title), ['Texas weighs Flock ban']);
});

test('section match: headline place OR known outlet, minus notTitlePattern', () => {
  const match = { titlePattern: 'Grand Junction|Mesa County', sources: ['KJCT'], notTitlePattern: 'Gunnison' };
  assert.ok(matchesSection({ title: 'Mesa County weighs Flock', source: 'Denver Post' }, match));
  assert.ok(matchesSection({ title: 'Protesters press city for forum', source: 'KJCT' }, match));
  assert.ok(!matchesSection({ title: 'Gunnison pulls Flock cameras', source: 'KJCT' }, match));
  assert.ok(!matchesSection({ title: 'Syracuse adds plate readers', source: 'Syracuse.com' }, match));
  assert.ok(matchesSection({ title: 'anything', source: null }, undefined));
});

test('a failed or empty feed keeps that section\'s existing items; all failing is flagged', async () => {
  const cfg = {
    sections: [
      { id: 'local', label: 'Local', query: 'local', maxAgeDays: 365, max: 10 },
      { id: 'national', label: 'National', query: 'national', maxAgeDays: 14, max: 10 },
    ],
  };
  const existing = { sections: [{ id: 'local', label: 'Local', items: [{ title: 'Kept story', source: 'KJCT', url: 'https://k', date: '2026-11-01' }] }] };
  const out = await buildNews(cfg, async (url) => {
    if (url.includes('local')) throw new Error('fetch failed: 503');
    return rss([]);
  }, { existing, today: TODAY });
  assert.deepEqual(out.sections[0].items.map((i) => i.title), ['Kept story']);
  assert.deepEqual(out.sections[1].items, []);
  assert.equal(out.failures.length, 2);
  assert.equal(out.allFailed, true);
});

test('committed config/news.json and data/news.json have the expected shape', () => {
  const cfg = JSON.parse(readFileSync(new URL('../config/news.json', import.meta.url), 'utf8'));
  assert.ok(cfg.sections.length > 0);
  for (const s of cfg.sections) {
    assert.ok(s.id && s.label && s.query && s.maxAgeDays > 0 && s.max > 0, `section ${s.id} is missing a field`);
    if (s.match?.titlePattern) assert.doesNotThrow(() => new RegExp(s.match.titlePattern), `${s.id} titlePattern is not a valid pattern`);
    if (s.match?.notTitlePattern) assert.doesNotThrow(() => new RegExp(s.match.notTitlePattern), `${s.id} notTitlePattern is not a valid pattern`);
  }
  const data = JSON.parse(readFileSync(new URL('../data/news.json', import.meta.url), 'utf8'));
  assert.ok(!Number.isNaN(Date.parse(data.fetchedAt)));
  for (const s of data.sections) {
    for (const i of s.items) {
      assert.match(i.date, /^\d{4}-\d{2}-\d{2}$/);
      assert.match(i.url, /^https:\/\//);
      assert.ok(i.title);
    }
  }
});

test('data/resources.json: every link has a title, an outlet, and a usable url', () => {
  const data = JSON.parse(readFileSync(new URL('../data/resources.json', import.meta.url), 'utf8'));
  const ids = new Set();
  for (const sec of data.sections) {
    assert.ok(sec.id && sec.label && sec.heading, 'each section needs id, label and heading');
    assert.ok(!ids.has(sec.id), `section id "${sec.id}" is used twice`);
    ids.add(sec.id);
    assert.ok(Array.isArray(sec.items) && sec.items.length > 0, `section ${sec.id} has no links`);
    for (const item of sec.items) {
      assert.ok(item.title && item.from, `a link in ${sec.id} is missing its title or "from"`);
      assert.match(item.url, /^(https:\/\/|[a-z0-9-]+\.html(#[\w-]+)?$|assets\/slides\/[\w-]+\.pdf$)/, `"${item.title}" url must be https://…, a page like flock-101.html, or a PDF in assets/slides/`);
      if (item.url.startsWith('assets/')) assert.ok(existsSync(new URL(`../${item.url}`, import.meta.url)), `${item.url} does not exist`);
    }
  }
});
