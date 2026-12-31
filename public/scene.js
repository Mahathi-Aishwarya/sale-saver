// A small shop in real 3D, made with plain CSS. Its four blocks are the four steps of a sale.
const HEIGHTS = [100, 150, 200, 250];
const GROUND = 410;
const unit = (n) => `${(n * 100) / 740}cqw`; // the scene is drawn 740 units wide and scales with its box
const calm = matchMedia("(prefers-reduced-motion: reduce)");

function part(parent, className, { x = 0, y = 0, w, h, d = 0, z = 0 } = {}) {
  const node = document.createElement("div");
  node.className = className;
  if (w) Object.assign(node.style, { left: unit(x), top: unit(y), width: unit(w), height: unit(h) });
  node.style.setProperty("--d", unit(d));
  node.style.setProperty("--z", unit(z));
  parent.append(node);
  return node;
}
function box(parent, className, place) {
  const node = part(parent, `box ${className}`, place);
  node.innerHTML = '<i class="left"></i><i class="right"></i><i class="top"></i><i class="front"></i>';
  return node;
}
function drawing(parent, z, shapes) {
  const node = part(parent, "drawing", { z });
  node.innerHTML = `<svg viewBox="0 0 740 450">${shapes}</svg>`;
  return node;
}

const BLOB = '<path fill="#eaf2fc" d="M20 410 C-14 330 24 262 88 226 C120 206 116 150 140 96 C178 14 300 -6 384 34 C446 64 500 26 574 40 C660 56 690 128 682 196 C676 246 742 262 736 336 C734 370 726 394 716 410Z"/>';
const OWNER = `<path fill="#1f3b73" d="M92 250 C84 196 98 178 116 178 C136 178 148 198 142 250Z"/>
  <path fill="#7f97f0" d="M78 340 C78 270 88 250 116 250 C144 250 154 270 154 340Z"/>
  <path fill="#eeb08f" d="M109 228h14v20c0 9-14 9-14 0z"/><ellipse fill="#f6c0a0" cx="116" cy="214" rx="15" ry="18"/>
  <path fill="#1f3b73" d="M100 212 C98 190 112 186 120 188 C132 190 134 202 132 212 C126 208 122 202 119 198 C114 206 108 210 100 212Z"/>
  <path fill="none" stroke="#6a83e2" stroke-width="13" stroke-linecap="round" stroke-linejoin="round" d="M88 274 L82 304 L112 311"/><circle fill="#f6c0a0" cx="117" cy="310" r="7"/>`;
const LAPTOP = '<path fill="#f47b45" d="M112 316 L124 276 H174 L164 316Z"/><circle fill="#fff" cx="144" cy="296" r="4"/>';
const AWNING = `<path fill="#f47b45" d="M30 116h30l-3 38a14 14 0 0 1-31 0zM88 116h28v38a14 14 0 0 1-29 0zM144 116h29l3 38a14 14 0 0 1-30 0z"/>
  <path fill="#cddafb" d="M60 116h28l-1 38a15 15 0 0 1-30 0zM116 116h28l2 38a15 15 0 0 1-30 0zM173 116h29l5 38a15 15 0 0 1-31 0z"/>`;
const COURIER = `<path fill="#1f3b73" d="M640 306 L638 402h16l8-78 9 78h16l-3-96z"/>
  <path fill="#17294f" d="M636 400h19v10h-28c0-6 4-9 9-10zM670 400h18v10h-28c0-6 5-9 10-10z"/>
  <path fill="#f7993c" d="M637 312 C634 262 638 236 662 234 C687 236 690 262 687 312Z"/>
  <path fill="#eeb08f" d="M655 214h14v20c0 8-14 8-14 0z"/><ellipse fill="#f6c0a0" cx="661" cy="201" rx="15" ry="18"/>
  <path fill="#5b3428" d="M648 192h29c2 8 1 16-3 22-1-8-2-12-5-15z"/><path fill="#7f97f0" d="M645 194c0-26 33-26 33 0h-44c0-3 5-5 11-5z"/>
  <path fill="none" stroke="#e5842a" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" d="M673 254 L672 298 L642 304"/><circle fill="#f6c0a0" cx="636" cy="305" r="7"/>`;
const ARROW = '<path d="M206 352 C340 356 452 324 556 232 L536 212 L618 176 L600 264 L580 250 C470 354 344 392 206 384Z"/>';

function coin(parent, x, y, size, delay) {
  const node = part(parent, "coin", { x: x - size, y: y - size, w: size * 2, h: size * 2, z: 24 });
  node.style.setProperty("--delay", `${delay}s`);
  const disc = document.createElement("div");
  disc.className = "disc";
  for (let n = 0; n < 7; n++) {
    const layer = document.createElement("i");
    layer.style.transform = `translateZ(${unit((n - 3) * size * 0.05)})${n === 0 ? " rotateY(180deg)" : ""}`;
    if (n === 0 || n === 6) Object.assign(layer, { className: "face", textContent: "₹" }).style.fontSize = unit(size);
    disc.append(layer);
  }
  node.append(disc);
}

export function createScene(root, steps) {
  const camera = part(root, "camera");
  const stage = part(camera, "stage");
  drawing(stage, -90, BLOB).classList.add("sky");
  part(stage, "floor");

  const shop = part(stage, "group shop");
  box(shop, "wood", { x: 34, y: 116, w: 8, h: 294, d: 8, z: -34 });
  box(shop, "wood", { x: 190, y: 116, w: 8, h: 294, d: 8, z: -34 });
  drawing(shop, -14, OWNER);
  box(shop, "counter", { x: 30, y: 324, w: 172, h: 86, d: 50, z: 14 });
  box(shop, "wood", { x: 22, y: 315, w: 188, h: 10, d: 62, z: 14 });
  drawing(shop, 12, LAPTOP);
  box(shop, "wood", { x: 34, y: 116, w: 8, h: 199, d: 8, z: 38 });
  box(shop, "wood", { x: 190, y: 116, w: 8, h: 199, d: 8, z: 38 });
  box(shop, "roof", { x: 28, y: 106, w: 176, h: 11, d: 92, z: 2 });
  drawing(shop, 49, AWNING);

  const views = Object.fromEntries(
    steps.map(({ id, label }, index) => {
      const x = 222 + index * 94;
      const h = HEIGHTS[index];
      const block = box(stage, "block", { x, y: GROUND - h, w: 74, h, d: 60 });
      block.style.setProperty("--delay", `${0.15 + index * 0.09}s`);
      const badge = part(stage, "badge", { x: x + 34, y: GROUND - h - 18, w: 38, h: 38, z: 72 });
      badge.style.setProperty("--fall", unit(h * 0.7 - 14));
      part(stage, "name", { x: x - 5, y: GROUND - 25, w: 84, h: 24, z: 92 }).textContent = label;
      return [id, { block, badge }];
    }),
  );

  // Six thin sheets give the arrow its thickness, so it can really turn over.
  const arrow = part(stage, "arrow");
  for (let n = 0; n < 6; n++) drawing(arrow, (n - 2.5) * 3, ARROW).classList.toggle("edge", n > 0 && n < 5);

  const courier = part(stage, "group courier");
  box(courier, "parcel", { x: 588, y: 262, w: 58, h: 44, d: 40, z: 6 });
  drawing(courier, 28, COURIER);
  coin(stage, 318, 74, 30, 0);
  coin(stage, 420, 52, 19, 0.5);
  coin(stage, 250, 40, 16, 1);

  // The scene leans gently towards the pointer.
  const area = root.closest("section");
  let frame = 0;
  area.addEventListener("pointermove", (e) => {
    if (calm.matches || e.pointerType === "touch") return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const r = area.getBoundingClientRect();
      stage.style.setProperty("--lean-y", `${((e.clientX - r.left) / r.width - 0.5) * 16}deg`);
      stage.style.setProperty("--lean-x", `${(0.5 - (e.clientY - r.top) / r.height) * 8}deg`);
    });
  });
  area.addEventListener("pointerleave", () => {
    stage.style.setProperty("--lean-y", "0deg");
    stage.style.setProperty("--lean-x", "0deg");
  });

  return {
    set(id, state, mark) {
      const { block, badge } = views[id];
      block.dataset.state = badge.dataset.state = state;
      badge.textContent = mark;
    },
    break: (broken) => stage.classList.toggle("broken", broken),
  };
}
