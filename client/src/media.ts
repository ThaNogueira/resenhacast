// Mídia local: microfone, webcam e captura de tela — independentes entre si.
//
// - mediaStream: UM MediaStream estável (id fixo) com mic + webcam. O id é
//   anunciado via signaling para o outro lado saber "isso é a câmera/voz".
// - screenStream: novo a cada compartilhamento; id anunciado a cada início.
// - Mute do mic: track.enabled = false (sem renegociação, barato).
// - Desligar cam: track parado e removido (apaga a luzinha da câmera) → renegocia.
//
// ÁUDIO E ECO (leia com atenção):
// - O mic usa echoCancellation/noiseSuppression → evita eco clássico de alto-falante.
// - O áudio do SISTEMA (tela inteira) inclui TUDO que toca no PC — inclusive
//   Discord e as vozes desta própria sala. Navegadores NÃO permitem excluir o
//   áudio de um app específico (não existe API para isso; nem o Electron resolve
//   de forma confiável multiplataforma). A solução tecnicamente correta no browser:
//   1) selfBrowserSurface:"exclude" — impede capturar a própria aba (evita loop-espelho);
//   2) compartilhar uma ABA quando o som importa (áudio isolado daquela aba);
//   3) avisar o usuário quando ele capturar "monitor" com áudio havendo mais
//      gente na sala (risco real de eco de call) — feito na UI.

export interface DeviceInfo {
  deviceId: string;
  label: string;
}

export class LocalMedia {
  readonly mediaStream = new MediaStream(); // id estável p/ mic+cam
  screenStream: MediaStream | null = null;

  micTrack: MediaStreamTrack | null = null;
  camTrack: MediaStreamTrack | null = null;

  micOn = false;
  camOn = false;
  screenOn = false;
  screenHasAudio = false;
  screenAudioOn = true;

  micDeviceId: string | null = null;
  camDeviceId: string | null = null;

  // callbacks ligados pelo PeerManager/App
  onTrackAdded?: (track: MediaStreamTrack, stream: MediaStream) => void;
  onTrackRemoved?: (track: MediaStreamTrack) => void;
  onTrackReplaced?: (oldTrack: MediaStreamTrack, newTrack: MediaStreamTrack) => void;
  onScreenEnded?: () => void;

  // ---------------------------------------------------------------- mic
  async enableMic(): Promise<void> {
    let track = this.micTrack;
    if (!track) {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(this.micDeviceId ? { deviceId: { exact: this.micDeviceId } } : {}),
        },
      });
      track = s.getAudioTracks()[0];
      this.micTrack = track;
      this.mediaStream.addTrack(track);
      this.onTrackAdded?.(track, this.mediaStream);
    }
    track.enabled = true;
    this.micOn = true;
  }

  muteMic() {
    if (this.micTrack) this.micTrack.enabled = false;
    this.micOn = false;
  }

  async toggleMic(): Promise<boolean> {
    if (this.micOn) this.muteMic();
    else await this.enableMic();
    return this.micOn;
  }

  // ---------------------------------------------------------------- webcam
  async enableCam(): Promise<void> {
    if (this.camTrack) return;
    const s = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        ...(this.camDeviceId ? { deviceId: { exact: this.camDeviceId } } : {}),
      },
    });
    const track = s.getVideoTracks()[0];
    track.contentHint = "motion";
    this.camTrack = track;
    this.mediaStream.addTrack(track);
    this.onTrackAdded?.(track, this.mediaStream);
    this.camOn = true;
  }

  disableCam() {
    if (!this.camTrack) return;
    const t = this.camTrack;
    this.camTrack = null;
    this.camOn = false;
    t.stop(); // apaga a luz da câmera
    this.mediaStream.removeTrack(t);
    this.onTrackRemoved?.(t);
  }

  async toggleCam(): Promise<boolean> {
    if (this.camOn) this.disableCam();
    else await this.enableCam();
    return this.camOn;
  }

  // ---------------------------------------------------------------- tela
  /** Retorna a superfície capturada ("monitor" | "window" | "browser" | ""). */
  async startScreen(): Promise<string> {
    const s = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30, max: 60 } },
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        // ANTI-LOOP (Chrome): remove o áudio do PRÓPRIO ResenhaCast da captura
        // de sistema. Resolve "minha captura retransmite as vozes da sala".
        // O áudio de OUTROS apps (Discord) continua entrando — limitação de
        // plataforma, sem API para excluir app específico (avisamos na UI).
        restrictOwnAudio: true,
      },
      // Extras do Chrome (ignorados por outros navegadores):
      selfBrowserSurface: "exclude", // nunca capturar a própria aba (anti-loop visual)
      systemAudio: "include",
      surfaceSwitching: "include",
    } as MediaStreamConstraints);

    this.screenStream = s;
    const v = s.getVideoTracks()[0];
    v.contentHint = "detail"; // prioriza nitidez (texto/jogo) sobre framerate
    v.addEventListener("ended", () => {
      // usuário clicou "Parar" na barra nativa do navegador
      this.stopScreen();
      this.onScreenEnded?.();
    });

    this.screenOn = true;
    this.screenHasAudio = s.getAudioTracks().length > 0;
    this.screenAudioOn = this.screenHasAudio;
    for (const t of s.getTracks()) this.onTrackAdded?.(t, s);

    const settings = v.getSettings() as MediaTrackSettings & { displaySurface?: string };
    return settings.displaySurface ?? "";
  }

  stopScreen() {
    const s = this.screenStream;
    if (!s) return;
    this.screenStream = null;
    this.screenOn = false;
    this.screenHasAudio = false;
    for (const t of s.getTracks()) {
      t.stop();
      this.onTrackRemoved?.(t);
    }
  }

  setScreenAudio(on: boolean) {
    const t = this.screenStream?.getAudioTracks()[0];
    if (t) t.enabled = on;
    this.screenAudioOn = on && !!t;
  }

  // ---------------------------------------------------------------- devices
  async listDevices(): Promise<{ mics: DeviceInfo[]; cams: DeviceInfo[] }> {
    const all = await navigator.mediaDevices.enumerateDevices();
    const map = (d: MediaDeviceInfo, i: number, kind: string): DeviceInfo => ({
      deviceId: d.deviceId,
      label: d.label || `${kind} ${i + 1}`,
    });
    return {
      mics: all.filter((d) => d.kind === "audioinput").map((d, i) => map(d, i, "Microfone")),
      cams: all.filter((d) => d.kind === "videoinput").map((d, i) => map(d, i, "Câmera")),
    };
  }

  async setMicDevice(deviceId: string) {
    this.micDeviceId = deviceId;
    const old = this.micTrack;
    if (!old) return;
    const s = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        deviceId: { exact: deviceId },
      },
    });
    const nt = s.getAudioTracks()[0];
    nt.enabled = this.micOn;
    this.micTrack = nt;
    this.mediaStream.removeTrack(old);
    this.mediaStream.addTrack(nt);
    this.onTrackReplaced?.(old, nt);
    old.stop();
  }

  async setCamDevice(deviceId: string) {
    this.camDeviceId = deviceId;
    const old = this.camTrack;
    if (!old) return;
    const s = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, deviceId: { exact: deviceId } },
    });
    const nt = s.getVideoTracks()[0];
    nt.contentHint = "motion";
    this.camTrack = nt;
    this.mediaStream.removeTrack(old);
    this.mediaStream.addTrack(nt);
    this.onTrackReplaced?.(old, nt);
    old.stop();
  }

  // ---------------------------------------------------------------- limpeza
  stopAll() {
    this.stopScreen();
    this.disableCam();
    if (this.micTrack) {
      const t = this.micTrack;
      this.micTrack = null;
      this.micOn = false;
      t.stop();
      this.mediaStream.removeTrack(t);
    }
  }
}
