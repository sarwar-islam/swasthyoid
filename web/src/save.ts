import { phone } from "./alarm";

/** Saves text or bytes as a file through the browser; nothing of it is kept in browser storage. In the Android app the phone asks where. */
export function saveFile(name: string, type: string, content: BlobPart) {
  const blob = new Blob([content], { type });
  const app = phone();
  if (app) {
    const reader = new FileReader();
    reader.onload = () => app.save(name, type, (reader.result as string).split(",")[1] ?? "");
    reader.readAsDataURL(blob);
    return;
  }
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

export const printPage = () => { const app = phone(); if (app) app.print(); else window.print(); };
