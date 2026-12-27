const button = document.querySelector('.hamburger');
const navigation = document.querySelector('.main__nav');

function toggleMenu(open) {
  button.setAttribute('aria-expanded', String(open));
  navigation.classList.toggle('nav-show', open);
  button.classList.toggle('change', open);
  document.querySelector('.mobile-nabar__logo').classList.toggle('change', open);
}

button.addEventListener('click', () => toggleMenu(button.getAttribute('aria-expanded') !== 'true'));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && navigation.classList.contains('nav-show')) {
    toggleMenu(false);
    button.focus();
  }
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      navigation.classList.contains('nav-show') || event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const direction = event.key === 'ArrowLeft' ? 'next' : 'prev';
  const link = document.querySelector('.painting-nav a[rel="' + direction + '"]');
  if (link) {
    event.preventDefault();
    link.click();
  }
});
