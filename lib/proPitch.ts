/**
 * Pro sold as a better RecipePrinter, not as the one feature that was clicked
 * (Amelia, 2026-12-19). Every upgrade dialog that leads with Pro says this
 * same pitch: three benefits of equal weight, each with its own product
 * picture (drawn in components/ProPitch.tsx) and one line. What opened the dialog is a small
 * line above the title (`ProUpgradeCopy.reason`), there so nobody wonders why
 * it appeared, never the headline.
 */
export const PRO_PITCH = {
  title: "Print what you want, how you want",
  lead: "Get all your recipes ready to print together, give them a look you love and never worry about running out of imports.",
  points: [
    { key: "together", title: "Print everything together", body: "Less time preparing recipes, more time cooking." },
    { key: "own", title: "Make them your own", body: "Every theme, with the freedom to personalize it." },
    { key: "imports", title: "Unlimited recipe imports", body: "Save every recipe you find, from websites, videos and photos." },
  ],
} as const;

export type ProPitchPointKey = (typeof PRO_PITCH.points)[number]["key"];
