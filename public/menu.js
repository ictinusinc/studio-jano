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
});
