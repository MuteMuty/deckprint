// Sharing a deck. Where the browser has a share sheet (the Web Share API), it gets the link, a line of
// words and the strip's picture, if it takes files; otherwise the link is copied. Either way the deck goes
// only where the visitor sends it: nothing is uploaded. Plain logic, with the browser's parts handed in,
// so it can be tested in Node.

/** The browser's share sheet and clipboard, as far as sharing a deck needs them. */
export interface ShareHost {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  copy?: (text: string) => Promise<void>;
}

export interface Shared {
  url: string;
  title: string;
  text: string;
  file: File;
}

export type Outcome = { method: "share"; picture: boolean } | { method: "copy"; copied: boolean } | { method: "cancelled" };

export async function shareDeck(host: ShareHost, what: Shared): Promise<Outcome> {
  if (host.share) {
    const data: ShareData = { url: what.url, title: what.title, text: what.text };
    const picture = host.canShare?.({ files: [what.file] }) === true;
    try {
      await host.share(picture ? { ...data, files: [what.file] } : data);
      return { method: "share", picture };
    } catch (e) {
      // The visitor closed the sheet: that's their answer, not a failure.
      if ((e as Error)?.name === "AbortError") return { method: "cancelled" };
      // Refused (no user gesture left, a policy): copy instead.
    }
  }
  if (!host.copy) return { method: "copy", copied: false };
  try {
    await host.copy(what.url);
    return { method: "copy", copied: true };
  } catch {
    return { method: "copy", copied: false };
  }
}

/**
 * One share at a time. A second tap on Share while the share sheet is still open would make the browser
 * refuse the second call, and that refusal would fall back to copying: so while one is in flight, more
 * calls are ignored (they return null). `onBusy` hears when it starts and ends, for the button's busy state.
 */
export function oneAtATime<R>(run: () => Promise<R>, onBusy?: (busy: boolean) => void): () => Promise<R | null> {
  let busy = false;
  return async () => {
    if (busy) return null;
    busy = true;
    onBusy?.(true);
    try {
      return await run();
    } finally {
      busy = false;
      onBusy?.(false);
    }
  };
}

export const copyMessage = (copied: boolean): string =>
  copied ? "Link copied. Whoever opens it sees this exact deck." : "Couldn't copy the link. The address bar holds this deck: copy it from there.";
