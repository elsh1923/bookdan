import { Platform, Share } from 'react-native';

/** What happened to an exported file: saved to the downloads (web), handed to the share sheet (phone), or the person closed the sheet. */
export type ExportResult = 'saved' | 'shared' | 'dismissed';

/**
 * Gives the person a CSV file. On the web it is downloaded, with the byte-order mark that makes Excel read Amharic names as UTF-8 (the server
 * adds the same mark to its own file). On a phone it goes to the share sheet as text, to send to email, WhatsApp or a notes app: this build
 * has no file-sharing module, and adding one would stop the update from reaching installed apps over the air.
 */
export async function exportCsv(fileName: string, csv: string): Promise<ExportResult> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return 'saved';
  }
  const result = await Share.share({ title: fileName, message: csv });
  return result.action === Share.dismissedAction ? 'dismissed' : 'shared';
}
