import PageShell from "@/components/site/PageShell";
import LossCalculator from "@/components/marketing/LossCalculator";
import Pricing from "@/components/marketing/Pricing";
import Faq from "@/components/marketing/Faq";
import NextSteps from "@/components/site/NextSteps";
import DemoForm from "@/components/marketing/DemoForm";
import { getPlans } from "@/lib/plansData";

// Prices come from the admin panel; refresh at least every minute (and at once when the team saves a plan).
export const revalidate = 60;

export const metadata = { title: "Pricing · Paytoken", description: "Simple, fair pricing made for your shop. Use the khata calculator to see what you lose today." };

export default async function PricingPage() {
  const { plans } = await getPlans({ website: true });
  return (
    <PageShell title="Pricing" sub="A plan made for your shop's size. First, see what khata is costing you today.">
      <LossCalculator />
      <Pricing />
      <DemoForm plans={plans} />
      <Faq />
      <NextSteps hide={["/pricing"]} />
    </PageShell>
  );
}
