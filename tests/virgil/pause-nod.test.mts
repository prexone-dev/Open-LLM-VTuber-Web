// A pause in his sentence, for the body to nod at (Virgil OLV7-62 Layer 1 (d), 2026-12-01).
// Run: npm run test:virgil
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PAUSE_AFTER_SPEECH_SECONDS, PAUSE_SECONDS, PauseWatch,
} from '../../src/renderer/src/services/pause-nod.ts';

/** The detector's frame: 512 samples at 16 kHz. */
const FRAME_S = 512 / 16000;

/** Feed `seconds` of frames at `probability`; how many times a break was told. */
function feed(watch: PauseWatch, probability: number, seconds: number): number {
  let told = 0;
  for (let n = 0; n < Math.ceil(seconds / FRAME_S - 1e-9); n += 1) {
    if (watch.add(probability, FRAME_S)) told += 1;
  }
  return told;
}

test('the numbers are the ones measured on his speech', () => {
  assert.equal(PAUSE_SECONDS, 0.3);
  assert.equal(PAUSE_AFTER_SPEECH_SECONDS, 1.0);
});

test('a break of 0.3 s after a second of speech is told once', () => {
  const watch = new PauseWatch();
  watch.start();
  assert.equal(feed(watch, 0.9, 1.2), 0);
  assert.equal(feed(watch, 0.1, 0.3), 1);
  assert.equal(feed(watch, 0.1, 0.6), 0, 'the same break is not told again');
});

test('a break shorter than 0.3 s is not told', () => {
  const watch = new PauseWatch();
  watch.start();
  feed(watch, 0.9, 1.5);
  assert.equal(feed(watch, 0.1, 0.25), 0);
  assert.equal(feed(watch, 0.9, 0.5), 0);
});

test('a break before a second of speech is not told: a nod is never the first thing', () => {
  const watch = new PauseWatch();
  watch.start();
  feed(watch, 0.9, 0.6);
  assert.equal(feed(watch, 0.1, 0.5), 0);
});

test('speech before the break adds up across short breaks', () => {
  const watch = new PauseWatch();
  watch.start();
  feed(watch, 0.9, 0.6);
  feed(watch, 0.1, 0.1);
  feed(watch, 0.9, 0.5);
  assert.equal(feed(watch, 0.1, 0.35), 1);
});

test('each break after he speaks again is told again', () => {
  const watch = new PauseWatch();
  watch.start();
  feed(watch, 0.9, 1.2);
  assert.equal(feed(watch, 0.1, 0.4), 1);
  feed(watch, 0.9, 0.5);
  assert.equal(feed(watch, 0.1, 0.4), 1);
});

test('a frame between the thresholds changes nothing, as in the detector', () => {
  const watch = new PauseWatch();
  watch.start();
  feed(watch, 0.9, 1.2);
  // Still in speech: a middling frame is not a break.
  assert.equal(feed(watch, 0.4, 0.5), 0);
  // Once quiet, a middling frame stays quiet and counts toward the break.
  feed(watch, 0.1, 0.2);
  assert.equal(feed(watch, 0.4, 0.15), 1);
});

test('the page thresholds are used when given', () => {
  const watch = new PauseWatch(0.7, 0.2);
  watch.start();
  assert.equal(feed(watch, 0.6, 1.5), 0);
  assert.equal(feed(watch, 0.1, 0.4), 0, '0.6 is not speech at a bar of 0.7');
});

test('a new stretch starts again from nothing', () => {
  const watch = new PauseWatch();
  watch.start();
  feed(watch, 0.9, 1.5);
  watch.start();
  feed(watch, 0.9, 0.5);
  assert.equal(feed(watch, 0.1, 0.4), 0);
});
