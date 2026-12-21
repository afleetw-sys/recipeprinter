import { ingredientText } from "@/lib/recipeCardLayout";
import type { SubmittedRecipe } from "@/lib/book/collection";

/**
 * The recipe a contributor just sent, as the thank-you mockup draws it: the
 * title, "From" their name, then ingredients beside steps (stacked on a
 * phone). Plain on purpose, not a themed print card: it confirms what was
 * sent, and how it prints is the organizer's choice.
 */
export function ContributedRecipeCard({ recipe, contributor }: { recipe: SubmittedRecipe; contributor: string }) {
  const ingredients = recipe.ingredients.map(ingredientText).filter(Boolean);
  const steps = recipe.instructions.map((step) => step.text).filter(Boolean);
  return (
    <article className="rounded-xl border border-line bg-card p-cp-5">
      <header className="text-center">
        <h2 className="text-cp-h2 font-bold italic tracking-tight">{recipe.title}</h2>
        {contributor ? <p className="mt-cp-1 text-cp-body text-ink-soft">From {contributor}</p> : null}
      </header>
      <hr className="my-cp-4 border-line" />
      <div className="grid gap-cp-5 sm:grid-cols-2">
        {ingredients.length > 0 ? (
          <section>
            <h3 className="font-bold">Ingredients</h3>
            <ul className="mt-cp-2 flex flex-col gap-cp-2 text-cp-body">
              {ingredients.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          </section>
        ) : null}
        {steps.length > 0 ? (
          <section>
            <h3 className="font-bold">Steps</h3>
            <ol className="mt-cp-2 flex flex-col gap-cp-2 text-cp-body">
              {steps.map((line, index) => (
                <li key={index}>{steps.length > 1 ? `${index + 1}. ${line}` : line}</li>
              ))}
            </ol>
          </section>
        ) : null}
      </div>
    </article>
  );
}
