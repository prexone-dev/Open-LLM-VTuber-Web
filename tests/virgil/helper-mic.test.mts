// The microphone from Virgil's ear on the Mac (Virgil OLV1-39, 2026-12-12). Run: npm run test:virgil
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Framer, HelperMic, toSamples } from '../../src/renderer/src/services/helper-mic.ts';
import { audioManager } from '../../src/renderer/src/utils/audio-manager.ts';

const floats = (...values: number[]) => new Float32Array(values).buffer;

test('the server turning the ear on or off is told once to each listener', () => {
  const mic = new HelperMic();
  const seen: boolean[] = [];
  const off = mic.onChange((state) => seen.push(state.on));
  mic.note({ on: true, rate: 16000 });
  mic.note({ on: true, rate: 16000 });
  mic.note({ on: false });
  off();
  mic.note({ on: true });
  assert.deepEqual(seen, [true, false]);
  assert.equal(mic.on, true);
});

test('anything but a plain true is off', () => {
  const mic = new HelperMic();
  mic.note({ on: 'yes' });
  assert.equal(mic.on, false);
});

test('samples reach the detector only while the ear serves this page', () => {
  const mic = new HelperMic();
  const got: number[] = [];
  mic.setSink((s) => got.push(...s));
  mic.feed(floats(0.5));
  mic.note({ on: true });
  mic.feed(floats(0.25, -0.25));
  mic.feed('not audio');
  assert.deepEqual(got, [0.25, -0.25]);
  assert.equal(mic.received, 2);
});

test('binary messages are read as float32, a ragged end dropped', () => {
  assert.deepEqual(Array.from(toSamples(floats(1, -1)) ?? []), [1, -1]);
  const ragged = new Uint8Array(new Uint8Array(floats(0.5)).length + 2);
  ragged.set(new Uint8Array(floats(0.5)));
  assert.deepEqual(Array.from(toSamples(ragged) ?? []), [0.5]);
  assert.equal(toSamples(new ArrayBuffer(2)), null);
  assert.equal(toSamples(null), null);
});

test('the stream is cut into the detector\'s frames, in order, keeping the rest', () => {
  const framer = new Framer(4);
  assert.equal(framer.push(new Float32Array([1, 2, 3])).length, 0);
  const frames = framer.push(new Float32Array([4, 5, 6, 7, 8, 9]));
  assert.deepEqual(frames.map((f) => Array.from(f)), [[1, 2, 3, 4], [5, 6, 7, 8]]);
  framer.clear();
  assert.equal(framer.push(new Float32Array([1, 2, 3])).length, 0);
});

test('every stop of a sentence is told to the ear first', () => {
  const stopped: unknown[] = [];
  const clear = audioManager.setStopHook((audio) => stopped.push(audio));
  const audio = { pause() {}, load() {}, src: 'x', muted: true } as unknown as HTMLAudioElement;
  audioManager.setCurrentAudio(audio, null);
  audioManager.stopCurrentAudioAndLipSync();
  clear();
  assert.deepEqual(stopped, [audio]);
});

test('clearing an old stop hook leaves a newer one in place', () => {
  const seen: string[] = [];
  const clearOld = audioManager.setStopHook(() => seen.push('old'));
  const clearNew = audioManager.setStopHook(() => seen.push('new'));
  clearOld();
  const audio = { pause() {}, load() {}, src: 'x', muted: true } as unknown as HTMLAudioElement;
  audioManager.setCurrentAudio(audio, null);
  audioManager.stopCurrentAudioAndLipSync();
  clearNew();
  assert.deepEqual(seen, ['new']);
});
