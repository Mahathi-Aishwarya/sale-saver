// Turns the result into a short plan. Fixed advice, so it never invents a step.
const PLANS = {
  ads: [
    "Open Ads Manager and note which campaigns stopped. Do not make big edits until it recovers.",
    "Send your sale link to past customers on WhatsApp, email or SMS.",
    "Post the offer yourself on Instagram and your WhatsApp status.",
  ],
  platform: [
    "Pause your ads now, so you do not pay for visitors who cannot buy.",
    "Take orders on WhatsApp and send each customer a payment link.",
    "Post the customer message so customers know the sale is still on.",
  ],
  payment: [
    "Offer cash on delivery now, if you can handle it.",
    "Pause or lower your ads until customers can pay again.",
    "Message customers who left at checkout, and ask your payment provider for an update.",
  ],
  message: [
    "Send order updates by SMS or email for now.",
    "Put a notice and a phone number on your store page.",
    "Keep a list of missed messages and reply when it is back.",
  ],
  courier: [
    "Keep taking orders, but show a longer delivery time.",
    "Pack the orders now, so they are ready for pickup.",
    "Book urgent orders with another courier.",
  ],
};

const MESSAGES = {
  ads: {
    en: "Our sale is on! You can order directly from our store right now.",
    hi: "हमारी सेल चालू है! आप अभी सीधे हमारे स्टोर से ऑर्डर कर सकते हैं।",
    te: "మా సేల్ నడుస్తోంది! మీరు ఇప్పుడే నేరుగా మా స్టోర్‌లో ఆర్డర్ చేయవచ్చు.",
  },
  platform: {
    en: "Our store is having a technical problem, but the sale is still on. Reply here to place your order.",
    hi: "हमारे स्टोर में तकनीकी समस्या है, लेकिन सेल चालू है। ऑर्डर करने के लिए यहाँ जवाब दें।",
    te: "మా స్టోర్‌లో సాంకేతిక సమస్య ఉంది, కానీ సేల్ కొనసాగుతోంది. ఆర్డర్ చేయడానికి ఇక్కడ రిప్లై ఇవ్వండి.",
  },
  payment: {
    en: "Online payment is having a problem right now. Please try again later, or reply here and we will help you order.",
    hi: "अभी ऑनलाइन पेमेंट में समस्या है। कृपया थोड़ी देर बाद कोशिश करें, या यहाँ जवाब दें, हम ऑर्डर में मदद करेंगे।",
    te: "ప్రస్తుతం ఆన్‌లైన్ పేమెంట్‌లో సమస్య ఉంది. దయచేసి కాసేపటి తర్వాత ప్రయత్నించండి, లేదా ఇక్కడ రిప్లై ఇవ్వండి, మేము సహాయం చేస్తాము.",
  },
  message: {
    en: "Our chat is having a problem, so replies may be late. Your order is safe with us.",
    hi: "हमारी चैट में समस्या है, इसलिए जवाब में देर हो सकती है। आपका ऑर्डर सुरक्षित है।",
    te: "మా చాట్‌లో సమస్య ఉంది, కాబట్టి సమాధానం ఆలస్యం కావచ్చు. మీ ఆర్డర్ భద్రంగా ఉంది.",
  },
  courier: {
    en: "Our courier is having a problem, so delivery may take longer. We will update you soon.",
    hi: "हमारे कूरियर में समस्या है, इसलिए डिलीवरी में ज़्यादा समय लग सकता है। हम जल्द जानकारी देंगे।",
    te: "మా కొరియర్‌లో సమస్య ఉంది, కాబట్టి డెలివరీ ఆలస్యం కావచ్చు. త్వరలో మీకు తెలియజేస్తాము.",
  },
};

export function makePlan(culprit, unchecked = []) {
  if (!culprit) {
    const steps = ["Place a test order yourself, from ad to payment, on your phone."];
    if (unchecked.length) steps.push(`Open ${unchecked.join(", ")} yourself. We could not check ${unchecked.length > 1 ? "them" : "it"}.`);
    steps.push("Look for changes on your side: ad budget, stock, prices or a discount code that ended.");
    return { title: "Nothing looks broken outside your shop", steps, messages: null };
  }
  const steps = [...PLANS[culprit.kind]];
  if (culprit.verdict === "possible") steps.unshift(`Test ${culprit.name} yourself first. People report a problem, but it is not confirmed.`);
  return {
    title: culprit.verdict === "confirmed" ? `${culprit.name} has a problem` : `${culprit.name} may have a problem`,
    steps: steps.slice(0, 3),
    messages: culprit.verdict === "confirmed" ? MESSAGES[culprit.kind] : null,
  };
}
