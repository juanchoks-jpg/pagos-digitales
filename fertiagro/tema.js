/* Modo claro / oscuro. Va en el <head> para que la app no alcance a verse en el otro modo al abrir.
   Arranca en claro y cada equipo recuerda el último que se escogió con la luna / el sol. */
(() => {
  const CLAVE = 'pagos_fertiagro_tema', raiz = document.documentElement;
  const leer = () => { try { return localStorage.getItem(CLAVE); } catch (e) { return null; } };
  const guardar = v => { try { localStorage.setItem(CLAVE, v); } catch (e) {} };

  function aplicar(tema) {
    const oscuro = tema === 'oscuro';
    raiz.dataset.tema = oscuro ? 'oscuro' : 'claro';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = oscuro ? '#14222B' : '#13527A';
    const btn = document.getElementById('btnTema');
    if (btn) { btn.title = oscuro ? 'Pasar a modo claro' : 'Pasar a modo oscuro'; btn.setAttribute('aria-label', btn.title); }
  }
  aplicar(leer());

  document.addEventListener('DOMContentLoaded', () => {
    aplicar(raiz.dataset.tema);
    let t;
    document.getElementById('btnTema').addEventListener('click', () => {
      const nuevo = raiz.dataset.tema === 'oscuro' ? 'claro' : 'oscuro';
      raiz.classList.add('cambiando-tema');
      aplicar(nuevo); guardar(nuevo);
      clearTimeout(t); t = setTimeout(() => raiz.classList.remove('cambiando-tema'), 350);
    });
  });
})();
