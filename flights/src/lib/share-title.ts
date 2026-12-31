/** Used by both the page and the Worker, so keep it free of browser code and large imports. */
export const SHARE_PATH = '/shared';
export const NAME_LENGTH = 24;

/** Names appear in link previews on our domain, so only letters and name punctuation get through. */
export const cleanName = (name?: string | null) =>
  (name ?? '').normalize('NFC').replace(/[^\p{L}\p{M}'’ -]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NAME_LENGTH).trim();

export function shareTitle(name?: string | null, year?: string | number | null): string {
  const who = cleanName(name);
  const when = /^\d{4}$/.test(String(year ?? '')) ? `${year} ` : '';
  return who ? `View ${who}’s ${when}Flights` : `View My ${when}Flights`;
}
