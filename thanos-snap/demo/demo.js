const video = document.querySelector('video');
const status = document.getElementById('status');

navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } }).then((stream) => {
  video.srcObject = stream;
  document.querySelector('[aria-label="Leave call"]').addEventListener('click', () => {
    stream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
    status.textContent = 'You left the meeting. Reload to rejoin.';
  });
}).catch((error) => { status.textContent = `Camera error: ${error.message}`; });
