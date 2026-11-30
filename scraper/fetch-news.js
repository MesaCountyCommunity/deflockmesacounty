// Pulls recent surveillance news into data/news.json for the "In the News"
// section of resources.html. Each section in config/news.json is one Google
// News RSS search (local, Colorado, national). Nothing here is vetted by a
// person; the page says so, and config/news.json's `exclude` list is how an
// article gets hidden for good.
//
// Same safety rule as the sheet fetchers: a feed that fails, or comes back
// with no items at all, keeps that section's existing articles rather than
// blanking it. Only if every section fails does the run exit non-zero (so
// content.yml opens an issue).
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';
import { fetchHtml } from './lib/fetch.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

// Headlines must actually be about the subject. Google's matching is loose
// (it matches article bodies), and "flock" is an ordinary English word:
// "people continue to flock to Weld County" is not a camera story.
const RELEVANT = /flock|license[- ]plate|plate[- ]reader|\balprs?\b|surveillance|project nola/i;
const NOT_CAMERAS = /\bflock(s|ed|ing)? (to|of|back|together)\b/i;

export function feedUrl(query) {
  const u = new URL('https://news.google.com/rss/search');
  u.search = new URLSearchParams({ q: query, hl: 'en-US', gl: 'US', ceid: 'US:en' }).toString();
  return u.toString();
}

// "Tue, 17 Nov 2026 08:00:00 GMT" -> "2026-11-17" as the date in Colorado.
export function mountainDate(pubDate) {
  const d = new Date(pubDate);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver' }).format(d);
}

// Google News titles end in " - Outlet Name"; the outlet is also in <source>.
export function cleanTitle(title, source) {
  const t = title.trim();
  if (source && t.endsWith(` - ${source}`)) return t.slice(0, -(source.length + 3)).trim();
  return t;
}

export function parseRss(xml) {
  const $ = cheerio.load(xml, { xml: true });
  return $('item')
    .map((_, el) => {
      const item = $(el);
      const source = item.find('source').text().trim() || null;
      return {
        title: cleanTitle(item.find('title').text(), source),
        source,
        url: item.find('link').text().trim(),
        date: mountainDate(item.find('pubDate').text()),
      };
    })
    .get()
    .filter((i) => i.title && i.url && i.date);
}

const normTitle = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// A section's optional `match` (config/news.json): keep an article if its
// headline matches titlePattern OR its outlet is listed in sources, and its
// headline doesn't match notTitlePattern. This is what keeps a Syracuse
// story out of "Colorado" when Google matched the word in the article body.
export function matchesSection(item, match) {
  if (!match) return true;
  const title = match.titlePattern ? new RegExp(match.titlePattern, 'i').test(item.title) : false;
  const source = (match.sources ?? []).some((s) => s.toLowerCase() === (item.source ?? '').toLowerCase());
  if (!title && !source) return false;
  if (match.notTitlePattern && new RegExp(match.notTitlePattern, 'i').test(item.title)) return false;
  return true;
}

function isExcluded(item, exclude) {
  return exclude.some((x) => item.url.includes(x) || item.title.toLowerCase().includes(x.toLowerCase()));
}

// today: "YYYY-MM-DD" in Colorado, injectable for tests.
export async function buildNews(newsConfig, fetchImpl, { existing = null, today = mountainDate(new Date()) } = {}) {
  const exclude = newsConfig.exclude ?? [];
  const seen = new Set();
  const sections = [];
  const failures = [];

  // Sections are in priority order: a story that shows up locally and
  // nationally is listed once, under local.
  for (const sec of newsConfig.sections) {
    let raw;
    try {
      raw = parseRss(await fetchImpl(feedUrl(sec.query)));
      if (raw.length === 0) throw new Error('feed returned no items');
    } catch (err) {
      failures.push(`${sec.id}: ${err.message}`);
      const kept = existing?.sections?.find((s) => s.id === sec.id);
      sections.push({ id: sec.id, label: sec.label, items: kept?.items ?? [], stale: true });
      kept?.items?.forEach((i) => seen.add(normTitle(i.title)));
      continue;
    }

    const cutoff = new Date(`${today}T00:00:00Z`);
    cutoff.setUTCDate(cutoff.getUTCDate() - sec.maxAgeDays);
    const cutoffStr = cutoff.toISOString().slice(0, 10);

    const items = raw
      .filter((i) => RELEVANT.test(i.title) && !NOT_CAMERAS.test(i.title))
      .filter((i) => matchesSection(i, sec.match))
      .filter((i) => i.date >= cutoffStr && i.date <= today)
      .filter((i) => !isExcluded(i, exclude))
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter((i) => {
        const key = normTitle(i.title);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, sec.max);

    sections.push({ id: sec.id, label: sec.label, items });
  }

  return { sections, failures, allFailed: failures.length === newsConfig.sections.length };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const newsConfig = JSON.parse(readFileSync(join(ROOT, 'config', 'news.json'), 'utf8'));
  const outPath = join(ROOT, 'data', 'news.json');
  let existing = null;
  try {
    existing = JSON.parse(readFileSync(outPath, 'utf8'));
  } catch {
    // first run
  }
  try {
    const out = await buildNews(newsConfig, fetchHtml, { existing });
    for (const f of out.failures) console.warn(`WARN news ${f}; kept the existing articles`);
    if (out.allFailed) {
      console.error('FAIL news: every feed failed; data/news.json left untouched');
      process.exit(1);
    }
    const fetchedAt = new Date().toISOString();
    const sections = out.sections.map(({ stale, ...s }) => s);
    writeFileSync(outPath, JSON.stringify({ fetchedAt, sections }, null, 2) + '\n');
    console.log(`ok   news: ${sections.map((s) => `${s.id} ${s.items.length}`).join(', ')}`);
  } catch (err) {
    console.error(`FAIL: ${err.message}`);
    process.exit(1);
  }
}
