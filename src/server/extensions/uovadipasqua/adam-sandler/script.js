const TOTAL_MS = 4500;
const HEAD_COUNT = 45;
const MOBILE_HEAD_COUNT = 22;
const MOBILE_WIDTH = 600;
const HEAD_URL = new URL("head.webp", import.meta.url).href;

function _spawnHead(container, isMobile) {
  const img = document.createElement("img");
  img.src = HEAD_URL;
  img.alt = "";
  img.className = "egg-sandler-head";
  const size = (32 + Math.random() * 40) * (isMobile ? 0.8 : 1);
  const spin = (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 360);
  const duration = 2.4 + Math.random() * 1.2;
  const delay = Math.random() * (TOTAL_MS / 1000 - duration);
  img.style.left = `calc(${Math.random() * 100}% - ${size / 2}px)`;
  img.style.width = `${size}px`;
  img.style.animationDuration = `${duration}s`;
  img.style.animationDelay = `${delay}s`;
  img.style.setProperty("--egg-sandler-rotate", `${spin}deg`);
  container.appendChild(img);
}

export function run() {
  document.querySelector(".egg-sandler-rain")?.remove();
  const container = document.createElement("div");
  container.className = "egg-sandler-rain";
  const isMobile = window.innerWidth < MOBILE_WIDTH;
  const count = isMobile ? MOBILE_HEAD_COUNT : HEAD_COUNT;
  for (let i = 0; i < count; i++) _spawnHead(container, isMobile);
  document.body.appendChild(container);
  window.setTimeout(() => container.remove(), TOTAL_MS);
}
