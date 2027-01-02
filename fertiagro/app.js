/* =========================================================
   Control de pagos QR + Nequi — interfaz
   ========================================================= */
(() => {
  const VERSION_APP = 7; // el servidor (Code.gs) debe ser de esta versión o mayor
  // App v7.1: avisa si un celular receptor de SMS (MacroDroid) deja de reportar. Con un
  // servidor 7.0 simplemente no muestra ese aviso.
  // App v7.6: Sam avisa en voz alta quién pagó (sin el monto), y los avisos dudosos del banco se resuelven aquí mismo
  // (necesita el servidor 7.6; con uno anterior sigue saliendo el letrero de siempre).
  // App v7.7: solo aspecto (detalles, total que gira y modo claro / oscuro en tema.js). No cambia nada del servidor.
  // App v7.8: buscar un pago de la jornada por nombre o monto; "Registrar pago" pregunta si fue Nequi o QR.
  // App v7.9: una consulta vieja ya no revive un pago borrado, el tiquete del cierre sale aunque se caiga el internet,
  // las preguntas ya no congelan la app, y sirve igual con Apps Script o con el servidor central de M.A.X.
  const CFG = window.APP_CONFIG || {};
  CFG.API_URL = String(CFG.API_URL || '').trim();
  const DEMO = !CFG.API_URL;
  const KEY = 'pagos_' + (CFG.marca || 'app');
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];

  const estado = {
    token: leer('token'),
    sonido: leer('sonido2') || (leer('sonido') === 'no' ? 'no' : 'voz'), // voz → solo sonido (si) → silencio (no)
    data: null,
    vista: 'pagos',
    filtro: 'Todos',
    busca: '',
    dia: null,            // día cerrado que se está viendo desde el Historial: { c, pagos, error }
    conocidos: null,      // ids ya vistos (para detectar pagos nuevos)
    timer: null,
  };

  /* ---------- utilidades ---------- */
  function leer(k) { try { return localStorage.getItem(KEY + '_' + k); } catch (e) { return null; } }
  function guardar(k, v) { try { v == null ? localStorage.removeItem(KEY + '_' + k) : localStorage.setItem(KEY + '_' + k, v); } catch (e) {} }

  const cop = n => '$' + Math.round(n || 0).toLocaleString('es-CO');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, s, p) => n + ' ' + (n === 1 ? s : p);
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  // "2026-12-08 14:35:10" → Date local
  function fecha(s) {
    const m = String(s).match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    const d = m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : new Date(s);
    return isNaN(d) ? new Date() : d;
  }
  function hora(d) {
    let h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0');
    const ap = h >= 12 ? 'p. m.' : 'a. m.';
    h = h % 12 || 12;
    return `${h}:${m} ${ap}`;
  }
  // "Hoy, 31 dic 2026" · "Lun 28 dic 2026"
  const fechaLarga = f => { const g = diaLargo(f); return (/\d/.test(g) ? g : `${g}, ${f.getDate()} ${MESES[f.getMonth()]}`) + ' ' + f.getFullYear(); };
  function diaLargo(d) {
    const hoy = new Date(); const ayer = new Date(); ayer.setDate(hoy.getDate() - 1);
    const mismo = (a, b) => a.toDateString() === b.toDateString();
    if (mismo(d, hoy)) return 'Hoy';
    if (mismo(d, ayer)) return 'Ayer';
    const dn = DIAS[d.getDay()]; return `${dn[0].toUpperCase() + dn.slice(1)} ${d.getDate()} ${MESES[d.getMonth()]}`;
  }

  const ICONOS = {
    QR: '<svg viewBox="0 0 24 24"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2zM16 16h2v2h-2z"/></svg>',
    Nequi: '<svg viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/></svg>',
    borrar: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    campana: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0"/></svg>',
    ojo: '<svg viewBox="0 0 24 24"><path d="M12 9v4M12 16.8v.2M10.3 4.2 2.9 17a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z"/></svg>',
    voz: '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11"/></svg>',
    silencio: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 9.5-4.9M18 11v5l1.5 2H8M10 20a2 2 0 0 0 4 0M4 4l16 16"/></svg>',
  };
  const ORIGEN = { correo: 'Correo', sms: 'SMS', notif: 'Nequi', revisado: 'Revisado', manual: 'Manual' };

  /* ---------- API ---------- */
  // Toda petición tiene tiempo límite: si el internet se cuelga, la app no se queda "pegada" esperando.
  async function pedir(cuerpo, seg) {
    const ms = (seg || 25) * 1000;
    const ctrl = window.AbortController ? new AbortController() : null;
    let t1, t2;
    try {
      const peticion = (async () => {
        const res = await fetch(CFG.API_URL, {
          method: 'POST',
          body: JSON.stringify({ token: estado.token, ...cuerpo }), // text/plain: sin preflight CORS
          signal: ctrl ? ctrl.signal : undefined,
        });
        const txt = await res.text();
        let j;
        // Si Google devuelve una página en vez de datos (permiso caído, implementación mal hecha…)
        try { j = JSON.parse(txt); } catch (e) { const er = new Error('SERVIDOR_RARO'); er.servidor = true; throw er; }
        if (!j.ok) { const er = new Error(j.error || 'Error del servidor'); er.servidor = true; throw er; }
        return j;
      })();
      if (ctrl) t1 = setTimeout(() => ctrl.abort(), ms);
      // Respaldo para navegadores viejos: la app nunca espera más del tiempo límite
      const limite = new Promise((_, no) => { t2 = setTimeout(() => no(new Error('El servidor tardó demasiado')), ms + 1000); });
      const j = await Promise.race([peticion, limite]);
      if (typeof j.v === 'number') estado.v = j.v;
      if (cuerpo.accion === 'jornada' || cuerpo.accion === 'ping' || 'v' in j) revisarVersion(j.v);
      return j;
    } catch (err) {
      if (err && err.name === 'AbortError') throw new Error('El servidor tardó demasiado');
      throw err;
    } finally {
      clearTimeout(t1); clearTimeout(t2);
    }
  }
  async function api(accion, datos = {}) {
    if (DEMO) return demoApi(accion, datos);
    const r = await pedir({ accion, ...datos }, accion === 'cerrar' ? 60 : 25);
    if (CAMBIAN.has(accion)) { cambios++; estado.firma = r.firma || null; } // lo que venga en camino ya quedó viejo
    return r.data;
  }
  // Cuántas veces se ha cambiado algo desde aquí. Si una consulta salió ANTES de un cambio y llega después, se descarta.
  const CAMBIAN = new Set(['agregar', 'eliminar', 'resolver', 'cerrar']);
  let cambios = 0;
  // Pide la jornada mandando la "firma" de lo que ya tiene: si nada cambió, el servidor responde corto.
  async function apiJornada() {
    if (DEMO) return { data: await demoApi('jornada', {}) };
    return pedir({ accion: 'jornada', refrescar: true, firma: estado.data ? estado.firma : undefined });
  }

  /* ---------- MODO DEMO ---------- */
  const demo = (() => {
    const nombres = ['Carlos Rodríguez', 'María Fernanda Díaz', 'Jhon Barrios', 'Luz Marina Ortiz', 'Andrés Poloche', 'Yolanda Tique', 'Finca La Esperanza', 'Pedro Lozano', 'Diana Cumaco'];
    const montos = [18000, 25000, 32500, 47000, 64000, 85000, 120000, 156000, 230000, 9500];
    const pick = a => a[Math.floor(Math.random() * a.length)];
    const fmt = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:00`;
    let n = 0;
    const nuevo = (minAtras, medio) => {
      const d = new Date(Date.now() - minAtras * 60000);
      medio = medio || (Math.random() < .55 ? 'QR' : 'Nequi');
      return { id: 'demo-' + (n++), fecha: fmt(d), medio, monto: pick(montos), detalle: pick(nombres), origen: medio === 'QR' ? 'correo' : (Math.random() < .7 ? 'sms' : 'manual') };
    };
    const pagos = [nuevo(420), nuevo(365), nuevo(300), nuevo(250), nuevo(190), nuevo(130), nuevo(75), nuevo(32), nuevo(9)];
    const hist = [];
    for (let i = 1; i <= 12; i++) {
      const d = new Date(); d.setDate(d.getDate() - i); d.setHours(18, 40);
      const qr = 300000 + Math.round(Math.random() * 900) * 1000, nq = 150000 + Math.round(Math.random() * 600) * 1000;
      hist.push({ id: 'C-' + i, desde: fmt(new Date(d.getTime() - 10 * 3600000)), hasta: fmt(d), qr, nequi: nq, total: qr + nq, cantidad: 12 + Math.floor(Math.random() * 20), cerrado: fmt(d) });
    }
    // Pagos inventados que suman exactamente lo que dice cada cierre de muestra
    const repartir = (total, n) => { const v = []; for (let i = n; i > 1; i--) { const x = Math.max(1000, Math.round(total / i * (.4 + Math.random() * 1.2) / 500) * 500); v.push(Math.min(x, total - (i - 1) * 1000)); total -= v[v.length - 1]; } return [...v, total]; };
    const dias = {};
    hist.forEach(c => {
      const nq = Math.round(c.cantidad * .4), t0 = new Date(c.desde.replace(' ', 'T')).getTime(), t1 = new Date(c.hasta.replace(' ', 'T')).getTime();
      dias[c.id] = [...repartir(c.qr, c.cantidad - nq).map(m => ['QR', m]), ...repartir(c.nequi, nq).map(m => ['Nequi', m])]
        .map(([medio, monto], i) => ({ id: c.id + '-' + i, fecha: fmt(new Date(t0 + Math.random() * (t1 - t0))), medio, monto, detalle: pick(nombres), origen: medio === 'QR' ? 'correo' : 'sms' }))
        .sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    });
    let ultimoNuevo = Date.now();
    const avisos = [
      { id: 'd1', fecha: fmt(new Date(Date.now() - 6 * 60000)), motivo: 'Correo sospechoso (no se sumó)', texto: 'Bancolombia: Recibiste una transferencia por $80,000 de PERSONA DE PRUEBA en tu cuenta **0000.', monto: 80000, nombre: 'Transferencia · Persona De Prueba', otroDia: false, igual: null },
      { id: 'd2', fecha: fmt(new Date(Date.now() - 95 * 60000)), motivo: 'Aviso viejo (no se sumó)', texto: 'Bancolombia: Recibiste una transferencia por $35,000 de OTRA PERSONA en tu cuenta **0000.', monto: 35000, nombre: 'Transferencia · Otra Persona', otroDia: false, igual: null },
    ];
    return { pagos, hist, dias, avisos, nuevo, fmt, get ultimoNuevo() { return ultimoNuevo; }, set ultimoNuevo(v) { ultimoNuevo = v; } };
  })();

  function demoResumen() {
    const totales = { QR: 0, Nequi: 0 }, cantidades = { QR: 0, Nequi: 0 };
    demo.pagos.forEach(p => { totales[p.medio] += p.monto; cantidades[p.medio]++; });
    const pagos = [...demo.pagos].sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    return { pagos, totales, cantidades, total: totales.QR + totales.Nequi, cantidad: pagos.length, porRevisar: demo.avisos.length };
  }
  async function demoApi(accion, d) {
    await new Promise(r => setTimeout(r, 250));
    switch (accion) {
      case 'ping': return true;
      case 'jornada':
        if (Date.now() - demo.ultimoNuevo > 20000) { demo.pagos.push(demo.nuevo(0)); demo.ultimoNuevo = Date.now(); }
        return demoResumen();
      case 'agregar':
        demo.pagos.push({ id: 'demo-m' + Date.now(), fecha: demo.fmt(new Date()), medio: d.medio, monto: +d.monto, detalle: d.detalle || 'Registro manual', origen: 'manual' });
        return demoResumen();
      case 'eliminar':
        demo.pagos.splice(demo.pagos.findIndex(p => p.id === d.id), 1);
        return demoResumen();
      case 'cerrar': {
        const r = demoResumen();
        if (!r.cantidad) throw new Error('No hay pagos para cerrar');
        const f = r.pagos.map(p => p.fecha).sort();
        const c = { id: 'C-demo-' + Date.now(), desde: f[0], hasta: f[f.length - 1], qr: r.totales.QR, nequi: r.totales.Nequi, total: r.total, cantidad: r.cantidad, cantidades: r.cantidades, cerrado: demo.fmt(new Date()) };
        demo.hist.unshift(c); demo.dias[c.id] = r.pagos; demo.pagos.length = 0;
        return c;
      }
      case 'historial': return demo.hist;
      case 'cierre': return demo.dias[d.id] || [];
      case 'revisar': return demo.avisos.slice();
      case 'resolver': {
        const a = demo.avisos.splice(demo.avisos.findIndex(x => x.id === d.id), 1)[0];
        if (d.sumar) demo.pagos.push({ id: 'rev-' + a.id, fecha: a.fecha, medio: 'QR', monto: a.monto, detalle: a.nombre, origen: 'revisado' });
        return demoResumen();
      }
    }
  }

  /* ---------- LOGIN ---------- */
  function mostrarLogin() {
    $('#app').hidden = true;
    $('#login').hidden = false;
    setTimeout(() => $('#clave').focus(), 50);
  }
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('#btnEntrar');
    btn.disabled = true; btn.textContent = 'Verificando…'; $('#loginError').textContent = '';
    estado.token = $('#clave').value.trim();
    const errUrl = !DEMO && (!/^https:\/\/(?:script\.google\.com\/(?:a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec|[\w.-]+\/api\/[a-z0-9-]+)$/.test(CFG.API_URL)
      ? 'La URL de config.js está mal: debe ser la de la app web y terminar en /exec' : '');
    if (errUrl) { $('#loginError').textContent = errUrl; btn.disabled = false; btn.textContent = 'Entrar'; return; }
    try {
      await api('ping');
      guardar('token', estado.token);
      iniciarApp();
    } catch (err) {
      $('#loginError').textContent = err.message === 'Clave incorrecta' ? 'Clave incorrecta'
        : err.message === 'SERVIDOR_RARO' ? 'El servidor no respondió bien: revisa que la app web esté implementada con acceso "Cualquier usuario".'
        : err.servidor ? 'El servidor dice: ' + err.message
        : navigator.onLine === false ? 'No hay internet.' : 'No se pudo conectar. Revisa el internet; si está bien, revisa la URL de config.js.';
    } finally {
      btn.disabled = false; btn.textContent = 'Entrar';
    }
  });
  $('#btnSalir').addEventListener('click', async () => {
    if (!(await confirmar('¿Cerrar sesión?', 'En este equipo dejan de verse los pagos hasta que vuelvan a escribir la clave.', 'Cerrar sesión'))) return;
    guardar('token', null); estado.token = null; detenerApp(); mostrarLogin();
  });

  /* ---------- APP ---------- */
  // Se actualiza sola: cada 10 s con la app a la vista y cada 30 s en segundo plano
  // (así suena aunque la ventana esté tapada). Si falla, reintenta en 5, 10, 20 y 30 s.
  const SEG_VISIBLE = Math.min(CFG.refrescoSeg || 10, 10);
  const SEG_OCULTA = 30;

  function iniciarApp() {
    $('#login').hidden = true;
    $('#app').hidden = false;
    $('#demoBanner').hidden = !DEMO;
    pintarSonido();
    estado.activa = true;
    abrirConUltimo();
    pedirToque();
    cargar(true);
  }
  // Abre al instante con lo último que se vio en este equipo mientras llega lo nuevo
  function abrirConUltimo() {
    if (DEMO || estado.data) return;
    try {
      const u = JSON.parse(leer('ultimo') || 'null');
      if (!u || !u.data || !Array.isArray(u.data.pagos)) return;
      estado.data = u.data; estado.firma = u.firma;
      estado.conocidos = new Set(u.data.pagos.map(p => p.id)); // lo que llegó con la app cerrada sí avisa
      pintarResumen(); if (estado.vista === 'pagos') pintarPagos();
      ponerEstado('actualizando');
    } catch (e) {}
  }
  function recordar() {
    if (!DEMO && estado.data) guardar('ultimo', JSON.stringify({ firma: estado.firma, data: estado.data }));
  }
  function detenerApp() {
    estado.activa = false;
    clearTimeout(estado.timer);
    estado.data = null; estado.firma = null; estado.conocidos = null;
    guardar('ultimo', null);
    // Al salir no queda ningún pago en el equipo, ni siquiera escondido en la página
    diasVistos.clear(); estado.dia = estado.hist = ultimoCierre = enTiquete = null; histPintado = []; avisosLista = [];
    ['#lista', '#ticket', '#avisos', '#cierrePreview'].forEach(x => { $(x).innerHTML = ''; });
    $('#total .total-txt').textContent = $('#tQR').textContent = $('#tNequi').textContent = '$0';
    cerrarModales(); verPestana('pagos');
  }
  function programar(seg) {
    clearTimeout(estado.timer);
    if (estado.activa) estado.timer = setTimeout(() => cargar(false), seg * 1000);
  }

  // Al volver a la app, al recuperar el internet o al despertar el celular → actualiza YA
  function alVolver() {
    if (!estado.activa) return;
    quitarAvisoTitulo();
    try { if (audio && audio.state !== 'running') audio.resume(); } catch (e) {}
    cargar(false, true);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) alVolver(); });
  window.addEventListener('focus', alVolver);
  window.addEventListener('online', () => { if (estado.activa) { fallos = 0; cargar(false); } }); // volvió el internet: sin esperar
  window.addEventListener('pageshow', e => { if (e.persisted) alVolver(); });
  window.addEventListener('offline', () => { if (estado.activa) ponerEstado('offline'); });
  // Vigilante: si por cualquier motivo el ciclo se frenó, lo revive solo
  setInterval(() => {
    if (estado.activa && !cargando && Date.now() - (estado.ultimoIntento || 0) > (SEG_OCULTA + 30) * 1000) cargar(false);
  }, 15000);

  // El giro de ↻ nunca se corta a la mitad: cuando llega la respuesta termina la vuelta y da una última frenando.
  let porFrenar = 0;
  function girar(b) { clearTimeout(porFrenar); porFrenar = 0; b.classList.remove('frena'); b.classList.add('girando'); }
  function frenar(b) {
    if (!b.classList.contains('girando') || porFrenar) return;
    porFrenar = setTimeout(() => { porFrenar = 0; b.classList.remove('girando', 'frena'); }, 2500); // por si la pestaña está escondida y no hay animación
  }
  $('#btnRefrescar').addEventListener('animationiteration', e => { if (porFrenar) e.currentTarget.classList.replace('girando', 'frena'); });
  $('#btnRefrescar').addEventListener('animationend', e => { clearTimeout(porFrenar); porFrenar = 0; e.currentTarget.classList.remove('frena'); });

  // manual = el usuario tocó ↻ (muestra el giro). Siempre se le pide al servidor revisar el correo:
  // el servidor limita esas revisiones a una cada 15 s y responde "sin cambios" si no hay nada nuevo.
  let cargando = false, otraVez = false, fallos = 0;
  async function cargar(manual, alVolverApp) {
    const b = $('#btnRefrescar');
    if (alVolverApp && Date.now() - (estado.ultimoIntento || 0) < 4000) return;
    // Si ya hay una consulta en camino, se repite apenas termine (no se lanzan dos a la vez)
    if (cargando) { if (manual) girar(b); otraVez = true; return; }
    cargando = true; otraVez = false;
    estado.ultimoIntento = Date.now();
    if (manual) girar(b);
    try {
      const antes = cambios, r = await apiJornada();
      if (antes !== cambios) otraVez = true; // mientras venía, aquí se borró o guardó algo: esta respuesta es de antes
      else {
        if (r.firma) estado.firma = r.firma;
        const hoy = new Date().toDateString(), otroDia = estado.dia !== hoy; // pasó la medianoche: "Hoy" ya es "Ayer"
        estado.dia = hoy;
        if (!r.sinCambios) {
          detectarNuevos(r.data);
          estado.data = r.data;
          recordar();
          pintarResumen();
        }
        if ((!r.sinCambios || otroDia) && estado.data && estado.vista === 'pagos') pintarPagos();
      }
      estado.cajero = r.rol === 'cajero'; // con la clave de cajero: sin borrar, sin sospechosos y sin días pasados
      estado.soloHoy = r.dias === false;
      document.body.classList.toggle('es-cajero', estado.cajero);
      fallos = 0;
      if (estado.data) pintarRevisar();
      aviso('servidor', '');
      revisarReceptores(r.rec, r.recLim);
      ponerEstado(revisarLatido(r.rev) ? 'atrasado' : 'vivo');
    } catch (err) {
      if (err.message === 'Clave incorrecta') { detenerApp(); guardar('token', null); mostrarLogin(); return; }
      fallos++;
      if (err.servidor && fallos >= 2) aviso('servidor', err.message === 'SERVIDOR_RARO'
        ? '<b>El servidor no está respondiendo bien</b>Puede que haya que volver a darle permisos en Apps Script (correr diagnostico). Avísale a quien instaló la app.'
        : `<b>El servidor dice: ${esc(err.message)}</b>Avísale a quien instaló la app.`);
      ponerEstado(navigator.onLine === false ? 'offline' : fallos >= 3 ? 'error' : 'reconectando');
    } finally {
      cargando = false;
      frenar(b);
      programar(otraVez ? 0.3 : fallos ? Math.min(30, 5 * 2 ** (fallos - 1)) : (document.hidden ? SEG_OCULTA : SEG_VISIBLE));
    }
  }

  // Avisos en pantalla (el más importante primero) en vez de quedarse callada si algo falla
  const avisos = {};
  function aviso(clave, html) {
    avisos[clave] = html || '';
    const txt = avisos.version || avisos.servidor || [avisos.latido, avisos.receptor].filter(Boolean).join('<br><br>') || '';
    let el = $('#alertaServidor');
    if (!el && txt) {
      el = document.createElement('div'); el.id = 'alertaServidor'; el.className = 'alerta';
      $('#alertaRevisar').parentNode.insertBefore(el, $('#alertaRevisar'));
    }
    if (el) { el.hidden = !txt; if (txt) el.innerHTML = `${ICONOS.ojo}<div class="alerta-txt">${txt}</div>`; }
  }
  // El servidor dice hace cuántos segundos revisó bien el correo. Si pasan más de 5 min
  // (permiso de Gmail caído, cuota agotada…), se avisa.
  function revisarLatido(rev) {
    const atrasado = typeof rev === 'number' && rev > 300;
    aviso('latido', atrasado && `<b>El correo del banco no se revisa hace ${Math.round(rev / 60)} min</b>Puede que algunos pagos por QR no estén apareciendo. Avísale a quien instaló la app.`);
    return atrasado;
  }
  // Celulares receptores (MacroDroid): cada uno manda un latido por minuto. Si uno pasa del
  // límite (3 min) sin reportar, se avisa; si son todos, los pagos de Nequi pueden no estar llegando.
  function haceTxt(s) { return s < 3600 ? Math.max(1, Math.round(s / 60)) + ' min' : Math.round(s / 3600) + ' h'; }
  function revisarReceptores(rec, lim) {
    if (!Array.isArray(rec) || !rec.length) { aviso('receptor', ''); return; }
    const caidos = rec.filter(x => x && typeof x.h === 'number' && x.h > (lim || 180));
    if (!caidos.length) { aviso('receptor', ''); return; }
    const nombres = caidos.map(x => `${esc(x.e)} (hace ${haceTxt(x.h)})`).join(', ');
    aviso('receptor', caidos.length === rec.length
      ? `<b>Ningún celular receptor está reportando: ${nombres}</b>Los pagos de Nequi pueden no estar apareciendo. Revisen que el celular esté prendido, cargando y con internet, y verifiquen los pagos en sus mensajes.`
      : `<b>No reporta el celular de ${nombres}</b>Los otros celulares siguen recibiendo los pagos de Nequi. Revisen que esté prendido y con internet.`);
  }
  // Si el servidor quedó en una versión vieja (se pegó el código pero no se hizo "Nueva versión")
  function revisarVersion(v) {
    if (DEMO) return;
    const vieja = !v || v < VERSION_APP;
    aviso('version', vieja && `<b>El servidor está en una versión vieja (v${v || '5 o anterior'})</b>En Apps Script: Implementar → Gestionar implementaciones → ✏️ → Nueva versión.`);
  }

  function ponerEstado(tipo) {
    const el = $('#estado');
    el.className = 'estado ' + tipo;
    $('#estadoTxt').textContent =
      tipo === 'vivo' ? 'En vivo · ' + hora(new Date()) :
      tipo === 'reconectando' ? 'Reconectando…' :
      tipo === 'actualizando' ? 'Actualizando…' :
      tipo === 'atrasado' ? 'Correo atrasado' :
      tipo === 'offline' ? 'Sin internet' : 'Sin conexión · reintentando';
    el.title = tipo === 'vivo' ? 'Se actualiza sola cada pocos segundos' : 'Se reconecta sola apenas vuelva la conexión';
  }

  function detectarNuevos(data) {
    const ids = new Set(data.pagos.map(p => p.id));
    if (estado.conocidos) {
      const nuevos = data.pagos.filter(p => !estado.conocidos.has(p.id) && p.origen !== 'manual');
      nuevos.slice(0, 3).forEach(p => toastPago(p));
      if (nuevos.length) { sonar(); hablar(nuevos); if (document.hidden) { avisoTitulo(nuevos.length); notificar(nuevos); } estado.nuevosIds = new Set(nuevos.map(p => p.id)); }
    }
    estado.conocidos = ids;
  }

  // El total gira como un contador. Las ruedas se cuentan desde la derecha: unidades con unidades, miles con miles.
  function pintarTotal(n) {
    const txt = cop(n), el = $('#total'), caja = $('#total .ruedas');
    if (el.dataset.v === txt) return;
    const primera = !el.dataset.v;
    el.dataset.v = txt;
    $('#total .total-txt').textContent = txt;
    el.style.setProperty('--esc', txt.length <= 8 ? 1 : txt.length <= 10 ? .88 : txt.length <= 11 ? .79 : .72);
    while (caja.children.length > txt.length) caja.firstChild.remove();
    while (caja.children.length < txt.length) caja.prepend(document.createElement('span'));
    const giran = [];
    [...txt].forEach((c, i) => {
      const r = caja.children[i], num = c >= '0' && c <= '9';
      if (num && r.className !== 'rueda') r.style.setProperty('--n', 0); // rueda nueva: arranca en 0
      r.className = num ? 'rueda' : 'signo';
      if (num) giran.push([r, c]); else r.dataset.c = c;
    });
    if (!primera) void caja.offsetWidth; // que alcance a dibujarse en 0 antes de girar
    giran.forEach(([r, c]) => r.style.setProperty('--n', c));
  }
  function pintarMedio(id, n) {
    const el = $(id); el.textContent = cop(n);
    el.classList.toggle('largo', el.textContent.length > 10);
  }

  function pintarResumen() {
    const d = estado.data;
    pintarTotal(d.total);
    if (d.cantidad) {
      const primero = d.pagos.map(p => p.fecha).sort()[0];
      $('#totalSub').textContent = `${plural(d.cantidad, 'pago', 'pagos')} · desde las ${hora(fecha(primero))}`;
    } else {
      $('#totalSub').textContent = 'Sin pagos todavía';
    }
    pintarMedio('#tQR', d.totales.QR);
    pintarMedio('#tNequi', d.totales.Nequi);
    $('#cQR').textContent = plural(d.cantidades.QR || 0, 'pago', 'pagos');
    $('#cNequi').textContent = plural(d.cantidades.Nequi || 0, 'pago', 'pagos');
    pintarRevisar();
  }

  /* ---------- avisos que M.A.X. no sumó porque no estaba seguro ---------- */
  function pintarRevisar() {
    const r = estado.data.porRevisar || 0, el = $('#alertaRevisar');
    el.hidden = !r;
    const desdeApp = DEMO || (estado.v || 0) >= 7.6;
    const clave = r + '|' + desdeApp;
    if (!r || el.dataset.clave === clave) return; // no se repinta igual cada 10 s
    el.dataset.clave = clave;
    const titulo = `<b>${plural(r, 'aviso del banco necesita', 'avisos del banco necesitan')} revisión</b>`;
    el.innerHTML = ICONOS.ojo + (desdeApp
      ? `<div class="alerta-txt">${titulo}M.A.X. no ${r === 1 ? 'lo' : 'los'} sumó porque no estaba seguro.</div><button class="btn btn-aviso" id="btnRevisar">${r === 1 ? 'Ver el aviso' : 'Ver los avisos'}</button>`
      : `<div class="alerta-txt">${titulo}Ábrelos en la hoja de Google, pestaña <i>Revisar</i>. Si es un pago, regístralo a mano aquí y escribe "listo" en la columna Resuelto.</div>`);
  }
  $('#alertaRevisar').addEventListener('click', e => { if (e.target.closest('#btnRevisar')) abrirRevisar(); });

  // El motivo que guarda el servidor, dicho para el que está en el mostrador
  function explicar(a) {
    if (/sospechoso/i.test(a.motivo)) return ['Puede ser un correo falso', 'No se pudo comprobar que lo mandó el banco. No entregues nada hasta ver la plata en la app del banco.'];
    if (/viejo/i.test(a.motivo)) return ['Llegó tarde', 'El correo llegó mucho después de la hora del pago.'];
    if (/repetido|segundo pago/i.test(a.motivo)) return ['Puede estar repetido', 'Ya había llegado un aviso igual. Mira en la app del banco si fue un pago o fueron dos.'];
    return ['No se entendió bien', 'Lee el aviso y mira en la app del banco si la plata entró.'];
  }
  let avisosLista = [];
  async function abrirRevisar() {
    const caja = $('#avisos');
    caja.innerHTML = '<div class="vacio">Cargando…</div>';
    abrirModal('#mRevisar');
    try { avisosLista = await api('revisar'); pintarAvisos(); }
    catch (err) { caja.innerHTML = `<div class="vacio"><b>No se pudo cargar</b>${esc(err.message)}</div>`; }
  }
  function pintarAvisos() {
    if (!avisosLista.length) { cerrarModales(); return; }
    $('#avisos').innerHTML = avisosLista.map(a => {
      const [titulo, detalle] = explicar(a), f = fecha(a.fecha), sumable = a.monto > 0 && !a.otroDia, ajeno = estado.cajero && /sospechoso/i.test(a.motivo);
      const extra = a.otroDia ? 'Ese día ya se cerró, así que no se puede sumar al total de hoy. Si la plata entró, anótalo aparte.'
        : !a.monto ? 'No se pudo leer el monto. Si la plata entró, regístrala a mano y después márcalo como visto.'
        : a.igual ? `Ojo: ya hay un pago de ${cop(a.monto)}, ${hora(fecha(a.igual.fecha))} (${a.igual.detalle || 'sin nombre'}). Si es el mismo, toca “No sumarlo”.` : '';
      return `
        <article class="aviso">
          <span class="aviso-motivo">${titulo}</span>
          ${a.monto ? `<div class="aviso-monto">${cop(a.monto)}</div>` : ''}
          <div class="aviso-quien">${esc(a.nombre || 'Aviso del banco')} · ${diaLargo(f)}, ${hora(f)}</div>
          <p>${detalle}</p>
          ${extra ? `<p class="aviso-ojo">${esc(extra)}</p>` : ''}
          <details><summary>Ver el texto del aviso</summary>${esc(a.texto)}</details>
          ${ajeno ? '<p class="aviso-ojo">Solo el dueño puede resolver este aviso. Avísale antes de entregar.</p>' : `<div class="aviso-botones">
            ${sumable ? `<button class="btn btn-primario" data-resolver="${esc(a.id)}" data-sumar="1">Sí entró, sumarlo</button>` : ''}
            <button class="btn btn-claro" data-resolver="${esc(a.id)}">${sumable ? 'No sumarlo' : 'Marcar como visto'}</button>
          </div>`}
        </article>`;
    }).join('');
  }
  $('#avisos').addEventListener('click', async e => {
    const b = e.target.closest('[data-resolver]'); if (!b) return;
    const a = avisosLista.find(x => x.id === b.dataset.resolver); if (!a) return;
    const sumar = !!b.dataset.sumar;
    if (sumar && /sospechoso/i.test(a.motivo) && !(await confirmar(`¿Ya viste los ${cop(a.monto)} en la app del banco?`, 'No se pudo comprobar que este aviso lo mandó el banco. Súmalo solo si la plata ya está en la cuenta.', 'Sí, ya la vi', true))) return;
    const botones = $$('#avisos button'); botones.forEach(x => x.disabled = true);
    try {
      aplicar(await api('resolver', { id: a.id, sumar }));
      avisosLista = avisosLista.filter(x => x !== a);
      toast(sumar ? cop(a.monto) + ' sumados' : 'Aviso resuelto');
      pintarAvisos();
    } catch (err) {
      toast(err.message);
      if (/ya estaba resuelto/.test(err.message)) { avisosLista = avisosLista.filter(x => x !== a); pintarAvisos(); cargar(false); }
      botones.forEach(x => x.disabled = false);
    }
  });

  // Busca en los pagos de la jornada abierta. Cada palabra tiene que estar: "silvia 157" → Silvia y 157 en el monto.
  // No importan tildes, mayúsculas ni puntos: 157.000, 157000 y $157.000 encuentran lo mismo.
  const sinTildes = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function coincide(p, texto) {
    const nombre = sinTildes(p.detalle || p.medio);
    return sinTildes(texto).split(/\s+/).filter(x => x && x !== '$').every(x =>
      /^\$?[\d.,]+$/.test(x) ? String(Math.round(p.monto)).includes(x.replace(/\D/g, '')) : nombre.includes(x));
  }
  // Lo que responde el servidor después de guardar, borrar o resolver algo desde aquí
  function aplicar(d) {
    estado.data = d;
    estado.conocidos = new Set(d.pagos.map(x => x.id));
    recordar(); pintarResumen(); if (estado.vista === 'pagos') pintarPagos();
  }
  function limpiarBusqueda() { estado.busca = ''; $('#inBuscar').value = ''; }

  function filaPago(p, clase, borrar) {
    const auto = p.origen !== 'manual';
    // "Transferencia · Silvia Gomez": el nombre va de primero y el tipo abajo (en el celular no cabían los dos)
    const [, tipo, quien] = String(p.detalle || '').match(/^(Transferencia|Bre-B)\s*·\s*(.+)$/i) || [null, '', p.detalle || p.medio];
    return `
        <div class="pago${clase}">
          <div class="pago-ico ${esc(p.medio)}">${ICONOS[p.medio] || ''}</div>
          <div class="pago-info">
            <div class="pago-nombre" title="${esc(p.detalle || p.medio)}">${esc(quien)}</div>
            <div class="pago-meta">${hora(fecha(p.fecha))} <span class="badge${auto ? ' auto' : ''}">${auto ? '✓ ' : ''}${ORIGEN[p.origen] || esc(p.origen)}</span>${tipo ? `<span class="pago-tipo">${esc(tipo)}</span>` : ''}</div>
          </div>
          <div class="pago-monto">+${cop(p.monto)}</div>${borrar ? `
          <button class="icon-btn pago-borrar" data-borrar="${esc(p.id)}" title="Eliminar" aria-label="Eliminar">${ICONOS.borrar}</button>` : ''}
        </div>`;
  }
  // Los que pasan el filtro (Todos, QR, Nequi) y el buscador
  const visibles = pagos => pagos.filter(p => (estado.filtro === 'Todos' || p.medio === estado.filtro) && (!estado.busca || coincide(p, estado.busca)));
  const encontrados = lista => estado.busca && lista.length > 1 ? `<div class="grupo">${lista.length} pagos encontrados, ${cop(lista.reduce((t, p) => t + p.monto, 0))} en total</div>` : '';

  function pintarPagos() {
    const d = estado.data; if (!d) return;
    const lista = visibles(d.pagos);
    $('#lista').classList.remove('dia');
    if (!lista.length && estado.busca && d.pagos.length) {
      $('#lista').innerHTML = `<div class="vacio"><b>Ningún pago con “${esc(estado.busca)}”${estado.filtro === 'Todos' ? '' : ' en ' + esc(estado.filtro)}</b>Aquí solo se busca en la jornada abierta. Prueba con el apellido o con el monto.</div>`;
      return;
    }
    if (!lista.length) {
      $('#lista').innerHTML = `<div class="vacio"><img src="assets/simbolo.webp" alt=""><b>${d.pagos.length ? 'Nada con este filtro' : 'Todavía no hay pagos'}</b>Los pagos por QR y Nequi van apareciendo aquí solitos.</div>`;
      return;
    }
    let html = encontrados(lista), grupoActual = '', nuevos = 0; // nuevos: cuántos entraron encima, para que los demás bajen ese tanto
    lista.forEach(p => {
      const g = diaLargo(fecha(p.fecha));
      if (g !== grupoActual) { html += `<div class="grupo">${g}</div>`; grupoActual = g; }
      const nuevo = estado.nuevosIds && estado.nuevosIds.has(p.id);
      if (nuevo) nuevos++;
      html += filaPago(p, nuevo ? ' nuevo' : nuevos ? ' baja" style="--k:' + nuevos : '', true);
    });
    $('#lista').innerHTML = html;
    estado.nuevosIds = null;
  }

  async function pintarHistorial() {
    if (estado.hist) dibujarHistorial(estado.hist); // lo último que se vio, mientras llega lo nuevo
    else $('#lista').innerHTML = '<div class="vacio">Cargando historial…</div>';
    try {
      estado.hist = await api('historial');
      if (estado.vista === 'historial' && !estado.dia) dibujarHistorial(estado.hist); // si ya volvieron a Pagos o abrieron un día, no se les pinta encima
    } catch (err) {
      if (estado.vista === 'historial' && !estado.dia && !estado.hist) $('#lista').innerHTML = `<div class="vacio"><b>No se pudo cargar</b>${esc(err.message)}</div>`;
    }
  }
  let histPintado = [];
  function dibujarHistorial(h) {
      histPintado = h; $('#lista').classList.remove('dia');
      if (!h.length) { $('#lista').innerHTML = `<div class="vacio"><img src="assets/simbolo.webp" alt=""><b>${estado.soloHoy ? 'Hoy no se ha cerrado la jornada' : 'Aún no hay cierres'}</b>${estado.soloHoy ? 'Con la clave de cajero solo se ven los cierres de hoy.' : 'Cuando cierres la primera jornada aparece aquí.'}</div>`; return; }
      const hoy = new Date();
      const hace7 = new Date(); hace7.setDate(hoy.getDate() - 7);
      let semana = 0, mes = 0;
      h.forEach(c => {
        const f = fecha(c.hasta);
        if (f >= hace7) semana += +c.total;
        if (f.getMonth() === hoy.getMonth() && f.getFullYear() === hoy.getFullYear()) mes += +c.total;
      });
      let html = estado.soloHoy ? '<div class="grupo">Cierres de hoy</div>' : `<div class="resumen-hist"><div><span>Últimos 7 días</span><b>${cop(semana)}</b></div><div><span>Este mes</span><b>${cop(mes)}</b></div></div>`;
      h.forEach((c, i) => {
        const f = fecha(c.hasta);
        html += `
          <div class="cierre-item" role="button" tabindex="0" data-dia="${i}">
            <div class="cierre-fecha"><b>${f.getDate()}</b><span>${MESES[f.getMonth()]}</span></div>
            <div class="cierre-info"><strong>${diaLargo(f)} · ${plural(+c.cantidad, 'pago', 'pagos')}${c.automatico ? ' <span class="badge">Automático</span>' : ''}</strong>QR ${cop(c.qr)} · Nequi ${cop(c.nequi)}</div>
            <div class="cierre-total">${cop(c.total)}</div>
            <svg class="cierre-ir" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>
          </div>`;
      });
      $('#lista').innerHTML = html;
  }

  /* ---------- un día cerrado: sus pagos, solo para mirar ---------- */
  const diasVistos = new Map(); // un día cerrado no cambia: si ya se abrió, sale de una
  let volverA = [0, 0];         // hasta dónde iba bajando el historial (en el PC baja la lista; en el celular, la página)
  function verControles() { $('#filtros').hidden = $('#cajaBuscar').hidden = estado.vista !== 'pagos' && !(estado.dia && estado.dia.pagos); }
  async function abrirDia(c) {
    volverA = [$('#lista').scrollTop, window.scrollY];
    const dia = estado.dia = { c, pagos: diasVistos.get(c.id) || null, error: '' };
    limpiarBusqueda(); ponerFiltro('Todos'); verControles(); pintarDia(); alComienzo();
    if (dia.pagos) return;
    try {
      dia.pagos = await api('cierre', { id: c.id });
      diasVistos.set(c.id, dia.pagos);
    } catch (err) {
      dia.error = /desconocida/i.test(err.message) ? 'Falta actualizar el servidor de este negocio para ver los pagos de días cerrados.' : err.message;
    }
    if (estado.dia === dia) { verControles(); pintarDia(); alComienzo(); }
  }
  // En el celular la que baja es la página: al cambiar lo que hay en la lista queda más abajo, o vuelve a donde estaba
  function alComienzo() {
    $('#lista').scrollTop = 0;
    const sobra = $('.lista-card').getBoundingClientRect().top - $('.topbar').offsetHeight - 8;
    if (sobra < 0) window.scrollBy(0, sobra);
  }
  function cerrarDia() {
    estado.dia = null; limpiarBusqueda(); ponerFiltro('Todos'); verControles();
    dibujarHistorial(estado.hist || histPintado); $('#lista').scrollTop = volverA[0]; window.scrollTo(0, volverA[1]);
    if (!estado.hist) pintarHistorial();
  }
  function pintarDia() {
    const { c, pagos, error } = estado.dia, f = fecha(c.hasta), fuera = fecha(c.desde).toDateString() !== f.toDateString();
    let html = `
      <div class="dia-cab">
        <button class="dia-volver" data-volver><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>Historial</button>
        <div class="dia-datos">
          <div><strong>${fechaLarga(f)}</strong>${plural(+c.cantidad, 'pago', 'pagos')} · QR ${cop(c.qr)} · Nequi ${cop(c.nequi)}</div>
          <b>${cop(c.total)}</b>
        </div>
        <button class="btn btn-claro" data-tiquete>Ver el tiquete</button>
      </div>`;
    if (error) html += `<div class="vacio"><b>No se pudieron cargar los pagos</b>${esc(error)}</div>`;
    else if (!pagos) html += '<div class="vacio">Cargando los pagos…</div>';
    else {
      const lista = visibles(pagos), suma = pagos.reduce((t, p) => t + p.monto, 0);
      if (pagos.length !== +c.cantidad || Math.round(suma) !== Math.round(c.total)) html += `<div class="dia-nota">El cierre quedó con ${plural(+c.cantidad, 'pago', 'pagos')} por ${cop(c.total)}, y en la hoja hay ${plural(pagos.length, 'pago', 'pagos')} por ${cop(suma)}.</div>`;
      html += encontrados(lista);
      let grupo = '';
      lista.forEach(p => {
        const g = diaLargo(fecha(p.fecha));
        if (fuera && g !== grupo) { html += `<div class="grupo">${g}</div>`; grupo = g; } // solo si el cierre junta más de un día
        html += filaPago(p, '', false);
      });
      if (!lista.length && pagos.length) html += `<div class="vacio"><b>${estado.busca ? `Ningún pago con “${esc(estado.busca)}”` : 'Nada con este filtro'}</b>Aquí solo se busca en este día.</div>`;
    }
    $('#lista').classList.add('dia');
    $('#lista').innerHTML = html;
  }
  $('#lista').addEventListener('click', e => {
    const fila = e.target.closest('[data-dia]');
    if (fila) abrirDia(histPintado[+fila.dataset.dia]);
    else if (e.target.closest('[data-volver]')) cerrarDia();
    else if (e.target.closest('[data-tiquete]') && estado.dia) {
      const { c, pagos } = estado.dia, n = m => pagos.filter(p => p.medio === m).length;
      ponerTiquete(pagos && pagos.length === +c.cantidad ? { ...c, cantidades: { QR: n('QR'), Nequi: n('Nequi') } } : c);
      abrirModal('#mCierre');
    }
  });
  $('#lista').addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-dia]')) { e.preventDefault(); e.target.click(); }
  });

  /* ---------- pestañas y filtros ---------- */
  if (window.matchMedia && matchMedia('(max-width: 680px)').matches) $('#inBuscar').placeholder = 'Buscar'; // en el celular no cabe completo
  $('#inBuscar').addEventListener('input', e => { estado.busca = e.target.value.trim(); pintarLista(); });
  $('#inBuscar').addEventListener('keydown', e => {
    if (e.key === 'Escape') { limpiarBusqueda(); pintarLista(); }
    if (e.key === 'Enter') e.target.blur(); // en el celular guarda el teclado
  });
  function verPestana(vista) {
    if (estado.dia) ponerFiltro('Todos');
    estado.vista = vista; estado.dia = null;
    limpiarBusqueda();
    $$('.tab').forEach(x => x.classList.toggle('on', x.dataset.vista === vista));
    verControles();
  }
  $$('.tab').forEach(t => t.addEventListener('click', () => {
    verPestana(t.dataset.vista);
    estado.vista === 'pagos' ? pintarPagos() : pintarHistorial();
  }));
  function ponerFiltro(f) { estado.filtro = f; $$('[data-filtro]').forEach(x => x.classList.toggle('on', x.dataset.filtro === f)); }
  function pintarLista() { estado.dia ? pintarDia() : pintarPagos(); }
  $$('[data-filtro]').forEach(c => c.addEventListener('click', () => { ponerFiltro(c.dataset.filtro); pintarLista(); }));
  $('#btnRefrescar').addEventListener('click', () => cargar(true));

  /* ---------- eliminar ---------- */
  $('#lista').addEventListener('click', async e => {
    const b = e.target.closest('[data-borrar]'); if (!b) return;
    const p = estado.data.pagos.find(x => x.id === b.dataset.borrar);
    if (!p || !(await confirmar(`¿Borrar el pago de ${cop(p.monto)}?`, `${p.detalle || p.medio}, ${hora(fecha(p.fecha))} Se resta del total y no se puede deshacer.`, 'Sí, borrar', true))) return;
    try {
      aplicar(await api('eliminar', { id: p.id }));
      toast('Pago borrado');
    } catch (err) { toast(err.message); }
  });

  /* ---------- modales ---------- */
  function abrirModal(id) { $(id).hidden = false; }
  function cerrarModales() { $$('.modal:not(#mConfirmar)').forEach(m => m.hidden = true); }
  $$('.modal:not(#mConfirmar)').forEach(m => m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-cerrar-modal]')) cerrarModales(); }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') responder ? responder(false) : cerrarModales(); });

  // Pregunta propia en vez de confirm(): la del navegador congela la página (no entran pagos ni habla Sam)
  let responder = null;
  function confirmar(titulo, texto, si, peligro) {
    if (responder) responder(false);
    const m = $('#mConfirmar'), bSi = $('#mConfirmar [data-si]'), foco = document.activeElement;
    $('#cTitulo').textContent = titulo; $('#cTexto').textContent = texto; $('#cTexto').hidden = !texto;
    bSi.textContent = si; bSi.className = 'btn ' + (peligro ? 'btn-peligro' : 'btn-primario');
    m.hidden = false;
    (peligro ? $('#mConfirmar [data-no]') : bSi).focus();
    return new Promise(listo => {
      responder = v => { responder = null; m.hidden = true; try { foco.focus({ preventScroll: true }); } catch (e) {} listo(v); };
    });
  }
  $('#mConfirmar').addEventListener('click', e => {
    if (!responder) return;
    if (e.target.closest('[data-si]')) responder(true);
    else if (e.target.id === 'mConfirmar' || e.target.closest('[data-no]')) responder(false);
  });

  let medioManual = ''; // sin escoger: el botón ya no dice Nequi, y así nadie guarda uno del banco como Nequi
  function elegirMedio(m) {
    medioManual = m;
    $$('[data-medio]').forEach(x => x.classList.toggle('on', x.dataset.medio === m));
    $('#mTitulo').textContent = 'Registrar pago' + (m ? ' ' + m : '');
  }
  $$('[data-medio]').forEach(c => c.addEventListener('click', () => elegirMedio(c.dataset.medio)));
  $$('[data-accion="agregar"]').forEach(b => b.addEventListener('click', () => {
    $('#inMonto').value = ''; $('#inDetalle').value = ''; elegirMedio('');
    abrirModal('#mAgregar');
    setTimeout(() => $('#inMonto').focus(), 60);
  }));
  const montoActual = () => Number($('#inMonto').value.replace(/\D/g, '')) || 0;
  $('#inMonto').addEventListener('input', e => {
    const n = montoActual();
    e.target.value = n ? n.toLocaleString('es-CO') : '';
  });
  $$('[data-suma]').forEach(c => c.addEventListener('click', () => {
    $('#inMonto').value = (montoActual() + Number(c.dataset.suma)).toLocaleString('es-CO');
  }));
  $('#inDetalle').addEventListener('keydown', e => { if (e.key === 'Enter') $('#btnGuardar').click(); });
  $('#inMonto').addEventListener('keydown', e => { if (e.key === 'Enter') $('#btnGuardar').click(); });
  // Si el servidor se demora y se vuelve a tocar "Guardar", va con la misma referencia y no queda doble.
  let intento = null;
  function referencia(clave) {
    if (!intento || intento.clave !== clave || Date.now() - intento.t > 180000)
      intento = { clave, t: Date.now(), ref: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10) };
    return intento.ref;
  }
  $('#btnGuardar').addEventListener('click', async () => {
    const monto = montoActual();
    if (!monto) return toast('Escribe el monto');
    if (!medioManual) return toast('Escoge si llegó por Nequi o por QR');
    // Un cero de más es el error más común: los montos grandes se confirman
    if (monto >= 1000000) {
      if (!(await confirmar(`¿Registrar ${cop(monto)}?`, 'Es más de un millón. Revisa que no sobre un cero.', 'Sí, registrar'))) return;
    }
    const btn = $('#btnGuardar'); btn.disabled = true;
    try {
      const detalle = $('#inDetalle').value.trim();
      const d = await api('agregar', { medio: medioManual, monto, detalle, ref: referencia([medioManual, monto, detalle].join('|')) });
      intento = null; limpiarBusqueda(); // que se vea el que se acaba de guardar
      aplicar(d);
      cerrarModales(); toast('Pago de ' + cop(monto) + ' guardado');
    } catch (err) { toast(err.message); }
    finally { btn.disabled = false; }
  });

  /* ---------- cierre ---------- */
  let ultimoCierre = null;
  $$('[data-accion="cerrar"]').forEach(b => b.addEventListener('click', () => {
    const d = estado.data;
    if (!d || !d.cantidad) return toast('No hay pagos para cerrar');
    $('#cierrePreview').innerHTML = `
      <div class="fila"><span>QR · ${plural(d.cantidades.QR || 0, 'pago', 'pagos')}</span><b>${cop(d.totales.QR)}</b></div>
      <div class="fila"><span>Nequi · ${plural(d.cantidades.Nequi || 0, 'pago', 'pagos')}</span><b>${cop(d.totales.Nequi)}</b></div>
      <div class="fila total"><span>Total</span><span>${cop(d.total)}</span></div>`;
    $('#cierreConfirmar').hidden = false; $('#cierreResultado').hidden = true;
    abrirModal('#mCierre');
  }));
  $('#btnConfirmarCierre').addEventListener('click', async () => {
    const btn = $('#btnConfirmarCierre'); btn.disabled = true; btn.textContent = 'Cerrando…';
    if (!cierreDudoso) porCerrar = { total: estado.data.total, cantidad: estado.data.cantidad };
    try {
      mostrarCierre(await api('cerrar'));
    } catch (err) {
      // Pudo haber cerrado y perderse solo la respuesta (internet lento o caído): se busca ese cierre
      const perdido = !err.servidor || (cierreDudoso && /No hay pagos/.test(err.message));
      if (perdido) { cierreDudoso = true; btn.textContent = 'Revisando si quedó cerrada…'; }
      const c = perdido && await buscarCierre(porCerrar);
      if (c) mostrarCierre(c);
      else toast(err.servidor ? err.message : 'No hay conexión. Cuando vuelva el internet, toca otra vez “Sí, cerrar jornada”.');
    }
    finally { btn.disabled = false; btn.textContent = 'Sí, cerrar jornada'; }
  });
  let cierreDudoso = false, porCerrar = null;
  // Es el de ahora si se cerró hace menos de 10 min, o si suma lo mismo que se estaba cerrando (por si el reloj del equipo está corrido)
  async function buscarCierre(esperado) {
    for (const espera of [1000, 4000]) {
      await new Promise(r => setTimeout(r, espera));
      try {
        const [c] = await api('historial');
        const reciente = c && !c.automatico && (Math.abs(Date.now() - fecha(c.cerrado)) < 10 * 60000
          || (esperado && +c.total === esperado.total && +c.cantidad === esperado.cantidad));
        if (reciente && !(ultimoCierre && ultimoCierre.id === c.id)) return c;
        if (c) return null; // el servidor respondió y no hay cierre nuevo: de verdad no cerró
      } catch (e) {}
    }
    return null;
  }
  let enTiquete = null; // el que se ve en la ventana: el recién cerrado o uno viejo abierto desde el Historial
  function ponerTiquete(c) {
      enTiquete = c;
      const f = fecha(c.cerrado || c.hasta), cuantos = m => c.cantidades ? ' · ' + plural(c.cantidades[m] || 0, 'pago', 'pagos') : '';
      $('#ticket').innerHTML = `
        <img class="solo-claro" src="assets/logo.webp" alt="${esc(CFG.negocio)}">
        <img class="solo-oscuro" src="assets/logo-blanco.webp" alt="${esc(CFG.negocio)}">
        <div class="check">${ICONOS.check}</div>
        <div class="t-titulo">Jornada cerrada</div>
        <div class="t-fecha">${fechaLarga(f)} · ${hora(f)}<br>Desde ${hora(fecha(c.desde))} hasta ${hora(fecha(c.hasta))}</div>
        <div class="filas">
          <div class="fila"><span>QR${cuantos('QR')}</span><b>${cop(c.qr)}</b></div>
          <div class="fila"><span>Nequi${cuantos('Nequi')}</span><b>${cop(c.nequi)}</b></div>
          <div class="fila total"><span>Total</span><span>${cop(c.total)}</span></div>
        </div>`;
      $('#cierreConfirmar').hidden = true; $('#cierreResultado').hidden = false;
  }
  function mostrarCierre(c) {
      ultimoCierre = c; cierreDudoso = false; cambios++; estado.firma = null; estado.hist = null;
      ponerTiquete(c);
      estado.conocidos = new Set(); limpiarBusqueda();
      cargar(false);
  }
  $('#btnWhatsApp').addEventListener('click', () => {
    const c = enTiquete; if (!c) return;
    const f = fecha(c.cerrado || c.hasta), n = m => c.cantidades ? ` (${c.cantidades[m] || 0})` : '';
    const txt = `*Cierre ${CFG.negocio}*\n${f.getDate()} ${MESES[f.getMonth()]} ${f.getFullYear()} · ${hora(f)}\n\n` +
      `QR: ${cop(c.qr)}${n('QR')}\nNequi: ${cop(c.nequi)}${n('Nequi')}\n\n*Total: ${cop(c.total)}* · ${plural(c.cantidad, 'pago', 'pagos')}`;
    window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank');
  });
  $('#btnImprimir').addEventListener('click', () => window.print());

  /* ---------- avisos con la app en segundo plano ---------- */
  const TITULO = document.title;
  let sinVer = 0;
  function avisoTitulo(n) { sinVer += n; document.title = `(${sinVer}) Nuevo pago · ${TITULO}`; }
  function quitarAvisoTitulo() { sinVer = 0; document.title = TITULO; }
  // Notificación del computador (Windows/Mac) si la ventana está tapada o minimizada
  function notificar(nuevos) {
    try {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      nuevos.slice(0, 3).forEach(p => {
        const n = new Notification(`Llegó ${cop(p.monto)} por ${p.medio}`, { body: p.detalle || CFG.negocio || '', icon: 'assets/icono-192.png', tag: String(p.id) });
        n.onclick = () => { try { window.focus(); } catch (e) {} n.close(); };
      });
    } catch (e) {}
  }
  // En el PC (no en celular/tablet), el primer clic pide permiso para esas notificaciones
  document.addEventListener('click', () => {
    try {
      if (DEMO || !('Notification' in window) || Notification.permission !== 'default') return;
      if (window.matchMedia && matchMedia('(pointer: coarse)').matches) return;
      Notification.requestPermission();
    } catch (e) {}
  }, { once: true });

  /* ---------- toasts y sonido ---------- */
  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => { t.classList.add('saliendo'); setTimeout(() => t.remove(), 300); }, 2600);
  }
  function toastPago(p) {
    const t = document.createElement('div');
    t.className = 'toast pago-toast';
    t.innerHTML = `<div class="t-ico" style="background:var(--${p.medio === 'QR' ? 'qr' : 'nequi'})">${ICONOS[p.medio]}</div><div><b>Llegó ${cop(p.monto)} por ${esc(p.medio)}</b><small>${esc(p.detalle || '')}</small></div>`;
    $('#toasts').appendChild(t);
    setTimeout(() => { t.classList.add('saliendo'); setTimeout(() => t.remove(), 300); }, 6000);
  }

  let audio;
  function sonar() {
    if (estado.sonido === 'no') return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const t0 = audio.currentTime;
      [[880, 0], [1320, .12]].forEach(([f, d]) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0, t0 + d);
        g.gain.linearRampToValueAtTime(.25, t0 + d + .02);
        g.gain.exponentialRampToValueAtTime(.001, t0 + d + .45);
        o.connect(g).connect(audio.destination);
        o.start(t0 + d); o.stop(t0 + d + .5);
      });
    } catch (e) {}
  }
  /* Sam, la voz de M.A.X. Es la voz que trae el navegador o el equipo leyendo un texto: no oye ni graba nada.
     - Nunca dice el monto: lo oiría todo el que esté en el local. Solo nombre y apellido.
     - Por eso siempre manda a mirar la pantalla: el monto se confirma ahí, no de oído.
     - Solo habla de pagos que ya se sumaron, nunca de los que están por revisar. */
  const hayVoz = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  const VOCES_MUJER = ['Salome', 'Ximena', 'Soledad', 'Jimena', 'Dalia', 'Paloma', 'Google español de Estados Unidos',
    'Paulina', 'Angelica', 'Sabina', 'Camila', 'Andrea', 'Catalina', 'Elena', 'Elvira', 'Helena', 'Mónica', 'Marisol', 'Laura'];
  const VOCES_HOMBRE = /Gonzalo|Carlos|Jorge|Juan|Raul|Raúl|Pablo|Diego|Alvaro|Álvaro|Alonso|^Google español$/i;
  function vozEspanol() {
    const v = speechSynthesis.getVoices(), es = v.filter(x => /^es/i.test(x.lang));
    let voz;
    for (const n of VOCES_MUJER) if ((voz = es.find(x => x.name.includes(n)))) break;
    voz = voz || es.find(x => !VOCES_HOMBRE.test(x.name)) || es[0];
    return { hay: !v.length || es.length > 0, voz };
  }
  // "Bre-B · Santiago - Guzman Morales" → "Santiago Guzman Morales". Llega hasta 3 palabras porque no se sabe si
  // la segunda es otro nombre o el apellido, y no corta en "de", "la"… ("Maria De La Cruz" se dice completo).
  function nombreVoz(p) {
    const n = String(p.detalle || '').replace(/^(Transferencia|Bre-B|Consignación)\s*·\s*/i, '').trim();
    if (/^consignaci/i.test(p.detalle || '') || /^(pago|bre-b|consignaci|registro)/i.test(n)) return '';
    const todas = n.replace(/\./g, '').split(/\s+/).filter(x => /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ']+$/.test(x));
    const dicho = []; let cuenta = 0;
    for (const x of todas) {
      dicho.push(x);
      if (!/^(de|del|la|las|los|y)$/i.test(x)) cuenta++;
      if (cuenta === 3 || (dicho.length >= 3 && cuenta >= 2 && !/^(de|del|la|las|los|y)$/i.test(x))) break;
    }
    return dicho.join(' ');
  }
  function fraseVoz(nuevos) {
    if (nuevos.length > 3) return `Llegaron ${nuevos.length} pagos. Revise los montos en la pantalla.`;
    return nuevos.map(p => { const n = nombreVoz(p); return `Pago recibido${n ? ' de ' + n : ''}.`; }).join(' ')
      + (nuevos.length > 1 ? ' Revise los montos en la pantalla.' : ' Revise el monto en la pantalla.');
  }
  function hablar(nuevos, frase) {
    if (estado.sonido !== 'voz' || !hayVoz) return;
    try {
      const { hay, voz } = vozEspanol();
      if (!hay) return; // un computador sin voz en español lo leería en inglés: mejor solo el sonido
      const u = new SpeechSynthesisUtterance(frase || fraseVoz(nuevos));
      u.lang = voz ? voz.lang : 'es-CO'; if (voz) u.voice = voz;
      setTimeout(() => { try { speechSynthesis.speak(u); } catch (e) {} }, 650); // después del "tin"
    } catch (e) {}
  }
  if (hayVoz) try { speechSynthesis.getVoices(); } catch (e) {} // algunos navegadores las cargan a la segunda

  const SONIDOS = { voz: ['voz', 'Sam avisa con voz'], si: ['campana', 'Solo sonido'], no: ['silencio', 'En silencio'] };
  function pintarSonido() {
    const [icono, texto] = SONIDOS[estado.sonido];
    $('#btnSonido').innerHTML = ICONOS[icono];
    $('#btnSonido').title = texto; $('#btnSonido').setAttribute('aria-label', 'Sonido: ' + texto);
  }
  $('#btnSonido').addEventListener('click', () => {
    const orden = hayVoz ? ['voz', 'si', 'no'] : ['si', 'no'];
    estado.sonido = orden[(orden.indexOf(estado.sonido) + 1) % orden.length];
    guardar('sonido2', estado.sonido);
    if (hayVoz) try { speechSynthesis.cancel(); } catch (e) {}
    pintarSonido(); toast(SONIDOS[estado.sonido][1]); sonar(); hablar(null, 'Hola, soy Sam. Voy a avisar cuando entre un pago.');
  });
  // iOS/Chrome exigen un toque antes de permitir sonido. Si la app se abrió o se recargó sola, se avisa.
  function pedirToque() {
    const ua = navigator.userActivation;
    if (!ua || ua.hasBeenActive || estado.sonido === 'no') return;
    $('#toque').innerHTML = ICONOS[estado.sonido === 'voz' ? 'voz' : 'campana'] + `<span>${estado.sonido === 'voz' ? 'Toca la pantalla para que Sam pueda avisar' : 'Toca la pantalla para activar el sonido'}</span>`;
    $('#toque').hidden = false;
  }
  document.addEventListener('keydown', () => { $('#toque').hidden = true; });
  document.addEventListener('pointerdown', () => {
    $('#toque').hidden = true;
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume(); } catch (e) {}
  });

  /* ---------- arranque ---------- */
  if (DEMO) { estado.token = 'demo'; iniciarApp(); }
  else if (estado.token) iniciarApp();
  else mostrarLogin();
})();
