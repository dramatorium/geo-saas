/* Landing tema başlatma — render'dan ÖNCE (flash önler). Default light; geo_proto_theme korunur.
   CSP script-src 'self' için inline değil harici. */
(() => { try { document.documentElement.dataset.theme = localStorage.getItem('geo_proto_theme') || 'light'; } catch { document.documentElement.dataset.theme = 'light'; } })();
