import { announce } from '../ui/a11y';

export interface Screen {
  readonly id: string;
  readonly element: HTMLElement;
  /** Spoken title when the screen opens. */
  readonly title: string;
  onShow?(): void;
  onHide?(): void;
}

/** Shows one overlay screen at a time and moves focus into it. */
export class ScreenRouter {
  private readonly screens = new Map<string, Screen>();
  private current: Screen | null = null;

  constructor(private readonly root: HTMLElement) {}

  register(screen: Screen): void {
    screen.element.hidden = true;
    screen.element.dataset.screen = screen.id;
    this.root.append(screen.element);
    this.screens.set(screen.id, screen);
  }

  show(id: string): void {
    const next = this.screens.get(id);
    if (!next) throw new Error(`Unknown screen ${id}`);
    this.hide();
    next.element.hidden = false;
    this.current = next;
    next.onShow?.();
    announce(next.title);
    const focusable = next.element.querySelector<HTMLElement>('[autofocus], button:not(:disabled), input, select');
    focusable?.focus();
  }

  hide(): void {
    if (!this.current) return;
    this.current.element.hidden = true;
    this.current.onHide?.();
    this.current = null;
  }

  get active(): string | null {
    return this.current?.id ?? null;
  }
}
