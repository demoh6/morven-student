/** Short opening Takbir notification for the Prayer Pause scheduler. */
const ADHAN_OPENING_SRC = '/audio/adhan-opening-takbirs.mp3';
const ADHAN_VOLUME = 0.12;

let audio: HTMLAudioElement | null = null;
let unlocked = false;
let unlockListenersBound = false;
let unlockGestureHandler: (() => void) | null = null;

function getAudio(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  if (!audio) {
    audio = new Audio(ADHAN_OPENING_SRC);
    audio.preload = 'auto';
    // This scales the user's system/browser volume and never overrides mute.
    audio.volume = ADHAN_VOLUME;
  }
  return audio;
}

function unlockAudio(): void {
  if (unlocked) return;
  const player = getAudio();
  if (!player) return;
  // A muted, transient play from a real user gesture satisfies browsers that
  // gate media playback. The scheduled prayer playback remains audible.
  player.muted = true;
  void player.play().then(() => {
    player.pause();
    player.currentTime = 0;
    player.muted = false;
    unlocked = true;
    if (unlockGestureHandler && typeof document !== 'undefined') {
      document.removeEventListener('pointerdown', unlockGestureHandler, true);
      document.removeEventListener('keydown', unlockGestureHandler, true);
      unlockGestureHandler = null;
    }
  }).catch(() => {
    player.muted = false;
  });
}

/** Bind once; actual playback still occurs only at the scheduled prayer time. */
export function preparePrayerAdhanAudio(): void {
  if (unlockListenersBound || typeof document === 'undefined') return;
  unlockListenersBound = true;
  const onGesture = () => {
    unlockAudio();
  };
  unlockGestureHandler = onGesture;
  document.addEventListener('pointerdown', onGesture, true);
  document.addEventListener('keydown', onGesture, true);
}

/** Best effort: audio failures must never affect prayer scheduling. */
export function playPrayerAdhanOpening(): void {
  const player = getAudio();
  if (!player || !unlocked) return;
  try {
    player.currentTime = 0;
    player.volume = ADHAN_VOLUME;
    void player.play().catch(() => {
      // Missing asset, muted device, or browser policy: keep the timer running.
    });
  } catch {
    // Some media implementations throw synchronously when audio is unavailable.
  }
}

