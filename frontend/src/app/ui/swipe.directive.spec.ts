import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CLICK_SUPPRESS_MS, LONG_PRESS_MS, MwDragDownDirective, MwPullDirective, MwSwipeDirective, SwipeMove } from './swipe.directive';

function pointer(type: string, x: number, y: number, pointerType = 'touch', pointerId = 1): Event {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperties(event, { pointerId: { value: pointerId }, pointerType: { value: pointerType } });
  return event;
}

@Component({
  standalone: true,
  imports: [MwSwipeDirective, MwDragDownDirective],
  template: `
    <div
      class="row"
      mwSwipe
      mwSwipeLongPress
      (swipeMove)="moves.push($event)"
      (swipeEnd)="ends.push($event)"
      (longPress)="longPresses = longPresses + 1"
    >
      <button type="button" (click)="clicks = clicks + 1">Acción</button>
    </div>
    <div class="grip" mwDragDown (dragEnd)="dragged.set($event.dy)"></div>
  `,
})
class HostComponent {
  moves: SwipeMove[] = [];
  ends: SwipeMove[] = [];
  longPresses = 0;
  clicks = 0;
  readonly dragged = signal(-1);
}

describe('MwSwipeDirective', () => {
  let host: HostComponent;
  let row: HTMLElement;
  let button: HTMLButtonElement;

  beforeEach(() => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    host = fixture.componentInstance;
    row = fixture.nativeElement.querySelector('.row');
    button = fixture.nativeElement.querySelector('button');
  });

  afterEach(() => vi.useRealTimers());

  it('keeps vertical scrolling native', () => {
    expect(row.style.touchAction).toBe('pan-y');
  });

  it('decides the axis only after 10 px and reports horizontal travel', () => {
    button.dispatchEvent(pointer('pointerdown', 100, 100));
    button.dispatchEvent(pointer('pointermove', 106, 102));
    expect(host.moves).toEqual([]);
    button.dispatchEvent(pointer('pointermove', 70, 104));
    button.dispatchEvent(pointer('pointerup', 60, 104));
    expect(host.moves).toEqual([{ dx: -30 }]);
    expect(host.ends).toEqual([{ dx: -40 }]);
  });

  it('ignores a mostly vertical movement', () => {
    button.dispatchEvent(pointer('pointerdown', 100, 100));
    button.dispatchEvent(pointer('pointermove', 104, 130));
    button.dispatchEvent(pointer('pointermove', 160, 140));
    button.dispatchEvent(pointer('pointerup', 160, 140));
    expect(host.moves).toEqual([]);
    expect(host.ends).toEqual([]);
  });

  it('suppresses the click that follows a swipe, then lets clicks through again', () => {
    vi.useFakeTimers();
    button.dispatchEvent(pointer('pointerdown', 100, 100));
    button.dispatchEvent(pointer('pointermove', 30, 100));
    button.dispatchEvent(pointer('pointerup', 30, 100));
    button.click();
    expect(host.clicks).toBe(0);
    vi.advanceTimersByTime(CLICK_SUPPRESS_MS + 1);
    button.click();
    expect(host.clicks).toBe(1);
  });

  it('swallows only one click after a swipe, so an immediate tap still works', () => {
    button.dispatchEvent(pointer('pointerdown', 100, 100));
    button.dispatchEvent(pointer('pointermove', 30, 100));
    button.dispatchEvent(pointer('pointerup', 30, 100));
    button.click();
    button.click();
    expect(host.clicks).toBe(1);
  });

  it('lets a tap reach the button', () => {
    button.dispatchEvent(pointer('pointerdown', 100, 100));
    button.dispatchEvent(pointer('pointerup', 102, 101));
    button.click();
    expect(host.clicks).toBe(1);
  });

  it('ignores mouse pointers', () => {
    button.dispatchEvent(pointer('pointerdown', 100, 100, 'mouse'));
    button.dispatchEvent(pointer('pointermove', 20, 100, 'mouse'));
    button.dispatchEvent(pointer('pointerup', 20, 100, 'mouse'));
    expect(host.ends).toEqual([]);
    button.click();
    expect(host.clicks).toBe(1);
  });

  it('fires a long press after holding still and swallows its click', () => {
    vi.useFakeTimers();
    button.dispatchEvent(pointer('pointerdown', 100, 100));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(host.longPresses).toBe(1);
    button.dispatchEvent(pointer('pointerup', 100, 100));
    button.click();
    expect(host.clicks).toBe(0);
  });

  it('does not fire a long press once the finger moved', () => {
    vi.useFakeTimers();
    button.dispatchEvent(pointer('pointerdown', 100, 100));
    button.dispatchEvent(pointer('pointermove', 100, 140));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(host.longPresses).toBe(0);
  });

  it('reports the downward drag of a sheet grip', () => {
    const grip = document.querySelector('.grip') as HTMLElement;
    grip.dispatchEvent(pointer('pointerdown', 10, 10));
    grip.dispatchEvent(pointer('pointermove', 10, 60));
    grip.dispatchEvent(pointer('pointerup', 10, 100));
    expect(host.dragged()).toBe(90);
  });
});

@Component({
  standalone: true,
  imports: [MwPullDirective],
  template: `
    <div class="page" mwPull (pullEnd)="pulls.push($event.dy)">
      <p class="content">Lista</p>
      <div role="dialog"><p class="sheet">Hoja</p></div>
    </div>
  `,
})
class PullHostComponent {
  readonly pulls: number[] = [];
}

describe('MwPullDirective', () => {
  function touch(target: Element, type: string, y: number): void {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [{ clientX: 50, clientY: y }] });
    target.dispatchEvent(event);
  }

  function pull(target: Element, distance: number): void {
    touch(target, 'touchstart', 10);
    touch(target, 'touchmove', 10 + distance / 2);
    touch(target, 'touchmove', 10 + distance);
    touch(target, 'touchend', 10 + distance);
  }

  it('reports a pull from the top of the page, but not a drag that starts in a sheet', () => {
    const fixture = TestBed.configureTestingModule({ imports: [PullHostComponent] }).createComponent(PullHostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    pull(el.querySelector('.content')!, 120);
    pull(el.querySelector('.sheet')!, 120);
    expect(fixture.componentInstance.pulls).toEqual([120]);
  });
});
