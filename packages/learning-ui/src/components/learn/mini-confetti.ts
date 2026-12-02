/** A small celebration using the current theme. */
export function fireMiniConfetti(anchor: HTMLElement) {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const rect = anchor.getBoundingClientRect();
  const originX = rect.left + rect.width / 2;
  const originY = rect.top + rect.height * 0.35;

  const colors = ["var(--primary)", "var(--muted-foreground)", "var(--accent-foreground)"];
  const container = document.createElement("div");
  container.setAttribute("aria-hidden", "true");
  container.setAttribute("popover", "manual");
  container.style.cssText =
    "pointer-events:none;position:fixed;inset:0;margin:0;padding:0;border:0;background:transparent;width:100vw;height:100vh;overflow:hidden;";
  document.body.appendChild(container);
  try {
    if (typeof container.showPopover === "function") container.showPopover();
    else container.style.zIndex = "9999";
  } catch {
    container.style.zIndex = "9999";
  }

  const particleCount = 12;

  for (let i = 0; i < particleCount; i++) {
    const el = document.createElement("span");
    const size = 4 + Math.random() * 5;
    const angle = (Math.PI * 2 * i) / particleCount + (Math.random() - 0.5) * 0.4;
    const velocity = 52 + Math.random() * 64;
    const dx = Math.cos(angle) * velocity;
    const dy = Math.sin(angle) * velocity - 40;
    const color = colors[i % colors.length]!;
    const rotate = Math.random() * 360;

    el.style.cssText = [
      "position:absolute",
      `left:${originX}px`,
      `top:${originY}px`,
      `width:${size}px`,
      `height:${size}px`,
      `background:${color}`,
      "border-radius:1px",
      "opacity:0.95",
      "transform:translate(-50%,-50%)",
      "animation:buildment-confetti 200ms cubic-bezier(0.22,1,0.36,1) forwards",
      `--dx:${dx}px`,
      `--dy:${dy}px`,
      `--rot:${rotate}deg`,
    ].join(";");

    container.appendChild(el);
  }

  window.setTimeout(() => {
    try {
      if (typeof container.hidePopover === "function") container.hidePopover();
    } catch {
      // Already hidden.
    }
    container.remove();
  }, 250);
}
