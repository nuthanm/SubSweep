(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);

  // Moving channels behind the pitch. Clicking one shows what the extension does.
  let swept = 0;
  const items = Array.from({ length: 45 }, (_, i) => ({ name: SubSweepArt.name(i + 1), img: SubSweepArt.avatar(i + 1) }));
  const field = SubSweepField.create($("hero"), {
    items, avoid: $("pitch"),
    onSweep() {
      swept++;
      $("swept").textContent = `${swept} swept in ${swept} click${swept === 1 ? "" : "s"}. On YouTube that takes ${swept * 3}.`;
    },
  });
  new IntersectionObserver(([entry]) => (entry.isIntersecting ? field.start() : field.stop())).observe($("hero"));
  let paused = false;
  $("motion").hidden = SubSweepField.reduced.matches;
  $("motion").onclick = () => {
    paused = !paused;
    field.pause(paused);
    $("motion").textContent = paused ? "Resume motion" : "Pause motion";
  };

  // One dot per click. Both charts share one dot size, so their areas compare fairly.
  function dots(canvas, count, color, cell) {
    const width = canvas.clientWidth, ratio = devicePixelRatio || 1;
    const columns = Math.max(1, Math.floor(width / cell));
    const height = Math.ceil(count / columns) * cell;
    canvas.style.height = `${height}px`;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    ctx.scale(ratio, ratio);
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const x = (i % columns) * cell + cell / 2, y = Math.floor(i / columns) * cell + cell / 2;
      ctx.moveTo(x + cell * 0.36, y);
      ctx.arc(x, y, cell * 0.36, 0, 7);
    }
    ctx.fill();
  }
  function compare() {
    const n = Number($("count").value), hand = n * 3, ours = n + 3;
    $("count-out").textContent = n;
    $("hand").textContent = hand.toLocaleString("en");
    $("ours").textContent = ours.toLocaleString("en");
    const cell = innerWidth < 700 ? 9 : 15;
    dots($("hand-dots"), hand, "#b8122f", cell);
    dots($("our-dots"), ours, "#17140a", cell);
  }
  $("count").oninput = compare;
  addEventListener("resize", compare);
  compare();
})();
