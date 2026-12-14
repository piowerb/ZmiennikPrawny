// Udostępnianie: na telefonie systemowe menu (Messenger, WhatsApp, SMS…), na komputerze kopiowanie linku.

/** Czy pokazać „Udostępnij” zamiast „Kopiuj link” – urządzenie dotykowe z menu udostępniania. */
export function canShare(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  return typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
}

/**
 * Otwiera systemowe menu udostępniania, a gdy go nie ma – kopiuje link.
 * 'shared' – udostępniono, 'copied' – skopiowano, 'cancel' – zamknięto menu, 'error' – nie udało się.
 */
export async function shareOrCopy(data: { title: string; url: string }): Promise<'shared' | 'copied' | 'cancel' | 'error'> {
  if (canShare()) {
    try {
      await navigator.share({ title: data.title, url: data.url });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancel';
      /* np. brak uprawnień – spróbuj skopiować */
    }
  }
  try {
    await navigator.clipboard.writeText(data.url);
    return 'copied';
  } catch {
    return 'error';
  }
}
