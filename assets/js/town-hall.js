// Fills in town-hall.html from data/town-hall.json. The HTML already holds
// the parts that never change (the two dates, what Dec 16 is), so if this
// script or the JSON fails, the page still works; it just says "to be
// announced" where the logistics would go.
//
// Anything set to null in the JSON keeps its "to be announced" wording.
// Links (RSVP, join, questions, recording) only appear once they're filled.

(() => {
  const PAGE_URL = "https://www.deflockmesacounty.org/town-hall.html";
  const TZ = "America/Denver";
  const DEFAULT_MINUTES = 90;

  // ── Dates and times ──────────────────────────────────────
  // "2026-12-14" must not go through `new Date(string)` (that's UTC
  // midnight, the previous evening in Colorado). Same rule as events.js.
  function parseLocalDate(dateStr) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function daysUntil(dateStr) {
    return Math.round((parseLocalDate(dateStr) - parseLocalDate(todayStr())) / 86400000);
  }

  // "18:00" -> "6:00 PM"
  function fmtTime(hhmm) {
    const [h, m] = hhmm.split(":").map(Number);
    const suffix = h >= 12 ? "PM" : "AM";
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${suffix}`;
  }

  function fmtTimeRange(start, end) {
    if (!start) return null;
    return end ? `${fmtTime(start)} to ${fmtTime(end)}` : fmtTime(start);
  }

  // A wall-clock time in Grand Junction -> the real instant, whatever the
  // viewer's own timezone and whether or not DST applies.
  function mountainToUtc(dateStr, hhmm) {
    const [y, mo, d] = dateStr.split("-").map(Number);
    const [h, mi] = hhmm.split(":").map(Number);
    const guess = Date.UTC(y, mo - 1, d, h, mi);
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: TZ, hourCycle: "h23",
        year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
      }).formatToParts(new Date(guess)).map((p) => [p.type, p.value]),
    );
    const asIfUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
    return new Date(guess - (asIfUtc - guess));
  }

  // ── Calendar links ───────────────────────────────────────
  const icsStamp = (date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const icsEscape = (s) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, (c) => `\\${c}`);

  // {title, date, start, end, location, details} -> {ics}: a calendar file
  // the visitor's own calendar app opens (Apple, Outlook, Google alike).
  // Nothing is sent to any calendar service.
  function calendarLinks(ev) {
    let dtLines;
    if (ev.start) {
      const startUtc = mountainToUtc(ev.date, ev.start);
      const endUtc = ev.end ? mountainToUtc(ev.date, ev.end) : new Date(startUtc.getTime() + DEFAULT_MINUTES * 60000);
      dtLines = [`DTSTART:${icsStamp(startUtc)}`, `DTEND:${icsStamp(endUtc)}`];
    } else {
      // No time yet: an all-day entry still holds the date.
      const day = ev.date.replace(/-/g, "");
      const next = parseLocalDate(ev.date);
      next.setDate(next.getDate() + 1);
      const nextDay = `${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, "0")}${String(next.getDate()).padStart(2, "0")}`;
      dtLines = [`DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${nextDay}`];
    }

    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//DeFlock Mesa County//Town Hall//EN", "BEGIN:VEVENT",
      `UID:${ev.uid}@deflockmesacounty.org`, `DTSTAMP:${icsStamp(new Date())}`, ...dtLines,
      `SUMMARY:${icsEscape(ev.title)}`, `LOCATION:${icsEscape(ev.location)}`,
      `DESCRIPTION:${icsEscape(ev.details)}`, `URL:${PAGE_URL}`, "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n");

    return { ics: URL.createObjectURL(new Blob([ics], { type: "text/calendar" })) };
  }

  // ── DOM helpers ──────────────────────────────────────────
  const $ = (sel) => document.querySelector(sel);
  const field = (name) => document.querySelector(`[data-th="${name}"]`);

  function setText(name, value) {
    const el = field(name);
    if (el && value) el.textContent = value;
  }

  function link(text, href, { cls = "btn btn-outline", external = true, download } = {}) {
    const a = document.createElement("a");
    a.className = cls;
    a.href = href;
    a.textContent = text;
    if (download) a.download = download;
    else if (external) {
      a.target = "_blank";
      a.rel = "noopener";
    }
    return a;
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  // ── Phase ────────────────────────────────────────────────
  // upcoming: before the 14th · today: the 14th · between: 15th-16th ·
  // after: once Council has met. "phase" in the JSON overrides the date.
  // ?phase=today (or upcoming/between/after) in the address bar previews a
  // phase without editing the JSON. Only the viewer who adds it sees it.
  const PHASES = ["upcoming", "today", "between", "after"];

  function phaseFor(data) {
    const preview = new URLSearchParams(location.search).get("phase");
    if (PHASES.includes(preview)) return preview;
    if (data.phase && data.phase !== "auto") return data.phase;
    const today = todayStr();
    if (today < data.event.date) return "upcoming";
    if (today === data.event.date) return "today";
    if (today <= data.council.date) return "between";
    return "after";
  }

  // ── Render ───────────────────────────────────────────────
  function renderEvent(data, phase) {
    const ev = data.event;
    const { inPerson = {}, online = {} } = ev;

    setText("event-time", fmtTimeRange(ev.start, ev.end));

    if (inPerson.venue) {
      setText("venue", inPerson.venue);
      const sub = field("venue-sub");
      sub.textContent = [inPerson.address, inPerson.note].filter(Boolean).join(" · ");
      if (inPerson.mapUrl) {
        sub.append(sub.textContent ? " · " : "", link("Map ↗", inPerson.mapUrl, { cls: "th-inline" }));
      }
    }

    if (online.platform || online.joinUrl) {
      setText("online", online.platform ? `On ${online.platform}` : "Online");
      const bits = [];
      if (online.dialIn) bits.push(`Dial in: ${online.dialIn}`);
      if (online.note) bits.push(online.note);
      if (online.youtubeId) bits.unshift("Watch right here on this page");
      else if (!online.joinUrl) bits.unshift("Link coming soon");
      setText("online-sub", bits.join(" · "));
    }

    const actions = $("#th-actions");
    const done = phase === "between" || phase === "after";
    if (!done) {
      if (online.youtubeId) {
        actions.append(link(phase === "today" ? "Watch Live Now ↓" : "Watch Live ↓", "#watch", { cls: "btn btn-primary", external: false }));
      } else if (online.joinUrl) {
        actions.append(link(phase === "today" ? "Join Online Now →" : "Join Online →", online.joinUrl, { cls: "btn btn-primary" }));
      }
      if (ev.rsvpUrl) actions.append(link("RSVP →", ev.rsvpUrl, { cls: online.joinUrl || online.youtubeId ? "btn btn-outline" : "btn btn-primary" }));
      if (ev.questionsUrl) actions.append(link("Submit a Question", ev.questionsUrl));

      const where = [inPerson.venue, inPerson.address].filter(Boolean).join(", ");
      const cal = calendarLinks({
        uid: `town-hall-${ev.date}`,
        title: ev.title,
        date: ev.date, start: ev.start, end: ev.end,
        location: where ? `${where} (and online)` : "Grand Junction, CO (and online)",
        details: `In person and online. Details and the join link: ${PAGE_URL}`,
      });
      actions.append(link("Add to My Calendar", cal.ics, { download: "deflock-town-hall.ics" }));
    }

    if (ev.recordingUrl || ev.recordingNote) {
      const box = $("#th-recording");
      box.append(el("p", "th-cell-label", "Recording"));
      if (ev.recordingNote) box.append(el("p", "th-recording-note", ev.recordingNote));
      if (ev.recordingUrl) box.append(link("Watch the Recording →", ev.recordingUrl, { cls: "btn btn-primary" }));
      box.hidden = false;
    }
  }

  // The YouTube player under "What to Expect". The same video ID serves the
  // live stream and, once it ends, the recording, so only the wording
  // changes by phase. youtube-nocookie.com sets no tracking cookies until
  // someone presses play.
  function renderWatch(data, phase) {
    const id = data.event.online?.youtubeId;
    if (!id || !/^[\w-]{11}$/.test(id)) return;
    const ev = data.event;
    const live = phase === "upcoming" || phase === "today";

    const box = $("#watch");
    box.append(el("h3", "th-subhead", live ? "Watch Live" : "Watch the Recording"));

    const frame = el("div", "th-watch-frame");
    const iframe = document.createElement("iframe");
    iframe.src = `https://www.youtube-nocookie.com/embed/${id}`;
    iframe.title = live ? "Town hall live stream" : "Town hall recording";
    iframe.loading = "lazy";
    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.allowFullscreen = true;
    frame.append(iframe);
    box.append(frame);

    const watchUrl = `https://www.youtube.com/watch?v=${id}`;
    const note = el("p", "th-watch-note");
    if (phase === "upcoming") {
      note.append(`The stream starts here ${ev.start ? `at ${fmtTime(ev.start)} ` : ""}on Monday, December 14. `);
    } else if (phase === "today") {
      note.append(`Live here ${ev.start ? `at ${fmtTime(ev.start)} ` : ""}tonight. `);
    }
    note.append(
      live ? "To ask a question in the chat, " : "Or ",
      link(live ? "open it on YouTube ↗" : "watch on YouTube ↗", watchUrl, { cls: "th-inline" }),
      live ? "." : "",
    );
    box.append(note);
    if (!live) box.append(...slideLinks(ev.slides));
    box.hidden = false;

    // Through the day of the event, put the player above everything so
    // nobody has to scroll. Afterwards it stays under the program.
    if (live) {
      const top = el("section", "th-live-top");
      top.id = "watch-top";
      top.append(el("p", "section-label", phase === "today"
        ? `// Live tonight${ev.start ? ` · ${fmtTime(ev.start)}` : ""}`
        : `// Live Monday, Dec 14${ev.start ? ` · ${fmtTime(ev.start)}` : ""}`));
      top.append(box);
      $(".th-hero").before(top);
      box.querySelector("iframe").loading = "eager";
    }
  }

  // The speakers' slides, listed under the recording.
  function slideLinks(slides) {
    if (!Array.isArray(slides) || slides.length === 0) return [];
    const list = el("ul", "th-slides");
    list.append(
      ...slides.map((s) => {
        const li = el("li");
        li.append(link(s.title, s.url, { cls: "th-inline" }));
        if (s.by) li.append(` · ${s.by}`);
        return li;
      }),
    );
    return [el("p", "th-cell-label th-slides-label", "Slides from the town hall"), list];
  }

  function renderSpeakers(data) {
    const list = $("#th-speakers");
    if (!Array.isArray(data.speakers) || data.speakers.length === 0) return;
    list.replaceChildren(
      ...data.speakers.map((s) => {
        const card = el("div", "th-speaker");
        card.append(el("p", "th-speaker-name", s.name || s.role));
        const role = [s.name ? s.role : null, s.attending ? `Joining ${s.attending}` : null, s.name ? null : "to be announced"]
          .filter(Boolean).join(" · ");
        card.append(el("p", "th-speaker-role", role));
        if (s.bio) card.append(el("p", "th-speaker-bio", s.bio));
        return card;
      }),
    );
  }

  function renderProgram(data) {
    if (!Array.isArray(data.program) || data.program.length === 0) return;
    $("#th-program").replaceChildren(...data.program.map((item) => el("li", null, item)));
  }

  function renderCouncil(data, phase) {
    const c = data.council;
    if (c.start) setText("council-time", c.startConfirmed ? fmtTime(c.start) : `${fmtTime(c.start)}, the regular meeting time (to be confirmed when the agenda is posted)`);
    setText("council-venue", c.venue);
    setText("council-address", c.address);

    if (c.speakerNote) setText("speaker-note", c.speakerNote);

    const actions = $("#th-council-actions");
    if (c.agendaUrl) actions.append(link("Meeting Agenda ↗", c.agendaUrl, { cls: "btn btn-outline" }));
    if (phase !== "after") {
      const cal = calendarLinks({
        uid: `council-${c.date}`,
        title: "GJ City Council: public discussion on license plate readers",
        date: c.date, start: c.start, end: null,
        location: [c.venue, c.address].filter(Boolean).join(", "),
        details: `GJPD presentation, then public comment. How to take part: ${PAGE_URL}#council`,
      });
      actions.append(link("Add Dec 16 to My Calendar", cal.ics, { download: "gj-council-dec-16.ics" }));
    }
  }

  function renderStatus(data, phase) {
    const status = $("#th-status");
    const cta = $("#th-hero-cta");
    const ev = data.event;
    if (phase === "upcoming") {
      const n = daysUntil(ev.date);
      status.textContent = n === 1 ? "Tomorrow" : `In ${n} days`;
    } else if (phase === "today") {
      status.textContent = ev.start ? `Today at ${fmtTime(ev.start)}` : "Today";
      if (ev.online?.youtubeId) cta.prepend(link("Watch Live Now ↓", "#watch", { cls: "btn btn-primary", external: false }));
      else if (ev.online?.joinUrl) cta.prepend(link("Join Online Now →", ev.online.joinUrl, { cls: "btn btn-primary" }));
    } else if (phase === "between") {
      status.textContent = daysUntil(data.council.date) === 0
        ? "The town hall is done. Council meets tonight."
        : "The town hall is done. Next: Council on Wednesday.";
      cta.replaceChildren(link("How to Take Part ↓", "#council", { cls: "btn btn-primary", external: false }));
      if (ev.online?.youtubeId) cta.append(link("Watch the Town Hall Recording ↓", "#watch", { external: false }));
      else if (ev.recordingUrl) cta.append(link("Watch the Town Hall Recording", ev.recordingUrl));
      // Lead with what's next.
      $("#details").before($("#council"));
    } else if (phase === "after") {
      $("#th-headline").replaceChildren("Thank ", el("em", null, "You."));
      $("#th-intro").textContent = "Thank you to everyone who came to the town hall on December 14 and to City Council on December 16. Missed the town hall? The recording is below. You can still email Council any time.";
      cta.replaceChildren(link("Join the Working Group →", "join.html#signup", { cls: "btn btn-primary", external: false }));
      if (ev.online?.youtubeId) cta.append(link("Watch the Town Hall Recording ↓", "#watch", { external: false }));
      else if (ev.recordingUrl) cta.append(link("Watch the Town Hall Recording", ev.recordingUrl));
    }
    status.hidden = !status.textContent;
  }

  function renderUpdates(data) {
    if (!Array.isArray(data.updates) || data.updates.length === 0) return;
    $("#th-update-list").replaceChildren(
      ...data.updates.map((u) => {
        const li = el("li", "th-update");
        li.append(
          el("span", "th-update-date", parseLocalDate(u.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })),
          el("span", null, u.text),
        );
        return li;
      }),
    );
  }

  // ── Share ────────────────────────────────────────────────
  const shareBtn = $("#th-share");
  shareBtn?.addEventListener("click", async () => {
    const shareData = { title: "Town Hall on License Plate Readers · Mon, Dec 14", url: PAGE_URL };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch {
        // Dismissed: nothing to do.
      }
      return;
    }
    const original = shareBtn.textContent;
    try {
      await navigator.clipboard.writeText(PAGE_URL);
      shareBtn.textContent = "Link Copied!";
    } catch {
      shareBtn.textContent = PAGE_URL;
    }
    setTimeout(() => {
      shareBtn.textContent = original;
    }, 2500);
  });

  // ── Init ─────────────────────────────────────────────────
  async function init() {
    let data;
    try {
      const res = await fetch("data/town-hall.json", { cache: "no-cache" });
      if (!res.ok) throw new Error(String(res.status));
      data = await res.json();
    } catch {
      return; // The static copy stands on its own.
    }
    const phase = phaseFor(data);
    // Each section fails on its own, so one bad field can't blank the rest.
    for (const render of [renderStatus, renderEvent, renderWatch, renderSpeakers, renderProgram, renderCouncil, renderUpdates]) {
      try {
        render(data, phase);
      } catch (err) {
        console.error(`town-hall: ${render.name} failed`, err);
      }
    }
    // Rendering moves sections around; honor a #hash someone arrived with
    // (the homepage banner links to #council).
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }

  init();
})();
