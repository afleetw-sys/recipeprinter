import type { Metadata } from "next";
import {
  LegalContactDetails,
  LegalInternalLink,
  LegalLink,
  LegalList,
  LegalPage,
  LegalSection,
  type LegalSectionSpec,
} from "@/components/LegalPage";
import { GOVERNING_LAW, LEGAL_ENTITY, PARTNER_TERMS_LAST_UPDATED } from "@/lib/legal";
import { pageMetadata } from "@/lib/seo";

/**
 * The partner program's terms (docs/affiliate-program-plan.md). Linked from a partner's page and
 * from a partner invite before it's claimed. Every number here is what CookPilot's commission
 * code does (functions/src/recipePrinterCommissionRules.ts, recipePrinterAffiliate.ts): change
 * them together, never one without the other.
 *
 * Not indexed: it's for partners, not for search.
 */
export const metadata: Metadata = {
  ...pageMetadata({
    title: "Partner Terms",
    description: "How RecipePrinter partners earn, when they're paid, and what we ask of them.",
    path: "/partner-terms",
  }),
  robots: { index: false, follow: true },
};

// Stable ids: partners may link to a clause. Retitle freely, never change an id.
const SECTIONS: LegalSectionSpec[] = [
  { id: "agreement", title: "Agreement" },
  { id: "referrals", title: "How a cook is credited to you" },
  { id: "earnings", title: "What you earn" },
  { id: "refunds", title: "Refunds and the 30-day hold" },
  { id: "payouts", title: "Payouts" },
  { id: "taxes", title: "Taxes" },
  { id: "disclosure", title: "Telling people you're a partner" },
  { id: "conduct", title: "How to share" },
  { id: "changes", title: "Changes to rates and these terms" },
  { id: "ending", title: "Ending the partnership" },
  { id: "relationship", title: "Our relationship" },
  { id: "liability", title: "Liability" },
  { id: "general", title: "General" },
  { id: "contact", title: "Contact" },
];

export default function PartnerTermsPage() {
  return (
    <LegalPage
      title="Partner Terms"
      lede="How RecipePrinter partners earn, when you're paid, and what we ask of you when you share RecipePrinter."
      lastUpdated={PARTNER_TERMS_LAST_UPDATED}
      sections={SECTIONS}
    >
      <LegalSection id="agreement" index={1} title="Agreement">
        <p>
          These Partner Terms are an agreement between you and {LEGAL_ENTITY} (&ldquo;we&rdquo; or
          &ldquo;us&rdquo;), which runs RecipePrinter. They apply once you claim a partner invite, or
          get a referral link from Share and earn in your account menu, and they sit alongside our{" "}
          <LegalInternalLink href="/terms">Terms of Service</LegalInternalLink> and{" "}
          <LegalInternalLink href="/privacy">Privacy Policy</LegalInternalLink>, which still cover
          your own use of RecipePrinter.
        </p>
        <p>
          You get a referral link, and your invite may also come with free Pro, free cookbooks, or
          discount codes. Your partner page (Partner, in your account menu) always shows what yours
          includes.
        </p>
        <p>
          You can choose the name in your link. It can&apos;t be someone else&apos;s name or brand, or
          suggest that you are RecipePrinter, and we may change one that does.
        </p>
        <p>You need to be at least 18 to be a partner.</p>
      </LegalSection>

      <LegalSection id="referrals" index={2} title="How a cook is credited to you">
        <LegalList>
          <li>
            <strong>Your link.</strong> When someone follows your referral link, we remember it in
            their browser for 90 days. If they sign up or sign in during that time, their account is
            credited to you.
          </li>
          <li>
            <strong>Your discount code.</strong> When someone uses one of your discount codes at
            checkout, their account is credited to you, even if they never followed your link.
          </li>
          <li>
            <strong>First partner keeps it.</strong> An account is credited to the first partner who
            sent it, and that never changes.
          </li>
          <li>
            <strong>Not credited:</strong> your own account, and anyone who had already bought
            something from RecipePrinter before they followed your link or used your code.
          </li>
        </LegalList>
        <p>
          We can only credit what we can track. If someone clears their cookies, blocks them, or
          signs up on a different device without your code, we may not know you sent them. Our
          records decide which partner an account is credited to.
        </p>
      </LegalSection>

      <LegalSection id="earnings" index={3} title="What you earn">
        <p>
          Unless your invite says otherwise, you earn 40% of what each account credited to you pays
          in its first year, after tax, for:
        </p>
        <LegalList>
          <li>Pro and Studio plans, including renewals;</li>
          <li>cookbooks; and</li>
          <li>gifts it buys for someone else.</li>
        </LegalList>
        <p>
          The first year is the 12 months after an account&apos;s first purchase of any of these.
          After that, what it buys doesn&apos;t earn a commission. A yearly plan is paid for once in
          that time, so it earns once.
        </p>
        <p>
          Other purchases, such as import packs, don&apos;t earn a commission. Neither does a free
          account or anything given away, because nothing was paid. If someone switches plans and part
          of a payment is refunded, that part doesn&apos;t earn either. Your partner page shows how many
          cooks you&apos;ve sent and what you&apos;ve earned.
        </p>
      </LegalSection>

      <LegalSection id="refunds" index={4} title="Refunds and the 30-day hold">
        <p>
          Each sale is held for 30 days before it can be paid, in case it&apos;s refunded. A sale
          that&apos;s refunded or charged back during the hold earns nothing. If a sale you were
          already paid for is refunded later, that amount comes off your next payout.
        </p>
      </LegalSection>

      <LegalSection id="payouts" index={5} title="Payouts">
        <LegalList>
          <li>
            We pay once a month, to your bank account, through Stripe. You&apos;ll set this up once,
            before your first payout: Stripe asks for your bank details and tax form, and we never see
            your full bank or tax ID numbers.
          </li>
          <li>
            A payout is sent once you have $25 or more ready to pay. Anything less carries over to
            the next month.
          </li>
          <li>
            Commissions are counted in US dollars. If your bank account is in another currency,
            Stripe converts it at its own rate. We pay Stripe&apos;s payout fees.
          </li>
          <li>
            We can only pay once your payouts are set up. Until then, we hold what you&apos;re owed.
            Anything still unclaimed 12 months after it was ready to pay is no longer owed.
          </li>
          <li>
            Stripe can&apos;t pay out to every country. If it can&apos;t pay you where you live,
            we&apos;ll work out another way with you.
          </li>
          <li>
            We may hold a payout while we look into sales that look like fraud or break these terms,
            and we don&apos;t pay commissions on sales that do.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="taxes" index={6} title="Taxes">
        <p>
          You&apos;re responsible for any taxes on what you earn. Stripe asks for your tax form (a W-9
          in the US, or a W-8 outside it) when you set up payouts, and payments are reported to tax
          authorities where the law requires it. In the US, Stripe sends you a 1099 for any year
          you&apos;re paid enough to need one.
        </p>
        <p>
          Payouts are provided by Stripe and are subject to the{" "}
          <LegalLink href="https://stripe.com/connect-account/legal">Stripe Connected Account Agreement</LegalLink>,
          which includes the{" "}
          <LegalLink href="https://stripe.com/legal">Stripe Terms of Service</LegalLink>. By setting up
          payouts, you agree to it, and you allow us to share your partner details and payouts with
          Stripe.
        </p>
      </LegalSection>

      <LegalSection id="disclosure" index={7} title="Telling people you're a partner">
        <p>
          Whenever you share your link or code, say clearly that you&apos;re a RecipePrinter partner
          and may earn from it, in plain words, in the post itself, where people will see it before
          they click. For example &ldquo;#ad&rdquo; or &ldquo;I earn a commission if you buy through
          my link&rdquo;. &ldquo;Affiliate link&rdquo; on its own isn&apos;t clear enough for most
          people. In the US this is required by the Federal Trade Commission, and other
          countries have similar rules.
        </p>
      </LegalSection>

      <LegalSection id="conduct" index={8} title="How to share">
        <p>Share RecipePrinter honestly and only where people want to hear about it. Please don&apos;t:</p>
        <LegalList>
          <li>say RecipePrinter does something it doesn&apos;t, or promise prices or deals we don&apos;t offer;</li>
          <li>send spam, or post your link or code where it isn&apos;t welcome;</li>
          <li>list your code on coupon or deal sites, or in browser extensions;</li>
          <li>
            bid on &ldquo;RecipePrinter&rdquo;, its misspellings or similar words in search ads, or put
            our name in an ad&apos;s headline or web address;
          </li>
          <li>
            speak for RecipePrinter, use our name or logo as if you were us, or use
            &ldquo;RecipePrinter&rdquo; in a domain name or social media account name;
          </li>
          <li>
            hide or disguise your link, set our tracking cookie on someone who didn&apos;t click it,
            or send traffic through redirects that hide where it came from;
          </li>
          <li>pay people, or give them part of your commission, to click your link or sign up;</li>
          <li>recruit other people to share your link for you without asking us first;</li>
          <li>post your link next to adult, hateful or illegal content; or</li>
          <li>create accounts or purchases just to earn from them, including buying for yourself.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="changes" index={9} title="Changes to rates and these terms">
        <p>
          We won&apos;t lower your rate in your first 12 months as a partner. After that we may change
          it, and we may change these terms at any time. We&apos;ll email you at least 14 days before a
          change takes effect. A change never applies to what you&apos;ve already earned: each sale keeps the
          rate it was made at.
        </p>
      </LegalSection>

      <LegalSection id="ending" index={10} title="Ending the partnership">
        <p>
          Either of us can end the partnership at any time, by email. When it ends, your link and
          codes stop crediting you, and we pay what you earned before it ended once its hold is
          over, even if that&apos;s under $25.
        </p>
        <p>
          If a partnership ends because these terms were broken, for example sales made by misleading
          people or through fake accounts, we don&apos;t pay commissions on those sales.
        </p>
      </LegalSection>

      <LegalSection id="relationship" index={11} title="Our relationship">
        <p>
          You&apos;re an independent partner, not our employee or agent. These terms don&apos;t create
          a partnership, joint venture or employment in the legal sense, and neither of us can make
          promises on the other&apos;s behalf.
        </p>
      </LegalSection>

      <LegalSection id="liability" index={12} title="Liability">
        <p>
          The partner program is offered as it is. Neither of us is liable to the other for indirect
          or lost-profit damages, and our total liability to you under these terms is limited to the
          commissions we paid you in the 12 months before the claim. You&apos;re responsible for what
          you post, and you&apos;ll cover our costs if a claim against us comes from your posts or
          from breaking these terms.
        </p>
      </LegalSection>

      <LegalSection id="general" index={13} title="General">
        <p>
          These terms are governed by the laws of the State of {GOVERNING_LAW.state}, United States,
          and disputes go to {GOVERNING_LAW.venue}, as in our{" "}
          <LegalInternalLink href="/terms#disputes">Terms of Service</LegalInternalLink>. If any part
          of these terms can&apos;t be enforced, the rest still applies.
        </p>
      </LegalSection>

      <LegalSection id="contact" index={14} title="Contact">
        <LegalContactDetails entity={LEGAL_ENTITY} />
      </LegalSection>
    </LegalPage>
  );
}
