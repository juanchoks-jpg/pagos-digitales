/* =========================================================
   Efectos visuales (brasas, chispas, contador animado)
   Se apagan solos si el sistema pide "reducir movimiento".
   ========================================================= */
window.Efectos = (() => {
  const quieto = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Contador: el total "sube" hasta el valor nuevo ---------- */
  const animando = new WeakMap();
  function contar(el, desde, hasta, formato) {
    if (quieto || desde === hasta) { el.textContent = formato(hasta); return; }
    cancelAnimationFrame(animando.get(el));
    const t0 = performance.now(), dur = 900;
    const paso = t => {
      const p = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      el.textContent = formato(desde + (hasta - desde) * e);
      if (p < 1) animando.set(el, requestAnimationFrame(paso));
    };
    animando.set(el, requestAnimationFrame(paso));
  }

  /* ---------- Chispas: explosión de partículas doradas ---------- */
  const COLORES = (window.APP_CONFIG && window.APP_CONFIG.chispas) || ['#FFD98A', '#F4B860', '#E39A4F', '#FF7A3D', '#FFF1C9'];
  function chispas(x, y, n) {
    if (quieto) return;
    const capa = document.getElementById('chispas'); if (!capa) return;
    for (let i = 0; i < (n || 30); i++) {
      const s = document.createElement('span');
      const tam = 3 + Math.random() * 5;
      s.style.cssText = `left:${x}px;top:${y}px;width:${tam}px;height:${tam}px;background:${COLORES[i % COLORES.length]};color:${COLORES[i % COLORES.length]}`;
      capa.appendChild(s);
      const ang = Math.random() * Math.PI * 2, dist = 60 + Math.random() * 160;
      const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist - 60;
      const a = s.animate([
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 120}px)) scale(.2)`, opacity: 0 },
      ], { duration: 800 + Math.random() * 700, easing: 'cubic-bezier(.15,.7,.3,1)' });
      a.onfinish = () => s.remove();
    }
  }

  /* ---------- Brasas: chispas que suben en la tarjeta del total ---------- */
  function brasas(canvas) {
    if (!canvas || quieto) return;
    const ctx = canvas.getContext('2d');
    let w = 0, h = 0, dpr = Math.min(2, window.devicePixelRatio || 1), parts = [];
    const ajustar = () => {
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const nueva = (inicio) => ({
      x: w * (0.35 + Math.random() * 0.65), y: inicio ? Math.random() * h : h + 10,
      r: 0.8 + Math.random() * 2.2, v: 0.25 + Math.random() * 0.7,
      osc: Math.random() * Math.PI * 2, vida: 0.4 + Math.random() * 0.6,
      c: COLORES[Math.floor(Math.random() * 4)],
    });
    const observador = new ResizeObserver(ajustar); observador.observe(canvas);
    ajustar();
    parts = Array.from({ length: 38 }, () => nueva(true));
    const dibujar = () => {
      if (!document.hidden) {
        ctx.clearRect(0, 0, w, h);
        parts.forEach((p, i) => {
          p.y -= p.v; p.osc += 0.03; p.x += Math.sin(p.osc) * 0.35;
          const alto = 1 - p.y / h; // se apagan al subir
          const alpha = Math.max(0, p.vida * (1 - alto * 0.9)) * (0.6 + Math.sin(p.osc * 3) * 0.4);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.c;
          ctx.shadowColor = p.c; ctx.shadowBlur = 8;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
          if (p.y < -10 || alpha <= 0.01 && alto > 0.5) parts[i] = nueva(false);
        });
        ctx.globalAlpha = 1;
      }
      requestAnimationFrame(dibujar);
    };
    requestAnimationFrame(dibujar);
  }

  document.addEventListener('DOMContentLoaded', () => brasas(document.getElementById('brasas')));
  return { contar, chispas, brasas };
})();
