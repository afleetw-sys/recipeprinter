/**
 * The contents page's two lines: a small label ("Contents") and a heading
 * ("What's inside"). Each is stored on the project as `tocKicker`/`tocTitle`:
 *
 * - unset: the cook never touched it, so it prints its default;
 * - "": the cook cleared it, so it isn't printed, like any other cleared line
 *   in a book, and the page toolbar offers it back;
 * - anything else: their words.
 */
export type ContentsLine = "kicker" | "title";

export const CONTENTS_LINE_DEFAULT: Record<ContentsLine, string> = {
  kicker: "Contents",
  title: "What's inside",
};

/** The words a contents line shows and edits: "" once cleared. */
export function contentsLineText(line: ContentsLine, stored: string | undefined): string {
  return stored ?? CONTENTS_LINE_DEFAULT[line];
}

type ContentsMeta = { meta: { tocKicker?: string; tocTitle?: string } };

/** What the contents page's editor needs from the project. */
export function contentsInlineEdit(
  projectMeta: ContentsMeta & {
    setTocKicker: (value: string | undefined) => void;
    setTocTitle: (value: string | undefined) => void;
  },
) {
  return {
    kicker: contentsLineText("kicker", projectMeta.meta.tocKicker),
    title: contentsLineText("title", projectMeta.meta.tocTitle),
    onKickerChange: projectMeta.setTocKicker,
    onTitleChange: projectMeta.setTocTitle,
  };
}
