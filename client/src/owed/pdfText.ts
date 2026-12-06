/**
 * Pulls the text layer out of a PDF, on this device. Rebuilds lines from item positions so a
 * pay stub's "label … amount … amount" rows stay together. Loaded only when the user picks a
 * file, so the main bundle doesn't carry pdf.js.
 */
export async function pdfText(file: File, maxPages = 4): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), disableFontFace: true, useSystemFonts: false }).promise;
  const out: string[] = [];
  try {
    for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const rows = new Map<number, { x: number; s: string }[]>();
      for (const it of content.items) {
        if (!("str" in it) || !it.str.trim()) continue;
        const [, , , , x, y] = it.transform as number[];
        // Items within 3 points vertically are on the same line.
        const key = [...rows.keys()].find((k) => Math.abs(k - y) < 3) ?? y;
        rows.set(key, [...(rows.get(key) ?? []), { x, s: it.str }]);
      }
      for (const k of [...rows.keys()].sort((a, b) => b - a))
        out.push(rows.get(k)!.sort((a, b) => a.x - b.x).map((i) => i.s).join("   "));
    }
  } finally {
    await doc.destroy();
  }
  return out.join("\n");
}
