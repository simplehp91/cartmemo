import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export async function shareTextFile(filename: string, contents: string, mimeType: string): Promise<void> {
  const file = new File(Paths.cache, filename);
  await file.write(contents);
  const available = await Sharing.isAvailableAsync();
  if (!available) return;
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: filename });
}
