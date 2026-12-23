// Invented channel names and drawn avatars for the website and the test page.
(() => {
  const A = ["Copper", "Slow", "Night", "Tiny", "Paper", "Harbor", "Lemon", "Static", "Orbit"];
  const B = ["Kitchen", "Garage", "Trails", "Synths", "History"];
  const C = [["#0b3954", "#ff6663", "#ffe8b8"], ["#1f7a5c", "#f7c548", "#f4f1de"], ["#5b2a86", "#ff9f6b", "#fbe3ff"], ["#c8412b", "#ffd9a0", "#2b1a12"], ["#1769aa", "#a5e1ff", "#ffffff"], ["#2d3142", "#ef8354", "#bfc0c0"], ["#e07a9a", "#4a1531", "#ffe5ec"]];
  const M = [
    (a, b) => `<circle cx="20" cy="23" r="10" fill="${a}"/><path d="M0 28h40v12H0z" fill="${b}"/>`,
    (a, b) => `<path d="M0 34 14 14l9 12 5-6 12 14v6H0z" fill="${a}"/><circle cx="29" cy="11" r="4" fill="${b}"/>`,
    (a, b) => `<path d="M0 0h20v20H0zM20 20h20v20H20z" fill="${a}"/><circle cx="20" cy="20" r="8" fill="${b}"/>`,
    (a, b) => `<path d="M-2 16q6-7 12 0t12 0 12 0 12 0M-2 27q6-7 12 0t12 0 12 0 12 0" fill="none" stroke="${a}" stroke-width="5"/><circle cx="20" cy="8" r="3" fill="${b}"/>`,
    (a, b) => `<path d="M8 40V22M16 40V10M24 40V17M32 40V26" stroke="${a}" stroke-width="5" stroke-linecap="round"/><circle cx="31" cy="12" r="4" fill="${b}"/>`,
    (a, b) => `<circle cx="20" cy="20" r="13" fill="${a}"/><circle cx="20" cy="20" r="7" fill="${b}"/><circle cx="20" cy="20" r="2.5" fill="${a}"/>`,
  ];
  const name = (i) => `${A[(i - 1) % 9]} ${B[(i - 1) % 5]}`;
  const avatar = (i) => {
    const [bg, a, b] = C[(i * 3) % C.length];
    return "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path fill="${bg}" d="M0 0h40v40H0z"/>${M[(i * 5) % 6](a, b)}</svg>`);
  };
  globalThis.SubSweepArt = { name, avatar };
})();
