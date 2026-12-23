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

  const { dots } = SubSweepField;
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
