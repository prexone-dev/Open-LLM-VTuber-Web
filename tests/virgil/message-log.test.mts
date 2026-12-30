// Virgil (OLV1-37): the page logged every server message whole. The browser's console keeps
// what is logged, so each reply's audio stayed in memory after it had been played.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { forLog } from '../../src/renderer/src/services/message-log.ts';

test('audio and volumes are logged by size, the small fields as they are', () => {
  const message = {
    type: 'audio',
    audio: 'A'.repeat(5000),
    volumes: new Array(400).fill(0.5),
    display_text: { text: 'Hello.', name: 'V' },
    actions: { expressions: [3] },
    forwarded: false,
    slice_length: 20,
  };
  assert.deepEqual(forLog(message), {
    type: 'audio',
    audio: '<5000 chars>',
    volumes: '<400 items>',
    display_text: { text: 'Hello.', name: 'V' },
    actions: { expressions: [3] },
    forwarded: false,
    slice_length: 20,
  });
});

test('long text deep inside a message is logged by size', () => {
  assert.deepEqual(
    forLog({ images: [{ source: 'camera', data: 'B'.repeat(9000) }] }),
    { images: [{ source: 'camera', data: '<9000 chars>' }] },
  );
});

test('the logged value shares no object with the message', () => {
  const message = { type: 'x', actions: { expressions: [1] } };
  const logged = forLog(message) as typeof message;
  assert.notEqual(logged, message);
  assert.notEqual(logged.actions, message.actions);
  assert.notEqual(logged.actions.expressions, message.actions.expressions);
});

test('empty and missing values are kept', () => {
  assert.deepEqual(forLog({ a: null, b: undefined, c: '' }), { a: null, b: undefined, c: '' });
});

test('no whole message or picture is logged', () => {
  const src = 'src/renderer/src';
  const whole = /console\.\w+\([^;]*,\s*(message|images)\s*\)/;
  for (const path of [
    `${src}/services/websocket-handler.tsx`,
    `${src}/services/websocket-service.tsx`,
    `${src}/hooks/utils/use-media-capture.tsx`,
  ]) {
    assert.doesNotMatch(readFileSync(path, 'utf-8'), whole, path);
  }
});

test('a sentence that is stopped does not log its audio element', () => {
  // Stopping a sentence fires its error event; the event holds the element and its audio.
  const text = readFileSync('src/renderer/src/hooks/utils/use-audio-task.ts', 'utf-8');
  assert.doesNotMatch(text, /console\.\w+\("Audio playback error:", error\)/);
});
