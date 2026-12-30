// A small dot flies from the tapped + to the cart bar (only when animations are on and the phone allows motion).
export function flyToCart(fromEl, label = "+1") {
  if (typeof window === "undefined" || !fromEl?.getBoundingClientRect) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const a = fromEl.getBoundingClientRect();
  const target = document.querySelector(".cart-pill") || document.querySelector(".cart-float");
  const b = target ? target.getBoundingClientRect() : { left: window.innerWidth / 2, top: window.innerHeight - 60, width: 0, height: 0 };
  const dot = document.createElement("span");
  dot.className = "dyn-fly";
  dot.textContent = label;
  dot.style.left = `${a.left + a.width / 2 - 16}px`;
  dot.style.top = `${a.top + a.height / 2 - 16}px`;
  document.body.appendChild(dot);
  const dx = b.left + Math.min(b.width, 60) / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const anim = dot.animate?.([
    { transform: "translate(0,0) scale(1)", opacity: 1 },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 80}px) scale(1.1)`, opacity: 1, offset: 0.5 },
    { transform: `translate(${dx}px, ${dy}px) scale(.4)`, opacity: 0.2 },
  ], { duration: 650, easing: "cubic-bezier(.5,0,.3,1)" });
  if (anim) anim.onfinish = () => dot.remove(); else setTimeout(() => dot.remove(), 700);
}
