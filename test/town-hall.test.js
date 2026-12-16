import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

// data/town-hall.json is edited by hand (often from the GitHub web editor),
// so check the shape town-hall.js relies on. A failure here shows up on the
// commit in GitHub Actions; the page itself falls back to its static copy.

const raw = readFileSync(new URL('../data/town-hall.json', import.meta.url), 'utf8');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const PHASES = ['auto', 'upcoming', 'today', 'between', 'after'];

const isStrOrNull = (v) => v === null || (typeof v === 'string' && v.trim() !== '');
const isUrlOrNull = (v) => v === null || /^https?:\/\//.test(v);

test('town-hall.json parses', () => {
  assert.doesNotThrow(() => JSON.parse(raw), 'data/town-hall.json is not valid JSON (check for a missing comma or quote)');
});

const data = JSON.parse(raw);

test('town-hall.json: phase and dates', () => {
  assert.ok(PHASES.includes(data.phase), `phase must be one of ${PHASES.join(', ')}`);
  assert.match(data.event.date, DATE, 'event.date must be YYYY-MM-DD');
  assert.match(data.council.date, DATE, 'council.date must be YYYY-MM-DD');
  assert.ok(data.event.date <= data.council.date, 'the town hall should come before the council meeting');
});

test('town-hall.json: times are 24-hour HH:MM or null', () => {
  for (const [name, v] of [['event.start', data.event.start], ['event.end', data.event.end], ['council.start', data.council.start]]) {
    if (v !== null) assert.match(v, TIME, `${name} must look like "18:00" (24-hour), or be null`);
  }
  if (data.event.end !== null) assert.ok(data.event.start !== null, 'event.end is set but event.start is not');
  if (data.event.start && data.event.end) assert.ok(data.event.start < data.event.end, 'event.end must be after event.start');
});

test('town-hall.json: links are full URLs or null', () => {
  const ev = data.event;
  const urls = {
    'event.rsvpUrl': ev.rsvpUrl,
    'event.questionsUrl': ev.questionsUrl,
    'event.recordingUrl': ev.recordingUrl,
    'event.inPerson.mapUrl': ev.inPerson.mapUrl,
    'event.online.joinUrl': ev.online.joinUrl,
    'council.agendaUrl': data.council.agendaUrl,
  };
  for (const [name, v] of Object.entries(urls)) {
    assert.ok(isUrlOrNull(v), `${name} must start with https:// (or be null)`);
  }
  const yt = ev.online.youtubeId;
  assert.ok(yt === undefined || yt === null || /^[\w-]{11}$/.test(yt),
    'event.online.youtubeId must be the 11-character video ID (the part after v= or /live/ in the YouTube link), or null');
});

test('town-hall.json: slides have a title and a link that works', () => {
  for (const s of data.event.slides ?? []) {
    assert.ok(s.title, 'every slide deck needs a title');
    assert.match(s.url, /^(https:\/\/|assets\/slides\/[\w-]+\.pdf$)/, `"${s.title}" url must be https://… or a PDF in assets/slides/`);
    if (s.url.startsWith('assets/')) assert.ok(existsSync(new URL(`../${s.url}`, import.meta.url)), `${s.url} does not exist`);
  }
});

test('town-hall.json: text fields are non-empty strings or null', () => {
  const ev = data.event;
  for (const [name, v] of Object.entries({
    'event.title': ev.title,
    'event.inPerson.venue': ev.inPerson.venue,
    'event.inPerson.address': ev.inPerson.address,
    'event.online.platform': ev.online.platform,
    'event.recordingNote': ev.recordingNote,
    'council.venue': data.council.venue,
    'council.speakerNote': data.council.speakerNote,
  })) {
    assert.ok(isStrOrNull(v), `${name} must be text or null (not an empty string)`);
  }
  assert.ok(typeof ev.title === 'string', 'event.title is required');
});

test('town-hall.json: speakers, program, updates', () => {
  assert.ok(Array.isArray(data.speakers), 'speakers must be a list');
  for (const s of data.speakers) {
    assert.ok(s.name || s.role, 'every speaker needs a name or a role');
  }
  assert.ok(Array.isArray(data.program) && data.program.every((p) => typeof p === 'string'), 'program must be a list of text');
  assert.ok(Array.isArray(data.updates), 'updates must be a list');
  for (const u of data.updates) {
    assert.match(u.date, DATE, `update "${u.text}" needs a YYYY-MM-DD date`);
    assert.ok(typeof u.text === 'string' && u.text.trim(), 'every update needs text');
  }
  const dates = data.updates.map((u) => u.date);
  assert.deepEqual(dates, [...dates].sort().reverse(), 'updates must be newest first');
});
