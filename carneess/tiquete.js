/* Tiquete de cierre en solo texto. Es el mismo archivo en todas las apps.
   Las impresoras de los negocios suelen estar instaladas en Windows como "solo texto" (así las usa el programa de
   facturación): no reciben imágenes, ni letras de internet, ni posiciones. Por eso el tiquete se arma con letras
   sencillas y cada renglón se alinea con espacios. También sale bien en cualquier otra impresora.

   En config.js se puede cambiar, si hace falta:
     impresora: 'logo'     → imprime el tiquete con el logo (solo si la impresora recibe imágenes)
     letrasPorRenglon: 32  → para rollo pequeño, de 58 mm (si no se pone, son 40, para rollo de 80 mm) */
(function () {
  'use strict';
  var CFG = window.APP_CONFIG || {};
  if (CFG.impresora === 'logo') return;
  var ANCHO = Math.min(64, Math.max(24, parseInt(CFG.letrasPorRenglon, 10) || 40));

  // Sin tildes, puntos medios ni espacios raros: algunas impresoras los cambian por otros signos
  function limpio(t) {
    return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u00b7/g, '-')
      .replace(/\s+/g, ' ').replace(/([ap])\. m\./g, '$1.m.').replace(/[^\x20-\x7e]/g, '').trim();
  }
  function centro(t) {
    var renglones = [], actual = '';
    limpio(t).split(' ').forEach(function (p) {
      if (actual && (actual + ' ' + p).length > ANCHO) { renglones.push(actual); actual = p; }
      else actual = actual ? actual + ' ' + p : p;
    });
    if (actual) renglones.push(actual);
    return renglones.map(function (r) { return ' '.repeat(Math.max(0, Math.floor((ANCHO - r.length) / 2))) + r; });
  }
  function fila(a, b) {
    a = limpio(a).replace(/ - (.+)$/, ' ($1)'); b = limpio(b);
    if (a.length + b.length < ANCHO) return [a + ' '.repeat(ANCHO - a.length - b.length) + b];
    return [a, ' '.repeat(Math.max(0, ANCHO - b.length)) + b];
  }
  function armar() {
    var t = document.getElementById('ticket'), titulo = t && t.querySelector('.t-titulo');
    if (!titulo) return '';
    var raya = '-'.repeat(ANCHO), r = centro((CFG.negocio || '').toUpperCase()).concat(centro(titulo.textContent));
    var fecha = t.querySelector('.t-fecha');
    if (fecha) fecha.innerHTML.split(/<br\s*\/?>/i).forEach(function (h) {
      var d = document.createElement('div'); d.innerHTML = h;
      r = r.concat(centro(d.textContent.replace(/^\s*(hoy|ayer),\s*/i, '')));
    });
    r.push(raya);
    t.querySelectorAll('.fila').forEach(function (f) {
      var total = f.classList.contains('total'), c = f.children;
      if (total) r.push(raya);
      r = r.concat(fila(total ? c[0].textContent.toUpperCase() : c[0].textContent, c[c.length - 1].textContent));
    });
    r.push(raya);
    return r.join('\n');
  }

  var ticket = document.getElementById('ticket');
  if (!ticket) return;
  var pre = document.createElement('pre');
  pre.id = 'ticketTexto'; pre.hidden = true; pre.style.setProperty('--letras', ANCHO);
  ticket.after(pre);
  document.documentElement.classList.add('tiquete-texto');
  window.addEventListener('beforeprint', function () { pre.textContent = armar(); });
})();
