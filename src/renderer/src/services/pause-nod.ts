// A pause in his sentence, for the body to nod at (Virgil OLV7-62 Layer 1 (d), 2026-12-01).
//
// The robot body leans in while he speaks and nods once when his turn comes in. A listener
// also nods while the speaker is still going - at the short breaks inside a sentence. The page
// sees his speech frame by frame (32 ms), so it can say when one of those breaks happens without
// sending any audio: one `speech-pause` message, which the server hands to the body.
//
// The numbers come from his own speech, measured on the Mac before this was built
// (`scripts/measure_pauses.py`, 869 of his kept turns since 2026-11-12, 42 minutes of speech,
// through this page's own detector and thresholds): breaks of 0.3 s or more come about 4 a
// minute, the first about 1.5 s into a stretch and then about 1.5 s apart; breaks of 0.4 s or
// more only 1.4 a minute. A break over about 1.1 s ends the stretch (`redemptionFrames`) and is
// already nodded at when the turn comes in. The body keeps its own spacing between nods
// (`reachy_alive.PAUSE_NOD_SPACING_SECONDS`), so this only says that a break happened.

/** How long a break inside his speech must last before it is nodded at. */
export const PAUSE_SECONDS = 0.3;

/** How much of his speech must come first in the stretch: a nod is never the first thing. */
export const PAUSE_AFTER_SPEECH_SECONDS = 1.0;

/**
 * One stretch of his speech, watched for breaks. `start` at each speech start; `add` takes each
 * frame's speech probability and how long the frame is, and returns true once for each break
 * of `PAUSE_SECONDS` that follows `PAUSE_AFTER_SPEECH_SECONDS` of speech - then not again until
 * he speaks again. A frame between the two thresholds changes nothing, as in the detector.
 */
export class PauseWatch {
  private speech = 0;

  private quiet = 0;

  private told = false;

  private inSpeech = false;

  private readonly speechAt: number;

  private readonly quietUnder: number;

  /** The detector's own thresholds: speech from `speechAt`, quiet under `quietUnder`. */
  constructor(speechAt = 0.5, quietUnder = 0.35) {
    this.speechAt = speechAt;
    this.quietUnder = quietUnder;
  }

  start(): void {
    this.speech = 0;
    this.quiet = 0;
    this.told = false;
    this.inSpeech = false;
  }

  add(probability: number, seconds: number): boolean {
    if (probability >= this.speechAt) {
      this.speech += seconds;
      this.quiet = 0;
      this.told = false;
      this.inSpeech = true;
      return false;
    }
    if (probability < this.quietUnder) this.inSpeech = false;
    if (this.inSpeech) return false;
    this.quiet += seconds;
    if (
      !this.told
      && this.speech >= PAUSE_AFTER_SPEECH_SECONDS
      && this.quiet >= PAUSE_SECONDS - 1e-9
    ) {
      this.told = true;
      return true;
    }
    return false;
  }
}
