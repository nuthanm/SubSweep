// Channel tiles that drift at random and flow around the text placed on top of them.
// Also draws the click-comparison dots. Shared by the extension's start screen and the website (npm run sync copies it to docs/).
(() => {
  "use strict";
  const TILE_W = 124, TILE_H = 132;
  const rand = (a, b) => a + Math.random() * (b - a);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  // items: [{ name, img }], avoid: element the tiles stay clear of, onSweep: called when a tile is clicked
  function create(host, { items, avoid, onSweep }) {
    const layer = document.createElement("div");
    layer.className = "ss-field" + (onSweep ? " ss-live" : "");
    layer.setAttribute("aria-hidden", "true");
    host.prepend(layer);
    let tiles = [], width = 0, height = 0, box = null, scale = 1;
    let frame = 0, last = 0, wanted = false, paused = false;

    function fill(tile, item) {
      const face = document.createElement("span");
      face.className = "ss-face";
      face.style.setProperty("--ss-hue", [...item.name].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 360, 7));
      face.textContent = [...item.name][0].toUpperCase();
      if (item.img) {
        const img = document.createElement("img");
        img.alt = "";
        img.onerror = () => img.remove();
        img.src = item.img;
        face.append(img);
      }
      const name = document.createElement("span");
      name.textContent = item.name;
      const pill = document.createElement("span");
      pill.className = "ss-sub";
      pill.textContent = tile.swept ? "Unsubscribed" : "Subscribed";
      tile.pill = pill;
      tile.node.replaceChildren(face, name, pill);
    }

    function addTile(i) {
      const tile = { node: document.createElement("div"), x: rand(0, width), y: rand(0, height), vx: 0, vy: 0,
        heading: rand(0, 7), speed: rand(20, 44), size: rand(0.8, 1.12), tilt: rand(-7, 7), swept: false, item: i };
      tile.node.className = "ss-tile";
      if (onSweep) tile.node.addEventListener("click", () => sweep(tile));
      fill(tile, items[i % items.length]);
      layer.append(tile.node);
      tiles.push(tile);
    }

    function measure() {
      const h = host.getBoundingClientRect(), a = avoid.getBoundingClientRect();
      if (!h.width || !h.height) return;
      width = h.width;
      height = h.height;
      scale = width < 700 ? 0.68 : 1;
      box = { x: a.left - h.left + a.width / 2, y: a.top - h.top + a.height / 2, w: a.width / 2, h: a.height / 2 };
      const free = Math.max(0, width * height - a.width * a.height);
      const count = Math.round(Math.min(44, Math.max(7, free / (27000 * scale * scale))));
      while (tiles.length < count) addTile(tiles.length);
      while (tiles.length > count) tiles.pop().node.remove();
      for (let i = 0; i < 160; i++) step(0.05, true); // settle around the text before the first paint
      draw();
    }

    function sweep(tile) {
      if (tile.swept) return;
      tile.swept = true;
      tile.node.classList.add("ss-swept");
      tile.pill.textContent = "Unsubscribed";
      tile.node.style.zIndex = 1;
      tile.vx = rand(-60, 60);
      tile.vy = -260;
      onSweep();
      if (!frame) { // motion is off, so replace the tile in place
        setTimeout(() => { renew(tile); draw(); }, 700);
      }
    }
    function renew(tile) {
      tile.swept = false;
      tile.node.classList.remove("ss-swept");
      tile.node.style.zIndex = "";
      tile.item += tiles.length;
      fill(tile, items[tile.item % items.length]);
    }

    function step(dt, settling) {
      for (const t of tiles) {
        const hw = (TILE_W / 2) * t.size * scale, hh = (TILE_H / 2) * t.size * scale;
        if (t.swept) {
          t.vy += 1500 * dt;
          t.x += t.vx * dt;
          t.y += t.vy * dt;
          t.tilt += t.vx * dt * 1.5;
          if (t.y > height + hh * 2) { renew(t); t.y = -hh; t.x = rand(0, width); t.vy = 0; t.tilt = rand(-7, 7); }
          continue;
        }
        t.heading += rand(-1.6, 1.6) * Math.sqrt(dt);
        let ax = Math.cos(t.heading) * t.speed, ay = Math.sin(t.heading) * t.speed;
        // Push out of the text area along the shortest way.
        const dx = t.x - box.x, dy = t.y - box.y;
        const inX = box.w + hw + 14 - Math.abs(dx), inY = box.h + hh + 10 - Math.abs(dy);
        if (inX > 0 && inY > 0) {
          if (inX / width < inY / height) ax = Math.sign(dx || 1) * (40 + inX * 3);
          else ay = Math.sign(dy || 1) * (40 + inY * 3);
        }
        for (const o of tiles) {
          if (o === t || o.swept) continue;
          const ox = t.x - o.x, oy = t.y - o.y, d = Math.hypot(ox, oy) || 1, near = 165 * scale;
          if (d < near) { const push = (near - d) * 0.8; ax += (ox / d) * push; ay += (oy / d) * push; }
        }
        const ease = Math.min(1, dt * (settling ? 8 : 2));
        t.vx += (ax - t.vx) * ease;
        t.vy += (ay - t.vy) * ease;
        t.x += t.vx * dt;
        t.y += t.vy * dt;
        if (t.x < -hw) t.x = width + hw; else if (t.x > width + hw) t.x = -hw;
        if (t.y < -hh) t.y = height + hh; else if (t.y > height + hh) t.y = -hh;
      }
    }
    function draw() {
      for (const t of tiles) t.node.style.transform = `translate(${t.x.toFixed(1)}px,${t.y.toFixed(1)}px) rotate(${t.tilt.toFixed(1)}deg) scale(${(t.size * scale).toFixed(3)})`;
    }
    function tick(now) {
      step(Math.min(0.05, (now - last) / 1000), false);
      last = now;
      draw();
      frame = requestAnimationFrame(tick);
    }
    function update() {
      const run = wanted && !paused && !reduced.matches;
      if (run && !frame) { last = performance.now(); frame = requestAnimationFrame(tick); }
      if (!run && frame) { cancelAnimationFrame(frame); frame = 0; }
    }
    const watcher = new ResizeObserver(measure);
    watcher.observe(host);
    watcher.observe(avoid);
    reduced.addEventListener("change", update);

    return {
      start() { wanted = true; update(); },
      stop() { wanted = false; update(); },
      pause(value) { paused = value; update(); },
      setItems(next) { items = next; tiles.forEach((t) => fill(t, items[t.item % items.length])); },
    };
  }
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

  globalThis.SubSweepField = { create, reduced, dots };
})();
