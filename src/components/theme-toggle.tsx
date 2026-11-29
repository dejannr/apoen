'use client';

export default function ThemeToggle() {
  function toggleTheme() {
    const root = document.documentElement;
    const theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f5f5f5' : '#0a0a0a');
    try { localStorage.setItem('apoen-theme', theme); } catch { /* Theme still applies for this visit. */ }
  }

  return <button className="theme-toggle" type="button" onClick={toggleTheme} aria-label="Promeni temu" title="Promeni temu">
    <span className="theme-toggle-dark" aria-hidden="true">☾</span>
    <span className="theme-toggle-light" aria-hidden="true">☀</span>
    <span className="theme-toggle-label">Tema</span>
  </button>;
}
