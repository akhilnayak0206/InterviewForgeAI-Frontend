/** Moves the focus from a list row that is about to go to the next row, the previous one, or `heading`. */
export function moveFocusOut(row: HTMLElement, heading: HTMLElement | null | undefined) {
  const focused = document.activeElement;
  if (focused && focused !== document.body && !row.contains(focused)) return;
  const neighbour = row.nextElementSibling ?? row.previousElementSibling;
  const button = neighbour?.querySelector("button");
  if (!button && heading) heading.tabIndex = -1;
  (button ?? heading)?.focus({ preventScroll: true });
}
