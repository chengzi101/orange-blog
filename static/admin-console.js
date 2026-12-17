// Keep the active section visible when the navigation scrolls horizontally.
(() => {
  const nav = document.querySelector('.admin-nav');
  if (!nav) return;
  function reveal(link) {
    if (!link || nav.scrollWidth <= nav.clientWidth) return;
    const navBox = nav.getBoundingClientRect();
    const box = link.getBoundingClientRect();
    if (box.left < navBox.left || box.right > navBox.right - 18) {
      nav.scrollLeft += box.left - navBox.left - (nav.clientWidth - box.width) / 2;
    }
  }
  const game = nav.querySelector('.game-nav');
  game?.addEventListener('toggle', () => {
    if (game.open) reveal(game.querySelector('[aria-current]') || game.querySelector('a'));
  });
  const current = nav.querySelector('[aria-current]');
  reveal(current);
  window.addEventListener('resize', () => reveal(current));
})();
