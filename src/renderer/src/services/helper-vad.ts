/**
 * The speech detector fed by Virgil's ear on the Mac (Virgil OLV1-39), in place of MicVAD.
 *
 * MicVAD opens the browser's microphone; this opens none. It loads the same model through
 * the library's own AudioNodeVAD (same options, same frame processor, same events) and hands
 * it the helper's 16 kHz samples frame by frame, in order. The audio context it is built on
 * is never connected to anything and never has to run, so Safari's rule that sound waits
 * for a click does not stop it listening.
 */
import { AudioNodeVAD, getDefaultRealTimeVADOptions } from '@ricky0123/vad-web';
import { Framer, helperMic } from './helper-mic';

type Options = Parameters<typeof AudioNodeVAD.new>[1];

export class HelperVAD {
  /** MicVAD exposes the stream it opened; this one opened none (mic report says so). */
  readonly stream: MediaStream | undefined = undefined;

  private chain: Promise<void> = Promise.resolve();

  private listening = false;

  private readonly node: AudioNodeVAD;

  private readonly context: AudioContext;

  private readonly framer: Framer;

  private constructor(node: AudioNodeVAD, context: AudioContext, framer: Framer) {
    this.node = node;
    this.context = context;
    this.framer = framer;
  }

  static async new(options: Options & { model?: 'v5' | 'legacy' }): Promise<HelperVAD> {
    const full = { ...getDefaultRealTimeVADOptions(options.model ?? 'v5'), ...options };
    // Rate matters only to the unused audio node; frames come in at 16 kHz already.
    const context = new AudioContext({ sampleRate: 16000 });
    const node = await AudioNodeVAD.new(context, full);
    const vad = new HelperVAD(node, context, new Framer(full.frameSamples));
    helperMic.setSink((samples) => vad.receive(samples));
    return vad;
  }

  private receive(samples: Float32Array): void {
    if (!this.listening) return;
    for (const frame of this.framer.push(samples)) {
      this.chain = this.chain
        .then(() => this.node.processFrame(frame))
        .catch((error) => console.error('Helper VAD frame failed:', error));
    }
  }

  start = (): void => {
    this.node.start();
    this.listening = true;
  };

  pause = (): void => {
    this.node.pause();
    this.listening = false;
    this.framer.clear();
  };

  destroy = (): void => {
    if (this.listening) this.pause();
    helperMic.setSink(null);
    try {
      this.node.destroy();
    } catch (error) {
      console.warn('Helper VAD: the unused audio node did not close cleanly:', error);
    }
    this.context.close().catch(() => undefined);
  };

  setOptions = (options: Partial<Options>): void => {
    this.node.setFrameProcessorOptions(options as never);
  };
}
