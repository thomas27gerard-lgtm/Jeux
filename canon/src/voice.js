import { voiceChain, audioCtx } from './audio.js';

// Chat vocal de proximité (WebRTC, de joueur à joueur) + talkie-walkie (touche V).
// La signalisation passe par le serveur de parties.
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

export class Voice {
  constructor(net) {
    this.net = net; this.stream = null; this.peers = new Map(); this.enabled = false;
    net.on('rtc', (m) => this.onSignal(m));
    net.on('roster', () => this.syncPeers());
    net.on('left', (id) => this.drop(id));
  }
  async enable() {
    if (this.enabled) return true;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) { return false; }
    this.enabled = true;
    for (const p of this.peers.values()) this.stream.getTracks().forEach((t) => p.pc.addTrack(t, this.stream));
    this.syncPeers();
    return true;
  }
  setTalking(on) { this.stream?.getAudioTracks().forEach((t) => (t.enabled = true)); this.net.broadcast('ptt', { on }); }
  // le joueur d'id le plus grand appelle les autres
  syncPeers() {
    if (!this.net.online) return;
    for (const p of this.net.roster) {
      if (p.id === this.net.id || !p.online) continue;
      if (!this.peers.has(p.id)) this.makePeer(p.id, this.net.id > p.id);
    }
  }
  makePeer(id, initiator) {
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const peer = { pc, chain: null, audio: null };
    this.peers.set(id, peer);
    if (this.stream) this.stream.getTracks().forEach((t) => pc.addTrack(t, this.stream));
    else pc.addTransceiver('audio', { direction: 'recvonly' });
    pc.onicecandidate = (e) => { if (e.candidate) this.net.to(id, 'rtc', { ice: e.candidate }); };
    pc.ontrack = (e) => {
      const st = e.streams[0] || new MediaStream([e.track]);
      // Chrome : il faut un élément audio (muet) pour que Web Audio reçoive le son
      peer.audio = new Audio(); peer.audio.srcObject = st; peer.audio.muted = true; peer.audio.play().catch(() => {});
      if (audioCtx()) peer.chain = voiceChain(st);
    };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') { this.drop(id); setTimeout(() => this.syncPeers(), 2000); } };
    pc.onnegotiationneeded = async () => {
      if (!initiator && pc.signalingState === 'stable' && !pc.currentRemoteDescription) return; // on attend l'offre de l'autre
      try { await pc.setLocalDescription(await pc.createOffer()); this.net.to(id, 'rtc', { sdp: pc.localDescription }); } catch {}
    };
    return peer;
  }
  async onSignal(m) {
    let peer = this.peers.get(m.from);
    if (!peer) peer = this.makePeer(m.from, false);
    const pc = peer.pc;
    try {
      if (m.sdp) {
        if (m.sdp.type === 'offer' && pc.signalingState !== 'stable') {
          if (this.net.id > m.from) return; // collision : le plus grand id garde son offre
          await pc.setLocalDescription({ type: 'rollback' });
        }
        await pc.setRemoteDescription(m.sdp);
        if (m.sdp.type === 'offer') { await pc.setLocalDescription(await pc.createAnswer()); this.net.to(m.from, 'rtc', { sdp: pc.localDescription }); }
      } else if (m.ice) await pc.addIceCandidate(m.ice);
    } catch {}
  }
  drop(id) { const p = this.peers.get(id); if (!p) return; p.chain?.close(); try { p.pc.close(); } catch {} this.peers.delete(id); }
  // position 3D de chaque joueur qui parle (pour le son de proximité)
  update(posOf, radioOf) {
    for (const [id, p] of this.peers) {
      const pos = posOf(id); if (pos && p.chain) p.chain.setPos(pos);
      if (p.chain) p.chain.setRadio(!!radioOf(id));
    }
  }
}
