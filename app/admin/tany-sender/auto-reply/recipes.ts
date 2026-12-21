/** Ready automations for questions vendors often ask that have no built-in answer yet. They set up the keywords; the
 * answer is left for Super Admin to write, because only Tany can say what is true today. */
export type VendorRecipe = { key: string; name: string; description: string; hint: string; keywords: string[] };

export const vendorRecipes: VendorRecipe[] = [
  { key: "payments", name: "Payments and payouts", hint: "UPI, gateway, settlement", description: "Answer how vendors take online payments and when the money reaches them.", keywords: ["payment gateway", "razorpay", "upi", "settlement", "payout", "online payment"] },
  { key: "domain", name: "Own website address", hint: "Using your own domain", description: "Answer whether a vendor can use their own web address.", keywords: ["domain", "custom domain", "own website", "www"] },
  { key: "demo", name: "Book a demo", hint: "See Tany with our team", description: "Offer a walkthrough to vendors who want to see Tany first.", keywords: ["demo", "walkthrough", "show me how", "meeting", "presentation"] },
  { key: "languages", name: "Languages", hint: "Tamil, Hindi and more", description: "Answer which languages a vendor's page and dashboard can show.", keywords: ["language", "languages", "tamil", "hindi", "telugu", "kannada", "malayalam"] },
];
