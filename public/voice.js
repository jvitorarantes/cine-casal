// Cine Casal (web) — chamada de voz entre quem está na sala (áudio direto entre os aparelhos, via WebRTC).
// O servidor só avisa quem entrou na chamada e repassa os "sinais" para os aparelhos se encontrarem.
(function () {
  const CFG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };
  const V = { on: false, mudo: false, onChange() {} };
  let local = null;
  const pares = new Map();   // id do aparelho -> { pc, audio, fila }

  V.suportado = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.RTCPeerConnection);
  V.quantos = () => pares.size;

  function criar(id) {
    const pc = new RTCPeerConnection(CFG);
    const par = { pc, audio: document.createElement('audio'), fila: [] };
    par.audio.autoplay = true; par.audio.playsInline = true;
    document.body.appendChild(par.audio);
    local.getTracks().forEach((t) => pc.addTrack(t, local));
    pc.ontrack = (e) => { par.audio.srcObject = e.streams[0]; par.audio.play().catch(() => {}); V.onChange(); };
    pc.onicecandidate = (e) => { if (e.candidate) TVRoom.rawEmit('rtc', { to: id, data: { ice: e.candidate } }); };
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) fechar(id); V.onChange(); };
    pares.set(id, par);
    return par;
  }

  function fechar(id) {
    const p = pares.get(id);
    if (!p) return;
    try { p.pc.close(); } catch (e) { /* já fechou */ }
    p.audio.srcObject = null; p.audio.remove();
    pares.delete(id);
    V.onChange();
  }

  V.ligar = async () => {
    if (V.on) return;
    if (!V.suportado()) throw new Error('Este navegador não faz chamada de voz.');
    local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    V.on = true; V.mudo = false;
    const res = await new Promise((resolve) => TVRoom.rawEmit('voice', true, resolve));
    for (const id of (res && res.peers) || []) {
      const par = criar(id);
      const oferta = await par.pc.createOffer();
      await par.pc.setLocalDescription(oferta);
      TVRoom.rawEmit('rtc', { to: id, data: { sdp: par.pc.localDescription } });
    }
    V.onChange();
  };

  V.desligar = () => {
    if (!V.on) return;
    V.on = false;
    TVRoom.rawEmit('voice', false, () => {});
    [...pares.keys()].forEach(fechar);
    if (local) local.getTracks().forEach((t) => t.stop());
    local = null; V.mudo = false;
    V.onChange();
  };

  V.alternarMudo = () => {
    if (!local) return;
    V.mudo = !V.mudo;
    local.getAudioTracks().forEach((t) => { t.enabled = !V.mudo; });
    V.onChange();
  };

  // ---- sinais vindos do servidor
  V.onVoice = (m) => { if (!m.on) fechar(m.id); };
  V.onRtc = async (m) => {
    if (!V.on || !local) return;
    const par = pares.get(m.from) || criar(m.from);
    const d = m.data || {};
    try {
      if (d.sdp) {
        await par.pc.setRemoteDescription(d.sdp);
        for (const c of par.fila.splice(0)) await par.pc.addIceCandidate(c).catch(() => {});
        if (d.sdp.type === 'offer') {
          const resp = await par.pc.createAnswer();
          await par.pc.setLocalDescription(resp);
          TVRoom.rawEmit('rtc', { to: m.from, data: { sdp: par.pc.localDescription } });
        }
      } else if (d.ice) {
        if (par.pc.remoteDescription) await par.pc.addIceCandidate(d.ice).catch(() => {}); else par.fila.push(d.ice);
      }
    } catch (e) { /* sinal fora de hora: ignora */ }
  };

  // Saiu da sala ou a conexão caiu de vez: encerra a chamada.
  V.encerrar = () => { if (V.on) { V.on = false; [...pares.keys()].forEach(fechar); if (local) local.getTracks().forEach((t) => t.stop()); local = null; V.mudo = false; V.onChange(); } };

  TVRoom.voz = V;
  window.TVVoice = V;
})();
