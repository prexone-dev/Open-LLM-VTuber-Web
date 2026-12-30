// Virgil (OLV1-37): every change of model started one more drawing loop and stopped none:
// after six changes seven loops asked for every frame (the frame-rate limit let one draw).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FrameLoop } from '../../src/renderer/WebSDK/src/frame-loop.ts';

/** A screen whose frames the test shows one at a time. */
function screen() {
  let waiting = new Map<number, () => void>();
  let last = 0;
  return {
    request: (fn: () => void) => { last += 1; waiting.set(last, fn); return last; },
    cancel: (id: number) => { waiting.delete(id); },
    show: () => { const now = waiting; waiting = new Map(); now.forEach((fn) => fn()); },
  };
}

test('it draws at once and then once for each frame', () => {
  const s = screen();
  const loop = new FrameLoop(s.request, s.cancel);
  let draws = 0;
  loop.start(() => { draws += 1; });
  assert.equal(draws, 1);
  s.show(); s.show();
  assert.equal(draws, 3);
});

test('starting again replaces the running loop', () => {
  const s = screen();
  const loop = new FrameLoop(s.request, s.cancel);
  let first = 0;
  let second = 0;
  loop.start(() => { first += 1; });
  loop.start(() => { second += 1; });
  s.show(); s.show();
  assert.equal(first, 1);
  assert.equal(second, 3);
});

test('a stopped loop draws no more', () => {
  const s = screen();
  const loop = new FrameLoop(s.request, s.cancel);
  let draws = 0;
  loop.start(() => { draws += 1; });
  loop.stop();
  s.show();
  assert.equal(draws, 1);
});

test('a loop stopped from inside its own drawing asks for no further frame', () => {
  const s = screen();
  const loop = new FrameLoop(s.request, s.cancel);
  let draws = 0;
  loop.start(() => { draws += 1; if (draws === 2) loop.stop(); });
  s.show(); s.show(); s.show();
  assert.equal(draws, 2);
});

test('the avatar is drawn by this loop only, and releasing it stops the loop', () => {
  const text = readFileSync('src/renderer/WebSDK/src/lappdelegate.ts', 'utf-8').replace(/\r/g, '');
  const body = (name: string) => text.match(new RegExp(`  public ${name}\\(\\): void \\{\\n([\\s\\S]*?)\\n  \\}`))?.[1] ?? '';
  assert.doesNotMatch(text, /requestAnimationFrame\(/);
  assert.match(body('run'), /this\._frameLoop\.start\(/);
  assert.match(body('release'), /this\._frameLoop\.stop\(\)/);
});
