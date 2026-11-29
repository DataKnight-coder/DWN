// Admin shell behaviour shared by the growth and community admin pages:
// time-of-day greeting, today's date, active section in the sidebar, phone menu.
const hour = new Date().getHours();
const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
document.querySelectorAll('[data-greeting]').forEach(el => { el.textContent = `${part}, Dr. Hauwa`; });
document.querySelectorAll('[data-today]').forEach(el => {
  el.textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
});

const sidebar = document.getElementById('sidebar');
const menu = document.querySelector('[data-menu]');
function setMenu(open) {
  document.body.classList.toggle('menu-open', open);
  menu?.setAttribute('aria-expanded', String(open));
}
menu?.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
sidebar?.addEventListener('click', event => { if (event.target.closest('a')) setMenu(false); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') setMenu(false); });
document.addEventListener('click', event => {
  if (document.body.classList.contains('menu-open') && !event.target.closest('#sidebar,[data-menu]')) setMenu(false);
});

// Highlight the section currently in view (or the current page for page links).
const links = [...(sidebar?.querySelectorAll('a[href]') || [])];
links.forEach(link => { if (link.getAttribute('href') === location.pathname) link.classList.add('active'); });
const sectionLinks = links.filter(link => link.getAttribute('href').startsWith('#'));
const targets = sectionLinks.map(link => document.querySelector(link.getAttribute('href'))).filter(Boolean);
if ('IntersectionObserver' in window && targets.length) {
  const observer = new IntersectionObserver(entries => {
    const visible = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (!visible) return;
    sectionLinks.forEach(link => link.classList.toggle('active', link.getAttribute('href') === `#${visible.target.id}`));
  }, { rootMargin: '-20% 0px -70% 0px' });
  targets.forEach(target => observer.observe(target));
}
