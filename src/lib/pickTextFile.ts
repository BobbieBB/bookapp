// The phone's file picker (Files on iPhone, Downloads and Drive on Android): the text of the chosen file, or null
// if none was chosen. The web version is pickTextFile.web.ts.
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

export async function pickTextFile(): Promise<string | null> {
  // Any type: Android labels a .csv from Downloads in different ways (text/csv, text/comma-separated-values,
  // application/octet-stream…). A file that isn't a Goodreads export is caught when it is read.
  const picked = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
  if (picked.canceled || !picked.assets?.length) return null;
  return new File(picked.assets[0].uri).text();
}
