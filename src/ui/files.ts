/**
 * Getting files off and onto the phone. Share sheet first (lets the seller
 * send a backup straight to Messenger/Drive), download as the fallback.
 */

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled';

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  // Clean up later: WebKit cancels the download if the link/URL vanish too soon.
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 30_000);
}

export async function shareOrDownload(
  filename: string,
  content: string,
  type = 'application/json',
): Promise<ShareOutcome> {
  const file = new File([content], filename, { type });
  if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // Share failed for another reason (e.g. not allowed): fall back to download.
    }
  }
  download(file);
  return 'downloaded';
}

export const shareOutcomeText: Record<ShareOutcome, string> = {
  shared: 'Shared.',
  downloaded: 'Saved to your Downloads.',
  cancelled: 'Cancelled.',
};
