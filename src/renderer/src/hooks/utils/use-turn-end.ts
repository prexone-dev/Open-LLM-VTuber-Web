import { useEffect } from 'react';
import { useAiState } from '@/context/ai-state-context';
import { useWebSocket } from '@/context/websocket-context';
import { audioTaskQueue } from '@/utils/task-queue';
import { audioManager } from '@/utils/audio-manager';
import { hiddenPlay } from '@/services/hidden-play';

/**
 * Tells the server when a turn has finished playing: once per turn.
 *
 * Mount this in one place only (WebSocketHandler, which lives for the whole session).
 * It used to sit inside useAudioTask, which is mounted three times, so every turn sent
 * three frontend-playback-complete messages; the first carried the hidden-tab counts,
 * the other two carried zeros, and the server read the last (Virgil OLV1-33).
 */
export const useTurnEnd = () => {
  const { backendSynthComplete, setBackendSynthComplete } = useAiState();
  const { sendMessage } = useWebSocket();

  useEffect(() => {
    let isMounted = true;

    const handleComplete = async () => {
      await audioTaskQueue.waitForCompletion();
      if (isMounted && backendSynthComplete) {
        audioManager.stopCurrentAudioAndLipSync();
        // Counts only - how much was said while his tab was hidden.
        sendMessage({ type: 'frontend-playback-complete', hidden_tab: hiddenPlay.take() });
        setBackendSynthComplete(false);
      }
    };

    handleComplete();

    return () => {
      isMounted = false;
    };
  }, [backendSynthComplete, sendMessage, setBackendSynthComplete]);
};
