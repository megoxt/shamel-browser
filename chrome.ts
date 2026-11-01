export function nextChromeHidden(previousY: number, nextY: number, currentlyHidden: boolean): boolean {
  if (nextY > 48 && nextY - previousY > 12) return true;
  if (previousY - nextY > 10 || nextY < 8) return false;
  return currentlyHidden;
}
