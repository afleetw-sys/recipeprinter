/**
 * Where a cookbook dialog shows the price, someone whose invite gives free cookbooks
 * (lib/partner.ts) sees that their books are free instead. Same box as the price, so the dialog
 * keeps its shape. Gifts see it too, so it never says "partner".
 */
export function PartnerCookbookPrice({ className = "cookbook-tour__price" }: { className?: string }) {
  return (
    <div className={className}>
      <p className="cookbook-tour__amount">
        Free <span className="cookbook-tour__per">for you</span>
      </p>
      <p>Download and print it as often as you like.</p>
    </div>
  );
}
