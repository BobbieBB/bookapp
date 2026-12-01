// The browser's file picker: the text of the chosen file, or null if none was chosen.
type FileInput = {
  type: string;
  accept: string;
  files: ArrayLike<{ text(): Promise<string> }> | null;
  onchange: (() => void) | null;
  click(): void;
};

export function pickTextFile(): Promise<string | null> {
  const doc = (globalThis as { document?: { createElement(tag: 'input'): FileInput } }).document;
  if (!doc) return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) resolve(null);
      else file.text().then(resolve, () => resolve(null));
    };
    input.click();
  });
}
