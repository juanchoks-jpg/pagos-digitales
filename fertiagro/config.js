// ===== CONFIGURACIÓN DEL NEGOCIO =====
// Esto es lo único que cambia entre Fertiagro y otro negocio.
window.APP_CONFIG = {
  negocio: 'Fertiagro',
  marca: 'fertiagro',          // colores en styles.css → [data-marca="fertiagro"]

  // Pega aquí la URL de la Aplicación web de Apps Script (termina en /exec).
  // Si lo dejas vacío, la app abre en MODO DEMO con datos de prueba.
  API_URL: 'https://script.google.com/macros/s/AKfycbwzECNimNA9m3K3V9wgZD0_Lq6jBmiH_g5H7hL6DwHDVIf7oaia6CdkZygYQRLxsBop6A/exec',

  refrescoSeg: 15,             // cada cuánto se actualiza sola
  letrasPorRenglon: 48,        // ancho del tiquete impreso (probado en su impresora DigitalPOS el 31 dic 2026)
};
