// Runs in the isolated world: the only part that can use chrome.* APIs.
// Passes settings and popup commands to the page-world script.
const DEFAULTS = { after: 'leave', gesture: true };

function send(message) {
  window.postMessage({ source: 'thanos-bridge', ...message }, '*');
}

async function sendConfig() {
  const config = await chrome.storage.local.get(DEFAULTS);
  send({ type: 'config', base: chrome.runtime.getURL(''), config });
}

window.addEventListener('message', (event) => {
  if (event.source === window && event.data?.source === 'thanos-page') sendConfig();
});
chrome.storage.onChanged.addListener(sendConfig);
chrome.runtime.onMessage.addListener((message) => {
  send({ type: 'command', command: message.command });
});
sendConfig();
