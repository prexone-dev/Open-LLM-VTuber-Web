/**
 * What the page writes to the browser's console about a message (Virgil OLV1-37).
 *
 * The console keeps the objects it is given: the newest ones always, and all of them while
 * Web Inspector is open. A message logged whole therefore kept its reply's audio in memory
 * long after it was played. This copy names the size of anything long and shares no object
 * or long text with the message.
 */
const MAX_TEXT = 500;
const MAX_ITEMS = 20;

export function forLog(value: unknown): unknown {
  // Not a shortened text: a slice can keep the whole original alive.
  if (typeof value === 'string') return value.length > MAX_TEXT ? `<${value.length} chars>` : value;
  if (Array.isArray(value)) {
    return value.length > MAX_ITEMS ? `<${value.length} items>` : value.map(forLog);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, forLog(item)]));
  }
  return value;
}
