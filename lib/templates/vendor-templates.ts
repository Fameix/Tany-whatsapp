import type { ProductTestProduct } from "@/lib/admin/product-test-tenants";
import { emptyTemplate, type TemplateContent, type TemplateIssue } from "./model";
import type { StarterTemplate } from "./starters";

/** Templates Tany sends to its own vendors, from the Tany sender's number. Every product shares that one
 * WhatsApp account, so the product is the start of the template's name (retail_new_order): Meta keeps the name
 * forever, and names can't clash between products. Pure: safe for client and server. */
export const vendorTemplatePrefix = (product: ProductTestProduct) => `${product}_`;

export const isVendorTemplateOf = (product: ProductTestProduct, name: string) =>
  name.startsWith(vendorTemplatePrefix(product)) && name.length > vendorTemplatePrefix(product).length;

/** Rules on top of Meta's. Service messages only: complaints about marketing would put sign-in codes, which use the same number, at risk. */
export function vendorTemplateIssues(product: ProductTestProduct, content: Pick<TemplateContent, "name" | "category">): TemplateIssue[] {
  const issues: TemplateIssue[] = [];
  if (!isVendorTemplateOf(product, content.name)) issues.push({ field: "name", message: `Start the name with ${vendorTemplatePrefix(product)}, for example ${vendorTemplatePrefix(product)}new_update.` });
  if (content.category !== "utility") issues.push({ field: "category", message: "Vendor templates are service messages only (Utility)." });
  return issues;
}

export const newVendorTemplate = (product: ProductTestProduct): TemplateContent => ({ ...emptyTemplate(), name: vendorTemplatePrefix(product) });

const starter = (key: string, title: string, purpose: string, body: string, examples: string[]): StarterTemplate =>
  ({ key, name: key, title, purpose, category: "utility", body, examples, buttons: [{ type: "URL", text: "Open Tany", url: "https://app.tany.in" }] });

/** Starting points for vendors. They never carry a shop's customer details: the vendor opens Tany to see those. */
export const vendorStarters: Record<ProductTestProduct, StarterTemplate[]> = {
  retail: [
    starter("retail_new_order", "New order", "Tell a store that an order has come in.",
      "New order {{1}} for {{2}}.\n\nOrder total: ₹{{3}}\n\nOpen Tany to see the items and accept it.", ["#1042", "Anbu Stores", "850"]),
    starter("retail_order_cancelled", "Order cancelled", "Tell a store that an order was cancelled.",
      "Order {{1}} for {{2}} has been cancelled.\n\nPlease don't pack or send it. Open Tany for the details.", ["#1042", "Anbu Stores"]),
  ],
  eats: [
    starter("eats_new_order", "New order", "Tell a restaurant that an order has come in.",
      "New order {{1}} for {{2}}.\n\nOrder total: ₹{{3}}\n\nOpen Tany to see the dishes and accept it.", ["#318", "Saravana Mess", "420"]),
    starter("eats_order_cancelled", "Order cancelled", "Tell a restaurant that an order was cancelled.",
      "Order {{1}} for {{2}} has been cancelled.\n\nPlease stop preparing it. Open Tany for the details.", ["#318", "Saravana Mess"]),
  ],
  motos: [
    starter("motos_new_lead", "New enquiry", "Tell a dealer that someone asked about a vehicle.",
      "New enquiry for {{1}}.\n\nVehicle: {{2}}\n\nOpen Tany to see the details and reply.", ["Demo Motors", "2021 Honda City"]),
    starter("motos_test_drive", "Test drive request", "Tell a dealer that a test drive was requested.",
      "New test drive request for {{1}}.\n\nVehicle: {{2}}\nWhen: {{3}}\n\nOpen Tany to confirm it.", ["Demo Motors", "2021 Honda City", "20 Dec, 11 AM"]),
  ],
};
