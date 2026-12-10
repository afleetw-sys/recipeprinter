/**
 * How much of the paper a browser's print actually gives the page, recorded.
 *
 * lib/printRecordings.ts is about Print's events; this is about the sheet. Each
 * recording comes from the same probe (a document of a set width in CSS inches,
 * ruled in 0.02in rows), printed for real and read back from the PDF the
 * browser made: where the ruler starts on the sheet, how many points one CSS
 * inch came out as, and which row was the last on page 1. Add one by printing
 * the probe, never by reasoning about a browser.
 *
 * The rule every WebKit recording so far obeys: the document's width is fitted
 * to the printable width, and a page holds `printable height / printable width`
 * times the document's width, in CSS units. So on iPhone Safari a page box
 * fits one sheet only if `box height <= document width * heightPt / widthPt`.
 */

export interface PrintAreaRecording {
  name: string;
  /** Browser, version, device, paper, and how the run went. */
  source: string;
  /** The sheet, in points. */
  paper: { widthPt: number; heightPt: number };
  /** The box the page is drawn in, in points from the sheet's top left.
      `heightPt` is the range the 0.02in rows pin it to: [at least, under]. */
  printable: { leftPt: number; topPt: number; widthPt: number; heightPt: [number, number] };
}

export const printAreaRecordings: PrintAreaRecording[] = [
  {
    name: "Safari, iPhone, iOS 18.0, Letter",
    source:
      "iPhone 16 Pro simulator, iOS 18.0 (22A3351), Safari; Letter, portrait, 100%, no printer; the sheet's own PDF. " +
      "8.5in document: 62.589pt per CSS inch, page 1 ended between rows 10.46in and 10.48in. " +
      "9.5in document: 56.001pt per CSS inch, page 1 ended between 11.68in and 11.70in. " +
      "Safari's URL, date and 'Page X of Y' sit below the box, at 735-752pt.",
    paper: { widthPt: 612, heightPt: 792 },
    printable: { leftPt: 40, topPt: 40, widthPt: 532, heightPt: [654.7, 655.2] },
  },
  {
    name: "Safari, iPhone, iOS 26.5, Letter",
    source:
      "iPhone 17 Pro simulator, iOS 26.5 (23F77), Safari; Letter, portrait, 100%, no printer; the sheet's own PDF. " +
      "Identical to iOS 18.0 at both widths: 62.589 / 56.001pt per CSS inch, page 1 ending at 10.46-10.48in / 11.68-11.70in.",
    paper: { widthPt: 612, heightPt: 792 },
    printable: { leftPt: 40, topPt: 40, widthPt: 532, heightPt: [654.7, 655.2] },
  },
  {
    name: "Safari, iPhone, iOS 17.5, Letter",
    source:
      "iPhone 15 simulator, iOS 17.5 (21F79), Safari; Letter, portrait, 100%, no printer; the sheet's own PDF. " +
      "8.5in document: 62.589pt per CSS inch, page 1 ending between rows 10.46in and 10.48in, as on 18.0 and 26.5.",
    paper: { widthPt: 612, heightPt: 792 },
    printable: { leftPt: 40, topPt: 40, widthPt: 532, heightPt: [654.7, 655.2] },
  },
  {
    name: "Chrome 158, Mac, headless, Letter",
    source:
      "Mac, Chrome 158.0.8127.108 headless --print-to-pdf, no header/footer, the probe's `@page { margin: 0 }`. " +
      "8.5in document: exactly 72pt per CSS inch from the sheet's corner, page 1 ended at 11.00in. " +
      "Unlike WebKit, a 9.5in document was shrunk to fit and its page held 12.29in, so a wider box is not neutral in Chrome.",
    paper: { widthPt: 612, heightPt: 792 },
    printable: { leftPt: 0, topPt: 0, widthPt: 612, heightPt: [792, 792] },
  },
];

/** iPhone Safari's Letter printable box: every iOS version recorded gives the same one. */
export const iPhoneSafariLetter = printAreaRecordings.filter((r) => r.name.startsWith("Safari, iPhone"));

/**
 * The tallest page box, in CSS inches, that one sheet holds when the document
 * is `documentWidthIn` wide, by the WebKit rule above (the recording's lower
 * bound, so a pass is a pass on every run).
 */
export function pageHeightHeldIn(recording: PrintAreaRecording, documentWidthIn: number): number {
  return (documentWidthIn * recording.printable.heightPt[0]) / recording.printable.widthPt;
}
