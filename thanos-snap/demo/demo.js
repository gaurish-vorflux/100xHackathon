const video = document.querySelector('video');
const status = document.getElementById('status');
const message = document.getElementById('message');
const leave = document.getElementById('leave');
const retry = document.getElementById('retry');

function finish(text, action) {
  video.srcObject?.getTracks().forEach(track => track.stop());
  video.srcObject = null;
  leave.disabled = true;
  status.textContent = text;
  message.hidden = false;
  retry.textContent = action;
  retry.hidden = false;
}
async function join() {
  retry.hidden = true;
  status.textContent = 'Starting your camera…';
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width:1280, height:720 } });
    await video.play();
    message.hidden = true;
    leave.disabled = false;
  } catch {
    finish('Camera unavailable. Allow camera access and try again.', 'Retry');
  }
}
leave.onclick = () => finish('You left the meeting.', 'Rejoin');
retry.onclick = join;
window.addEventListener('pagehide', () => finish('Camera off', 'Rejoin'));
join();
