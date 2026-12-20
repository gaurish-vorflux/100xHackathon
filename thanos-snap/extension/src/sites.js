// Clicking the meeting's own buttons. These depend on each site's markup.
(() => {
  const ns = (globalThis.__thanos ||= {});

  const visible = (element) => element.getClientRects().length > 0;
  const bySelector = (selector) => [...document.querySelectorAll(selector)].find(visible);
  const byText = (pattern) =>
    [...document.querySelectorAll('button, [role="button"], [role="menuitem"]')]
      .find((element) => visible(element) && pattern.test(element.textContent.trim()));

  const LEAVE = [
    'button[aria-label="Leave call"]', // Google Meet
    '#hangup-button', '[data-tid="hangup-main-btn"]', '[data-tid="hangup-button"]', // Teams
    '.footer__leave-btn-container button', 'button[aria-label="Leave"]', // Zoom web
  ].join(', ');

  const CAMERA_OFF = [
    '[aria-label^="Turn off camera"]',
    '[aria-label^="stop my video" i]', '[aria-label^="stop sending my video" i]',
    '#video-button[aria-pressed="true"]', '#video-button[data-state="video"]',
  ].join(', ');

  // Returns true if the leave button was found and clicked.
  ns.leaveMeeting = () => {
    const button = bySelector(LEAVE);
    if (!button) return false;
    button.click();
    // Hosts get asked a second question. Only ever pick the "just me" answer.
    let tries = 0;
    const confirm = setInterval(() => {
      const choice = byText(/^(just leave the (call|meeting)|leave meeting)$/i);
      if (choice) choice.click();
      if (choice || ++tries > 10) clearInterval(confirm);
    }, 250);
    return true;
  };

  ns.turnCameraOff = () => {
    const button = bySelector(CAMERA_OFF);
    button?.click();
    return Boolean(button);
  };
})();
