/**
 * A recipe's oven temperature as it prints on the meta line ("Oven 350°F").
 *
 * What the cook typed is kept: no unit is converted or guessed, so "180" stays
 * 180 whichever scale it was meant in. Only the degree sign a keyboard makes
 * awkward is filled in: "350" prints "350°", "350F" / "350 deg F" / "350
 * degrees F" print "350°F", "350-375 F" prints "350–375°F". Anything else
 * ("Gas 4", "moderate", "425°F then 375°F") prints as written.
 */
export function formatOvenTemp(value: string | null | undefined): string {
  const text = (value ?? "").trim().replace(/\s+/g, " ");
  if (!text) return "";
  const match = text.match(
    /^(\d{2,3}(?:\s*(?:-|–|to)\s*\d{2,3})?)\s*(?:°|º|˚|deg(?:rees?)?\.?)?\s*([CF])?\.?$/i,
  );
  if (!match) return text;
  const degrees = match[1].replace(/\s*(?:-|–|to)\s*/i, "–");
  return `${degrees}°${match[2] ? match[2].toUpperCase() : ""}`;
}
