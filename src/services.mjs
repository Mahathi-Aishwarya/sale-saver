// The four steps of a sale, common services, and how each one maps to a step.
export const STEPS = [
  { id: "find", label: "Find", hint: "Customers see your ads and open your store" },
  { id: "pay", label: "Pay", hint: "Customers check out and pay" },
  { id: "message", label: "Message", hint: "Orders and replies reach customers" },
  { id: "deliver", label: "Deliver", hint: "Couriers pick up and track parcels" },
];

// `host` is the official status site we opened ourselves on 31 Dec 2026. The agent still has to find the page.
export const KNOWN = {
  "meta ads": { name: "Meta Ads", kind: "ads", steps: { find: /ads manager|messaging ads|instagram boost|audience network/i }, host: "metastatus.com", about: "(meta|facebook|instagram) ads|ads manager" },
  shopify: { name: "Shopify", kind: "platform", steps: { find: /storefront/i, pay: /checkout/i }, host: "www.shopifystatus.com" },
  cashfree: { name: "Cashfree", kind: "payment", steps: { pay: /payment gateway/i }, host: "statuspage.cashfree.com" },
  "whatsapp business": { name: "WhatsApp Business", kind: "message", steps: { message: /whatsapp/i }, host: "metastatus.com", brand: "whatsapp", about: "whatsapp" },
  shiprocket: { name: "Shiprocket", kind: "courier", steps: { deliver: /api|serviceability|tracking/i }, host: "status.shiprocket.in" },
};

export const DEFAULTS = ["Meta Ads", "Shopify", "Cashfree", "WhatsApp Business", "Shiprocket"];

// Checked live before any of these is suggested.
export const ALTERNATIVES = {
  ads: { use: "for ads", names: ["Google Ads"] },
  platform: { use: "to take payments by link while the store is down", names: ["Cashfree", "Stripe"] },
  payment: { use: "to take online payments", names: ["Cashfree", "Stripe", "PayPal"] },
  message: { use: "to message customers", names: ["Twilio", "WhatsApp Business"] },
  courier: { use: "to ship parcels", names: ["Shiprocket", "Delhivery"] },
};

const KIND_OF_STEP = { find: "platform", pay: "payment", message: "message", deliver: "courier" };

const GUESS = [
  ["pay", /pay|upi|bank|stripe|checkout|card/i],
  ["deliver", /ship|courier|deliver|delhivery|express|post|logistic|dtdc|blue ?dart|fedex|dhl/i],
  ["message", /whatsapp|sms|mail|message|twilio|gupshup|telegram/i],
];

export function describeService(name, step) {
  const known = KNOWN[name.toLowerCase()];
  if (known) return { ...known };
  const guessed = STEPS.some((s) => s.id === step) ? step : (GUESS.find(([, words]) => words.test(name))?.[0] ?? "find");
  return { name, kind: KIND_OF_STEP[guessed], steps: { [guessed]: null } };
}
