/**
 * The microphone from Virgil's ear on the Mac (Virgil OLV1-39, 2026-12-12).
 *
 * The open microphone must not turn his other sound down, or at most by a dial he sets.
 * Safari's microphone is Apple's voice
 * processing, which turns other sound down whatever the page asks. So on the Mac a helper
 * (Virgil Ear) takes the microphone raw and plays Virgil's voice itself; the server takes
 * Virgil's voice back out and sends this page what is left, as 16 kHz float samples in
 * binary messages. The page then opens no microphone of its own: its speech detector is
 * fed those samples directly (helper-vad.ts), and everything after it - the checks while
 * Virgil talks, voice ID, the turn - is unchanged.
 *
 * While the helper serves this page, Virgil's sentences play muted here (for their timing
 * and the avatar's mouth) and the helper plays them aloud: the page says when each begins
 * (`helper-play`) and when it stops one (`helper-stop`).
 *
 * The server says when the helper starts and stops serving this page (`mic-helper`); when it
 * stops, the page goes back to its own microphone at once.
 */

export interface HelperState {
  on: boolean
  rate: number
}

type Listener = (state: HelperState) => void;
type Sink = (samples: Float32Array) => void;

export class HelperMic {
  private state: HelperState = { on: false, rate: 16000 };

  private listeners = new Set<Listener>();

  private sink: Sink | null = null;

  /** Samples that arrived, counted, for the page's own report. */
  received = 0;

  get on(): boolean {
    return this.state.on;
  }

  get rate(): number {
    return this.state.rate;
  }

  /** The server's `mic-helper` message. */
  note(message: { on?: unknown; rate?: unknown }): void {
    const on = message.on === true;
    const rate = typeof message.rate === 'number' && message.rate > 0 ? message.rate : 16000;
    if (on === this.state.on && rate === this.state.rate) return;
    this.state = { on, rate };
    this.listeners.forEach((listener) => listener({ ...this.state }));
  }

  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Where samples go: the speech detector that listens to the helper, or nobody. */
  setSink(sink: Sink | null): void {
    this.sink = sink;
  }

  /** A binary message from the server: little-endian float32 samples. Anything else is
   * ignored, and so is everything while the helper is not serving this page. */
  feed(data: unknown): void {
    const samples = toSamples(data);
    if (!samples || !this.state.on) return;
    this.received += samples.length;
    this.sink?.(samples);
  }
}

/** Float samples from a binary message (an ArrayBuffer or a typed view); null otherwise. */
export function toSamples(data: unknown): Float32Array | null {
  let buffer: ArrayBuffer | null = null;
  if (data instanceof ArrayBuffer) buffer = data;
  else if (ArrayBuffer.isView(data)) {
    const view = data as ArrayBufferView;
    buffer = view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer;
  }
  if (!buffer || buffer.byteLength < 4) return null;
  const usable = buffer.byteLength - (buffer.byteLength % 4);
  return new Float32Array(buffer, 0, usable / 4);
}

/** Cuts a stream of samples into the speech detector's frames, keeping the rest. */
export class Framer {
  private rest = new Float32Array(0);

  readonly size: number;

  constructor(size: number) {
    this.size = size;
  }

  push(samples: Float32Array): Float32Array[] {
    const joined = new Float32Array(this.rest.length + samples.length);
    joined.set(this.rest, 0);
    joined.set(samples, this.rest.length);
    const frames: Float32Array[] = [];
    let at = 0;
    while (joined.length - at >= this.size) {
      frames.push(joined.slice(at, at + this.size));
      at += this.size;
    }
    this.rest = joined.slice(at);
    return frames;
  }

  clear(): void {
    this.rest = new Float32Array(0);
  }
}

/** The one helper microphone of this page. */
export const helperMic = new HelperMic();
