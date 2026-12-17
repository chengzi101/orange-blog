(() => {
  const openMenu = () => document.querySelector('.article-more[open]');

  document.addEventListener('toggle', event => {
    const menu = event.target;
    if (!menu.matches('.article-more[open]')) return;
    const trigger = menu.querySelector('summary').getBoundingClientRect();
    const spaceBelow = window.innerHeight - trigger.bottom;
    menu.classList.toggle('open-above', spaceBelow < menu.lastElementChild.offsetHeight + 12 && trigger.top > spaceBelow);
  }, true);

  document.addEventListener('click', event => {
    const menu = openMenu();
    if (menu && !menu.contains(event.target) && !event.target.closest('#admin-confirm-dialog')) {
      menu.open = false;
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    const menu = openMenu();
    if (menu) {
      menu.open = false;
      menu.querySelector('summary').focus();
    }
  });
})();
