// Virgil (OLV1-33): the server must hear "frontend-playback-complete" once per turn.
// useAudioTask is mounted three times, and when it sent the message every turn produced
// three; the server read the last, a copy with zero hidden-tab counts. These checks keep
// the send in one hook, mounted in one place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SRC = 'src/renderer/src';

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const files = sources(SRC).map((path) => ({
  path: path.replace(/\\/g, '/'),
  text: readFileSync(path, 'utf-8'),
}));

test('only useTurnEnd sends frontend-playback-complete', () => {
  const senders = files
    .filter((f) => /type:\s*['"]frontend-playback-complete['"]/.test(f.text))
    .map((f) => f.path);
  assert.deepEqual(senders, [`${SRC}/hooks/utils/use-turn-end.ts`]);
});

test('useTurnEnd is mounted in exactly one component, the session-long WebSocketHandler', () => {
  const callers = files
    .filter((f) => /\buseTurnEnd\(\)/.test(f.text) && !f.path.endsWith('use-turn-end.ts'))
    .map((f) => ({ path: f.path, calls: (f.text.match(/\buseTurnEnd\(\)/g) ?? []).length }));
  assert.deepEqual(callers, [{ path: `${SRC}/services/websocket-handler.tsx`, calls: 1 }]);
});

test('useAudioTask, mounted three times, no longer answers the end of a turn', () => {
  const hook = files.find((f) => f.path.endsWith('hooks/utils/use-audio-task.ts'));
  assert.ok(hook);
  assert.doesNotMatch(hook.text, /frontend-playback-complete|hiddenPlay\.take\(/);
});
