// Standalone stage data. No device calendar permission or Python process required.
export function openStation(onAir) {
  const origin = Math.floor(Date.now() / 60000) * 60;
  const schedule = [
    [3, 'Hackathon demo', 'हैकाथॉन डेमो', '100x Hackathon'],
    [12, 'Emergency sync with HR', 'एच आर के साथ इमरजेंसी मीटिंग', 'Work'],
    [45, 'Chai with the team', 'टीम के साथ चाय', 'Personal'],
    [105, 'Cancel gym membership', 'जिम की मेंबरशिप कैंसल करना', 'Personal'],
  ].map(([minutes, name, hi, calendar], id) =>
    ({ id, name, hi, calendar, start: origin + minutes * 60 }));
  const data = { lang: 'both', muted: false, demo: true, log: [], accounts: [] };

  const speech = window.speechSynthesis;
  let audio, timer, sequence = 0;
  speech?.getVoices(); // Ask the browser to populate the voice list before the first click.

  function board() {
    const now = Date.now() / 1000;
    const events = schedule.filter(e => e.start + 1800 > now).map(e => {
      const left = e.start - now;
      const status = left <= 0 ? 'IN PROGRESS' : left <= 300 ? 'STARTING SOON' : left <= 900 ? 'SOON' : 'UPCOMING';
      return { ...e, status };
    });
    return { ...data, events };
  }

  function stop() {
    sequence++;
    clearTimeout(timer);
    speech?.cancel();
    audio?.close().catch(() => {});
    audio = null;
    onAir(null);
  }
  window.addEventListener('pagehide', stop);

  // Match the four notes and overtones in railway-calendar/server.py.
  function chime() {
    if (!window.AudioContext) return;
    audio = new AudioContext();
    audio.resume().catch(() => {});
    const start = audio.currentTime;
    [587.33, 739.99, 880, 739.99].forEach((hz, i) => {
      const at = start + 0.28 * i;
      for (const [harmonic, volume] of [[1, 0.27], [4, 0.07]]) {
        const tone = audio.createOscillator();
        const amp = audio.createGain();
        tone.frequency.value = harmonic * hz;
        amp.gain.setValueAtTime(0, at);
        amp.gain.linearRampToValueAtTime(volume, at + 0.01);
        amp.gain.exponentialRampToValueAtTime(0.0001, at + 1.1);
        tone.connect(amp).connect(audio.destination);
        tone.start(at);
        tone.stop(at + 1.1);
      }
    });
  }

  function announce(event) {
    stop();
    const at = Date.now() / 1000;
    const minutes = Math.ceil((event.start - at) / 60);
    const enTime = new Date(event.start * 1000).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
    const hindi = minutes > 0 ? minutes + ' मिनट में शुरू होगा।' : 'अभी शुरू हो रहा है।';
    const english = minutes > 0 ? 'starts in ' + minutes + (minutes === 1 ? ' minute' : ' minutes') + ', at ' + enTime + '.' : 'is underway.';
    const lines = [
      { at, lang: 'hi', text: 'यात्रीगण कृपया ध्यान दें। आपका कार्यक्रम, ' + event.hi + ', ' + hindi },
      { at, lang: 'en', text: 'May I have your attention please. ' + event.name + ' ' + english },
    ].filter(line => data.lang === 'both' || data.lang === line.lang);
    data.log = [...lines, ...data.log].slice(0, 8);
    if (data.muted) return;

    const run = sequence;
    onAir(event.id);
    try { chime(); } catch { /* Captions and speech can play without Web Audio. */ }
    function read(i) {
      if (run !== sequence) return;
      if (i >= lines.length || !speech || !window.SpeechSynthesisUtterance) {
        audio?.close().catch(() => {});
        audio = null;
        onAir(null);
        return;
      }
      const { lang, text } = lines[i];
      const voices = speech.getVoices().filter(v => v.lang.toLowerCase().startsWith(lang));
      const indian = v => v.lang.toLowerCase().replace('_', '-') === lang + '-in';
      const local = voices.filter(v => v.localService);
      const voice = local.find(indian) || local[0] || voices.find(indian) || voices[0];
      if (!voice && speech.getVoices().length) return read(i + 1);
      const utterance = new SpeechSynthesisUtterance(text);
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang || lang + '-IN';
      utterance.onend = utterance.onerror = () => read(i + 1);
      speech.speak(utterance);
    }
    timer = setTimeout(() => read(0), 1610);
  }

  function post(path, body) {
    if (path === '/api/settings') {
      Object.assign(data, body);
      stop();
    } else if (path === '/api/announce') {
      const event = schedule.find(e => e.id === body.id);
      if (event) announce(event);
    }
  }
  return { board, post, stop };
}
