/**
 * Which book is in your hand, which are on their way back, and what a click,
 * Escape or the back button does next — with no `three`, no GSAP and no DOM.
 *
 * The choreography is #371's, accepted as prototyped, with #531's change: a click
 * picks a book up and it arrives **closed** and cover-on, and the visitor opens
 * it; a click on another puts the first back and then picks the second up; a
 * book caught on its way back plays forward again, to the next rest; a second
 * pickup may start while another book is still returning; reduced motion cuts
 * to closed, then to open, and straight back. Everything that draws is behind
 * `PickupEffects`, so every one of those rules is a unit test here, and
 * `pickup.ts` only supplies the effects.
 *
 * **Pickup owns one history entry**. Picking up pushes it, carrying
 * the book in `history.state` and never in the address; Escape and an
 * empty-space click go through `history.back()`, so all three ways of putting a
 * book down leave history as it was before the pickup. A swap replaces the
 * entry's state rather than pushing a second one.
 */

/**
 * `held` is in the hand and past the lift: closed at rest, opening, or open.
 * Which of the three is a reading of its own (`Holding.opened`, and `closed()`,
 * which is true only at the closed rest), so every rule that reads `held` is
 * unchanged. A wait that needs a book at rest reads one of those too.
 */
export type Phase = 'lifting' | 'held' | 'returning';

/**
 * One book's motion, from the shelf (0) to open in the hand (1). It stops once
 * on the way, closed and cover-on: forward it rests there until played on, and
 * backward it passes the stop without resting.
 */
export interface Track {
  /** Forward, at normal speed, from wherever it is. It stops at closed. */
  play(): void;
  /** Backward, `speed` times faster than forward. It does not stop at closed. */
  reverse(speed: number): void;
  /**
   * Backward from open at normal speed, holding at the closed rest and reporting
   * `closed` there (#553). Any other call disarms the hold.
   */
  close(): void;
  /** Jump to the closed rest, where the track stops going forward. No motion. */
  finish(): void;
  /** Jump to the far end: open in the hand. No motion. */
  finishOpen(): void;
  /** Jump back to the shelf, with no motion. */
  rewind(): void;
  /** Stop at `progress`, 0..1. The tuner's scrub. */
  seek(progress: number): void;
  progress(): number;
  /** Where on the track the closed rest is, 0..1. */
  closedProgress(): number;
  /**
   * Whether the track is on the closed rest, which includes where `finish()` parks
   * it: a hair past the stop, so that playing on does not fire the stop again.
   * The one place that offset is known.
   */
  atClosedRest(): boolean;
  /** Whether the track is at its far end, open in the hand. */
  atEnd(): boolean;
  dispose(): void;
}

/** What a track reports back as it reaches a rest or either end of its run. */
export interface TrackEvents {
  /**
   * It reached closed in the hand, playing forward. Never fired playing
   * backward: a book on its way back must not read as closed at rest.
   * Properties, so a track may hand them on unbound.
   */
  readonly landed: () => void;
  /** It reached open, playing forward. */
  readonly opened: () => void;
  /** It came back to the closed rest by `close()`, and holds there. */
  readonly closed: () => void;
  /** It reached the shelf, playing backward. */
  readonly returned: () => void;
}

/** The pickup's one history entry, as this module needs to see it. */
export interface PickupHistory {
  /** Whether the current entry is the pickup's. */
  held(): boolean;
  push(book: string): void;
  replace(book: string): void;
  back(): void;
}

export interface PickupEffects<B> {
  /** A fresh, paused track for `book`, reporting its ends through `events`. */
  track(book: B, events: TrackEvents): Track;
  /** It left its slot: draw the shelf without it. */
  left(book: B): void;
  /**
   * One pick-up, at the book's first rest in the hand. Not sent again until the
   * book has been back in its slot: a close is not a pick-up, and neither is
   * catching the book on its way back.
   */
  pickedUp(book: B): void;
  /** It came to rest in the hand, closed and cover-on: from the shelf, by a close, or caught. */
  landed(book: B): void;
  /** The visitor opened it: the opening is playing, and the book is not at rest. */
  opening(book: B): void;
  /** It came to rest open in the hand. */
  opened(book: B): void;
  /** It is back in its slot: draw the shelf with it again. */
  settled(book: B): void;
  /** «Title» by «Author» on pickup, and empty when the hand is empty. */
  announce(book: B | undefined): void;
  /**
   * The visitor closed the open book (#553): the close is playing back to the
   * closed rest, where `landed` reports it as if it had just been picked up.
   */
  closing(book: B): void;
  reduced(): boolean;
  /** How much faster putting back runs than picking up. */
  returnSpeed(): number;
  readonly history: PickupHistory;
}

export interface Holding<B> {
  readonly book: B;
  readonly phase: Phase;
  /** Whether the book has been opened, and is open at rest in the hand. */
  readonly opened: boolean;
}

/** A book the pickup is moving, and the track it moves on. */
export interface Moving<B> {
  readonly book: B;
  readonly phase: Phase;
  progress(): number;
}

export interface PickupState<B> {
  /**
   * A click on `book`, or on empty space when `undefined`: pick it up. The book
   * in hand is left as it is; it is `clicked` that opens it.
   */
  select(book: B | undefined): void;
  /**
   * The shelf's click, which is what the canvas calls. With a book in hand and the
   * click already taken by the Ask drawer closing, nothing; on the book in hand,
   * open it; otherwise `select`.
   */
  clicked(book: B | undefined, takenByDrawer: boolean): void;
  /**
   * Open the book in your hand. Only a book closed at rest can be opened, and
   * returns whether it was.
   */
  open(): boolean;
  /** Whether the held book is closed at rest: what the Open button, the hint and the cursor read. */
  closed(): boolean;
  /** Escape, an empty-space click or the put-back control. */
  putBack(): void;
  /** The browser moved off the pickup's history entry: put everything back. */
  popped(): void;
  /** The context was lost: everything back in its slot at once, as a hard cut. */
  drop(): void;
  /**
   * Close the open book back to the closed rest it landed on (#553). Only a book
   * open at rest can be closed; returns whether it was.
   */
  close(): boolean;
  /** The book in your hand — lifting or held, never one going back. */
  holding(): Holding<B> | undefined;
  /** The latest book in motion, whatever its phase: what the tuner follows. */
  current(): Moving<B> | undefined;
  scrub(progress: number): void;
  play(): void;
  /** Rebuild every track from the motion as it now is, keeping where each one is. */
  retime(): void;
}

interface Active<B> {
  readonly book: B;
  phase: Phase;
  track: Track;
  /** Open at rest in the hand. */
  opened: boolean;
  /** The opening is playing, between `open()` and the `opened` event. */
  opening: boolean;
  /** The close is playing, between `close()` and the track's `closed` event. */
  closing: boolean;
  /** `pickedUp` was sent. It lasts as long as the entry: until the book is back in its slot. */
  counted: boolean;
}

export function createPickupState<B>(
  effects: PickupEffects<B>,
  id: (book: B) => string = String,
): PickupState<B> {
  let active: Active<B>[] = [];
  /** A book clicked while another went back, picked up once the hand is empty. */
  let queued: B | undefined;
  /**
   * The browser was asked to step back and its popstate has not come yet.
   * The entry stays current until it does, so a second put-back in that window —
   * a double click, or taps a busy phone delivers together — would step back
   * again, off the site.
   */
  let stepping = false;

  const find = (book: B): Active<B> | undefined => active.find((a) => id(a.book) === id(book));
  const holding = (): Active<B> | undefined => active.findLast((a) => a.phase !== 'returning');

  const remember = (book: B): void => {
    if (effects.history.held()) effects.history.replace(id(book));
    else effects.history.push(id(book));
  };

  const wire = (entry: Active<B>): Track =>
    effects.track(entry.book, {
      landed: () => {
        land(entry);
      },
      opened: () => {
        markOpened(entry);
      },
      closed: () => {
        markClosed(entry);
      },
      returned: () => {
        settle(entry);
      },
    });

  /** The book is closed at rest, whichever way it got there. */
  const land = (entry: Active<B>): void => {
    entry.phase = 'held';
    if (!entry.counted) {
      entry.counted = true;
      effects.pickedUp(entry.book);
    }
    effects.landed(entry.book);
  };

  /**
   * The book is open at rest. Also the end of a book caught inside the opening
   * stage, which never crossed the closed rest and so never fired `landed`.
   */
  const markOpened = (entry: Active<B>): void => {
    entry.phase = 'held';
    entry.opened = true;
    entry.opening = false;
    effects.opened(entry.book);
  };

  /** Back at the closed rest by a close: as it was when it landed. */
  const markClosed = (entry: Active<B>): void => {
    entry.closing = false;
    land(entry);
  };

  const pick = (book: B): void => {
    // Out of its slot first: the track is built from the book as lifted.
    effects.left(book);
    const entry: Active<B> = {
      book,
      phase: 'lifting',
      track: undefined as unknown as Track,
      opened: false,
      opening: false,
      closing: false,
      counted: false,
    };
    entry.track = wire(entry);
    active.push(entry);
    remember(book);
    effects.announce(book);
    if (effects.reduced()) {
      entry.track.finish();
      land(entry);
    } else {
      entry.track.play();
    }
  };

  const settle = (entry: Active<B>): void => {
    entry.track.dispose();
    active = active.filter((a) => a !== entry);
    effects.settled(entry.book);
    if (active.length === 0 && queued !== undefined) {
      const next = queued;
      queued = undefined;
      pick(next);
    }
  };

  /** Starts one book back. History is the caller's. */
  const sendBack = (entry: Active<B>): void => {
    if (entry.phase === 'returning') return;
    entry.phase = 'returning';
    // A book caught on its way back and landing closed can open again, whether
    // the reverse began open or in the middle of the opening.
    entry.opened = false;
    entry.opening = false;
    // A close in flight goes home with the rest: `reverse` disarms its hold.
    entry.closing = false;
    if (holding() === undefined) effects.announce(undefined);
    if (effects.reduced()) {
      entry.track.rewind();
      settle(entry);
    } else {
      entry.track.reverse(effects.returnSpeed());
    }
  };

  /** Asks the browser to leave the pickup's entry. Its popstate clears `stepping`. */
  const stepBack = (): void => {
    stepping = true;
    effects.history.back();
  };

  const putBackAll = (): void => {
    for (const entry of [...active]) sendBack(entry);
  };

  const open = (): boolean => {
    const entry = holding();
    if (entry?.phase !== 'held' || entry.opened || entry.opening || entry.closing) return false;
    if (effects.reduced()) {
      entry.track.finishOpen();
      markOpened(entry);
      return true;
    }
    entry.opening = true;
    effects.opening(entry.book);
    entry.track.play();
    return true;
  };

  return {
    clicked(book, takenByDrawer) {
      const current = holding();
      if (takenByDrawer && current !== undefined) return;
      if (book !== undefined && current !== undefined && id(current.book) === id(book)) {
        open();
        return;
      }
      this.select(book);
    },

    open,

    closed() {
      const entry = holding();
      return entry?.phase === 'held' && !entry.opened && !entry.opening && !entry.closing;
    },

    select(book) {
      if (book === undefined) {
        this.putBack();
        return;
      }
      // The latest click wins, whatever was waiting for the hand to empty.
      queued = undefined;
      const same = find(book);
      const current = holding();
      if (same !== undefined) {
        if (same.phase !== 'returning') return;
        // A book picked up since goes back first: the hand holds one.
        if (current !== undefined) sendBack(current);
        // Caught on its way back: forward again, from wherever it is.
        same.phase = 'lifting';
        remember(book);
        effects.announce(book);
        // Caught before the reverse has moved a frame, it is still where it was put
        // back from. On the closed rest, playing on would carry it through the stop
        // and open it, so it lands there again. At the far end, playing forward
        // fires nothing and the book would never settle, so it is open again.
        if (same.track.atClosedRest()) {
          same.track.finish();
          land(same);
          return;
        }
        if (same.track.atEnd()) {
          same.track.finishOpen();
          markOpened(same);
          return;
        }
        same.track.play();
        return;
      }
      if (current === undefined) {
        pick(book);
        return;
      }
      // Put the first back, then pick the new one up.
      queued = book;
      sendBack(current);
    },

    putBack() {
      // Mid-swap the hand is empty, and what is put back is the book waiting for it.
      if (stepping || (holding() === undefined && queued === undefined)) return;
      if (effects.history.held()) {
        stepBack();
      } else {
        queued = undefined;
        putBackAll();
      }
    },

    popped() {
      stepping = false;
      queued = undefined;
      putBackAll();
    },

    drop() {
      queued = undefined;
      const lost = active;
      active = [];
      for (const entry of lost) {
        entry.track.rewind();
        entry.track.dispose();
        effects.settled(entry.book);
      }
      if (lost.length === 0) return;
      effects.announce(undefined);
      // Only an entry this drop emptied is stepped off. A stale pickup entry,
      // reached by the forward button with nothing in hand, stays: stepping back
      // from it on a rebuild could take the visitor off the site.
      // Nor is it stepped off twice, when a put-back has already asked.
      if (effects.history.held() && !stepping) stepBack();
    },

    close() {
      const entry = holding();
      if (entry?.phase !== 'held' || !entry.opened || entry.closing) return false;
      entry.opened = false;
      entry.closing = true;
      effects.closing(entry.book);
      if (effects.reduced()) {
        entry.track.finish();
        markClosed(entry);
      } else {
        entry.track.close();
      }
      return true;
    },

    holding() {
      const entry = holding();
      return entry === undefined
        ? undefined
        : { book: entry.book, phase: entry.phase, opened: entry.opened };
    },

    current() {
      const entry = active.at(-1);
      return entry === undefined
        ? undefined
        : { book: entry.book, phase: entry.phase, progress: () => entry.track.progress() };
    },

    scrub(progress) {
      active.at(-1)?.track.seek(progress);
    },

    play() {
      const entry = active.at(-1);
      if (entry === undefined) return;
      if (entry.phase === 'returning') entry.phase = 'lifting';
      entry.track.play();
    },

    retime() {
      for (const entry of active) {
        const at = entry.track.progress();
        entry.track.dispose();
        entry.track = wire(entry);
        // A rest is kept, not its fraction of a track whose length just changed.
        // A close in flight lands where it was going.
        if (entry.closing) {
          entry.track.finish();
          markClosed(entry);
        } else if (entry.opened) {
          entry.track.finishOpen();
        } else if (entry.phase === 'held' && !entry.opening) {
          entry.track.finish();
        } else if (entry.opening) {
          entry.track.seek(Math.max(at, entry.track.closedProgress()));
          entry.track.play();
        } else {
          entry.track.seek(at);
          if (entry.phase === 'returning') entry.track.reverse(effects.returnSpeed());
          else entry.track.play();
        }
      }
    },
  };
}
