// Cosmetic only: shows the email as coming from the fake HR instead of "me".
(() => {
  const MARK = 'Helixar';
  const NAME = 'AURA · Helixar HR';
  const rename = (el) => {
    if (el.textContent !== NAME) el.textContent = NAME;
  };

  setInterval(() => {
    for (const row of document.querySelectorAll('tr.zA')) {
      if (row.textContent.includes(MARK)) row.querySelectorAll('.yW span[email]').forEach(rename);
    }
    const subject = document.querySelector('h2.hP');
    if (subject?.textContent.includes(MARK)) document.querySelectorAll('span.gD').forEach(rename);
  }, 700);
})();
