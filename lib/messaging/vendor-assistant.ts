import { buttonReply, listReply } from "@/lib/messaging/replies";
import type { IncomingMessageInput, MessagingReply } from "@/lib/messaging/types";

/** Answers to vendors' questions about Tany. Every fact here is published on tany.in (home, pricing, product,
 * rise, contact and refund pages): update both together. Unknown questions get the topic list, never a guess. */
type Topic = { title: string; hint: string; answer: string; match: RegExp[] };

const contact = "Call or WhatsApp +91 80726 56887, or email manibalan.raja@fameix.in.";

const topics = {
  about: {
    title: "What is Tany?", hint: "One page and dashboard",
    match: [/\bwhat(?:'s| is| does)?\s+(?:is\s+)?tany(?:verse)?\b/, /\babout tany\b/, /\btanyverse\b/],
    answer: "Tany gives your business its own branded page and one dashboard to run the orders, bookings and stock that come in. It carries your name, logo and colours.\n\nIt's a web app, so there's nothing to download for you or your customers.",
  },
  pricing: {
    title: "Plans and pricing", hint: "Free plan and paid plans",
    match: [/\bpric(?:e|es|ing)\b/, /\bplans?\b/, /\bcosts?\b/, /\bfees?\b/, /\bcharges?\b/, /\bsubscriptions?\b/, /\bhow much\b/, /\bfree\b/, /\btrial\b/, /\bmonthly\b/, /\byearly\b/],
    answer: "*TanyEats, TanyRetail and TanyMotos*\n• Free plan that never expires\n• Starter ₹2,999 a month\n• Growth ₹4,999 a month\n• Pro ₹8,999 a month\n\n*TanyCabs* starts at ₹3,999 a month.\n\nEvery paid plan starts with a 30-day free trial, and paying yearly gets you one month free.\n\nLatest prices: https://tany.in/pricing",
  },
  start: {
    title: "How to get started", hint: "Set up your page",
    match: [/\bget started\b/, /\b(?:how|want|like).*\b(?:start|begin|join|register|sign ?up)\b/, /\bsign ?up\b/, /\bregister\b/, /\b(?:create|open|set ?up|make)\b.*\b(?:shop|store|page|account|website|business)\b/, /\bonboard/],
    answer: "1. Open https://tany.in and sign up with Google, your mobile number or email.\n2. Choose your business type.\n3. Add your name, logo and colours, then add what you sell.\n4. Share your link, yourbusiness.tany.in, and run everything from your dashboard.",
  },
  eats: {
    title: "TanyEats", hint: "Restaurants and cafes",
    match: [/\btany ?eats\b/, /\brestaurants?\b/, /\bcafes?\b/, /\bhotels?\b/, /\bfood\b/, /\bmenu\b/, /\bkitchens?\b/],
    answer: "*TanyEats* is for restaurants, cafes and cloud kitchens.\n\nGuests browse your live menu and order delivery, pickup or dine-in. You get an alert for each new order, prepare it and track it to the door. You can set delivery areas, fees and riders.\n\nMore: https://tany.in/products/eats",
  },
  retail: {
    title: "TanyRetail", hint: "Shops and supermarkets",
    match: [/\btany ?retail\b/, /\bkirana\b/, /\bgrocer(?:y|ies)\b/, /\bsupermarkets?\b/, /\btextiles?\b/, /\bhardware\b/, /\btally\b/, /\bbusy\b/, /\bmarg\b/, /\bvyapar\b/, /\bretail\b/],
    answer: "*TanyRetail* is for shops, supermarkets and local stores.\n\nCustomers order from your own store page for delivery or pickup. You run orders, stock, riders and returns from one dashboard. You can import products from Excel or CSV, including stock exports from Tally, Busy, Marg or Vyapar.\n\nMore: https://tany.in/products/retail",
  },
  motos: {
    title: "TanyMotos", hint: "Used car and bike dealers",
    match: [/\btany ?motos?\b/, /\bcars?\b/, /\bbikes?\b/, /\bdealers?\b/, /\bshowrooms?\b/, /\bvehicles?\b/],
    answer: "*TanyMotos* is for used car and bike dealers.\n\nYour stock goes on your own online showroom, with price, specs, condition and an EMI estimate for each car. Buyers call you or pay a booking amount to hold it. Each car has a link, caption and photos ready to share.\n\nMore: https://tany.in/products/motos",
  },
  cabs: {
    title: "TanyCabs", hint: "Taxi and cab operators",
    match: [/\btany ?cabs?\b/, /\bcabs?\b/, /\btaxis?\b/, /\btravels\b/, /\bfleets?\b/],
    answer: "*TanyCabs* is for taxi operators and cab fleets.\n\nTravellers enter their trip, compare your vehicles and see the full fare before they send a request. You accept it, reject it or adjust the fare. It covers airport, outstation, local hourly and tour trips.\n\nMore: https://tany.in/products/cabs",
  },
  rise: {
    title: "Tany Rise", hint: "50% off for eligible owners",
    match: [/\btany rise\b/, /\brise\b/, /\bwom[ae]n\b/, /\btransgender\b/, /\bdisabilit(?:y|ies)\b/, /\bdisabled\b/, /\bdiscounts?\b/],
    answer: "*Tany Rise* is for women entrepreneurs, transgender entrepreneurs and entrepreneurs with disabilities in India.\n\nYou get 30 days free, plus 50% off your first 12 paid months, subject to eligibility and final approval. You can apply from your dashboard while your trial runs.\n\nMore: https://tany.in/rise",
  },
  code: {
    title: "Sign-in code help", hint: "Code not arriving or wrong",
    match: [/\botp\b/, /\b(?:verification|sign ?-?in|log ?-?in) codes?\b/, /\bcodes?\b.*\b(?:not|didn'?t|never|late|wrong|expired|invalid|receiv\w*|com\w*)\b/, /\b(?:can'?t|cannot|unable to|not able to)\b.*\b(?:log ?in|sign ?in)\b/, /\blog ?in\b/, /\bsign ?in\b/],
    answer: "Your code arrives in this chat from Tany and works for 5 minutes.\n\n• Check that you entered the right mobile number.\n• Wait a moment, then ask for a new code on the sign-in page. Only the newest code works.\n• Enter it only on Tany's sign-in page. Never share it with anyone. Tany will never ask you for it.\n\nStill stuck? " + contact,
  },
  team: {
    title: "Talk to our team", hint: "Phone and email",
    match: [/\b(?:talk|speak|chat)\b.*\b(?:to|with)\b/, /\b(?:human|agent|person|team|support|contact|phone number|call me|callback)\b/, /\b(?:problem|issue|error|bug|complaint)s?\b/, /\bnot working\b/],
    answer: "Our team can help with your account, a payment or anything else.\n\n" + contact,
  },
} satisfies Record<string, Topic>;
export type VendorTopic = keyof typeof topics;

/** Answered when asked, but not shown in the list (WhatsApp allows ten rows). */
const extras: { match: RegExp[]; answer: string }[] = [
  { match: [/\brefunds?\b/, /\bcancel(?:l?ing|lation)?\b/, /\bmoney back\b/, /\bcharged twice\b/], answer: "You can cancel your Tany subscription at any time from billing settings. Your access continues to the end of the period you paid for, and no further renewals are charged.\n\nPart of a month or year isn't refunded. We refund in full a duplicate charge, a charge made after you cancelled, or a charge for a service we could not provide. Email manibalan.raja@fameix.in within 7 days of the charge, with the date and amount.\n\nMore: https://tany.in/refund-policy" },
  { match: [/\bstaff\b/, /\bemployees?\b/, /\binvite\b/], answer: "Yes, your staff can use Tany too. Invite them by email or mobile number. Owners keep control of refunds." },
  { match: [/\bswiggy\b/, /\bzomato\b/, /\bmarketplaces?\b/, /\bamazon\b/, /\bflipkart\b/], answer: "Keep using marketplaces to find new customers. Use your own Tany page to take orders straight from the customers who already know you." },
  { match: [/\b(?:download|install)\b/, /\bplay ?store\b/, /\bapp ?store\b/], answer: "There's nothing to install. Your Tany page is a web app: customers open it from your link in any phone browser and can add it to their home screen." },
  { match: [/\bprivacy\b/, /\bsecur(?:e|ity)\b/, /\b(?:my|customer|business) data\b/, /\bwho owns\b/], answer: "You own your store and your customer relationships. Your business information, customer records and orders sit in your private dashboard, with controlled access.\n\nMore: https://tany.in/privacy" },
  { match: [/\bpharmac(?:y|ies)\b/, /\bmedical\b/, /\bsalons?\b/, /\bspas?\b/, /\bgarages?\b/, /\bmeat\b/, /\bfish\b/, /\bgaming\b/, /\bturfs?\b/, /\bsports?\b/, /\bconsultants?\b/, /\bcoming soon\b/], answer: "That's planned but not available yet. Today Tany works for restaurants (TanyEats), shops (TanyRetail), used car and bike dealers (TanyMotos) and cab operators (TanyCabs).\n\nTo tell us what you need: " + contact },
  { match: [/\b(?:my|an?|the) (?:order|booking|parcel|delivery)\b/, /\bwhere is my\b/], answer: "If you bought something from a business that uses Tany, please contact that business. Its details are on its own page.\n\nIf you run a business on Tany, your orders are in your dashboard." },
];

const topicId = (topic: VendorTopic) => `tany_topic_${topic}`;
const menuId = "tany_topics";

export function vendorMenu(intro = "Hello! This is Tany. What would you like to know?"): MessagingReply {
  return listReply({
    body: intro, buttonText: "See topics",
    sections: [{ title: "Tany", rows: (Object.keys(topics) as VendorTopic[]).map(id => ({ id: topicId(id), title: topics[id].title, description: topics[id].hint })) }],
  });
}

const withNext = (answer: string, team = true): MessagingReply => buttonReply({
  body: answer,
  buttons: [{ id: menuId, title: "More topics" }, ...(team ? [{ id: topicId("team"), title: "Talk to our team" }] : [])],
});

const matches = (patterns: RegExp[], text: string) => patterns.filter(pattern => pattern.test(text)).length;
/** When two topics match equally, the earlier one wins: "price for a restaurant" is about price. */
const order: VendorTopic[] = ["code", "pricing", "rise", "start", "about", "eats", "retail", "motos", "cabs", "team"];

/** The reply for one message. Pure: no data is read, so it can never reveal an account or a customer. */
export function vendorReply(input: Pick<IncomingMessageInput, "type" | "text" | "selectionId">): MessagingReply {
  const chosen = (Object.keys(topics) as VendorTopic[]).find(id => topicId(id) === input.selectionId);
  if (chosen) return withNext(topics[chosen].answer, chosen !== "team");
  if (input.selectionId) return vendorMenu();
  if (input.type !== "text") return vendorMenu("I can only read text messages here. Choose a topic, or type your question.");

  const text = input.text.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().slice(0, 1000);
  if (!text || /^(?:hi+|hello|hey|hai|vanakkam|namaste|start|menu|help|thanks?|thank you|ok(?:ay)?)\b[\s!.]*(?:tany|team|sir|madam)?[\s!.]*$/.test(text)) return vendorMenu();
  if (/^\d{4,8}$/.test(text)) return withNext("Please don't send your code here. Enter it only on Tany's sign-in page, and never share it with anyone.");

  const extra = extras.map(item => ({ item, score: matches(item.match, text) })).sort((a, b) => b.score - a.score)[0];
  const topic = order.map(id => ({ id, score: matches(topics[id].match, text) })).sort((a, b) => b.score - a.score)[0];
  if (extra.score && extra.score >= topic.score) return withNext(extra.item.answer);
  if (topic.score) return withNext(topics[topic.id].answer, topic.id !== "team");
  return vendorMenu(`I don't have an answer for that yet. Choose a topic below, or ask our team.\n\n${contact}`);
}
