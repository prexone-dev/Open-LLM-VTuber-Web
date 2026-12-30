/**
 * The one drawing loop of the avatar (Virgil OLV1-37).
 *
 * Every change of model runs initializeLive2D() again. Each run used to start a loop of its
 * own and none was ever stopped. The frame-rate limit kept the extra loops from drawing, so
 * they cost little, but they ran for as long as the page did. Starting this loop again
 * replaces the one that is running.
 */
export class FrameLoop {
  private frame: number | null = null;

  private run = 0;

  private readonly request: (callback: () => void) => number;

  private readonly cancel: (id: number) => void;

  constructor(
    request: (callback: () => void) => number = (callback) => requestAnimationFrame(callback),
    cancel: (id: number) => void = (id) => cancelAnimationFrame(id),
  ) {
    this.request = request;
    this.cancel = cancel;
  }

  /** Draw now, then once for every frame shown, until stopped or started again. */
  start(draw: () => void): void {
    this.stop();
    const { run } = this;
    const tick = (): void => {
      this.frame = null;
      draw();
      // The drawing itself may have stopped the loop, or started another.
      if (run === this.run) this.frame = this.request(tick);
    };
    tick();
  }

  stop(): void {
    this.run += 1;
    if (this.frame !== null) this.cancel(this.frame);
    this.frame = null;
  }
}
