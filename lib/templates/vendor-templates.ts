import type { ProductTestProduct } from "@/lib/admin/product-test-tenants";
import { emptyTemplate, type TemplateContent, type TemplateIssue } from "./model";
import type { StarterTemplate } from "./starters";

/** Every offer carries this button, so a vendor can leave offers and still get sign-in codes and account messages. */
export const stopOffersLabel = "Stop offers";

/** Templates Tany sends to its own vendors, from the Tany sender's number. Every product shares that one
 * WhatsApp account, so the product is the start of the template's name (retail_new_order): Meta keeps the name
 * forever, and names can't clash between products. Pure: safe for client and server. */
export const vendorTemplatePrefix = (product: ProductTestProduct) => `${product}_`;

export const isVendorTemplateOf = (product: ProductTestProduct, name: string) =>
  name.startsWith(vendorTemplatePrefix(product)) && name.length > vendorTemplatePrefix(product).length;

/** Whether the name belongs to any product's vendor templates. */
export const isAnyVendorTemplate = (name: string) =>
  (Object.keys(vendorStarters) as ProductTestProduct[]).some(product => isVendorTemplateOf(product, name));

/** Rules on top of Meta's. Offers share the number that sends sign-in codes, so a vendor needs an easy way out that isn't blocking it. */
export function vendorTemplateIssues(product: ProductTestProduct, content: Pick<TemplateContent, "name" | "category" | "buttons">): TemplateIssue[] {
  const issues: TemplateIssue[] = [];
  if (!isVendorTemplateOf(product, content.name)) issues.push({ field: "name", message: `Start the name with ${vendorTemplatePrefix(product)}, for example ${vendorTemplatePrefix(product)}new_update.` });
  if (content.category === "marketing" && !content.buttons.some(button => button.type === "QUICK_REPLY" && button.text.trim() === stopOffersLabel))
    issues.push({ field: "buttons", message: `Marketing messages need a quick reply button named "${stopOffersLabel}".` });
  return issues;
}

export const newVendorTemplate = (product: ProductTestProduct): TemplateContent => ({ ...emptyTemplate(), name: vendorTemplatePrefix(product) });

const starter = (key: string, title: string, purpose: string, body: string, examples: string[], [text, path] = ["Open Tany", ""]): StarterTemplate =>
  ({ key, name: key, title, purpose, category: "utility", body, examples, buttons: [{ type: "URL", text, url: `https://app.tany.in${path}` }] });
const offer = (key: string, title: string, purpose: string, body: string, examples: string[], [text, url]: [string, string]): StarterTemplate =>
  ({ key, name: key, title, purpose, category: "marketing", body, examples, buttons: [{ type: "URL", text, url }, { type: "QUICK_REPLY", text: stopOffersLabel }] });

const withPicture = (picture: string, template: StarterTemplate): StarterTemplate => ({ ...template, picture });
/** Says only what is true for every new restaurant, on any plan. Source: docs/banners/eats-welcome.html. */
const eatsWelcomePicture = "/vendor-templates/eats-welcome.jpg";

/** TanyEats account messages. Meta reviews the wording: a fact about the vendor's account is Utility, while anything
 * persuasive ("renew now", "upgrade", a discount) is Marketing, and mislabelling it repeatedly restricts the account.
 * Plan facts come from tany.in and the main app (lib/plans, lib/billing/state): update them together. */
const eatsAccount: StarterTemplate[] = [
  withPicture(eatsWelcomePicture, starter("eats_welcome_trial", "Welcome: trial started", "Sent when a restaurant goes live on a paid plan's free trial.",
    "Hi {{1}}, welcome to TanyEats 🎉\n\n{{2}} is now live.\n\nYour free trial of the {{3}} plan has started and runs until {{4}}.\n\nNext, add your dishes, opening hours and delivery areas so guests can order.", ["Karthik", "Saravana Mess", "Growth", "16 Jan 2027"], ["Add your menu", "/menu"])),
  withPicture(eatsWelcomePicture, starter("eats_welcome_free", "Welcome: free plan", "Sent when a restaurant goes live on the free plan.",
    "Hi {{1}}, welcome to TanyEats 🎉\n\n{{2}} is now live on the Free plan.\n\nYou can list up to 50 menu items, and the plan does not expire.\n\nNext, add your dishes, opening hours and delivery areas so guests can order.", ["Karthik", "Saravana Mess"], ["Add your menu", "/menu"])),
  starter("eats_setup_pending", "Finish setting up", "Sent when a restaurant is live but has no dishes yet.",
    "Hi {{1}}, to finish setting up {{2}}, you need to add at least one dish to your menu.\n\nGuests can't order until your menu has dishes.", ["Karthik", "Saravana Mess"], ["Add your menu", "/menu"]),
  starter("eats_trial_ending_charge", "Trial ending: will be charged", "Sent before the trial ends, when a payment method is saved.",
    "Reminder: the free trial for {{1}} ends on {{2}}.\n\nYour {{3}} plan payment of ₹{{4}} will be charged to your saved payment method. If you don't want to continue, cancel in billing settings before that date and you won't be charged.", ["Saravana Mess", "16 Jan 2027", "Growth", "4,999"], ["View billing", "/settings/billing"]),
  starter("eats_trial_ending_no_card", "Trial ending: no payment method", "Sent before the trial ends, when no payment method is saved.",
    "Reminder: the free trial for {{1}} ends on {{2}}, and no payment method is saved.\n\nWithout one, your page goes offline when the trial ends. You can add a payment method in billing settings.", ["Saravana Mess", "16 Jan 2027"], ["View billing", "/settings/billing"]),
  starter("eats_payment_received", "Payment received", "Sent after a plan payment goes through.",
    "We received your payment of ₹{{1}} for {{2}}.\n\nPlan: {{3}}\nPaid until: {{4}}\n\nYou can see your billing details in Tany.", ["4,999", "Saravana Mess", "Growth", "16 Feb 2027"], ["View billing", "/settings/billing"]),
  starter("eats_payment_failed", "Payment failed", "Sent when a plan payment doesn't go through.",
    "Your plan payment of ₹{{1}} for {{2}} did not go through.\n\nPlease check your payment method in billing settings. If the payment isn't completed, your page may go offline.", ["4,999", "Saravana Mess"], ["View billing", "/settings/billing"]),
  starter("eats_page_offline", "Page offline", "Sent when a plan ends and the page stops taking orders.",
    "The plan for {{1}} ended on {{2}}, so your TanyEats page is now offline and can't take orders.\n\nYou can see your plan and billing details in Tany.", ["Saravana Mess", "16 Jan 2027"], ["View billing", "/settings/billing"]),
];

/** Offers and news for vendors who agreed to them. Each offer is a published one (tany.in/pricing and /rise). */
const eatsOffers: StarterTemplate[] = [
  offer("eats_yearly_offer", "Yearly plan offer", "One month free on yearly plans.",
    "Hi {{1}}, pay for your TanyEats plan yearly and get one month free.\n\nYou can switch {{2}} to a yearly plan from your plan settings.", ["Karthik", "Saravana Mess"], ["See plans", "https://app.tany.in/settings/plan"]),
  offer("eats_tany_rise", "Tany Rise", "50% off for eligible owners.",
    "Hi {{1}}, Tany Rise supports women entrepreneurs, transgender entrepreneurs and entrepreneurs with disabilities in India.\n\nEligible owners get 50% off their first 12 paid months, subject to final approval. You can apply while your free trial runs.", ["Karthik"], ["See details", "https://tany.in/rise"]),
  offer("eats_festival_coupon", "Festival idea", "Suggests creating a coupon before a festival.",
    "Hi {{1}}, {{2}} is coming up.\n\nCreate a coupon for {{3}} in Tany and share it with your regular guests before the rush.", ["Karthik", "Pongal", "Saravana Mess"], ["Create a coupon", "https://app.tany.in/coupons"]),
  offer("eats_new_feature", "New feature", "Announces something new in TanyEats.",
    "Hi {{1}}, there's something new in TanyEats: {{2}}.\n\nOpen Tany to try it at {{3}}.", ["Karthik", "table requests", "Saravana Mess"], ["Open Tany", "https://app.tany.in"]),
];

/** Starting points for vendors. They never carry a shop's customer details: the vendor opens Tany to see those. */
export const vendorStarters: Record<ProductTestProduct, StarterTemplate[]> = {
  retail: [
    starter("retail_new_order", "New order", "Tell a store that an order has come in.",
      "New order {{1}} for {{2}}.\n\nOrder total: ₹{{3}}\n\nOpen Tany to see the items and accept it.", ["#1042", "Anbu Stores", "850"]),
    starter("retail_order_cancelled", "Order cancelled", "Tell a store that an order was cancelled.",
      "Order {{1}} for {{2}} has been cancelled.\n\nPlease don't pack or send it. Open Tany for the details.", ["#1042", "Anbu Stores"]),
  ],
  eats: [
    ...eatsAccount,
    starter("eats_new_order", "New order", "Tell a restaurant that an order has come in.",
      "New order {{1}} for {{2}}.\n\nOrder total: ₹{{3}}\n\nOpen Tany to see the dishes and accept it.", ["#318", "Saravana Mess", "420"]),
    starter("eats_order_cancelled", "Order cancelled", "Tell a restaurant that an order was cancelled.",
      "Order {{1}} for {{2}} has been cancelled.\n\nPlease stop preparing it. Open Tany for the details.", ["#318", "Saravana Mess"]),
    starter("eats_table_request", "Table request", "Tell a restaurant that a guest asked for a table.",
      "New table request for {{1}}.\n\nGuests: {{2}}\nWhen: {{3}}\n\nOpen Tany to confirm or decline it.", ["Saravana Mess", "4", "20 Dec, 8 PM"], ["View requests", "/table-bookings"]),
    ...eatsOffers,
  ],
  motos: [
    starter("motos_new_lead", "New enquiry", "Tell a dealer that someone asked about a vehicle.",
      "New enquiry for {{1}}.\n\nVehicle: {{2}}\n\nOpen Tany to see the details and reply.", ["Demo Motors", "2021 Honda City"]),
    starter("motos_test_drive", "Test drive request", "Tell a dealer that a test drive was requested.",
      "New test drive request for {{1}}.\n\nVehicle: {{2}}\nWhen: {{3}}\n\nOpen Tany to confirm it.", ["Demo Motors", "2021 Honda City", "20 Dec, 11 AM"]),
  ],
};
