/**
 * Global audio manager for handling audio playback and interruption
 * This ensures all components share the same audio reference
 */
class AudioManager {
  /** Told of every stop before the sentence is let go: Virgil's ear on the Mac, which may
   * be playing it aloud, stops too (OLV1-39). Set once, by websocket-service. */
  private stopHook: ((audio: HTMLAudioElement) => void) | null = null;

  /** Sets the hook; the returned function clears it only if it is still this one. */
  setStopHook(hook: ((audio: HTMLAudioElement) => void) | null): () => void {
    this.stopHook = hook;
    return () => {
      if (this.stopHook === hook) this.stopHook = null;
    };
  }

  private currentAudio: HTMLAudioElement | null = null;
  private currentModel: any | null = null;

  private onStop: (() => void) | null = null;

  /**
   * Set the current playing audio. `onStop` ends the sentence's task when it is stopped
   * (Virgil, OLV1-33): the queue waits for the sentence in flight, so a stop must end it
   * here rather than rely on the browser firing `error` for the emptied source.
   */
  setCurrentAudio(audio: HTMLAudioElement, model: any, onStop: (() => void) | null = null) {
    this.currentAudio = audio;
    this.currentModel = model;
    this.onStop = onStop;
  }

  /**
   * Stop current audio playback and lip sync
   */
  stopCurrentAudioAndLipSync() {
    if (this.currentAudio) {
      console.log('[AudioManager] Stopping current audio and lip sync');
      const audio = this.currentAudio;
      
      try {
        this.stopHook?.(audio);
      } catch (error) {
        console.warn('[AudioManager] The stop hook failed:', error);
      }

      // Stop audio playback
      audio.pause();
      audio.src = '';
      audio.load();
      const ended = this.onStop;
      this.onStop = null;
      ended?.();

      // Stop Live2D lip sync
      const model = this.currentModel;
      if (model && model._wavFileHandler) {
        try {
          // Release PCM data to stop lip sync calculation in update()
          model._wavFileHandler.releasePcmData();
          console.log('[AudioManager] Called _wavFileHandler.releasePcmData()');

          // Additional reset of state variables as fallback
          model._wavFileHandler._lastRms = 0.0;
          model._wavFileHandler._sampleOffset = 0;
          model._wavFileHandler._userTimeSeconds = 0.0;
          console.log('[AudioManager] Also reset _lastRms, _sampleOffset, _userTimeSeconds as fallback');
        } catch (e) {
          console.error('[AudioManager] Error stopping/resetting wavFileHandler:', e);
        }
      } else if (model) {
        console.warn('[AudioManager] Current model does not have _wavFileHandler to stop/reset.');
      } else {
        console.log('[AudioManager] No associated model found to stop lip sync.');
      }

      // Clear references
      this.currentAudio = null;
      this.currentModel = null;
    } else {
      console.log('[AudioManager] No current audio playing to stop.');
    }
  }

  /**
   * Clear the current audio reference (called when audio ends naturally)
   */
  clearCurrentAudio(audio: HTMLAudioElement) {
    if (this.currentAudio === audio) {
      this.currentAudio = null;
      this.currentModel = null;
      this.onStop = null;
    }
  }

  /**
   * Check if there's currently playing audio
   */
  hasCurrentAudio(): boolean {
    return this.currentAudio !== null;
  }
}

// Export singleton instance
export const audioManager = new AudioManager();