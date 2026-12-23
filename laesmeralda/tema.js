/* =========================================================
   Modo claro / oscuro de La Esmeralda
   - Arranca con el que tenga el celular (o el último que se eligió).
   - El botón del sol / luna lo cambia y lo recuerda.
   ========================================================= */
(() => {
  const CLAVE = 'pagos_laesmeralda_tema';
  const raiz = document.documentElement;
  const sistema = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  const leer = () => { try { return localStorage.getItem(CLAVE); } catch (e) { return null; } };
  const guardar = v => { try { localStorage.setItem(CLAVE, v); } catch (e) {} };

  function aplicar(tema) {
    raiz.dataset.tema = tema;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = tema === 'oscuro' ? '#0D1710' : '#39AA36';
    const btn = document.getElementById('btnTema');
    if (btn) {
      const txt = tema === 'oscuro' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
      btn.title = txt; btn.setAttribute('aria-label', txt);
    }
  }

  // Se aplica antes de pintar para que no "parpadee"
  aplicar(leer() || (sistema && sistema.matches ? 'oscuro' : 'claro'));

  // Si nadie ha escogido a mano, sigue al celular
  if (sistema && sistema.addEventListener) {
    sistema.addEventListener('change', e => { if (!leer()) aplicar(e.matches ? 'oscuro' : 'claro'); });
  }

  document.addEventListener('DOMContentLoaded', () => {
    aplicar(raiz.dataset.tema);
    const btn = document.getElementById('btnTema');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const nuevo = raiz.dataset.tema === 'oscuro' ? 'claro' : 'oscuro';
      raiz.classList.add('cambiando-tema');
      aplicar(nuevo); guardar(nuevo);
      setTimeout(() => raiz.classList.remove('cambiando-tema'), 450);
    });
  });
})();
