/* Tema başlatma — render'dan ÖNCE çalışır (flash önler). Marka dili light-varsayılan;
   kayıtlı tercih (geo_theme) korunur. CSP script-src 'self' için inline değil harici. */
(() => {
  try {
    const saved = localStorage.getItem('geo_theme');
    const theme = saved || 'light';
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle('dark', theme === 'dark');
  } catch {
    document.documentElement.dataset.theme = 'light';
  }
})();
