// Runs inside every https page and frame. Adds a "Saas Bahu Cam" camera to the device list
// and serves it from the real camera with the effects drawn on top.
(function () {
  'use strict';
  const SB = window.SaasBahu;
  const media = navigator.mediaDevices;
  if (!SB || !media || window.__saasBahuPatched) return;
  window.__saasBahuPatched = true;

  const DEVICE_ID = 'saas-bahu-cam';
  const GROUP_ID = 'saas-bahu-group';
  const LABEL = 'Saas Bahu Cam';
  const STORE = 'saasBahuSettings';

  const realGetUserMedia = media.getUserMedia.bind(media);
  const realEnumerate = media.enumerateDevices.bind(media);

  let mixIntoMic = true; // so the others hear the music with no screen or system audio sharing
  SB.settings.flipText = true; // call apps mirror your own tile
  // The mic is only rerouted on Meet and on sites where this camera has been picked,
  // so other sites that record audio are left alone.
  let used = location.hostname === 'meet.google.com';
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
    Object.assign(SB.settings, saved.settings);
    mixIntoMic = saved.mix !== false;
    used ||= saved.used === true;
  } catch (error) {
    console.warn('[saas-bahu] could not read settings', error);
  }
  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ settings: SB.settings, mix: mixIntoMic, used }));
    } catch (error) {
      console.warn('[saas-bahu] could not save settings', error);
    }
  }

  const fakeDevice = Object.create(window.InputDeviceInfo ? InputDeviceInfo.prototype : MediaDeviceInfo.prototype, {
    deviceId: { value: DEVICE_ID, enumerable: true },
    groupId: { value: GROUP_ID, enumerable: true },
    kind: { value: 'videoinput', enumerable: true },
    label: { value: LABEL, enumerable: true },
    toJSON: { value: () => ({ deviceId: DEVICE_ID, groupId: GROUP_ID, kind: 'videoinput', label: LABEL }) },
    getCapabilities: { value: () => ({ deviceId: DEVICE_ID, groupId: GROUP_ID }) },
  });

  media.enumerateDevices = async function () {
    const list = await realEnumerate();
    // Named cameras mean the site has camera access. Adding ours earlier could make a site think it does.
    return list.some((d) => d.kind === 'videoinput' && d.label) ? [...list, fakeDevice] : list;
  };

  function asksFor(constraint) {
    if (!constraint) return false;
    if (typeof constraint === 'string') return constraint === DEVICE_ID;
    if (Array.isArray(constraint)) return constraint.includes(DEVICE_ID);
    return asksFor(constraint.exact) || asksFor(constraint.ideal);
  }

  function wantsFake(video) {
    if (!video || typeof video !== 'object') return false;
    return asksFor(video.deviceId) || (video.advanced || []).some((a) => asksFor(a.deviceId));
  }

  function withoutDevice(video) {
    const copy = Object.assign({}, video);
    delete copy.deviceId;
    delete copy.groupId;
    delete copy.advanced;
    if (!copy.width) copy.width = { ideal: 1280 };
    if (!copy.height) copy.height = { ideal: 720 };
    return copy;
  }

  // Meet may clone the track, so the real camera closes only when every copy is stopped.
  function dress(track, pipeline, refs) {
    const stop = track.stop.bind(track);
    const clone = track.clone.bind(track);
    let live = true;
    refs.count++;
    const ids = { deviceId: DEVICE_ID, groupId: GROUP_ID };
    Object.defineProperties(track, {
      label: { configurable: true, get: () => LABEL },
      getSettings: { configurable: true, value: () => Object.assign({}, pipeline.rawTrack.getSettings(), ids) },
      getCapabilities: {
        configurable: true,
        value: () => Object.assign({}, pipeline.rawTrack.getCapabilities?.(), ids),
      },
      getConstraints: { configurable: true, value: () => pipeline.rawTrack.getConstraints() },
      applyConstraints: {
        configurable: true,
        value: (c) => pipeline.rawTrack.applyConstraints(c && withoutDevice(c)),
      },
      clone: { configurable: true, value: () => dress(clone(), pipeline, refs) },
      stop: {
        configurable: true,
        value: () => {
          stop();
          if (!live) return;
          live = false;
          if (--refs.count === 0) pipeline.stop();
        },
      },
    });
    return track;
  }

  // Route the mic through Web Audio so the other people hear the music.
  async function mixedMic(rawStream) {
    const context = SB.audioContext();
    await Promise.race([context.resume(), new Promise((done) => setTimeout(done, 600))]);
    if (context.state !== 'running') return rawStream; // never hand Meet a silent mic
    const rawTrack = rawStream.getAudioTracks()[0];
    const out = context.createMediaStreamDestination();
    context.createMediaStreamSource(new MediaStream([rawTrack])).connect(out);
    SB.soundBus.connect(out);
    const track = out.stream.getAudioTracks()[0];
    const stop = track.stop.bind(track);
    Object.defineProperties(track, {
      label: { configurable: true, get: () => rawTrack.label },
      getSettings: { configurable: true, value: () => rawTrack.getSettings() },
      applyConstraints: { configurable: true, value: (c) => rawTrack.applyConstraints(c) },
      stop: {
        configurable: true,
        value: () => {
          stop();
          rawTrack.stop();
          try {
            SB.soundBus.disconnect(out);
          } catch (error) {
            console.debug('[saas-bahu] mic already disconnected', error);
          }
        },
      },
    });
    return out.stream;
  }

  media.getUserMedia = async function (constraints) {
    const useFake = wantsFake(constraints?.video);
    const mix = mixIntoMic && (used || useFake) && !!constraints?.audio;
    if (!useFake && !mix) return realGetUserMedia(constraints);

    const request = Object.assign({}, constraints);
    if (useFake) request.video = withoutDevice(constraints.video);
    const raw = await realGetUserMedia(request);

    const tracks = [];
    if (raw.getAudioTracks().length) {
      let audioStream = raw;
      if (mix) {
        try {
          audioStream = await mixedMic(new MediaStream(raw.getAudioTracks()));
        } catch (error) {
          console.warn('[saas-bahu] mic mix failed, using the plain mic', error);
        }
      }
      tracks.push(...audioStream.getAudioTracks());
    }
    if (raw.getVideoTracks().length) {
      if (useFake) {
        const pipeline = SB.createPipeline(new MediaStream(raw.getVideoTracks()));
        tracks.push(dress(pipeline.track, pipeline, { count: 0 }));
        showPanel();
        if (!used) {
          used = true;
          save();
        }
      } else {
        tracks.push(...raw.getVideoTracks());
      }
    }
    return new MediaStream(tracks);
  };

  // ---- Controls: keys, and a sidebar on Option+M ----------------------------------------------
  let ui = null;

  function showPanel() {
    if (ui?.host.isConnected || !document.body) return;
    ui = window.SaasBahuUI.mount(SB, {
      meet: true,
      onChange: save,
      extras: [{ label: 'Others hear music (reload)', value: mixIntoMic, change: (on) => (mixIntoMic = on) }],
    });
  }
})();
