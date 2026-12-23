(() => {
  "use strict";
  if (document.getElementById("bu-panel")) return;

  // ---- Everything that depends on YouTube's page markup or English labels ----
  const SEL = {
    row: "ytd-channel-renderer",
    link: "a#main-link, a.channel-link, a[href^='/@'], a[href^='/channel/']",
    name: "#channel-title #text, ytd-channel-name #text",
    buttons: "#buttons button, #subscribe-button button, #notification-preference-button button, ytd-subscribe-button-renderer button",
    avatar: "#avatar img, yt-img-shadow img",
    about: "#description",
    more: "ytd-continuation-item-renderer",
    popups: "ytd-popup-container, tp-yt-iron-dropdown",
    menuItem: "tp-yt-paper-item, ytd-menu-service-item-renderer, yt-list-item-view-model, [role='menuitem'], button",
    dialog: "yt-confirm-dialog-renderer, yt-dialog-view-model, tp-yt-paper-dialog",
  };
  const MAX_FAILURES_IN_A_ROW = 3;
  const PAUSE_MS = 2000;

  const channels = new Map(); // href -> { key, name, order, avatar, about, subs, subsText, selected, status, note }
  let phase = "idle"; // idle | loading | confirm | running | done
  let stopRequested = false;
  const REPO = "https://github.com/nuthanm/SubSweep";
  const SITE = "https://nuthanm.github.io/SubSweep/";
  let message = "";
  let progress = { index: 0, total: 0, ok: 0, failed: 0, current: null };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const visible = (el) =>
    !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const label = (el) => clean(el.innerText);

  async function waitFor(fn, timeout = 6000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const result = fn();
      if (result) return result;
      await sleep(100);
    }
    return null;
  }

  // ---- Reading the page ----
  const rowKey = (row) => row.querySelector(SEL.link)?.getAttribute("href") || null;
  const rowName = (row) => clean(row.querySelector(SEL.name)?.textContent);
  const findRow = (key) => [...document.querySelectorAll(SEL.row)].find((r) => rowKey(r) === key);

  function subscribeState(row) {
    const buttons = [...row.querySelectorAll(SEL.buttons)].filter(visible);
    const subscribed = buttons.find((b) => /^subscribed\b/i.test(label(b)));
    if (subscribed) return { subscribed: true, button: subscribed };
    if (buttons.some((b) => /^subscribe$/i.test(label(b)))) return { subscribed: false };
    return { subscribed: null };
  }

  function scan() {
    for (const row of document.querySelectorAll(SEL.row)) {
      const key = rowKey(row);
      const name = rowName(row);
      if (!key || !name) continue;
      const known = channels.get(key);
      const avatar = row.querySelector(SEL.avatar)?.src || "";
      if (known && avatar) known.avatar = avatar; // YouTube loads pictures late
      if (known && known.status !== "done") continue;
      if (subscribeState(row).subscribed !== true) continue;
      const subsText = clean(row.textContent).match(/[\d.,]+\s?[KMB]?\s+subscribers?/i)?.[0] || "";
      channels.set(key, Object.assign(known || {}, {
        key, name, avatar, subsText, subs: toNumber(subsText),
        about: clean(row.querySelector(SEL.about)?.textContent),
        order: known?.order ?? channels.size, selected: false, status: "", note: "",
      }));
    }
  }

  function toNumber(text) {
    const [, digits, unit] = text.match(/([\d.,]+)\s?([KMB])?/i) || [];
    if (!digits) return Infinity; // unknown counts sort last
    return parseFloat(digits.replace(/,/g, "")) * ({ K: 1e3, M: 1e6, B: 1e9 }[unit?.toUpperCase()] || 1);
  }

  async function loadAll() {
    phase = "loading";
    stopRequested = false;
    let quietRounds = 0;
    while (quietRounds < 4 && !stopRequested) {
      const before = document.querySelectorAll(SEL.row).length;
      scan();
      message = "Reading your subscriptions…";
      render();
      window.scrollTo(0, document.documentElement.scrollHeight);
      await sleep(900);
      const grew = document.querySelectorAll(SEL.row).length > before;
      const moreExpected = [...document.querySelectorAll(SEL.more)].some(visible);
      if (grew) quietRounds = 0;
      else quietRounds += moreExpected ? 0.5 : 1;
    }
    scan();
    const incomplete = [...document.querySelectorAll(SEL.more)].some(visible);
    window.scrollTo(0, 0);
    phase = "idle";
    message = channels.size
      ? `${channels.size} channels loaded${stopRequested ? " (stopped early)" : incomplete ? ". There may be more: reload the list" : ""}`
      : "No subscribed channels found. Check that you are signed in and YouTube is set to English.";
    render();
  }

  // ---- Unsubscribing ----
  const openDialog = () => [...document.querySelectorAll(SEL.dialog)].find(visible);

  function openMenuItem() {
    const items = [...document.querySelectorAll(SEL.popups)]
      .flatMap((p) => [...p.querySelectorAll(SEL.menuItem)])
      .filter((el) => !el.closest(SEL.dialog) && visible(el) && /^unsubscribe$/i.test(label(el)));
    return items[items.length - 1]; // innermost match
  }

  async function closePopups() {
    const dialog = openDialog();
    const cancel = dialog && [...dialog.querySelectorAll("button")].find((b) => /^cancel$/i.test(label(b)));
    if (cancel) cancel.click();
    else if (openMenuItem()) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true }));
      document.body.click();
    }
    await waitFor(() => !openDialog() && !openMenuItem(), 1500);
  }

  async function unsubscribe(channel) {
    // A leftover popup could belong to another channel, so never act on one.
    if (openDialog() || openMenuItem()) await closePopups();
    if (openDialog() || openMenuItem()) throw new Error("Another YouTube popup is open");

    const row = findRow(channel.key);
    if (!row) throw new Error("Channel is no longer on the page");
    row.scrollIntoView({ block: "center" });
    await sleep(250);

    const state = subscribeState(row);
    if (state.subscribed === false) return;
    if (!state.button) throw new Error("“Subscribed” button not found");
    state.button.click();

    const first = await waitFor(() => openDialog() || openMenuItem());
    if (!first) throw new Error("Unsubscribe option did not appear");
    let dialog = openDialog();
    if (!dialog) {
      first.click();
      // Some layouts unsubscribe straight from the menu, without a dialog.
      await waitFor(() => openDialog() || subscribeState(row).subscribed === false);
      dialog = openDialog();
    }
    if (dialog) {
      if (!label(dialog).includes(channel.name)) throw new Error("Dialog did not name this channel");
      const confirm = [...dialog.querySelectorAll("button")].find(
        (b) => visible(b) && /^unsubscribe$/i.test(label(b))
      );
      if (!confirm) throw new Error("Confirm button not found");
      confirm.click();
    }
    const done = await waitFor(() => subscribeState(row).subscribed === false, 8000);
    if (!done) throw new Error("YouTube did not confirm the change");
  }

  async function run() {
    const queue = selected();
    phase = "running";
    stopRequested = false;
    let failuresInARow = 0;
    progress = { index: 0, total: queue.length, ok: 0, failed: 0, current: null, paused: false };
    saveCsv(queue, "subsweep-selected-to-unsubscribe");

    for (const [i, channel] of queue.entries()) {
      if (stopRequested) break;
      channel.status = "working";
      channel.note = "";
      progress.index = i + 1;
      progress.current = channel;
      render();
      try {
        await unsubscribe(channel);
        channel.status = "done";
        channel.selected = false;
        animateOut(channel);
        progress.ok++;
        failuresInARow = 0;
      } catch (error) {
        channel.status = "failed";
        channel.note = error.message;
        progress.failed++;
        failuresInARow++;
        await closePopups();
      }
      render();
      if (failuresInARow >= MAX_FAILURES_IN_A_ROW) break;
      if (i < queue.length - 1 && !stopRequested) await sleep(PAUSE_MS);
    }

    phase = "done";
    const { ok, failed } = progress;
    const left = queue.length - ok - failed;
    progress.paused = failuresInARow >= MAX_FAILURES_IN_A_ROW;
    message = `${ok} unsubscribed, ${failed} failed, ${left} not attempted.`;
    render();
  }

  // ---- CSV backup ----
  function saveCsv(list, filename) {
    // A leading quote stops spreadsheets from running a channel name as a formula.
    const cell = (v) => `"${(/^[=+\-@]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`;
    const rows = [["Channel", "URL"], ...list.map((c) => [c.name, new URL(c.key, "https://www.youtube.com").href])];
    const csv = "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
    const a = el("a", { href: url, download: `${filename}-${stamp}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // ---- Dashboard ----
  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }
  const button = (content, onclick, className = "") => {
    const b = el("button", { type: "button", onclick, className });
    b.append(...[content].flat());
    return b;
  };
  const ICONS = {
    close: "M6 6l12 12M18 6L6 18",
    refresh: "M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6",
    save: "M12 4v11m-5-4 5 5 5-5M5 20h14",
    cards: "M8 4h11v13H8zM5 8v12h10",
    left: "M19 12H5m6-6-6 6 6 6",
    right: "M5 12h14m-6-6 6 6-6 6",
    undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
    back: "M4 7h11a5 5 0 0 1 0 10h-4M4 7l4-4M4 7l4 4",
    check: "M5 12.5l4.5 4.5L19 7.5",
  };
  function icon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", ICONS[name]);
    svg.append(path);
    return svg;
  }
  const iconButton = (name, title, onclick) => {
    const b = button(icon(name), onclick, "bu-icon");
    b.title = title;
    b.setAttribute("aria-label", title);
    return b;
  };
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const animate = (node, frames, ms) => !calm.matches && node.animate(frames, { duration: ms, easing: "cubic-bezier(.2,.8,.2,1)" });

  function avatar(c) {
    const hue = [...c.name].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) % 360, 7);
    const node = el("span", { className: "bu-avatar" }, [...c.name][0].toUpperCase());
    node.style.setProperty("--hue", hue);
    node.setAttribute("aria-hidden", "true");
    if (c.avatar) {
      const img = el("img", { src: c.avatar, alt: "" });
      img.onerror = () => img.remove();
      node.append(img);
    }
    return node;
  }
  const channelUrl = (c) => new URL(c.key, "https://www.youtube.com").href;
  const handle = (c) => decodeURIComponent(c.key.replace(/^\//, ""));

  let view = "all"; // all | removed
  let size = "any";
  let review = null; // { queue, index, history, flying }
  let lastClicked = null;
  let pickCount = 0;
  const isBusy = () => ["loading", "confirm", "running"].includes(phase);
  const active = () => [...channels.values()].filter((c) => c.status !== "done");
  const removed = () => [...channels.values()].filter((c) => c.status === "done");
  // Newest pick first: the pile shows this order and the run follows it.
  const selected = () => active().filter((c) => c.selected).sort((a, b) => b.picked - a.picked);
  function pick(c, on) {
    if (on && !c.selected) c.picked = ++pickCount;
    c.selected = on;
    if (!on) { c.note = ""; c.status = c.status === "failed" ? "" : c.status; }
  }

  const SIZES = {
    any: ["Any size", 0, Infinity],
    tiny: ["Under 10K", 0, 1e4],
    small: ["10K to 100K", 1e4, 1e5],
    medium: ["100K to 1M", 1e5, 1e6],
    large: ["1M and up", 1e6, Infinity],
  };
  const SORTS = {
    page: ["YouTube order", (a, b) => a.order - b.order],
    name: ["A to Z", (a, b) => a.name.localeCompare(b.name)],
    small: ["Fewest subscribers", (a, b) => (a.subs === b.subs ? a.order - b.order : a.subs - b.subs)],
  };
  const inSize = (c, id) => id === "any" || (c.subs >= SIZES[id][1] && c.subs < SIZES[id][2]);
  const inBase = (c) => (view === "removed") === (c.status === "done") &&
    `${c.name} ${handle(c)}`.toLowerCase().includes(search.value.trim().toLowerCase());
  const shown = () => [...channels.values()]
    .filter((c) => c.leaving || (inBase(c) && inSize(c, size))).sort(SORTS[sort.value][1]);

  // Puts nodes in order while reusing them, so focus, scroll and transitions survive.
  function arrange(parent, nodes) {
    const keep = new Set(nodes);
    for (const child of [...parent.children]) if (!keep.has(child)) child.remove();
    nodes.forEach((node, i) => { if (parent.children[i] !== node) parent.insertBefore(node, parent.children[i] || null); });
  }

  // Tiles
  const tiles = new Map();
  let dragged = null;
  function makeTile(c) {
    const box = el("input", { type: "checkbox", className: "bu-check" });
    const face = el("span", { className: "bu-face" });
    const note = el("small");
    const label = el("label", {}, box, face, el("strong", { textContent: c.name }), note);
    const node = el("li", { className: "bu-tile" }, label,
      el("a", { className: "bu-visit", href: channelUrl(c), target: "_blank", rel: "noopener", textContent: "Open channel", draggable: false }));
    box.addEventListener("click", (e) => {
      const keys = shown().map((x) => x.key);
      const from = keys.indexOf(lastClicked), to = keys.indexOf(c.key);
      lastClicked = c.key;
      const on = box.checked;
      if (e.shiftKey && from >= 0) {
        for (const k of keys.slice(Math.min(from, to), Math.max(from, to) + 1)) pick(channels.get(k), on);
        return render();
      }
      pick(c, on);
      if (on) fly(c, face.firstChild);
      else render();
    });
    node.addEventListener("dragstart", (e) => {
      if (isBusy() || c.selected || c.status === "done") return e.preventDefault();
      dragged = c;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", c.name);
      drawer.classList.add("bu-dragging-tile");
    });
    node.addEventListener("dragend", () => {
      dragged = null;
      drawer.classList.remove("bu-dragging-tile");
      pile.classList.remove("bu-over");
    });
    return { node, box, face, note, src: null };
  }
  function tile(c) {
    if (!tiles.has(c.key)) {
      tiles.set(c.key, makeTile(c));
      animate(tiles.get(c.key).node, [{ opacity: 0, transform: "scale(.9)" }, { opacity: 1, transform: "none" }], 350);
    }
    const t = tiles.get(c.key);
    if (t.src !== c.avatar) { t.src = c.avatar; t.face.replaceChildren(avatar(c)); }
    t.box.checked = c.selected;
    t.box.disabled = isBusy() || c.status === "done";
    t.note.textContent = c.subsText || handle(c);
    t.node.draggable = !t.box.disabled && !c.selected;
    t.node.className = `bu-tile${c.selected ? " bu-on" : ""}${c.status === "done" ? " bu-done" : ""}`;
    return t.node;
  }

  // Removal pile
  const pileItems = new Map();
  function pileItem(c) {
    if (!pileItems.has(c.key)) {
      const note = el("small");
      const back = iconButton("back", `Put back ${c.name}`, () => { pick(c, false); render(); });
      pileItems.set(c.key, { note, back, node: el("li", {}, avatar(c), el("span", { className: "bu-text" }, el("strong", { textContent: c.name }), note), back) });
    }
    const p = pileItems.get(c.key);
    p.note.textContent = c.note || c.subsText || handle(c);
    p.back.hidden = isBusy();
    p.node.className = c.status ? `bu-${c.status}` : "";
    return p.node;
  }
  // Sends a copy of the channel picture from where it was picked to its place in the pile.
  function fly(c, source) {
    const from = source.getBoundingClientRect();
    render();
    const target = pileItems.get(c.key)?.node.querySelector(".bu-avatar");
    const to = target?.getBoundingClientRect();
    if (calm.matches || !to?.width) return;
    const ghost = avatar(c);
    ghost.classList.add("bu-ghost");
    Object.assign(ghost.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px` });
    panel.append(ghost);
    const dx = from.left - to.left, dy = from.top - to.top, scale = from.width / to.width;
    animate(ghost, [
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
      { transform: `translate(${dx * 0.4}px, ${dy * 0.4 - 50}px) scale(${(scale + 1) / 2})`, offset: 0.5 },
      { transform: "none" },
    ], 420);
    setTimeout(() => ghost.remove(), 420);
  }
  function animateOut(c) {
    const node = tiles.get(c.key)?.node;
    if (!node?.isConnected || calm.matches) return;
    c.leaving = true;
    const exit = node.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.7)" }], { duration: 320, easing: "ease-in", fill: "forwards" });
    setTimeout(() => {
      c.leaving = false;
      render();
      exit.cancel(); // or the tile stays invisible under Removed
    }, 320);
  }

  // Header, filters and main column
  const status = el("p", { className: "bu-status" });
  status.setAttribute("role", "status");
  const search = el("input", { type: "search", className: "bu-search", placeholder: "Search channels", oninput: () => render() });
  search.setAttribute("aria-label", "Search channels");
  const refreshBtn = iconButton("refresh", "Reload channel list", loadAll);
  const saveBtn = iconButton("save", "Save full list as CSV", () => saveCsv([...channels.values()], "subsweep-subscriptions"));
  const closeBtn = iconButton("close", "Back to YouTube", () => setOpen(false));

  const filterButton = (text, onclick) => {
    const count = el("b");
    return { node: button([text, count], () => { onclick(); main.scrollTop = 0; render(); }), count };
  };
  const views = {
    all: filterButton("Subscribed", () => (view = "all")),
    removed: filterButton("Removed", () => (view = "removed")),
  };
  const sizes = Object.fromEntries(Object.entries(SIZES).map(([id, [text]]) => [id, filterButton(text, () => (size = id))]));
  const sort = el("select", { className: "bu-sort", onchange: () => render() });
  sort.setAttribute("aria-label", "Sort channels");
  for (const [value, [text]] of Object.entries(SORTS)) sort.append(el("option", { value, textContent: text }));
  const group = (title, ...nodes) => {
    const g = el("div", { className: "bu-group" }, el("h3", { textContent: title }), ...nodes);
    g.setAttribute("role", "group");
    g.setAttribute("aria-label", title);
    return g;
  };
  const filters = el("aside", { className: "bu-filters" },
    group("Show", ...Object.values(views).map((v) => v.node)),
    group("Channel size", ...Object.values(sizes).map((v) => v.node)),
    group("Sort by", sort));

  const allBox = el("input", { type: "checkbox", className: "bu-check" });
  allBox.onchange = () => { shown().reverse().forEach((c) => pick(c, allBox.checked)); render(); };
  const allText = el("span");
  const reviewBtn = button([icon("cards"), "Review one by one"], startReview);
  const bulk = el("div", { className: "bu-bulk" }, el("label", {}, allBox, allText), reviewBtn);
  const grid = el("ul", { className: "bu-grid" });
  const empty = el("p", { className: "bu-empty" });
  const reviewPane = el("div", { className: "bu-review" });
  const startBtn = button("Load my channels", loadAll, "bu-primary");
  const startNote = el("p", { className: "bu-start-note" });
  startNote.setAttribute("role", "status");
  const pitch = el("div", { className: "bu-pitch" },
    el("p", { className: "bu-brand", textContent: "SubSweep" }),
    el("h3", { textContent: "Clear out the YouTube channels you stopped watching" }),
    el("p", { textContent: "SubSweep puts all your subscriptions on one screen, you pick the ones you’re done with, and it unsubscribes from them for you." }),
    startBtn, startNote);
  const hero = el("div", { className: "bu-hero" }, pitch);
  const text = (tag, textContent) => el(tag, { textContent });
  const outLink = (textContent, href) => el("a", { textContent, href, target: "_blank", rel: "noopener" });
  const jump = (label, section) => button(label, () => section.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" }), "bu-jump");
  const pauseBtn = button("Pause motion", () => {
    motionPaused = !motionPaused;
    field.pause(motionPaused);
    pauseBtn.textContent = motionPaused ? "Resume motion" : "Pause motion";
  }, "bu-pause");

  // The same explanations as the website, below the first screen
  const amount = el("input", { type: "range", min: 5, max: 400, step: 5, value: 120, oninput: () => compare() });
  amount.setAttribute("aria-label", "Channels you want to drop");
  const amountOut = el("output"), handOut = el("b"), oursOut = el("b");
  const handDots = el("canvas"), oursDots = el("canvas");
  handDots.setAttribute("aria-hidden", "true");
  oursDots.setAttribute("aria-hidden", "true");
  function compare() {
    const n = Number(amount.value);
    amountOut.textContent = n;
    handOut.textContent = (n * 3).toLocaleString("en");
    oursOut.textContent = (n + 3).toLocaleString("en");
    if (!handDots.clientWidth) return;
    const cell = innerWidth < 700 ? 9 : 15;
    SubSweepField.dots(handDots, n * 3, getComputedStyle(handOut).color, cell);
    SubSweepField.dots(oursDots, n + 3, getComputedStyle(oursOut).color, cell);
  }
  const saves = el("section", { className: "bu-saves" },
    text("h3", "Where it saves you"),
    text("p", "YouTube asks for three clicks per channel: Subscribed, Unsubscribe, then confirm. With SubSweep it’s one click to pick a channel, and the confirming happens once."),
    el("div", { className: "bu-slider" }, text("span", "Channels you want to drop"), amountOut, amount),
    el("div", { className: "bu-versus" },
      el("div", {}, handOut, text("span", "clicks by hand"), handDots),
      el("div", {}, oursOut, text("span", "clicks with SubSweep"), oursDots)));
  const halfway = el("section", { className: "bu-halfway" },
    text("h3", "Why it may stop halfway"),
    text("p", "On a long run, YouTube can suddenly stop responding to the unsubscribe button. It’s most likely a limit on how many channels you can leave in a short time. YouTube doesn’t publish a number, so we can’t tell you when it will happen."),
    el("div", { className: "bu-two" },
      el("div", {}, text("h4", "What SubSweep does"), text("p", "After three failures in a row it pauses and tells you. Channels already removed stay removed, and the rest wait in your pile.")),
      el("div", {}, text("h4", "What you do"), text("p", "Leave the tab open, wait a few minutes, then click Try again. If it pauses again, wait longer. Smaller batches may help."))));
  const know = el("section", { className: "bu-know" },
    text("h3", "Know this before you start"),
    el("ul", {}, ...[
      ["Nothing leaves without your yes.", " Picking only fills the pile. A list of your picks is saved to your computer before anything is removed."],
      ["YouTube must be set to English,", " because SubSweep looks for the words on the buttons."],
      ["It clicks YouTube’s own buttons for you.", " YouTube’s terms restrict automated access without permission, so using it is your call."],
      ["Subscribing again is manual.", " The saved list has the links, but notification settings are not kept."],
    ].map(([strong, rest]) => el("li", {}, text("strong", strong), rest))),
    button("Load my channels", () => { start.scrollTop = 0; loadAll(); }, "bu-primary"));
  const links = el("nav", { className: "bu-links" },
    el("p", { textContent: "Try one channel first. Not affiliated with YouTube or Google." }),
    el("div", {}, jump("What it saves", saves), jump("Why it may stop", halfway), outLink("How it works", SITE + "#see"),
      outLink("Source code", REPO), outLink("Privacy", SITE + "privacy.html"), outLink("Report a problem", REPO + "/issues"),
      button("Back to YouTube", () => setOpen(false), "bu-jump"), pauseBtn));
  links.setAttribute("aria-label", "SubSweep links");
  const start = el("div", { className: "bu-start" }, el("div", { className: "bu-first" }, hero, links), saves, halfway, know);
  new ResizeObserver(() => compare()).observe(saves);
  let heroVisible = true;
  new IntersectionObserver(([entry]) => { heroVisible = entry.isIntersecting; syncField(); }).observe(hero);

  // The start screen's drifting tiles use the channels YouTube has already put on this page.
  let motionPaused = false;
  let isOpen = false;
  const TOPICS = ["Cooking", "Gaming", "News", "Music", "Travel", "Science", "Fitness", "Comedy", "Repairs", "History", "Tech", "Movies"];
  function pageChannels() {
    const found = [...document.querySelectorAll(SEL.row)].slice(0, 44)
      .map((row) => ({ name: rowName(row), img: row.querySelector(SEL.avatar)?.src || "" })).filter((c) => c.name);
    return found.length >= 6 ? found : TOPICS.map((name) => ({ name, img: "" }));
  }
  const field = SubSweepField.create(hero, { items: pageChannels(), avoid: pitch });
  let fieldOn = false;
  function syncField() {
    const on = isOpen && !panel.hidden && !channels.size && heroVisible;
    if (on === fieldOn) return;
    fieldOn = on;
    if (!on) return field.stop();
    field.setItems(pageChannels());
    field.start();
    setTimeout(() => fieldOn && field.setItems(pageChannels()), 2000); // YouTube loads pictures late
  }
  const main = el("main", { className: "bu-main" }, bulk, empty, grid, reviewPane);

  const pileCount = el("b");
  const pileList = el("ul", { className: "bu-pile-list" });
  const clearBtn = button("Put all back", () => { selected().forEach((c) => pick(c, false)); render(); }, "bu-quiet");
  const pileHint = el("p", { className: "bu-pile-hint", textContent: "Click a channel or drag it here to mark it for removal." });
  const footer = el("div", { className: "bu-footer" });
  const pile = el("section", { className: "bu-pile" },
    el("div", { className: "bu-pile-head" }, pileCount, el("span", { textContent: "to remove" }), clearBtn), pileHint, pileList, footer);
  pile.setAttribute("aria-label", "Removal pile");
  pile.addEventListener("dragover", (e) => {
    if (!dragged) return;
    e.preventDefault();
    pile.classList.add("bu-over");
  });
  pile.addEventListener("dragleave", (e) => { if (!pile.contains(e.relatedTarget)) pile.classList.remove("bu-over"); });
  pile.addEventListener("drop", (e) => {
    if (!dragged) return;
    e.preventDefault();
    pile.classList.remove("bu-over");
    pick(dragged, true);
    render();
    animate(pileItems.get(dragged.key).node, [{ transform: "scale(1.06)" }, { transform: "none" }], 300);
  });

  // Review: one card at a time. Left marks for removal, right keeps.
  function startReview() {
    const queue = shown().filter((c) => !c.selected);
    if (!queue.length) return;
    review = { queue, index: 0, history: [], flying: false };
    render();
    drawReview();
  }
  function endReview() {
    review = null;
    render();
    reviewBtn.focus({ preventScroll: true });
  }
  function decide(remove) {
    if (!review || review.flying || review.index >= review.queue.length) return;
    const c = review.queue[review.index];
    const card = reviewPane.querySelector(".bu-card:not(.bu-next)");
    pick(c, remove);
    review.history.push(c);
    review.flying = true;
    const current = review;
    card.style.transform = `translateX(${remove ? -130 : 130}%) rotate(${remove ? -14 : 14}deg)`;
    card.style.opacity = "0";
    if (remove) fly(c, card.querySelector(".bu-avatar"));
    else render();
    setTimeout(() => {
      if (review !== current) return;
      review.index++;
      review.flying = false;
      drawReview();
    }, calm.matches ? 0 : 230);
  }
  function undoReview() {
    if (!review || review.flying || !review.history.length) return;
    pick(review.history.pop(), false);
    review.index--;
    render();
    drawReview();
  }
  function makeCard(c, isNext) {
    const card = el("article", { className: `bu-card${isNext ? " bu-next" : ""}` },
      avatar(c), el("h3", { textContent: c.name }),
      el("p", { className: "bu-meta", textContent: [handle(c), c.subsText].filter(Boolean).join(" · ") }),
      el("p", { className: "bu-desc", textContent: c.about }));
    if (isNext) { card.setAttribute("aria-hidden", "true"); return card; }
    card.tabIndex = 0;
    card.append(
      el("a", { className: "bu-visit", href: channelUrl(c), target: "_blank", rel: "noopener", textContent: "Open channel", draggable: false }),
      el("span", { className: "bu-stamp bu-stamp-remove", textContent: "Remove" }),
      el("span", { className: "bu-stamp bu-stamp-keep", textContent: "Keep" }));
    let startX = null, dx = 0;
    const pull = () => {
      card.style.transform = dx ? `translateX(${dx}px) rotate(${dx / 22}deg)` : "";
      card.style.setProperty("--remove", Math.min(1, Math.max(0, -dx / 90)));
      card.style.setProperty("--keep-on", Math.min(1, Math.max(0, dx / 90)));
    };
    card.addEventListener("pointerdown", (e) => {
      if (e.button || e.target.closest("a") || review.flying) return;
      startX = e.clientX;
      card.setPointerCapture(e.pointerId);
      card.classList.add("bu-dragging");
    });
    card.addEventListener("pointermove", (e) => {
      if (startX === null) return;
      dx = e.clientX - startX;
      pull();
    });
    const drop = (e) => {
      if (startX === null) return;
      startX = null;
      card.classList.remove("bu-dragging");
      if (e.type === "pointerup" && Math.abs(dx) > 90) return decide(dx < 0);
      dx = 0;
      pull();
    };
    card.addEventListener("pointerup", drop);
    card.addEventListener("pointercancel", drop);
    return card;
  }
  function drawReview() {
    const { queue, index, history } = review;
    const c = queue[index];
    const undo = button([icon("undo"), "Undo"], undoReview, "bu-quiet");
    undo.disabled = !history.length;
    if (!c) {
      const marked = history.filter((x) => x.selected).length;
      const see = button("Back to channels", endReview, "bu-primary");
      reviewPane.replaceChildren(el("div", { className: "bu-finish" },
        el("h3", { textContent: "That’s all of them" }),
        el("p", { textContent: `You kept ${history.length - marked} and put ${marked} in the removal pile.` }), see, undo));
      see.focus({ preventScroll: true });
      return;
    }
    const bar = el("i");
    bar.style.width = `${(index / queue.length) * 100}%`;
    const next = queue[index + 1];
    const card = makeCard(c, false);
    reviewPane.replaceChildren(
      el("div", { className: "bu-review-top" }, el("span", { textContent: `${index + 1} of ${queue.length}` }),
        button("Back to channels", endReview, "bu-quiet")),
      el("div", { className: "bu-bar" }, bar),
      el("div", { className: "bu-stack" }, ...(next ? [makeCard(next, true)] : []), card),
      el("div", { className: "bu-choices" },
        button([icon("left"), "Remove"], () => decide(true), "bu-choice-remove"), undo,
        button(["Keep", icon("right")], () => decide(false), "bu-choice-keep")),
      el("p", { className: "bu-hint", textContent: "Drag the card, or press ← to remove and → to keep" }));
    card.focus({ preventScroll: true });
  }

  // Pile footer: the one place where the irreversible action happens
  let footerKey = "";
  function renderFooter() {
    const n = selected().length;
    const names = `${n} channel${n === 1 ? "" : "s"}`;
    footer.hidden = phase === "idle" && !n;
    const key = [phase, channels.size, stopRequested, progress.index, progress.ok, progress.failed, n].join("|");
    if (key === footerKey) return;
    const phaseChanged = footerKey.split("|")[0] !== phase;
    footerKey = key;

    if (phase === "loading" || phase === "running") {
      const stop = button(stopRequested ? "Stopping…" : "Stop", () => { stopRequested = true; render(); });
      stop.disabled = stopRequested;
      if (phase === "loading") {
        footer.replaceChildren(el("strong", { textContent: `${channels.size} found so far` }), stop);
      } else {
        // Keep the bar element so its width animates between channels.
        let bar = footer.querySelector(".bu-bar");
        if (!bar) bar = el("div", { className: "bu-bar" }, el("i"));
        footer.replaceChildren(
          el("strong", { textContent: `Removing ${progress.current?.name || ""}` }), bar,
          el("small", { textContent: `${progress.index} of ${progress.total} · ${progress.ok} removed${progress.failed ? ` · ${progress.failed} failed` : ""}` }), stop);
        bar.firstChild.style.width = `${((progress.ok + progress.failed) / progress.total) * 100}%`;
      }
    } else if (phase === "confirm") {
      const cancel = button("Cancel", () => { phase = "idle"; render(); });
      footer.replaceChildren(
        el("strong", { textContent: `Unsubscribe from ${names}?` }),
        el("small", { textContent: "A CSV copy is saved first, so you can find them again." }),
        el("small", { textContent: "YouTube may stop responding partway through. If it does, SubSweep pauses and keeps the rest here." }),
        el("div", { className: "bu-pair" }, cancel, button("Yes, unsubscribe", run, "bu-danger")));
      cancel.focus({ preventScroll: true });
    } else if (phase === "done" && progress.paused) {
      const removedText = `${progress.ok} channel${progress.ok === 1 ? "" : "s"} removed. The other ${n} ${n === 1 ? "is" : "are"} still in your pile.`;
      const why = progress.ok
        ? "YouTube is probably limiting how many you can remove in a short time. Wait a few minutes, then try again."
        : "YouTube may be limiting you, so wait a few minutes and try again. If it never works, YouTube may have changed its page.";
      footer.replaceChildren(
        el("strong", { textContent: "Paused: YouTube stopped responding" }),
        el("small", { textContent: removedText }), el("small", { textContent: why }),
        el("div", { className: "bu-pair" }, button("Close", () => { phase = "idle"; render(); }),
          button("Try again", () => { phase = "confirm"; render(); }, "bu-danger")));
    } else if (phase === "done") {
      const done = button("Done", () => { phase = "idle"; render(); }, "bu-danger");
      footer.replaceChildren(
        ...(progress.failed ? [] : [el("span", { className: "bu-tick" }, icon("check"))]),
        el("strong", { textContent: `${progress.ok} channel${progress.ok === 1 ? "" : "s"} removed` }), el("small", { textContent: message }), done);
    } else {
      footer.replaceChildren(button(`Unsubscribe from ${names}`, () => {
        if (review) review = null;
        phase = "confirm";
        render();
      }, "bu-danger"));
    }
    if (phaseChanged) animate(footer, [{ transform: "translateY(14px)", opacity: 0 }, { transform: "none", opacity: 1 }], 260);
  }

  function setCount(node, value) {
    if (node.textContent === String(value)) return;
    node.textContent = value;
    animate(node, [{ transform: "scale(1.3)" }, { transform: "scale(1)" }], 250);
  }

  function render() {
    const busy = isBusy();
    const hasAny = channels.size > 0;
    status.textContent = phase === "running" ? "Keep this tab visible while it works" : phase === "done" ? (progress.paused ? "Paused" : "Finished") : message;
    drawer.classList.toggle("bu-ready", hasAny);
    drawer.classList.toggle("bu-reviewing", Boolean(review));
    search.hidden = refreshBtn.hidden = saveBtn.hidden = filters.hidden = main.hidden = pile.hidden = !hasAny;
    start.hidden = hasAny;
    startNote.textContent = message || "SubSweep reads your channel list on this page and keeps it on your computer. Nothing is unsubscribed until you confirm.";
    syncField();
    startBtn.disabled = busy;
    startBtn.textContent = phase === "loading" ? "Loading…" : "Load my channels";
    refreshBtn.disabled = saveBtn.disabled = busy;
    refreshBtn.classList.toggle("bu-spin", phase === "loading");

    const base = [...channels.values()].filter(inBase);
    setCount(views.all.count, active().length);
    setCount(views.removed.count, removed().length);
    for (const [id, v] of Object.entries(views)) v.node.setAttribute("aria-pressed", id === view);
    for (const [id, s] of Object.entries(sizes)) {
      setCount(s.count, base.filter((c) => inSize(c, id)).length);
      s.node.setAttribute("aria-pressed", id === size);
    }
    search.disabled = sort.disabled = Boolean(review);
    for (const f of [...Object.values(views), ...Object.values(sizes)]) f.node.disabled = Boolean(review);

    const items = shown();
    const picked = items.filter((c) => c.selected).length;
    reviewPane.hidden = !review;
    grid.hidden = Boolean(review);
    if (!review) arrange(grid, items.map(tile));
    bulk.hidden = Boolean(review) || view === "removed";
    allBox.checked = items.length > 0 && picked === items.length;
    allBox.indeterminate = picked > 0 && picked < items.length;
    allBox.disabled = busy || !items.length;
    allText.textContent = items.length === active().length ? `Select all ${items.length}` : `Select these ${items.length}`;
    reviewBtn.disabled = busy || picked === items.length;
    empty.hidden = Boolean(review) || items.length > 0;
    empty.textContent = search.value.trim() || size !== "any" ? "No channels match. Try a different search or size."
      : view === "removed" ? "Channels you unsubscribe from will show up here."
      : "No channels left.";

    const picks = selected();
    setCount(pileCount, picks.length);
    pile.classList.toggle("bu-hot", picks.length > 0 || phase === "running");
    clearBtn.hidden = busy || !picks.length;
    pileHint.hidden = picks.length > 0 || phase !== "idle";
    pileList.hidden = !pileHint.hidden;
    arrange(pileList, picks.map(pileItem));
    renderFooter();
  }

  const launcher = button([icon("cards"), "Open SubSweep"], () => setOpen(true), "bu-launcher");
  const drawer = el("section", { className: "bu-app" },
    el("header", {}, el("div", { className: "bu-title" }, el("h2", { textContent: "SubSweep" }), status), search, saveBtn, refreshBtn, closeBtn),
    start, filters, main, pile);
  drawer.setAttribute("aria-label", "SubSweep");
  const panel = el("div", { id: "bu-panel", hidden: true }, drawer, launcher);

  function setOpen(open, focus = true) {
    isOpen = open;
    drawer.classList.toggle("bu-closed", !open);
    drawer.inert = !open;
    launcher.hidden = open;
    document.documentElement.classList.toggle("bu-open", open && !panel.hidden);
    syncField();
    if (focus) (!open ? launcher : channels.size ? closeBtn : startBtn).focus({ preventScroll: true });
  }

  // Keep typing here from triggering YouTube's own keyboard shortcuts.
  for (const type of ["keydown", "keyup", "keypress"]) panel.addEventListener(type, (e) => e.stopPropagation());
  panel.addEventListener("keydown", (e) => {
    if (review && e.key === "ArrowLeft") { e.preventDefault(); decide(true); }
    else if (review && e.key === "ArrowRight") { e.preventDefault(); decide(false); }
    else if (e.key === "Escape" && review) endReview();
    else if (e.key === "Escape" && phase === "confirm") { phase = "idle"; render(); }
  });

  // YouTube changes pages without reloading, so follow its navigation event.
  function syncPage() {
    const onPage = location.pathname === "/feed/channels";
    if (!onPage) stopRequested = true;
    panel.hidden = !onPage;
    setOpen(isOpen, false);
  }
  document.addEventListener("yt-navigate-finish", syncPage);
  document.body.append(panel);
  isOpen = location.hash === "#cleanup"; // set by the toolbar button
  syncPage();
  render();
})();
