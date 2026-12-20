const after = document.getElementById('after');
const gesture = document.getElementById('gesture');

chrome.storage.local.get({ after: 'leave', gesture: true }).then((config) => {
  after.value = config.after;
  gesture.checked = config.gesture;
});
after.addEventListener('change', () => chrome.storage.local.set({ after: after.value }));
gesture.addEventListener('change', () => chrome.storage.local.set({ gesture: gesture.checked }));

for (const button of document.querySelectorAll('[data-command]')) {
  button.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.tabs.sendMessage(tab.id, { command: button.dataset.command }).catch(() => {});
    window.close();
  });
}
