/**
 * Hard spending cap for the STAGING project. Cloud Billing budgets only send alerts; this turns an
 * alert into a stop. A budget on recipeprinter-staging publishes to the Pub/Sub topic
 * `staging-budget`; when the month's cost reaches the budget, this function detaches the project
 * from its billing account. Every paid service in staging (functions, Storage beyond the free tier)
 * stops at once, and nothing more can be charged. Re-attach billing by hand in the console.
 *
 * It can only ever act on the project named in STAGING_PROJECT and refuses to touch production.
 * Deploy and test steps: docs/environments.md, "Spending limits".
 */
const functions = require("@google-cloud/functions-framework");
const {CloudBillingClient} = require("@google-cloud/billing");

const STAGING_PROJECT = process.env.STAGING_PROJECT || "recipeprinter-staging";
const PRODUCTION_PROJECT = "cookpilot-bbecb";
const billing = new CloudBillingClient();

functions.cloudEvent("stagingBudgetCap", async (cloudEvent) => {
  if (STAGING_PROJECT === PRODUCTION_PROJECT) throw new Error("Refusing to cap production.");
  const raw = cloudEvent?.data?.message?.data;
  const alert = raw ? JSON.parse(Buffer.from(raw, "base64").toString("utf8")) : {};
  const {costAmount, budgetAmount} = alert;
  if (typeof costAmount !== "number" || typeof budgetAmount !== "number") {
    console.log(`Not a budget notification; ignored. Event keys: ${Object.keys(cloudEvent ?? {})}; data keys: ${Object.keys(cloudEvent?.data ?? {})}`);
    return;
  }
  if (costAmount < budgetAmount) {
    console.log(`Staging cost ${costAmount} is under its budget ${budgetAmount}.`);
    return;
  }
  const name = `projects/${STAGING_PROJECT}`;
  const [info] = await billing.getProjectBillingInfo({name});
  if (!info.billingEnabled) {
    console.log("Billing is already off for staging.");
    return;
  }
  if (process.env.DRY_RUN === "1") {
    console.log(`DRY RUN: staging cost ${costAmount} reached its budget ${budgetAmount}; would turn billing off for ${STAGING_PROJECT}.`);
    return;
  }
  await billing.updateProjectBillingInfo({name, projectBillingInfo: {billingAccountName: ""}});
  console.log(`Staging cost ${costAmount} reached its budget ${budgetAmount}: billing turned off for ${STAGING_PROJECT}.`);
});
