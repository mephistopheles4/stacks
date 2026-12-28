/**
 * Back to a page that never finished loading.
 *
 * A browser can keep the page a visitor leaves and show it again on Back, as it was. Safari ends the
 * downloads under way as soon as the next page starts to load, so a page left while the list of books
 * or the room was loading is kept with a load that failed: no books, or the plain shelf and no room.
 * That page is loaded again instead. One that had finished comes back as it was left.
 *
 * ⚠️ **Asked when the page is shown again, never on `pagehide`**: on an iPhone the load has failed
 * before `pagehide` fires, and nothing tells that failure from any other. So a load that failed for
 * its own reasons gets another try here too. There is no loop: a page loaded again is a new one, which
 * nobody has come back to.
 */
export function reloadUnlessFinished(
  page: Pick<Window, 'addEventListener'>,
  finished: () => boolean,
  reload: () => void,
): void {
  page.addEventListener('pageshow', (event) => {
    if (event.persisted && !finished()) reload();
  });
}
