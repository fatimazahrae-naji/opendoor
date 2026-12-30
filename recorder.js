// recorder.js — thin wrapper over MediaRecorder.
// Captures microphone audio and returns a Blob (webm/opus on most browsers).
// NOTE: The project spec says "send an mp3". Browsers don't record mp3 natively;
// we capture the best available format and expose its mimeType. If your server
// strictly needs mp3, transcode here later (e.g. lamejs) or server-side.
export class AudioRecorder {
  constructor() {
    this.mediaRecorder = null;
    this.chunks = [];
    this.stream = null;
    this.mimeType = this._pickMime();
  }

  _pickMime() {
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    for (const m of candidates) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m;
    }
    return '';
  }

  get supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  }

  // buildStream(micStream) -> MediaStream : optionally transform the mic stream
  // (e.g. mix in ambient audio) before it is recorded. If omitted, records mic.
  async start(buildStream) {
    if (!this.supported) throw new Error('Microphone/recording not supported in this browser.');
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.recStream = buildStream ? buildStream(this.stream) : this.stream;
    this.chunks = [];
    this.mediaRecorder = new MediaRecorder(this.recStream, this.mimeType ? { mimeType: this.mimeType } : undefined);
    this.mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) this.chunks.push(e.data); };
    this.mediaRecorder.start();
  }

  stop() {
    return new Promise((resolve) => {
      if (!this.mediaRecorder) return resolve(null);
      this.mediaRecorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: this.mimeType || 'audio/webm' });
        this._cleanup();
        resolve(blob);
      };
      this.mediaRecorder.stop();
    });
  }

  _cleanup() {
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.recStream = null;
    this.mediaRecorder = null;
  }
}
