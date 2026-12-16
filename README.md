# DeFlock Mesa County

A campaign site about automated license plate readers (ALPRs) in Mesa County,
Colorado. Its purpose is to inform residents of Grand Junction, Fruita,
Palisade, and Mesa County about how these systems are being used locally, and
to coordinate the community toward two concrete outcomes: getting the cameras
removed and getting privacy ordinances passed that govern any future use.
Everything on the site is built to make that easier — the findings and
evidence, the Take Action page (contact tool, meeting schedules, public
comment scripts, events calendar), and the working-group signup — rather
than just to describe the problem.

Most campaign content is real and the site is close to launch-ready. See
[CONTENT-TODO.md](CONTENT-TODO.md) for what's still open — a handful of
numbers that need citations, some thin meeting-schedule and FAQ content, and
the public comment sheet, which is connected but has no rows yet.

## How it works

No build step, no server. HTML pages plus one stylesheet and two scripts:

```
index.html          campaign landing page
flock-101.html      explainer
act.html            take-action page: calendar, meetings, comment scripts, contact tool
join.html           working group signup (Google Form)
town-hall.html      Dec 14 town hall landing page, filled from data/town-hall.json
resources.html      curated links (data/resources.json) + daily news feed (data/news.json)
CORA-CCJRA-REFERENCE.md  CORA/CCJRA content, held for a future action tool
assets/css/         one stylesheet
assets/js/site.js   page interactions (ticker, reveal, comment tabs, copy, signup)
assets/js/contact-tool.js   the contact tool (act.html)
assets/js/events.js the calendar renderer (act.html)
assets/js/say.js    the "what to say" cards: picks, short version (act.html)
assets/js/comments.js the comment-script renderer (act.html)
config/locales.json the locale registry, maintained by hand
data/*.contacts.json scraped government contacts, one file per locale
data/*.content.json  campaign email templates + FAQs, one file per locale
data/events.json     the events calendar, written by fetch-events.js
data/comments.json   the public comment scripts, written by fetch-comments.js
data/town-hall.json  town hall logistics, edited by hand (see below)
data/resources.json  curated links on resources.html, edited by hand
data/news.json       news feed, written daily by fetch-news.js from config/news.json
scraper/             the scrapers, validation, and diff summary
```

The contact tool renders entirely from JSON at runtime:

- `config/locales.json` — one entry per locale: which scraper to use, which
  bodies to show, expected member counts, districts, helpful links.
- `data/<locale>.contacts.json` — written by the scraper, reviewed via PR.
- `data/<locale>.content.json` — campaign templates and FAQs from a Google
  Sheet.

### GitHub Actions

Three workflows, all under **Actions** in the GitHub UI, where each can also
be run on demand: open the **Actions** tab, pick the workflow by name in the
left sidebar, then use the **Run workflow** button (top right of the workflow
runs list) to trigger it immediately instead of waiting for its schedule.

- **`scrape.yml`** (Mondays ~7am Mountain, plus "Run workflow") scrapes each
  government site, validates the result, and **opens a pull request** when
  anything changed. Nothing reaches the live site without review. Validation
  failures open an issue and leave the live data untouched, so a redesigned
  city website can never blank out the contact list.
- **`content.yml`** (daily, plus "Run workflow") pulls all five Google
  Sheets — templates, FAQs, events, public comment scripts, and the ticker — into
  `data/`, refreshes the news feed on the Resources page, and **commits directly to `main`** with no PR, since sheet edits
  are already reviewed by whoever owns the sheet. A fetch that comes back
  empty never overwrites existing data (see "Updating the sheet content"
  below); a genuine failure opens or updates a tracking issue instead.
- **`test.yml`** runs the test suite on every push and pull request.

## Updating the sheet content

Five Google Sheets feed the site, each pulled by its own script in
`scraper/` and each configured as a URL under `sheets` in
`config/locales.json`. Edit the sheet, not this repo — `content.yml` pulls
all five in daily, and each also has an `npm run` script for pulling it by
hand:

| Sheet | Purpose | Columns | Writes to | Pulled by |
|---|---|---|---|---|
| Templates | Email templates the contact tool hands the resident to send | `locale, title, subject, message` | `data/<locale>.content.json` | `npm run content` |
| FAQs | Questions/answers shown alongside the contact tool | `locale, question, answer` | `data/<locale>.content.json` | `npm run content` |
| Public Comment | Scripts for speaking to city council / county commissioners | `jurisdiction, length, message` | `data/comments.json` | `npm run comments` |
| Events | The events calendar on `act.html` | `date, time, title, location, description, link, featured` | `data/events.json` | `npm run events` |
| Ticker | The scrolling bar under the nav on every page | `mode, text, style, show_until` | `data/ticker.json` | `npm run ticker` |

Notes that apply across all of them:

- **Templates** and **FAQs** are two separate Google Sheets (each with its
  own published URL) that use the same `locale` column, which takes a locale
  id (`grand-junction`, `fruita`, `palisade`, `mesa-county`) or `all`.
- **The Templates sheet is paused (2026-12-16).** It still held old emails, so
  the pull skips it and keeps the templates in `data/*.content.json`. Once the
  new rows are in the sheet, move the URL in `config/locales.json` from
  `templatesPausedUntilSheetUpdated` back to `templates`.
- **Public Comment is not shown on the site right now.** `act.html` uses fact
  cards written straight into the page (`#comment`) instead of full scripts,
  for Grand Junction only. The sheet, `comments.js` and the Commissioners
  option are kept in case scripts come back.
- **Public Comment** rows use `jurisdiction` (`gj`, `mesa`, or `all`) and
  `length` (`short`, `personal`, or `long`); an `all` row covers any
  jurisdiction without its own row for that length, including one added
  later. Wrap parts the speaker fills in themselves in square brackets, e.g.
  `[your name]`.
- A row with a missing required field, an unrecognized locale/jurisdiction,
  or (for events) a malformed date is skipped and logged rather than shipped
  broken.
- A sheet that comes back empty never wipes out the existing data file —
  the fetch fails loudly (an issue on `content.yml`, a non-zero exit
  locally) instead of publishing a blank page.
- Paragraph breaks in a cell can be written either way: the two literal
  characters `\n`, or a real line break typed with Alt+Enter (Ctrl+Enter on
  some setups). Both come through as line breaks; `\n` is easier to read and
  edit in a narrow column, so it is the convention. (Applies to the Templates,
  FAQs, Public Comment and Events sheets; the Ticker is single-line.)

### The ticker sheet

Cell **A2** (the first row under the `mode` header) switches the ticker
between three modes; every other cell in column A is ignored, so black them
out in the sheet:

- **`calendar`** — "Next DeFlock Event" followed by the next upcoming event
  from the Events sheet (the soonest `featured` one if any, else the
  soonest — the same event `act.html` highlights).
- **`custom`** — the `text` rows, in sheet order. `style` is `heading` (the
  highlighted callout), `bold`, or blank for plain text; a `bold` row starts
  a new group and gets a wider gap before it. `show_until` (YYYY-MM-DD,
  optional) hides a row after that day; leave it blank for standing
  announcements. Blank rows are ignored.
- **`off`** — no ticker; the page closes up the space.

It falls back on its own: a `custom` ticker whose rows have all expired
(a leftover heading doesn't count) shows the calendar instead, and a
calendar with nothing upcoming hides the ticker. A blank or misspelled mode
keeps the ticker that's live and fails the workflow so it opens an issue.
If `data/ticker.json` can't load in the browser, the ticker stays hidden
rather than showing stale text.

To point one of these at a real sheet: **File → Share → Publish to web**,
choose the tab, export as CSV, and paste the published URL into the matching
key under `sheets` in `config/locales.json` (`templates`, `faqs`, `events`,
`comments`, `ticker`).

## Updating the town hall page

`town-hall.html` (share it as **deflockmesacounty.org/town-hall**) gets
everything that changes from `data/town-hall.json`: time, place, online
link, RSVP and question forms, speakers, the program, Dec 16 details and the
Updates list. Edit that file (the pencil icon on GitHub works fine, even from
a phone), commit, and the live page updates within a minute or two. No
sheet, no build.

- **Unknown? Leave it `null`.** The page shows "to be announced" and keeps
  any button for that link hidden until it's filled in.
- **Times** are 24-hour Mountain Time in quotes: `"18:00"`, not `6pm`.
- **Links** must be full URLs starting `https://`.
- **Updates** go at the top of the `updates` list, newest first, each with a
  `YYYY-MM-DD` date. This is the "we'll keep you posted" log people see.
- **`phase`** is `"auto"`: before the 14th the page counts down, on the 14th
  it leads with the join link, on the 15th and 16th it leads with Council,
  and after the 16th it thanks people. Set it to `upcoming`, `today`,
  `between` or `after` to force one.
- **Live stream:** put the YouTube video ID in `event.online.youtubeId`
  (the 11 characters after `v=` or `/live/` in the link) and the player
  appears under "What to Expect". It reads "Watch live" before and during
  the event and "Watch the recording" afterwards; YouTube turns the same
  video into the recording, so nothing needs changing. `null` hides it.
- **`council.startConfirmed`**: `true` once the agenda confirms the time.
- **Joining Council online:** the steps, video and registration link are plain
  HTML in `town-hall.html` (`#online`). The City's registration link changes
  every meeting. That block hides itself after Dec 16, and the voicemail and
  comment form option hides at noon that day.

`test/town-hall.test.js` checks the file on every push, so a missing comma or
a `6pm` shows up as a failed **test.yml** run. The page itself never breaks
on a bad file. It falls back to its built-in text, which still gives both
dates.

The homepage banner and the red **Town Hall** nav link are plain HTML. The
banner hides itself after Dec 16 (`data-hide-after` in `index.html`). Take the
nav link out of the five pages by hand once it's no longer wanted.

To put the town hall in the ticker and on the Take Action calendar, add it as
a row in the **Events** sheet with `featured` set to `TRUE` and the link set
to `https://www.deflockmesacounty.org/town-hall.html`.

## Updating the resources page

`resources.html` has two halves.

**The curated links** (Here at Home, Learn, Organize) come from
`data/resources.json`. Each link has a `title`, a `from` (who published
it), a `url` (a full `https://` link, or a page on this site such as
`flock-101.html`) and a one-line `description`. They show in file order.
Add, remove or reorder them there. The test suite checks the file on every
push.

**The news feed** is automatic. `scraper/fetch-news.js` runs daily in
`content.yml`, searches Google News once per tab (Grand Junction & Mesa
County, Colorado, Around the Country), and writes `data/news.json`. Nobody
vets these, and the page says so. In `config/news.json`:

- **To hide one story for good,** add part of its headline (or its link) to
  `exclude`. It drops out on the next run (or run `npm run news`).
- **Each tab's `query`** is a Google News search, and `maxAgeDays`/`max`
  set how far back it looks and how many it shows.
- **`match`** keeps a tab on topic. Google matches words anywhere in an
  article, so a Syracuse story can mention Colorado. A story stays if its
  headline names a place in `titlePattern` or its outlet is in `sources`,
  and its headline doesn't match `notTitlePattern`. If a good local outlet
  keeps getting dropped, add its name exactly as the feed shows it.

A story appears once, under the first tab it fits. A feed that fails keeps
its previous stories, so a Google hiccup never blanks the page.

## How the contact tool is embedded

It was ported from the standalone `mesaContactTool` repo and lives on
`act.html`. Two things differ, and both matter if you ever port it somewhere
else:

1. **Every container id is `ct-`-prefixed.** The campaign page has its own
   `<nav>`, `<footer>`, and tab-like controls, and the standalone tool's
   unprefixed ids (`#tabs`, `#panel`, `#footer`, `#output`) would have collided.
2. **Locale selection writes `#contact-<id>` via `replaceState`.** The page's
   own nav owns hashes like `#calendar` and `#meetings`. A bare `#fruita` would
   have fought them, and assigning `location.hash` on every tab click would
   have buried the section anchors under a pile of history entries.

## Adding a locale

1. Add an entry to `config/locales.json` (id, label, `emailDomain`, scrape
   URLs, bodies with `expectedCount`, optional `districts`, links).
2. If no existing source module fits, add `scraper/sources/<id>.js` exporting
   `scrape(fetchHtml, scrapeConfig) -> Promise<Person[]>` where `Person` is
   `{name, title, district, email, phone, profileUrl}`. Save a snapshot of the
   page under `test/fixtures/` and add a test against it.
3. Run `npm run scrape`, check the new data file, and commit.

The frontend needs no changes — it has no locale-specific code.

## Deploying

GitHub Pages, serving from the repository root on the default branch.
`.nojekyll` is present so Jekyll doesn't touch the directory. Point a custom
domain at it with a `CNAME` file if you have one.

The `noindex, nofollow` robots meta and draft banner that used to guard
against a premature deploy have been removed — the site is considered
launch-ready. Check [CONTENT-TODO.md](CONTENT-TODO.md) for what's still open
before pointing a real domain at this.

## Development

```bash
npm install
npm test                     # parsers, validation, CSV, data schema, events
npm run scrape               # live scrape into data/
npm run content               # pull the campaign Google Sheet into data/
npm run events                # pull the events Google Sheet into data/events.json
npm run comments              # pull the comments Google Sheet into data/comments.json
npm run ticker                # pull the ticker Google Sheet into data/ticker.json
npm run news                  # refresh the Resources news feed into data/news.json
python3 -m http.server 8080  # then open http://localhost:8080/
```

Parser tests run against committed HTML snapshots in `test/fixtures/`, so they
work offline and pinpoint exactly what broke when a city redesigns its site.
