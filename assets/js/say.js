// The "what to say" cards on act.html. Each card is a plain <details>, so it
// opens and closes without this script. This adds:
//   - "Use this one": a picked card stays open when the others are closed
//   - "Close the others"
//   - "Show only my picks": a short version to read from while speaking
// Picks are remembered on this device only (phones often reload a page after
// the screen locks). Nothing is sent anywhere.

(() => {
  const KEY = "deflock-comment-picks";
  const section = document.getElementById("comment");
  const tools = document.getElementById("say-tools");
  if (!section || !tools) return;

  const cards = [...section.querySelectorAll(".point-card")];
  const closeBtn = document.getElementById("say-close");
  const picksBtn = document.getElementById("say-picks");
  const pickTitle = document.getElementById("say-pick-title");
  const pickTitleText = pickTitle.textContent;
  const box = (card) => card.querySelector("input[type=checkbox]");
  const isPicked = (card) => box(card).checked;

  // Storage can be unavailable (private browsing); the cards still work.
  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(cards.filter(isPicked).map((c) => box(c).value)));
    } catch {
      /* not remembered, nothing else breaks */
    }
  }

  function refresh() {
    const count = cards.filter(isPicked).length;
    cards.forEach((card) => card.classList.toggle("picked", isPicked(card)));
    picksBtn.disabled = count === 0;
    if (!section.classList.contains("speaking")) {
      picksBtn.textContent = count ? `Show only my picks (${count})` : "Show only my picks";
    }
  }

  function closeOthers() {
    cards.forEach((card) => {
      card.querySelector("details").open = isPicked(card);
    });
  }

  function setSpeaking(on) {
    section.classList.toggle("speaking", on);
    pickTitle.textContent = on ? "Your points" : pickTitleText;
    closeBtn.hidden = on;
    closeOthers();
    if (on) picksBtn.textContent = "← Back to all the cards";
    refresh();
    document.getElementById("say-steps").scrollIntoView();
  }

  const saved = load();
  cards.forEach((card) => {
    box(card).checked = saved.includes(box(card).value);
    box(card).addEventListener("change", () => {
      save();
      refresh();
    });
  });
  closeBtn.addEventListener("click", closeOthers);
  picksBtn.addEventListener("click", () => setSpeaking(!section.classList.contains("speaking")));

  closeOthers();
  refresh();
  tools.hidden = false;
})();
