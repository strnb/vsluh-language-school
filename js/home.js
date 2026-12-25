// Главная страница. В первой части — только поведение адаптивного меню;
// загрузка каталогов подключается сюда следующими частями.

const menu = document.querySelector('#mainNav');
const header = document.querySelector('.site-header');

if (menu && header) {
  header.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      if (!menu.classList.contains('show') || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
        return;
      }
      // Сначала меню должно закрыться: иначе прокрутка считается по ещё высокой шапке.
      event.preventDefault();
      const href = link.getAttribute('href');
      menu.addEventListener('hidden.bs.collapse', () => {
        const target = document.getElementById(href.slice(1));
        if (target) {
          const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
          window.history.pushState(null, '', href);
          target.scrollIntoView({ behavior, block: 'start' });
        }
      }, { once: true });
      bootstrap.Collapse.getOrCreateInstance(menu, { toggle: false }).hide();
    });
  });
}
