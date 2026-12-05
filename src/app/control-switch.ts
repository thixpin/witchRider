import type { WebcamProvider } from '../input/webcam-provider';

/**
 * The single activation gate for the camera (contracts/input-provider.md, guarantee 3).
 * Consent lives only in memory for this page session; a saved camera preference never grants it,
 * so keyboard stays active after a reload until the player opts in again.
 */
export class ControlSwitch {
  private consent = false;
  /** Set when the camera was released while hidden; only a deliberate resume restarts it. */
  needsResume = false;

  constructor(private readonly webcam: WebcamProvider) {}

  get consented(): boolean {
    return this.consent;
  }

  /** Call only from a deliberate player action (the consent screen's button). */
  grantConsent(): void {
    this.consent = true;
  }

  /** Starts the camera; refuses without consent. Rejects with an InputFailure on failure. */
  async startCamera(): Promise<void> {
    if (!this.consent) throw new Error('Camera start requires consent');
    this.needsResume = false;
    await this.webcam.start();
  }

  /** Switching to keyboard, leaving the game or the camera screens: the camera turns off. */
  useKeyboard(): void {
    this.needsResume = false;
    this.webcam.stop();
  }

  /** Page hidden or unloaded: release the camera and wait for a deliberate resume. */
  release(): boolean {
    const s = this.webcam.currentStatus;
    if (s === 'inactive' || s === 'error') return false;
    this.webcam.stop();
    this.needsResume = true;
    return true;
  }
}
