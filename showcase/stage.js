const demos = [
  ['kundli', 'Git Kundli', 'Find your coding soulmate in 36 gunas.', '/kundli/'],
  ['drama', 'Saas Bahu Cam', 'Give a video call the full TV serial treatment.', '/showcase/camera.html'],
  ['hr', 'Laid Off Simulator', 'Negotiate with an AI from HR in 2035.', '/showcase/layoff.html'],
  ['charm', 'Limbu Mirchi', 'Keep the evil eye off your GitHub repo.', '/showcase/charm.html'],
  ['gym', 'Cancel Karo', 'Try to quit the gym. Good luck.', '/cancel-karo/index.html?stage'],
  [
    'station',
    'Railway Calendar',
    'Hear your meetings arrive at the station.',
    '/railway-calendar/static/index.html?stage',
  ],
  ['snap', 'Thanos Snap', 'Turn to dust and leave the call.', '/showcase/camera.html?snap'],
];
const $ = (selector) => document.querySelector(selector);
const menu = $('dialog');
let current;
function launch() {
  current = Math.max(
    0,
    demos.findIndex(([key]) => key === location.hash.slice(1)),
  );
  const [, title, , src] = demos[current];
  document.title = title + ' · 100x Hackathon';
  const frame = document.createElement('iframe');
  frame.title = title;
  frame.allow = 'camera; fullscreen; autoplay';
  frame.onload = () => {
    frame.contentWindow.addEventListener('keydown', shortcuts);
    frame.contentWindow.focus();
  };
  frame.src = src;
  $('main').replaceChildren(frame);
  for (const container of [$('#track'), $('nav')]) {
    [...container.children].forEach((button, index) => {
      if (index === current) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
  }
  $('#prev').disabled = !current;
  $('#prev').title = demos[current - 1]?.[1] || 'First demo';
  $('#next').title = demos[(current + 1) % demos.length][1] + ' (→)';
  $('#next span').textContent = current === demos.length - 1 ? 'Start over' : 'Next demo';
}
function go(index) {
  menu.close();
  if (index === current) return $('iframe').contentWindow.focus();
  location.hash = demos[index][0];
}
function shortcuts(event) {
  if (
    event.defaultPrevented ||
    event.repeat ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey ||
    event.target.closest('input,textarea,select,[contenteditable]') ||
    (event.target.ownerDocument.querySelector('dialog[open]') && !menu.open)
  )
    return;
  const key = event.key.toLowerCase();
  if (menu.open && /^[1-7]$/.test(key)) return go(+key - 1);
  if (key === 'd') return menu.open ? menu.close() : $('#open').click();
  if (menu.open) return;
  if (key === 'arrowright' && event.target.ownerDocument.querySelector('#helixar-call')) return;
  const control = { arrowleft: '#prev', arrowright: '#next', r: '#reset', f: '#full' }[key];
  if (control) {
    event.preventDefault();
    $(control).click();
  }
}
demos.forEach(([, title, caption], i) => {
  const item = document.createElement('button');
  item.onclick = () => go(i);
  item.innerHTML = '<kbd>' + (i + 1) + '</kbd><div><b>' + title + '</b><small>' + caption + '</small></div>';
  $('nav').append(item);
  const step = document.createElement('button');
  step.setAttribute('aria-label', title);
  step.title = title;
  step.onclick = item.onclick;
  $('#track').append(step);
});
$('#open').onclick = () => {
  menu.showModal();
  $('nav [aria-current]').focus();
};
$('#close').onclick = () => menu.close();
menu.onclick = (event) => {
  const box = menu.getBoundingClientRect();
  if (
    event.clientX < box.left ||
    event.clientX > box.right ||
    event.clientY < box.top ||
    event.clientY > box.bottom
  )
    menu.close();
};
$('#prev').onclick = () => go(current - 1);
$('#next').onclick = () => go((current + 1) % demos.length);
$('#reset').onclick = launch;
$('#full').hidden = !document.fullscreenEnabled;
$('#full').onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
window.addEventListener('hashchange', launch);
window.addEventListener('keydown', shortcuts);
launch();
