/**
 * Where a cookbook dialog shows the price, a partner (lib/partner.ts) sees that their books are
 * free instead. Same box as the price, so the dialog keeps its shape.
 */
export function PartnerCookbookPrice({ className = "cookbook-tour__price" }: { className?: string }) {
  return (
    <div className={className}>
      <p className="cookbook-tour__amount">
        Free <span className="cookbook-tour__per">with your partnership</span>
      </p>
      <p>Download and print every cookbook you make.</p>
    </div>
  );
}
