/* eslint-disable func-names */
/* eslint-disable no-underscore-dangle */
/* eslint-disable @typescript-eslint/ban-ts-comment */
import { useRef, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useAiState } from '@/context/ai-state-context';
import { useSubtitle } from '@/context/subtitle-context';
import { useChatHistory } from '@/context/chat-history-context';
import { audioTaskQueue } from '@/utils/task-queue';
import { audioManager } from '@/utils/audio-manager';
import { playOrHold, voiceUnlock } from '@/services/voice-unlock';
import { hiddenPlay } from '@/services/hidden-play';
import { helperMic } from '@/services/helper-mic';
import { toaster } from '@/components/ui/toaster';
import { useWebSocket } from '@/context/websocket-context';
import { DisplayText } from '@/services/websocket-service';
import { useLive2DExpression } from '@/hooks/canvas/use-live2d-expression';
import * as LAppDefine from '../../../WebSDK/src/lappdefine';

// Simple type alias for Live2D model
type Live2DModel = any;

interface AudioTaskOptions {
  audioBase64: string
  volumes: number[]
  sliceLength: number
  displayText?: DisplayText | null
  expressions?: string[] | number[] | null
  speaker_uid?: string
  forwarded?: boolean
  /** The server's id for this sentence: Virgil's ear on the Mac plays it by id (OLV1-39). */
  audioId?: string
}

/**
 * Custom hook for handling audio playback tasks with Live2D lip sync
 */
export const useAudioTask = () => {
  const { t } = useTranslation();
  const { aiState, backendSynthComplete, setBackendSynthComplete } = useAiState();
  const { setSubtitleText } = useSubtitle();
  const { appendResponse, appendAIMessage } = useChatHistory();
  const { sendMessage } = useWebSocket();
  const { setExpression } = useLive2DExpression();

  // State refs to avoid stale closures
  const stateRef = useRef({
    aiState,
    setSubtitleText,
    appendResponse,
    appendAIMessage,
  });

  // Note: currentAudioRef and currentModelRef are now managed by the global audioManager

  stateRef.current = {
    aiState,
    setSubtitleText,
    appendResponse,
    appendAIMessage,
  };

  /**
   * Stop current audio playback and lip sync (delegates to global audioManager)
   */
  const stopCurrentAudioAndLipSync = useCallback(() => {
    audioManager.stopCurrentAudioAndLipSync();
  }, []);

  /**
   * Handle audio playback with Live2D lip sync
   */
  const handleAudioPlayback = (options: AudioTaskOptions): Promise<void> => new Promise((resolve) => {
    const {
      aiState: currentAiState,
      setSubtitleText: updateSubtitle,
      appendResponse: appendText,
      appendAIMessage: appendAI,
    } = stateRef.current;

    // Skip if already interrupted
    if (currentAiState === 'interrupted') {
      console.warn('Audio playback blocked by interruption state.');
      resolve();
      return;
    }

    const {
      audioBase64, displayText, expressions, forwarded, audioId,
    } = options;

    // Update display text
    if (displayText) {
      appendText(displayText.text);
      appendAI(displayText.text, displayText.name, displayText.avatar);
      if (audioBase64) {
        updateSubtitle(displayText.text);
      }
      if (!forwarded) {
        sendMessage({
          type: "audio-play-start",
          display_text: displayText,
          forwarded: true,
        });
      }
    }

    try {
      // Process audio if available
      if (audioBase64) {
        const audioDataUrl = `data:audio/wav;base64,${audioBase64}`;

        // Get Live2D manager and model
        const live2dManager = (window as any).getLive2DManager?.();
        if (!live2dManager) {
          console.error('Live2D manager not found');
          resolve();
          return;
        }

        const model = live2dManager.getModel(0);
        if (!model) {
          console.error('Live2D model not found at index 0');
          resolve();
          return;
        }
        console.log('Found model for audio playback');

        if (!model._wavFileHandler) {
          console.warn('Model does not have _wavFileHandler for lip sync');
        } else {
          console.log('Model has _wavFileHandler available');
        }

        // Set expression if available
        const lappAdapter = (window as any).getLAppAdapter?.();
        if (lappAdapter && expressions?.[0] !== undefined) {
          setExpression(
            expressions[0],
            lappAdapter,
            `Set expression to: ${expressions[0]}`,
          );
        }

        // Start talk motion
        if (LAppDefine && LAppDefine.PriorityNormal) {
          console.log("Starting random 'Talk' motion");
          model.startRandomMotion(
            "Talk",
            LAppDefine.PriorityNormal,
          );
        } else {
          console.warn("LAppDefine.PriorityNormal not found - cannot start talk motion");
        }

        // Setup audio element
        const audio = new Audio(audioDataUrl);
        // Virgil's ear on the Mac plays it aloud (OLV1-39): here it plays muted, for its
        // timing and the mouth, and the ear is told the moment it begins.
        const helperPlays = helperMic.on && Boolean(audioId);
        audio.muted = helperPlays;

        // Register with global audio manager IMMEDIATELY after creating audio
        // A stop ends this sentence's task at once (cleanup is defined below and runs once).
        // eslint-disable-next-line @typescript-eslint/no-use-before-define
        audioManager.setCurrentAudio(audio, model, () => cleanup());
        let isFinished = false;
        let started = false;
        let heldToken: number | null = null;
        let counted = false;
        // A sentence refused again on his click's retry is re-held, not held twice.
        let heldCounted = false;

        // Counted once, from whichever comes first: the play() promise or the
        // element's own `playing` event. Safari in a hidden tab played without the
        // promise being counted (OLV1-33, 2026-11-12).
        const countStarted = () => {
          if (counted) return;
          counted = true;
          hiddenPlay.noteStarted();
        };
        audio.addEventListener('playing', countStarted);

        const cleanup = () => {
          audioManager.clearCurrentAudio(audio);
          // A sentence held for his click and then stopped is let go here.
          if (heldToken !== null) {
            voiceUnlock.release(heldToken);
            heldToken = null;
          }
          if (!isFinished) {
            isFinished = true;
            resolve();
          }
        };

        const stillWanted = () => stateRef.current.aiState !== 'interrupted'
          && audioManager.hasCurrentAudio();

        // Enhance lip sync sensitivity
        const lipSyncScale = 2.0;

        const startLipSync = () => {
          if (model._wavFileHandler) {
            if (!model._wavFileHandler._initialized) {
              console.log('Applying enhanced lip sync');
              model._wavFileHandler._initialized = true;

              const originalUpdate = model._wavFileHandler.update.bind(model._wavFileHandler);
              model._wavFileHandler.update = function (deltaTimeSeconds: number) {
                const result = originalUpdate(deltaTimeSeconds);
                // @ts-ignore
                this._lastRms = Math.min(2.0, this._lastRms * lipSyncScale);
                return result;
              };
            }

            if (audioManager.hasCurrentAudio()) {
              model._wavFileHandler.start(audioDataUrl);
            } else {
              console.warn('WavFileHandler start skipped - audio was stopped');
            }
          }
        };

        audio.addEventListener('canplaythrough', () => {
          // canplaythrough can fire more than once for one element.
          if (started) return;
          // Check for interruption before playback
          if (!stillWanted()) {
            console.warn('Audio playback cancelled due to interruption or audio was stopped');
            cleanup();
            return;
          }
          started = true;

          console.log('Starting audio playback with lip sync');
          // Virgil (OLV7-31): a browser that refuses to play until the page is
          // clicked no longer loses the sentence - it is held, the page says
          // so, and his click plays it (services/voice-unlock.ts).
          playOrHold(() => audio.play(), voiceUnlock, {
            onPlaying: () => {
              heldToken = null;
              countStarted();
              if (helperPlays) sendMessage({ type: 'helper-play', audio_id: audioId });
              startLipSync();
            },
            onHeld: (token) => {
              heldToken = token;
              if (!heldCounted) {
                heldCounted = true;
                hiddenPlay.noteHeld();
              }
            },
            stillWanted,
            onDropped: cleanup,
            onFailed: (err) => {
              console.error("Audio play error:", err);
              toaster.create({
                title: `${t('error.audioPlayback')}: ${err}`,
                type: "error",
                duration: 4000,
              });
              cleanup();
            },
          });
        });

        audio.addEventListener('ended', () => {
          console.log("Audio playback completed");
          countStarted();
          hiddenPlay.noteFinished();
          cleanup();
        });

        audio.addEventListener('error', (error) => {
          console.error("Audio playback error:", error);
          cleanup();
        });

        audio.load();
      } else {
        resolve();
      }
    } catch (error) {
      console.error('Audio playback setup error:', error);
      toaster.create({
        title: `${t('error.audioPlayback')}: ${error}`,
        type: "error",
        duration: 2000,
      });
      resolve();
    }
  });

  // Handle backend synthesis completion
  useEffect(() => {
    let isMounted = true;

    const handleComplete = async () => {
      await audioTaskQueue.waitForCompletion();
      if (isMounted && backendSynthComplete) {
        stopCurrentAudioAndLipSync();
        // Virgil (OLV1-33): counts only - how much was said while his tab was hidden.
        sendMessage({ type: "frontend-playback-complete", hidden_tab: hiddenPlay.take() });
        setBackendSynthComplete(false);
      }
    };

    handleComplete();

    return () => {
      isMounted = false;
    };
  }, [backendSynthComplete, sendMessage, setBackendSynthComplete, stopCurrentAudioAndLipSync]);

  /**
   * Add a new audio task to the queue
   */
  const addAudioTask = async (options: AudioTaskOptions) => {
    const { aiState: currentState } = stateRef.current;

    if (currentState === 'interrupted') {
      console.log('Skipping audio task due to interrupted state');
      return;
    }

    console.log(`Adding audio task ${options.displayText?.text} to queue`);
    audioTaskQueue.addTask(() => handleAudioPlayback(options));
  };

  return {
    addAudioTask,
    appendResponse,
    stopCurrentAudioAndLipSync,
  };
};
