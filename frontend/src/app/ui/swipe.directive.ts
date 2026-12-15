import { Directive, ElementRef, NgZone, OnDestroy, OnInit, booleanAttribute, inject, input, output } from '@angular/core';

/** Distance a finger travels before the gesture axis is decided. */
export const AXIS_LOCK_PX = 10;
/** A click that follows a gesture within this window is swallowed. */
export const CLICK_SUPPRESS_MS = 350;
/** Holding still this long starts a long press. */
export const LONG_PRESS_MS = 500;

export interface SwipeMove {
  /** Horizontal travel since the gesture started, in px (negative = left). */
  dx: number;
}

/** True when the person asked the system for less motion: gestures still work, without follow-the-finger animation. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isGesturePointer(event: PointerEvent): boolean {
  return event.pointerType === 'touch' || event.pointerType === 'pen';
}

/**
 * Horizontal swipe and long press for touch and pen (`touch-action: pan-y`, so vertical scrolling
 * stays native). The axis is decided after 10 px; pointer capture is taken only once the axis is
 * horizontal, so a tap still reaches the buttons inside. After a swipe or a long press, the next
 * click is suppressed for 350 ms so it does not trigger the button or row under the finger.
 * Mouse pointers are ignored.
 */
@Directive({
  selector: '[mwSwipe]',
  standalone: true,
  host: { '[style.touch-action]': '"pan-y"' },
})
export class MwSwipeDirective implements OnInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);

  /** Disables the directive when false. */
  readonly enabled = input(true, { alias: 'mwSwipe', transform: booleanAttribute });
  readonly longPressEnabled = input(false, { alias: 'mwSwipeLongPress', transform: booleanAttribute });

  /** While a horizontal swipe is in progress. */
  readonly swipeMove = output<SwipeMove>();
  /** When a horizontal swipe ends, with its total travel. */
  readonly swipeEnd = output<SwipeMove>();
  /** When the browser takes over (for example a vertical scroll) after a horizontal swipe started. */
  readonly swipeCancel = output<void>();
  readonly longPress = output<void>();

  private pointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private axis: 'x' | 'y' | null = null;
  private longPressTimer: ReturnType<typeof setTimeout> | null = null;
  private longPressed = false;
  private suppressClicksUntil = 0;
  private readonly listeners: Array<[string, EventListener, AddEventListenerOptions | boolean]> = [];

  ngOnInit(): void {
    this.listen('pointerdown', (event) => this.onDown(event as PointerEvent));
    this.listen('pointermove', (event) => this.onMove(event as PointerEvent));
    this.listen('pointerup', (event) => this.onUp(event as PointerEvent));
    this.listen('pointercancel', () => this.onCancel());
    this.listen('click', (event) => this.onClick(event), true);
    this.listen('contextmenu', (event) => {
      if (this.pointerId !== null && this.longPressEnabled()) event.preventDefault();
    });
  }

  ngOnDestroy(): void {
    this.clearLongPress();
    for (const [type, listener, options] of this.listeners) this.host.removeEventListener(type, listener, options);
  }

  private listen(type: string, listener: EventListener, options: AddEventListenerOptions | boolean = false): void {
    this.zone.runOutsideAngular(() => this.host.addEventListener(type, listener, options));
    this.listeners.push([type, listener, options]);
  }

  private onDown(event: PointerEvent): void {
    if (!this.enabled() || !isGesturePointer(event) || this.pointerId !== null) return;
    this.pointerId = event.pointerId;
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.axis = null;
    if (this.longPressEnabled()) {
      this.longPressTimer = setTimeout(() => {
        this.longPressTimer = null;
        if (this.axis !== null || this.pointerId === null) return;
        this.axis = 'y';
        this.longPressed = true;
        this.suppressClicksUntil = Number.POSITIVE_INFINITY;
        this.zone.run(() => this.longPress.emit());
      }, LONG_PRESS_MS);
    }
  }

  private onMove(event: PointerEvent): void {
    if (event.pointerId !== this.pointerId) return;
    const dx = event.clientX - this.startX;
    const dy = event.clientY - this.startY;
    if (this.axis === null) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_LOCK_PX) return;
      this.clearLongPress();
      this.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (this.axis === 'x') {
        try {
          this.host.setPointerCapture(event.pointerId);
        } catch {
          // Synthetic or already released pointers cannot be captured; the gesture still works.
        }
      }
    }
    if (this.axis === 'x') {
      this.zone.run(() => this.swipeMove.emit({ dx }));
    }
  }

  private onUp(event: PointerEvent): void {
    if (event.pointerId !== this.pointerId) return;
    const dx = event.clientX - this.startX;
    const axis = this.axis;
    const longPressed = this.longPressed;
    this.reset();
    if (longPressed) {
      this.suppressNextClick();
    } else if (axis === 'x') {
      this.suppressNextClick();
      this.zone.run(() => this.swipeEnd.emit({ dx }));
    }
  }

  private onCancel(): void {
    const wasSwiping = this.axis === 'x';
    if (this.longPressed) this.suppressNextClick();
    this.reset();
    if (wasSwiping) this.zone.run(() => this.swipeCancel.emit());
  }

  private onClick(event: Event): void {
    if (Date.now() <= this.suppressClicksUntil) {
      // Only the click that ends the gesture is swallowed; a later tap works at once.
      if (this.pointerId === null) this.suppressClicksUntil = 0;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    }
  }

  private suppressNextClick(): void {
    this.suppressClicksUntil = Date.now() + CLICK_SUPPRESS_MS;
  }

  private clearLongPress(): void {
    if (this.longPressTimer !== null) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  private reset(): void {
    this.clearLongPress();
    if (this.pointerId !== null && this.host.hasPointerCapture?.(this.pointerId)) {
      this.host.releasePointerCapture(this.pointerId);
    }
    this.pointerId = null;
    this.axis = null;
    this.longPressed = false;
  }
}

export interface DragDown {
  /** Downward travel in px (never negative). */
  dy: number;
}

/**
 * Downward drag for touch and pen, used to close bottom sheets from their grip. The host gets
 * `touch-action: none`, so put it on a handle, not on scrollable content.
 */
@Directive({
  selector: '[mwDragDown]',
  standalone: true,
  host: {
    '[style.touch-action]': '"none"',
    '(pointerdown)': 'onDown($event)',
    '(pointermove)': 'onMove($event)',
    '(pointerup)': 'onUp($event)',
    '(pointercancel)': 'onCancel()',
  },
})
export class MwDragDownDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly dragMove = output<DragDown>();
  readonly dragEnd = output<DragDown>();
  private pointerId: number | null = null;
  private startY = 0;

  onDown(event: PointerEvent): void {
    if (!isGesturePointer(event) || this.pointerId !== null) return;
    this.pointerId = event.pointerId;
    this.startY = event.clientY;
    try {
      this.host.setPointerCapture(event.pointerId);
    } catch {
      // See MwSwipeDirective.
    }
  }

  onMove(event: PointerEvent): void {
    if (event.pointerId !== this.pointerId) return;
    this.dragMove.emit({ dy: Math.max(0, event.clientY - this.startY) });
  }

  onUp(event: PointerEvent): void {
    if (event.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.dragEnd.emit({ dy: Math.max(0, event.clientY - this.startY) });
  }

  onCancel(): void {
    if (this.pointerId === null) return;
    this.pointerId = null;
    this.dragEnd.emit({ dy: 0 });
  }
}

/**
 * Pull-to-refresh on touch screens: when the page is scrolled to the top and the finger pulls
 * down, `pullMove` reports the distance and `pullEnd` fires on release. Uses touch events so it
 * can stop the browser's own overscroll only while pulling from the top.
 */
@Directive({ selector: '[mwPull]', standalone: true })
export class MwPullDirective implements OnInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  readonly enabled = input(true, { alias: 'mwPull', transform: booleanAttribute });
  readonly pullMove = output<DragDown>();
  readonly pullEnd = output<DragDown>();

  private startY: number | null = null;
  private startX = 0;
  private pulling = false;
  private distance = 0;
  private readonly onStart = (event: TouchEvent) => {
    if (!this.enabled() || event.touches.length !== 1 || window.scrollY > 0) return;
    // A sheet or dialog above the page handles its own drags (for example drag-to-close).
    if ((event.target as Element | null)?.closest?.('[role="dialog"], [role="alertdialog"]')) return;
    this.startY = event.touches[0].clientY;
    this.startX = event.touches[0].clientX;
    this.pulling = false;
    this.distance = 0;
  };
  private readonly onMove = (event: TouchEvent) => {
    if (this.startY === null) return;
    const dy = event.touches[0].clientY - this.startY;
    const dx = event.touches[0].clientX - this.startX;
    if (!this.pulling) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_LOCK_PX) return;
      if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || window.scrollY > 0) {
        this.startY = null;
        return;
      }
      this.pulling = true;
    }
    if (event.cancelable) event.preventDefault();
    this.distance = Math.max(0, dy);
    this.zone.run(() => this.pullMove.emit({ dy: this.distance }));
  };
  private readonly onEnd = () => {
    if (this.startY === null) return;
    const wasPulling = this.pulling;
    this.startY = null;
    this.pulling = false;
    if (wasPulling) this.zone.run(() => this.pullEnd.emit({ dy: this.distance }));
  };

  ngOnInit(): void {
    this.zone.runOutsideAngular(() => {
      this.host.addEventListener('touchstart', this.onStart, { passive: true });
      this.host.addEventListener('touchmove', this.onMove, { passive: false });
      this.host.addEventListener('touchend', this.onEnd);
      this.host.addEventListener('touchcancel', this.onEnd);
    });
  }

  ngOnDestroy(): void {
    this.host.removeEventListener('touchstart', this.onStart);
    this.host.removeEventListener('touchmove', this.onMove);
    this.host.removeEventListener('touchend', this.onEnd);
    this.host.removeEventListener('touchcancel', this.onEnd);
  }
}
