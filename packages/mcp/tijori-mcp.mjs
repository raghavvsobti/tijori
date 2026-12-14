#!/usr/bin/env node

// packages/core/src/money/money.ts
var CurrencyMismatchError = class extends Error {
  constructor(a, b) {
    super(`Cannot combine ${a} with ${b}; each currency is its own ledger`);
    this.name = "CurrencyMismatchError";
  }
};
function money(minor, currency) {
  if (!Number.isSafeInteger(minor)) throw new RangeError(`minor must be a safe integer, got ${minor}`);
  return { minor, currency };
}
function same(a, b) {
  if (a.currency !== b.currency) throw new CurrencyMismatchError(a.currency, b.currency);
}
var add = (a, b) => (same(a, b), money(a.minor + b.minor, a.currency));
var subtract = (a, b) => (same(a, b), money(a.minor - b.minor, a.currency));
function sum(items, currency) {
  return items.reduce((acc, m) => add(acc, m), money(0, currency));
}

// packages/core/src/ledger/time.ts
var toMs = (at) => Date.parse(at.length === 10 ? `${at}T00:00Z` : `${at}Z`);
var daysBetween = (a, b) => Math.round((toMs(b) - toMs(a)) / 864e5);
function addDays(d, n) {
  return new Date(toMs(d) + n * 864e5).toISOString().slice(0, 10);
}
function addMonths(d, n) {
  const [y, m, day] = d.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = total % 12 + 1;
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(day, daysInMonth(ny, nm))).padStart(2, "0")}`;
}
var daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

// packages/core/src/ledger/transfers.ts
var PAIR_MINUTES = 3 * 24 * 60;

// packages/core/src/sms/profiles.ts
var AMT = String.raw`(?<amount>[\d,]+(?:\.\d{1,2})?)`;
var BANK_PROFILES = [
  {
    bank: "Emirates NBD",
    senders: ["ENBD", "EmiratesNBD"],
    currency: "AED",
    otp: /\bOTP\b/i,
    promo: /cashback|offer|T&C apply|win\b/i,
    balance: new RegExp(String.raw`Avl bal AED (?<balance>[\d,]+\.\d{2})`, "i"),
    patterns: [
      { direction: "debit", isAtm: true, regex: new RegExp(String.raw`ATM withdrawal of AED ${AMT} with card ending (?<last4>\d{4})`, "i") },
      { direction: "debit", regex: new RegExp(String.raw`Purchase of AED ${AMT} at (?:POS )?(?<merchant>.+?) with card ending (?<last4>\d{4})`, "i") },
      { direction: "credit", merchant: "Salary", regex: new RegExp(String.raw`Salary credit of AED ${AMT} to account (?<last4>\d{4})`, "i") },
      { direction: "credit", isRefund: true, regex: new RegExp(String.raw`Refund of AED ${AMT} from (?<merchant>.+?) to card (?<last4>\d{4})`, "i") }
    ]
  },
  {
    bank: "Mashreq",
    senders: ["Mashreq", "MASHREQ"],
    currency: "AED",
    otp: /\bOTP\b/i,
    promo: /cashback|offer|T&C/i,
    patterns: [
      { direction: "debit", regex: new RegExp(String.raw`Txn of ${AMT} AED done via Mashreq card xx(?<last4>\d{4}) at (?<merchant>.+?) on`, "i") }
    ]
  },
  {
    bank: "Chase",
    senders: ["Chase", "CHASE"],
    currency: "USD",
    otp: /\b(OTP|one-time code)\b/i,
    promo: /offer|rewards bonus/i,
    balanceOnly: /available balance on account ending (?<last4>\d{4}) is \$(?<balance>[\d,]+\.\d{2})/i,
    patterns: [
      { direction: "debit", regex: new RegExp(String.raw`Chase: \$${AMT} transaction at (?<merchant>.+?) on card ending (?<last4>\d{4})`, "i") }
    ]
  },
  {
    bank: "HDFC",
    senders: ["HDFCBK", "HDFCBANK"],
    currency: "INR",
    otp: /\bOTP\b/i,
    promo: /offer|pre-approved|loan of/i,
    balance: /Avl Bal Rs\.? ?(?<balance>[\d,]+\.\d{2})/i,
    patterns: [
      { direction: "debit", regex: new RegExp(String.raw`Rs\.? ?${AMT} debited from a\/c \*\*(?<last4>\d{4})`, "i") },
      { direction: "credit", regex: new RegExp(String.raw`Rs\.? ?${AMT} credited to a\/c \*\*(?<last4>\d{4})`, "i") }
    ]
  },
  {
    bank: "ICICI",
    senders: ["ICICIB", "ICICIBANK"],
    currency: "INR",
    otp: /\bOTP\b/i,
    promo: /offer|pre-approved/i,
    patterns: [
      { direction: "credit", regex: new RegExp(String.raw`Rs\.? ?${AMT} credited to a\/c xx(?<last4>\d{4}) on .+? towards (?<merchant>.+?)\.?$`, "i") },
      { direction: "debit", regex: new RegExp(String.raw`Rs\.? ?${AMT} debited from a\/c xx(?<last4>\d{4}) .*?for (?<merchant>.+?)\.?$`, "i") }
    ]
  }
];

// packages/core/src/sms/upi.ts
var UPI_APPS = [
  { app: "Google Pay", sender: "GPAY", packages: ["com.google.android.apps.nbu.paisa.user"] },
  { app: "PhonePe", sender: "PHONEPE", packages: ["com.phonepe.app"] },
  { app: "Paytm", sender: "PAYTM", packages: ["net.one97.paytm"] },
  { app: "BHIM", sender: "BHIM", packages: ["in.org.npci.upiapp"] }
];
var UPI_SENDERS = UPI_APPS.map((a) => a.sender);
var MONEY = String.raw`(?:₹|Rs\.?|INR)\s?(?<amount>\d[\d,]*(?:\.\d{1,2})?)`;
var WHO = String.raw`(?<merchant>[A-Za-z0-9][A-Za-z0-9 &'.@_-]{0,40}?)`;
var END = String.raw`(?=\s+(?:via|using|on|from|with|successfully|is|was)\b|\s*[.!,]|\s*$)`;
var rx = (s) => new RegExp(s, "i");
var patterns = [
  // money in: "PUSHKAR SHARMA paid you ₹501.00", "Received ₹500 from Rahul", "₹500 received from Rahul"
  { direction: "credit", regex: rx(String.raw`^\s*${WHO}\s+(?:has\s+)?(?:paid|sent)\s+you\s+${MONEY}`) },
  { direction: "credit", regex: rx(String.raw`\breceived\s+${MONEY}\s+from\s+${WHO}${END}`) },
  { direction: "credit", regex: rx(String.raw`${MONEY}\s+(?:received|credited)\s+from\s+${WHO}${END}`) },
  // money out: "You paid ₹200 to Swiggy", "Paid ₹200 to Swiggy", "₹200 sent to Rahul", "Payment of ₹200 to Swiggy successful"
  { direction: "debit", regex: rx(String.raw`\b(?:paid|sent)\s+${MONEY}\s+to\s+${WHO}${END}`) },
  { direction: "debit", regex: rx(String.raw`${MONEY}\s+(?:paid|sent)\s+(?:successfully\s+)?to\s+${WHO}${END}`) },
  { direction: "debit", regex: rx(String.raw`\bpayment\s+(?:of\s+)?${MONEY}\s+to\s+${WHO}${END}`) }
];
var UPI_PROFILES = UPI_APPS.map((a) => ({
  bank: a.app,
  senders: [a.sender],
  currency: "INR",
  otp: /\b(?:OTP|verification code)\b/i,
  // Cashback, rewards and payment requests are not money that moved.
  promo: /\b(?:cashback|reward|scratch card|offer|requested|request(?:ing)? money|collect request|bill (?:is )?due|recharge now|won)\b/i,
  balance: /(?!)/,
  patterns
}));

// packages/core/src/sms/generic.ts
var CUR = String.raw`(?:AED|Dhs?\.?|INR|Rs\.?|₹|USD|US\$|\$)`;
var AMT2 = String.raw`(?<amount>\d[\d,]*(?:\.\d{1,2})?)`;
var MONEY2 = String.raw`${CUR}\s?${AMT2}`;
var STOP = String.raw`(?=\s+(?:on|with|using|via|from|ref|refno|upi|avl|available|card|a\/c|acct|thru|by|dated|at\s+\d)\b|\s*[.,;(]|\s*$)`;
var MERCHANT = String.raw`(?=(?:[\s\S]*?\b(?:at|to|towards|for|info:?|VPA)\s+(?<merchant>[A-Za-z][A-Za-z0-9 &'*@._-]{1,40}?)${STOP})?)`;
var LAST4 = String.raw`(?=(?:[\s\S]*?(?:card|a\/c|acct|account|ac)\b[^\d]{0,18}(?<last4>\d{4})\b)?)`;
var AHEAD = `^${LAST4}${MERCHANT}[\\s\\S]*?`;
var DEBIT = String.raw`(?:debited|spent|withdrawn|deducted|paid|sent|purchase|payment|txn|transaction|withdrawal)`;
var CREDIT = String.raw`(?:credited|received|deposited|refunded|reversed)`;
var rx2 = (body2) => new RegExp(AHEAD + body2, "i");
var GENERIC_PATTERNS = [
  { direction: "debit", isAtm: true, regex: rx2(String.raw`${MONEY2}[\s\S]{0,60}?\b(?:ATM|cash withdrawal)\b`) },
  { direction: "debit", isAtm: true, regex: rx2(String.raw`\b(?:ATM|cash withdrawal)\b[\s\S]{0,25}?${MONEY2}`) },
  { direction: "credit", isRefund: true, regex: rx2(String.raw`\b(?:refund|reversal)\b[\s\S]{0,40}?${MONEY2}`) },
  { direction: "credit", isRefund: true, regex: rx2(String.raw`${MONEY2}[\s\S]{0,60}?\b(?:refunded|reversed)\b`) },
  // money first, then the verb: "Rs 450.00 debited from ...", "INR 5,000 credited to ..."
  { direction: "credit", regex: rx2(String.raw`${MONEY2}(?:(?!${DEBIT})[\s\S]){0,60}?\b${CREDIT}\b`) },
  { direction: "debit", regex: rx2(String.raw`${MONEY2}(?:(?!${CREDIT})[\s\S]){0,60}?\b${DEBIT}\b`) },
  // verb first: "Purchase of AED 95.00 at ...", "credited with Rs 500"
  { direction: "credit", regex: rx2(String.raw`\b${CREDIT}\b[\s\S]{0,40}?${MONEY2}`) },
  { direction: "debit", regex: rx2(String.raw`\b${DEBIT}\b[\s\S]{0,40}?${MONEY2}`) }
];

// packages/core/src/rules/known-merchants.ts
var KNOWN = {
  fuel: ["ENOC", "EPPCO", "ADNOC", "EMARAT", "INDIAN OIL", "IOCL", "HPCL", "BPCL", "BHARAT PETROLEUM", "HP PETROL", "SHELL", "NAYARA", "PETROL", "FUEL STATION", "FILLING STATION"],
  groceries: [
    "CARREFOUR",
    "LULU",
    "SPINNEYS",
    "WAITROSE",
    "CHOITHRAMS",
    "UNION COOP",
    "VIVA SUPERMARKET",
    "NESTO",
    "KIBSONS",
    "BIGBASKET",
    "BLINKIT",
    "ZEPTO",
    "INSTAMART",
    "DMART",
    "D MART",
    "RELIANCE FRESH",
    "RELIANCE SMART",
    "MORE SUPERMARKET",
    "SPENCER",
    "NATURES BASKET",
    "GROFERS",
    "SUPERMARKET",
    "HYPERMARKET",
    "KIRANA",
    "GROCER"
  ],
  dining: [
    "STARBUCKS",
    "ZOMATO",
    "SWIGGY",
    "TALABAT",
    "DELIVEROO",
    "NOON FOOD",
    "MCDONALD",
    "KFC",
    "DOMINOS",
    "DOMINO'S",
    "PIZZA HUT",
    "SUBWAY",
    "BURGER KING",
    "COSTA",
    "TIM HORTONS",
    "CAFE COFFEE DAY",
    "CHAAYOS",
    "HALDIRAM",
    "BARBEQUE NATION",
    "EATCLUB",
    "RESTAURANT",
    "CAFE",
    "BAKERY",
    "DHABA",
    "BIRYANI",
    "PIZZA"
  ],
  shopping: [
    "AMAZON",
    "FLIPKART",
    "MYNTRA",
    "AJIO",
    "NYKAA",
    "MEESHO",
    "NOON.COM",
    "NOON",
    "NAMSHI",
    "SHEIN",
    "IKEA",
    "DECATHLON",
    "H&M",
    "ZARA",
    "MAX FASHION",
    "LIFESTYLE",
    "CENTREPOINT",
    "SHARAF DG",
    "JUMBO ELECTRONICS",
    "CROMA",
    "RELIANCE DIGITAL",
    "TATA CLIQ",
    "WESTSIDE",
    "PANTALOONS"
  ],
  transport: [
    "UBER",
    "OLA",
    "RAPIDO",
    "CAREEM",
    "RTA",
    "NOL",
    "SALIK",
    "DUBAI TAXI",
    "HALA",
    "IRCTC",
    "REDBUS",
    "METRO",
    "FASTAG",
    "INDIGO",
    "AIR INDIA",
    "VISTARA",
    "AKASA",
    "SPICEJET",
    "EMIRATES AIR",
    "FLYDUBAI",
    "AIR ARABIA",
    "MAKEMYTRIP",
    "PARKING"
  ],
  bills: [
    "DEWA",
    "SEWA",
    "ADDC",
    "FEWA",
    "ETISALAT",
    "E&",
    "DU TELECOM",
    "EMPOWER",
    "TABREED",
    "AIRTEL",
    "JIO",
    "VODAFONE",
    "VI PREPAID",
    "BSNL",
    "ACT FIBERNET",
    "TATA POWER",
    "ADANI ELECTRICITY",
    "BESCOM",
    "MSEDCL",
    "BSES",
    "ELECTRICITY",
    "INDANE",
    "HP GAS",
    "BHARAT GAS",
    "MAHANAGAR GAS",
    "RECHARGE",
    "BROADBAND",
    "LIC OF INDIA"
  ],
  entertainment: [
    "NETFLIX",
    "SPOTIFY",
    "HOTSTAR",
    "DISNEY",
    "PRIME VIDEO",
    "YOUTUBE",
    "SONYLIV",
    "ZEE5",
    "JIOCINEMA",
    "BOOKMYSHOW",
    "PVR",
    "INOX",
    "VOX CINEMA",
    "REEL CINEMA",
    "NOVO CINEMA",
    "APPLE.COM/BILL",
    "GOOGLE PLAY",
    "PLAYSTATION",
    "STEAM",
    "OSN",
    "SHAHID",
    "ANGHAMI",
    "GAANA"
  ]
};
var words = (s) => ` ${s.toUpperCase().replace(/[^A-Z0-9&]+/g, " ").trim()} `;
var LIST = Object.entries(KNOWN).flatMap(([categoryId, names]) => names.map((name) => ({ categoryId, key: words(name) }))).sort((a, b) => b.key.length - a.key.length);

// packages/core/src/wealth/fd.ts
var TDS_PCT = { NRE: 0, NRO: 31.2, Local: 10 };
function fdMaturity(fd) {
  const n = fd.compoundingPerYear;
  const years = fd.termMonths / 12 + (fd.termDays ?? 0) / 365;
  const value = Math.round(fd.principal.minor * (1 + fd.ratePct / 100 / n) ** (n * years));
  const interest = value - fd.principal.minor;
  const tds = Math.round(interest * TDS_PCT[fd.type] / 100);
  const c = fd.principal.currency;
  return {
    maturesOn: addDays(addMonths(fd.startOn, fd.termMonths), fd.termDays ?? 0),
    maturityValue: money(value, c),
    interest: money(interest, c),
    tds: money(tds, c),
    netReturn: money(interest - tds, c)
  };
}
function rdMaturity(rd) {
  const c = rd.monthly.currency;
  let value = 0;
  for (let k = rd.termMonths; k >= 1; k--) value += rd.monthly.minor * (1 + rd.ratePct / 400) ** (4 * k / 12);
  const total = Math.round(value);
  const paid = rd.monthly.minor * rd.termMonths;
  const interest = total - paid;
  const tds = Math.round(interest * TDS_PCT[rd.type] / 100);
  return { maturesOn: addMonths(rd.startOn, rd.termMonths), maturityValue: money(total, c), interest: money(interest, c), tds: money(tds, c), netReturn: money(interest - tds, c) };
}

// packages/core/src/wealth/invest.ts
function holdingValue(h, price) {
  const value = Math.round(h.units * price.minor);
  const gain = value - h.invested.minor;
  return {
    value: money(value, price.currency),
    gain: money(gain, price.currency),
    gainPct: h.invested.minor ? gain / h.invested.minor * 100 : 0
  };
}

// packages/core/src/wealth/iou.ts
var outstanding = (iou) => subtract(iou.money, sum(iou.payments, iou.money.currency));

// packages/core/src/tax/slabs.ts
var L = 1e5 * 100;
var NEW_REGIME = {
  "2026-27": {
    slabs: [
      { upTo: 4 * L, ratePct: 0 },
      { upTo: 8 * L, ratePct: 5 },
      { upTo: 12 * L, ratePct: 10 },
      { upTo: 16 * L, ratePct: 15 },
      { upTo: 20 * L, ratePct: 20 },
      { upTo: 24 * L, ratePct: 25 },
      { upTo: Infinity, ratePct: 30 }
    ],
    cessPct: 4,
    residentRebateUpTo: 12 * L
  }
};

// apps/mobile/lib/investments.ts
var DEPOSITS_KEY = "deposits";
var SIPS_KEY = "sips";
var STOCKS_KEY = "stocks";
var MARKET_CURRENCY = { India: "INR", US: "USD", UAE: "AED" };
var depositEnd = (d) => addDays(addMonths(d.startOn, d.termMonths), d.kind === "FD" ? d.termDays ?? 0 : 0);
var splitMonths = (total) => ({ years: Math.floor(total / 12), months: total % 12 });
function termLabel(d) {
  const { years, months } = splitMonths(d.termMonths);
  const days = d.termDays ?? 0;
  const part = (n, w) => n ? `${n} ${w}${n === 1 ? "" : "s"}` : "";
  return [part(years, "year"), part(months, "month"), part(days, "day")].filter(Boolean).join(" ") || "0 days";
}
function depositMaturity(d) {
  return d.kind === "RD" ? rdMaturity({ monthly: money(d.amountMinor, d.currency), ratePct: d.ratePct, startOn: d.startOn, termMonths: d.termMonths, type: d.type }) : fdMaturity({ principal: money(d.amountMinor, d.currency), ratePct: d.ratePct, compoundingPerYear: 4, startOn: d.startOn, termMonths: d.termMonths, ...d.termDays ? { termDays: d.termDays } : {}, type: d.type });
}
function depositHeld(d, today2) {
  if (d.kind === "FD") return d.amountMinor;
  const months = Math.max(0, Math.min(d.termMonths, Math.floor(daysBetween(d.startOn, today2) / 30.44) + 1));
  return d.amountMinor * months;
}
function depositNow(d, today2) {
  let term = d;
  let renewals = 0;
  while (d.autoRenew && d.termMonths + (d.termDays ?? 0) > 0 && depositEnd(term) < today2 && renewals < 600) {
    const next = depositEnd(term);
    term = { ...term, startOn: next, ...d.kind === "FD" ? { amountMinor: depositMaturity(term).maturityValue.minor } : {} };
    renewals++;
  }
  return { term, renewals };
}
function depositProgress(d, today2) {
  const { term, renewals } = depositNow(d, today2);
  const maturesOn = depositEnd(term);
  const total = Math.max(1, daysBetween(term.startOn, maturesOn));
  const done = Math.min(total, Math.max(0, daysBetween(term.startOn, today2)));
  return { pct: Math.round(done / total * 100), daysLeft: daysBetween(today2, maturesOn), maturesOn, renewals };
}
function sipValue(s) {
  const value = s.valueMinor ?? s.investedMinor;
  const gain = value - s.investedMinor;
  return { value, gain, gainPct: s.investedMinor ? gain / s.investedMinor * 100 : 0 };
}
function nextSipDate(s, today2) {
  const ym = today2.slice(0, 8);
  const day = String(Math.min(28, Math.max(1, s.day))).padStart(2, "0");
  const thisMonth = `${ym}${day}`;
  const first = thisMonth >= today2 ? thisMonth : addMonths(thisMonth, 1);
  return first < s.startOn ? s.startOn : first;
}
function stockValue(s) {
  return holdingValue({ units: s.units, invested: money(s.investedMinor, MARKET_CURRENCY[s.market]) }, money(s.priceMinor, MARKET_CURRENCY[s.market]));
}

// apps/mobile/lib/loans.ts
var LOANS_KEY = "loans";
var pad = (n) => String(n).padStart(2, "0");
var dayOf = (l) => Math.min(28, Math.max(1, Math.round(l.day)));
function datesBetween(day, after, until) {
  const out = [];
  let y = Number(after.slice(0, 4));
  let m = Number(after.slice(5, 7));
  for (let i = 0; i < 600; i++) {
    const d = `${y}-${pad(m)}-${pad(day)}`;
    if (d >= until) break;
    if (d > after) out.push(d);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}
function emisLeft(l, today2) {
  return Math.max(0, l.left - datesBetween(dayOf(l), l.asOf, today2).length);
}
function outstandingMinor(l, today2) {
  const left = emisLeft(l, today2);
  const r = (l.ratePct ?? 0) / 1200;
  if (!(left > 0)) return 0;
  if (!(r > 0)) return left * l.emiMinor;
  return Math.round(l.emiMinor * (1 - Math.pow(1 + r, -left)) / r);
}
function nextEmi(l, today2) {
  if (emisLeft(l, today2) <= 0) return null;
  const d = dayOf(l);
  const y = Number(today2.slice(0, 4));
  const m = Number(today2.slice(5, 7));
  const here = `${y}-${pad(m)}-${pad(d)}`;
  const first = here >= today2 ? here : m === 12 ? `${y + 1}-01-${pad(d)}` : `${y}-${pad(m + 1)}-${pad(d)}`;
  return first > l.asOf ? first : datesBetween(d, l.asOf, "9999-12-31")[0] ?? null;
}
function endsOn(l, today2) {
  const left = emisLeft(l, today2);
  const next = nextEmi(l, today2);
  if (!left || !next) return null;
  let y = Number(next.slice(0, 4));
  let m = Number(next.slice(5, 7)) + (left - 1);
  y += Math.floor((m - 1) / 12);
  m = (m - 1) % 12 + 1;
  return `${y}-${pad(m)}-${pad(dayOf(l))}`;
}

// apps/mobile/lib/assets.ts
var PROPERTIES_KEY = "properties";
var ASSETS_KEY = "otherAssets";
var isMetal = (k) => k === "Gold" || k === "Silver";
function breakdown(currency, accountsMinor, h, today2, cardsOwedMinor = 0) {
  const sum2 = (list, f) => list.reduce((s, x) => s + f(x), 0);
  const mine = (list) => list.filter((x) => x.currency === currency);
  const deposits = mine(h.deposits).filter((d) => depositProgress(d, today2).daysLeft >= 0 || d.autoRenew);
  const assets = [
    { key: "accounts", label: "Bank and cash", minor: accountsMinor, tone: "blue" },
    { key: "deposits", label: "Fixed deposits", minor: sum2(deposits, (d) => depositHeld(d, today2)), tone: "teal" },
    { key: "sips", label: "Mutual funds", minor: sum2(mine(h.sips), (s) => sipValue(s).value), tone: "green" },
    {
      key: "stocks",
      label: "Stocks",
      minor: sum2(
        h.stocks.filter((s) => MARKET_CURRENCY[s.market] === currency),
        (s) => stockValue(s).value.minor
      ),
      tone: "purple"
    },
    { key: "property", label: "Property", minor: sum2(mine(h.properties), (p) => p.valueMinor), tone: "orange" },
    {
      key: "metals",
      label: "Gold and silver",
      minor: sum2(
        mine(h.assets).filter((a) => isMetal(a.kind)),
        (a) => a.valueMinor
      ),
      tone: "pink"
    },
    {
      key: "other",
      label: "Other assets",
      minor: sum2(
        mine(h.assets).filter((a) => !isMetal(a.kind)),
        (a) => a.valueMinor
      ),
      tone: "gray"
    },
    {
      key: "lent",
      label: "Lent to others",
      minor: sum2(
        h.people.filter((p) => p.direction === "give" && p.money.currency === currency),
        (p) => outstanding(p).minor
      ),
      tone: "gray"
    }
  ].filter((p) => p.minor !== 0);
  const liabilities = [
    { key: "emis", label: "Card loans", minor: sum2(mine(h.loans ?? []), (l) => outstandingMinor(l, today2)), tone: "red" },
    { key: "cards", label: "Credit cards", minor: cardsOwedMinor, tone: "red" },
    { key: "loans", label: "Property loans", minor: sum2(mine(h.properties), (p) => p.loanMinor ?? 0), tone: "red" },
    {
      key: "owed",
      label: "You owe",
      minor: sum2(
        h.people.filter((p) => p.direction === "take" && p.money.currency === currency),
        (p) => outstanding(p).minor
      ),
      tone: "red"
    }
  ].filter((p) => p.minor > 0);
  const assetsMinor = sum2(assets, (p) => p.minor);
  const liabilitiesMinor = sum2(liabilities, (p) => p.minor);
  return { currency, assets, liabilities, assetsMinor, liabilitiesMinor, total: assetsMinor - liabilitiesMinor };
}
function currenciesHeld(accountCurrencies, h) {
  const all = new Set(accountCurrencies);
  [...h.deposits, ...h.sips, ...h.properties, ...h.assets].forEach((x) => all.add(x.currency));
  h.stocks.forEach((s) => all.add(MARKET_CURRENCY[s.market]));
  return [...all];
}

// apps/mobile/lib/invoice/model.ts
var COUNTRIES = [
  { code: "AE", name: "United Arab Emirates", currency: "AED", taxName: "VAT", rate: 5, idLabel: "TRN" },
  { code: "IN", name: "India", currency: "INR", taxName: "GST", rate: 18, idLabel: "GSTIN", split: true },
  { code: "SA", name: "Saudi Arabia", currency: "SAR", taxName: "VAT", rate: 15, idLabel: "VAT No." },
  { code: "OM", name: "Oman", currency: "OMR", taxName: "VAT", rate: 5, idLabel: "VATIN" },
  { code: "BH", name: "Bahrain", currency: "BHD", taxName: "VAT", rate: 10, idLabel: "VAT No." },
  { code: "QA", name: "Qatar", currency: "QAR", taxName: "", rate: 0, idLabel: "Tax No." },
  { code: "KW", name: "Kuwait", currency: "KWD", taxName: "", rate: 0, idLabel: "Tax No." },
  { code: "GB", name: "United Kingdom", currency: "GBP", taxName: "VAT", rate: 20, idLabel: "VAT No." },
  { code: "US", name: "United States", currency: "USD", taxName: "Sales tax", rate: 0, idLabel: "EIN" },
  { code: "CA", name: "Canada", currency: "CAD", taxName: "GST", rate: 5, idLabel: "GST/HST No." },
  { code: "SG", name: "Singapore", currency: "SGD", taxName: "GST", rate: 9, idLabel: "GST Reg. No." },
  { code: "AU", name: "Australia", currency: "AUD", taxName: "GST", rate: 10, idLabel: "ABN" },
  { code: "DE", name: "Germany", currency: "EUR", taxName: "VAT", rate: 19, idLabel: "VAT ID" },
  { code: "FR", name: "France", currency: "EUR", taxName: "VAT", rate: 20, idLabel: "VAT ID" },
  { code: "XX", name: "Other", currency: "USD", taxName: "Tax", rate: 0, idLabel: "Tax No." }
];
var presetFor = (code) => COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[COUNTRIES.length - 1];
var CURRENCIES = [...new Set(COUNTRIES.map((c) => c.currency))];
var decimalsOf = (currency) => ["OMR", "BHD", "KWD"].includes(currency) ? 3 : 2;
var emptyParty = () => ({ name: "", address: "", email: "", phone: "", taxId: "" });
var emptyProfile = () => ({ me: emptyParty(), country: "AE", payment: "", notes: "", prefix: "INV" });
var INVOICES_KEY = "invoices";
var INVOICE_PROFILE_KEY = "invoiceProfile";
var lineAmount = (it) => Math.round(it.qty * it.rate);
var pct = (n) => `${Number(n.toFixed(3))}%`;
function totals(inv) {
  const subtotal = inv.items.reduce((s, it) => s + lineAmount(it), 0);
  const discount = Math.max(0, Math.min(inv.discount || 0, subtotal));
  const taxable = subtotal - discount;
  const rate = inv.taxMode === "none" ? 0 : Math.max(0, inv.taxRate || 0);
  const tax = Math.round(taxable * rate / 100);
  let taxes = [];
  if (inv.taxMode === "split" && rate > 0) {
    const half = Math.ceil(tax / 2);
    taxes = [
      { label: `CGST ${pct(rate / 2)}`, amount: half },
      { label: `SGST ${pct(rate / 2)}`, amount: tax - half }
    ];
  } else if (rate > 0) {
    taxes = [{ label: `${inv.taxName || "Tax"} ${pct(rate)}`, amount: tax }];
  }
  return { subtotal, discount, taxable, taxes, tax, total: taxable + tax };
}
function formatAmount(minor, currency) {
  const d = decimalsOf(currency);
  const neg = minor < 0;
  const abs = Math.abs(Math.round(minor));
  const unit = 10 ** d;
  const whole = Math.floor(abs / unit).toString();
  const frac = (abs % unit).toString().padStart(d, "0");
  const grouped = currency === "INR" && whole.length > 3 ? `${whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${whole.slice(-3)}` : whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${currency} ${grouped}.${frac}`;
}
function parseAmount2(text3, currency) {
  const n = Number(text3.replace(/[, ]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 10 ** decimalsOf(currency)) : 0;
}
function nextNumber(existing, prefix, date) {
  const year = date.slice(0, 4);
  const head = `${(prefix || "INV").trim()}-${year}-`;
  let max = 0;
  for (const inv of existing) {
    if (!inv.number.startsWith(head)) continue;
    const n = Number(inv.number.slice(head.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `${head}${String(max + 1).padStart(3, "0")}`;
}
function draftInvoice(profile, existing, today2, id, now2) {
  const c = presetFor(profile.country);
  return {
    id,
    number: nextNumber(existing, profile.prefix, today2),
    date: today2,
    country: c.code,
    currency: c.currency,
    from: { ...profile.me },
    to: emptyParty(),
    items: [{ desc: "", qty: 1, rate: 0 }],
    taxMode: c.rate > 0 ? "single" : "none",
    taxName: c.taxName,
    taxRate: c.rate,
    discount: 0,
    payment: profile.payment,
    notes: profile.notes,
    status: "unpaid",
    createdAt: now2,
    updatedAt: now2
  };
}

// packages/mcp/src/book.ts
var parse = (json, fallback) => {
  if (!json) return fallback;
  try {
    return JSON.parse(json);
  } catch {
    return fallback;
  }
};
var two = (n) => String(n).padStart(2, "0");
var today = (d = /* @__PURE__ */ new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
var nowStamp = (d = /* @__PURE__ */ new Date()) => `${today(d)}T${two(d.getHours())}:${two(d.getMinutes())}`;
var money2 = (minor, currency) => formatAmount(minor, currency);
var label = (a) => `${a.institution}${a.last4 ? ` \u2022\u2022${a.last4}` : ""}`;
var BookError = class extends Error {
};
var Book = class {
  rows = /* @__PURE__ */ new Map();
  constructor(recs) {
    for (const r of recs) this.rows.set(`${r.kind}:${r.id}`, r);
  }
  apply(recs) {
    for (const r of recs) this.rows.set(`${r.kind}:${r.id}`, r);
  }
  remove(kind, id) {
    this.rows.delete(`${kind}:${id}`);
  }
  of(kind) {
    const out = [];
    for (const r of this.rows.values()) if (r.kind === kind) out.push(parse(r.json, null));
    return out.filter(Boolean);
  }
  accounts = () => this.of("account");
  categories = () => this.of("category");
  entries = () => this.of("entry");
  setting(key, fallback) {
    return parse(this.rows.get(`setting:${key}`)?.json, fallback);
  }
  settingKeys() {
    return [...this.rows.values()].filter((r) => r.kind === "setting").map((r) => r.id);
  }
  catName(id) {
    return id ? this.categories().find((c) => c.id === id)?.name ?? id : "No category";
  }
  findAccount(q2) {
    const all = this.accounts();
    const s = q2.trim().toLowerCase();
    const hits = all.filter((a) => a.id === q2 || label(a).toLowerCase().includes(s) || a.last4 && s.includes(a.last4));
    if (hits.length === 1) return hits[0];
    throw new BookError(hits.length === 0 ? `No account matches "${q2}". Accounts: ${all.map(label).join(", ") || "none"}.` : `"${q2}" matches several accounts: ${hits.map(label).join(", ")}. Say which.`);
  }
  findCategory(q2, kind) {
    const all = this.categories().filter((c) => c.kind === kind);
    const s = q2.trim().toLowerCase();
    const hit = all.find((c) => c.id === q2 || c.name.toLowerCase() === s) ?? all.find((c) => c.name.toLowerCase().includes(s));
    if (hit) return hit;
    throw new BookError(`No ${kind} category matches "${q2}". Categories: ${all.map((c) => c.name).join(", ")}.`);
  }
  listAccounts() {
    const last = /* @__PURE__ */ new Map();
    for (const e of this.entries()) last.set(e.accountId, (last.get(e.accountId) ?? 0) + e.money.minor);
    return this.accounts().map((a) => ({ id: a.id, name: label(a), kind: a.kind, currency: a.currency, balance: money2(last.get(a.id) ?? 0, a.currency) }));
  }
  listEntries(f) {
    const acct = f.account ? this.findAccount(f.account).id : null;
    const text3 = f.text?.trim().toLowerCase();
    const cat = f.category?.trim().toLowerCase();
    const accounts = new Map(this.accounts().map((a) => [a.id, label(a)]));
    const all = this.entries().filter((e) => (!f.from || e.occurredAt.slice(0, 10) >= f.from) && (!f.to || e.occurredAt.slice(0, 10) <= f.to)).filter((e) => !acct || e.accountId === acct).filter((e) => !f.kind || e.kind === f.kind).filter((e) => !cat || this.catName(e.categoryId).toLowerCase().includes(cat)).filter((e) => !text3 || `${e.merchant ?? ""} ${e.note ?? ""}`.toLowerCase().includes(text3)).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    const limit = Math.max(1, Math.min(200, f.limit ?? 50));
    const offset = Math.max(0, f.offset ?? 0);
    return {
      total: all.length,
      offset,
      returned: Math.min(limit, Math.max(0, all.length - offset)),
      entries: all.slice(offset, offset + limit).map((e) => ({
        id: e.id,
        date: e.occurredAt,
        kind: e.kind,
        amount: money2(e.money.minor, e.money.currency),
        merchant: e.merchant ?? "",
        category: this.catName(e.categoryId),
        account: accounts.get(e.accountId) ?? e.accountId,
        ...e.note ? { note: e.note } : {}
      }))
    };
  }
  spending(f) {
    const from = f.from ?? `${today().slice(0, 7)}-01`;
    const to = f.to ?? today();
    const by = f.group_by ?? "category";
    const sums = /* @__PURE__ */ new Map();
    const totalBy = /* @__PURE__ */ new Map();
    for (const e of this.entries()) {
      const day = e.occurredAt.slice(0, 10);
      if (e.kind !== "expense" || day < from || day > to) continue;
      const key = by === "category" ? this.catName(e.categoryId) : by === "merchant" ? e.merchant || "Unknown" : by === "month" ? day.slice(0, 7) : day;
      const k = `${e.money.currency}|${key}`;
      const row = sums.get(k) ?? { currency: e.money.currency, key, minor: 0, count: 0 };
      row.minor += Math.abs(e.money.minor);
      row.count += 1;
      sums.set(k, row);
      totalBy.set(e.money.currency, (totalBy.get(e.money.currency) ?? 0) + Math.abs(e.money.minor));
    }
    return {
      from,
      to,
      group_by: by,
      totals: [...totalBy].map(([c, m]) => money2(m, c)),
      rows: [...sums.values()].sort((a, b) => by === "month" || by === "day" ? a.key.localeCompare(b.key) : b.minor - a.minor).map((r) => ({ [by]: r.key, spent: money2(r.minor, r.currency), payments: r.count }))
    };
  }
  summary() {
    const month = today().slice(0, 7);
    const flow = /* @__PURE__ */ new Map();
    for (const e of this.entries()) {
      if (!e.occurredAt.startsWith(month)) continue;
      const f = flow.get(e.money.currency) ?? { spent: 0, earned: 0 };
      if (e.kind === "expense") f.spent += Math.abs(e.money.minor);
      if (e.kind === "income") f.earned += Math.abs(e.money.minor);
      flow.set(e.money.currency, f);
    }
    const invoices = this.setting(INVOICES_KEY, []);
    const owed = /* @__PURE__ */ new Map();
    for (const i of invoices) if (i.status === "unpaid") owed.set(i.currency, (owed.get(i.currency) ?? 0) + totals(i).total);
    return {
      month,
      accounts: this.listAccounts().map((a) => ({ name: a.name, balance: a.balance })),
      this_month: [...flow].map(([c, f]) => ({ currency: c, spent: money2(f.spent, c), money_in: money2(f.earned, c) })),
      budgets: this.listBudgets(),
      net_worth: this.netWorth().map((n) => n.net_worth),
      unpaid_invoices: [...owed].map(([c, m]) => money2(m, c)),
      entries_in_book: this.entries().length
    };
  }
  listBudgets() {
    const month = today().slice(0, 7);
    return this.setting("budgets", []).map((b) => {
      const spent = this.entries().filter((e) => e.kind === "expense" && e.categoryId === b.categoryId && e.money.currency === b.currency && e.occurredAt.startsWith(month)).reduce((s, e) => s + Math.abs(e.money.minor), 0);
      return { category: this.catName(b.categoryId), limit: money2(b.limitMinor, b.currency), spent: money2(spent, b.currency), left: money2(b.limitMinor - spent, b.currency) };
    });
  }
  // ---- wealth: deposits, investments, property, loans, money lent and owed ----
  holdings() {
    return {
      deposits: this.setting(DEPOSITS_KEY, []),
      sips: this.setting(SIPS_KEY, []),
      stocks: this.setting(STOCKS_KEY, []),
      properties: this.setting(PROPERTIES_KEY, []),
      assets: this.setting(ASSETS_KEY, []),
      people: this.setting("giveTake", []),
      loans: this.setting(LOANS_KEY, [])
    };
  }
  balances() {
    const bal = /* @__PURE__ */ new Map();
    for (const e of this.entries()) bal.set(e.accountId, (bal.get(e.accountId) ?? 0) + e.money.minor);
    return bal;
  }
  netWorth() {
    const h = this.holdings();
    const day = today();
    const bal = this.balances();
    const cash = /* @__PURE__ */ new Map();
    const cards = /* @__PURE__ */ new Map();
    for (const a of this.accounts()) {
      const b = bal.get(a.id) ?? 0;
      if (a.kind === "card") cards.set(a.currency, (cards.get(a.currency) ?? 0) + Math.max(0, -b));
      else cash.set(a.currency, (cash.get(a.currency) ?? 0) + b);
    }
    const currencies = currenciesHeld([...new Set(this.accounts().map((a) => a.currency))], h);
    return currencies.map((c) => {
      const b = breakdown(c, cash.get(c) ?? 0, h, day, cards.get(c) ?? 0);
      return {
        currency: c,
        net_worth: money2(b.total, c),
        assets: Object.fromEntries(b.assets.map((p) => [p.label, money2(p.minor, c)])),
        liabilities: Object.fromEntries(b.liabilities.map((p) => [p.label, money2(p.minor, c)]))
      };
    });
  }
  listDeposits() {
    const day = today();
    return this.setting(DEPOSITS_KEY, []).map((d) => {
      const now2 = depositNow(d, day).term;
      const p = depositProgress(d, day);
      const m = depositMaturity(now2);
      return {
        bank: d.bank,
        kind: d.kind,
        ...d.ref ? { ref: d.ref } : {},
        amount: money2(d.amountMinor, d.currency),
        ...d.kind === "RD" ? { per: "month" } : {},
        rate: `${d.ratePct}%`,
        term: termLabel(d),
        started: now2.startOn,
        matures_on: p.maturesOn,
        days_left: p.daysLeft,
        maturity_value: money2(m.maturityValue.minor, d.currency),
        interest: money2(m.interest.minor, d.currency),
        auto_renew: d.autoRenew,
        ...p.renewals ? { renewed_times: p.renewals } : {}
      };
    });
  }
  listInvestments() {
    const day = today();
    const funds = this.setting(SIPS_KEY, []).map((s) => {
      const v = sipValue(s);
      return {
        name: s.name,
        ...s.platform ? { platform: s.platform } : {},
        invested: money2(s.investedMinor, s.currency),
        value: money2(v.value, s.currency),
        gain: money2(v.gain, s.currency),
        gain_pct: `${v.gainPct.toFixed(1)}%`,
        ...s.monthlyMinor > 0 ? { sip: money2(s.monthlyMinor, s.currency), next_sip: nextSipDate(s, day) } : {},
        ...s.units ? { units: s.units } : {},
        ...s.navDate ? { nav_date: s.navDate } : {}
      };
    });
    const stocks = this.setting(STOCKS_KEY, []).map((s) => {
      const v = stockValue(s);
      const c = MARKET_CURRENCY[s.market];
      return {
        symbol: s.symbol,
        ...s.name ? { name: s.name } : {},
        market: s.market,
        units: s.units,
        price: money2(s.priceMinor, c),
        invested: money2(s.investedMinor, c),
        value: money2(v.value.minor, c),
        gain: money2(v.gain.minor, c),
        gain_pct: `${v.gainPct.toFixed(1)}%`,
        ...s.priceAt ? { price_at: s.priceAt } : {}
      };
    });
    return { mutual_funds: funds, stocks };
  }
  listAssets() {
    return {
      property: this.setting(PROPERTIES_KEY, []).map((p) => ({
        name: p.name,
        kind: p.kind,
        ...p.location ? { location: p.location } : {},
        value: money2(p.valueMinor, p.currency),
        ...p.boughtMinor ? { bought_for: money2(p.boughtMinor, p.currency) } : {},
        ...p.loanMinor ? { loan_left: money2(p.loanMinor, p.currency) } : {}
      })),
      other: this.setting(ASSETS_KEY, []).map((a) => ({
        name: a.name,
        kind: a.kind,
        value: money2(a.valueMinor, a.currency),
        ...a.investedMinor ? { invested: money2(a.investedMinor, a.currency) } : {},
        ...isMetal(a.kind) && a.grams ? { grams: a.grams } : {}
      }))
    };
  }
  listLoans() {
    const day = today();
    return this.setting(LOANS_KEY, []).map((l) => {
      const card = l.cardId ? this.accounts().find((a) => a.id === l.cardId) : void 0;
      return {
        name: l.name,
        ...card ? { on_card: label(card) } : {},
        emi: money2(l.emiMinor, l.currency),
        left_to_pay: money2(outstandingMinor(l, day), l.currency),
        next_emi: nextEmi(l, day) ?? "none",
        ends_on: endsOn(l, day) ?? "ended",
        ...l.ratePct ? { rate: `${l.ratePct}%` } : {}
      };
    });
  }
  listGiveTake() {
    return this.setting("giveTake", []).map((p) => ({
      name: p.name,
      direction: p.direction === "give" ? "you lent, they owe you" : "you borrowed, you owe them",
      amount: money2(p.money.minor, p.money.currency),
      left: money2(outstanding(p).minor, p.money.currency),
      ...p.dueOn ? { due: p.dueOn } : {},
      ...p.note ? { note: p.note } : {}
    }));
  }
  listInvoices(f) {
    return this.setting(INVOICES_KEY, []).filter((i) => !f.status || i.status === f.status).sort((a, b) => b.date.localeCompare(a.date)).map((i) => ({ number: i.number, client: i.to.name, date: i.date, due: i.due ?? "", status: i.status, total: money2(totals(i).total, i.currency), lines: i.items.length }));
  }
  // ---- changes. Each returns the rows to save and a sentence saying what was done. ----
  addEntry(a, id) {
    if (!(a.amount > 0)) throw new BookError("The amount must be more than zero.");
    if (a.date && !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(a.date)) throw new BookError("Write the date as 2026-12-14 or 2026-12-14T19:30.");
    const acct = this.findAccount(a.account);
    const cat = a.category ? this.findCategory(a.category, a.kind) : null;
    const minor = parseAmount2(String(a.amount), acct.currency) * (a.kind === "expense" ? -1 : 1);
    const at = a.date ? a.date.length === 10 ? `${a.date}T12:00` : a.date : nowStamp();
    const e = {
      id,
      accountId: acct.id,
      kind: a.kind,
      money: { minor, currency: acct.currency },
      occurredAt: at,
      source: "manual",
      ...a.merchant ? { merchant: a.merchant } : {},
      ...cat ? { categoryId: cat.id } : {},
      ...a.note ? { note: a.note } : {}
    };
    return {
      recs: [{ kind: "entry", id, json: JSON.stringify(e) }],
      said: `Added ${a.kind} of ${money2(Math.abs(minor), acct.currency)}${a.merchant ? ` at ${a.merchant}` : ""} to ${label(acct)}${cat ? `, under ${cat.name}` : ""}, on ${at.replace("T", " ")}.`
    };
  }
  updateEntry(a) {
    const e = this.entries().find((x) => x.id === a.id);
    if (!e) throw new BookError(`No entry has the id "${a.id}". List entries first to get ids.`);
    if (e.kind !== "expense" && e.kind !== "income" && a.category) throw new BookError(`A ${e.kind} entry has no category to change.`);
    const next = { ...e };
    const did = [];
    if (a.category !== void 0) {
      const cat = this.findCategory(a.category, e.kind);
      next.categoryId = cat.id;
      did.push(`category to ${cat.name}`);
    }
    if (a.merchant !== void 0) {
      next.merchant = a.merchant;
      did.push(`name to ${a.merchant}`);
    }
    if (a.note !== void 0) {
      next.note = a.note;
      did.push("note");
    }
    if (did.length === 0) throw new BookError("Say what to change: category, merchant or note.");
    return { recs: [{ kind: "entry", id: e.id, json: JSON.stringify(next) }], said: `Changed ${did.join(", ")} on the entry of ${money2(e.money.minor, e.money.currency)} from ${e.occurredAt.slice(0, 10)}.` };
  }
  setBudget(a) {
    if (!(a.limit > 0)) throw new BookError("The limit must be more than zero.");
    const cat = this.findCategory(a.category, "expense");
    const cur = a.currency.toUpperCase();
    const limitMinor = parseAmount2(String(a.limit), cur);
    const rest = this.setting("budgets", []).filter((b) => !(b.categoryId === cat.id && b.currency === cur));
    return { recs: [{ kind: "setting", id: "budgets", json: JSON.stringify([...rest, { categoryId: cat.id, currency: cur, limitMinor }]) }], said: `Budget for ${cat.name} is now ${money2(limitMinor, cur)} a month.` };
  }
  createInvoice(a, id) {
    const profile = this.setting(INVOICE_PROFILE_KEY, emptyProfile());
    if (!profile.me.name.trim()) throw new BookError("Your own details are not set yet. Open Tijori, go to Invoices, My details, and fill them in once.");
    if (!a.client_name?.trim()) throw new BookError("The client needs a name.");
    if (!a.items?.length) throw new BookError("An invoice needs at least one line.");
    const all = this.setting(INVOICES_KEY, []);
    const date = a.date ?? today();
    const inv = draftInvoice(a.country ? { ...profile, country: a.country.toUpperCase() } : profile, all, date, id, (/* @__PURE__ */ new Date()).toISOString());
    if (a.country && presetFor(a.country.toUpperCase()).code === "XX" && a.country.toUpperCase() !== "XX") throw new BookError(`"${a.country}" is not a country Tijori has tax rules for. Use a two-letter code such as AE, IN, SA, GB, US.`);
    if (a.currency) inv.currency = a.currency.toUpperCase();
    inv.to = { name: a.client_name.trim(), email: a.client_email ?? "", phone: a.client_phone ?? "", address: a.client_address ?? "", taxId: a.client_tax_id ?? "" };
    inv.items = a.items.map((it) => {
      if (!(it.price >= 0) || !it.description?.trim()) throw new BookError("Each line needs a description and a price.");
      return { desc: it.description.trim(), qty: it.quantity && it.quantity > 0 ? it.quantity : 1, rate: parseAmount2(String(it.price), inv.currency) };
    });
    if (a.tax_rate !== void 0) {
      if (a.tax_rate < 0 || a.tax_rate > 100) throw new BookError("The tax rate is a percent between 0 and 100.");
      inv.taxRate = a.tax_rate;
      inv.taxMode = a.tax_rate > 0 ? "single" : "none";
      if (!inv.taxName) inv.taxName = "Tax";
    }
    if (a.due) inv.due = a.due;
    if (a.notes !== void 0) inv.notes = a.notes;
    const t = totals(inv);
    if (t.subtotal <= 0) throw new BookError("The lines add up to nothing.");
    return {
      recs: [{ kind: "setting", id: INVOICES_KEY, json: JSON.stringify([inv, ...all]) }],
      said: `Made invoice ${inv.number} for ${inv.to.name}: ${money2(t.total, inv.currency)}${t.tax > 0 ? ` including ${t.taxes.map((x) => `${x.label} ${money2(x.amount, inv.currency)}`).join(" and ")}` : ", no tax"}. Open Tijori, Invoices, to see the PDF and send it.`
    };
  }
  markInvoicePaid(a) {
    const all = this.setting(INVOICES_KEY, []);
    const hit = all.find((i) => i.number.toLowerCase() === a.number.trim().toLowerCase());
    if (!hit) throw new BookError(`No invoice has the number "${a.number}". Numbers: ${all.map((i) => i.number).join(", ") || "none"}.`);
    const paid = a.paid !== false;
    const next = all.map((i) => {
      if (i !== hit) return i;
      const n = { ...i, status: paid ? "paid" : "unpaid", updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
      if (paid) n.paidOn = today();
      else delete n.paidOn;
      return n;
    });
    return { recs: [{ kind: "setting", id: INVOICES_KEY, json: JSON.stringify(next) }], said: `Invoice ${hit.number} is now marked ${paid ? "paid" : "unpaid"}.` };
  }
};

// packages/mcp/src/tools.ts
var obj = (properties, required = []) => ({ type: "object", properties, ...required.length ? { required } : {}, additionalProperties: false });
var str = (description) => ({ type: "string", description });
var num = (description) => ({ type: "number", description });
var DATE = "A date as YYYY-MM-DD.";
var write = (name, description, inputSchema, make) => ({
  name,
  description: `${description} This changes the family Tijori and is written to its audit log as done by Claude.`,
  inputSchema,
  writes: true,
  run: async (live, args) => {
    await live.refresh();
    const { recs, said: said2 } = make(live.book(), args, live);
    await live.save(recs);
    live.book().apply(recs);
    return said2;
  }
});
var read = (name, description, inputSchema, get) => ({
  name,
  description,
  inputSchema,
  writes: false,
  run: async (live, args) => {
    await live.refresh();
    live.noteRead(name);
    return get(live.book(), args);
  }
});
var TOOLS = [
  read("tijori_summary", "A quick picture of the money: each account and its balance, what was spent and earned this month, budgets, unpaid invoices and net worth. Start here.", obj({}), (b) => b.summary()),
  read("tijori_list_accounts", "Every account (bank, card, cash) with its balance.", obj({}), (b) => b.listAccounts()),
  read(
    "tijori_list_entries",
    "Entries in the ledger, newest first. Filter by dates, account, category, kind or words in the merchant name. Returns up to 200 at a time: use offset for the next page.",
    obj({
      from: str(DATE),
      to: str(DATE),
      account: str("Part of an account name, or its last four digits."),
      category: str("Part of a category name."),
      text: str("Words to find in the merchant or note."),
      kind: { type: "string", enum: ["expense", "income", "transfer", "refund", "opening", "investment", "adjustment"] },
      limit: num("How many to return. 50 if left out, 200 at most."),
      offset: num("How many to skip.")
    }),
    (b, a) => b.listEntries(a)
  ),
  read(
    "tijori_spending",
    "Spending added up between two dates, grouped by category, merchant, month or day. Without dates it covers this month.",
    obj({ from: str(DATE), to: str(DATE), group_by: { type: "string", enum: ["category", "merchant", "month", "day"] } }),
    (b, a) => b.spending(a)
  ),
  read(
    "tijori_net_worth",
    "Net worth for each currency, split into what is held (bank and cash, fixed deposits, mutual funds, stocks, property, gold, money lent) and what is owed (cards, loans, money borrowed).",
    obj({}),
    (b) => b.netWorth()
  ),
  read("tijori_list_deposits", "Fixed and recurring deposits: bank, amount, rate, term, maturity date, days left and maturity value.", obj({}), (b) => b.listDeposits()),
  read("tijori_list_investments", "Mutual funds and SIPs, and stocks: invested, value today, gain, and the next SIP date.", obj({}), (b) => b.listInvestments()),
  read("tijori_list_assets", "Property, gold, silver, PF, crypto, insurance and other assets with their values.", obj({}), (b) => b.listAssets()),
  read("tijori_list_loans", "Loans and card EMIs: instalment, what is left to pay, next EMI and end date.", obj({}), (b) => b.listLoans()),
  read("tijori_list_give_take", "Money lent to people and borrowed from them (Give and Take), with what is still left.", obj({}), (b) => b.listGiveTake()),
  read("tijori_list_budgets", "Each monthly budget: its limit, what is spent this month and what is left.", obj({}), (b) => b.listBudgets()),
  read("tijori_list_categories", "The categories entries can be filed under.", obj({}), (b) => b.categories().map((c) => ({ name: c.name, kind: c.kind }))),
  read("tijori_list_invoices", "Invoices made in Tijori, newest first.", obj({ status: { type: "string", enum: ["paid", "unpaid"] } }), (b, a) => b.listInvoices(a)),
  write(
    "tijori_add_entry",
    "Adds an expense or income to an account.",
    obj(
      {
        account: str("Part of the account name, or its last four digits."),
        kind: { type: "string", enum: ["expense", "income"] },
        amount: num("The amount in the account\u2019s own currency, as a positive number."),
        merchant: str("Who was paid, or who paid."),
        category: str("A category name. Left out, the entry has no category."),
        date: str("YYYY-MM-DD or YYYY-MM-DDTHH:MM. Left out, it is now."),
        note: str("A note to keep with it.")
      },
      ["account", "kind", "amount"]
    ),
    (b, a, live) => b.addEntry(a, live.newId("ent"))
  ),
  write(
    "tijori_update_entry",
    "Changes the category, merchant name or note of one entry. Get the id from tijori_list_entries.",
    obj({ id: str("The entry id."), category: str("The new category name."), merchant: str("The new merchant name."), note: str("The new note.") }, ["id"]),
    (b, a) => b.updateEntry(a)
  ),
  write(
    "tijori_set_budget",
    "Sets the monthly budget for a spending category.",
    obj({ category: str("The category name."), currency: str("Three letters, such as AED or INR."), limit: num("The monthly limit.") }, ["category", "currency", "limit"]),
    (b, a) => b.setBudget(a)
  ),
  write(
    "tijori_create_invoice",
    "Makes an invoice from the user\u2019s saved details. Tax follows the country unless a rate is given. The PDF is viewed and sent from the Tijori app.",
    obj(
      {
        client_name: str("Who is billed."),
        client_email: str("Their email."),
        client_phone: str("Their WhatsApp number with country code."),
        client_address: str("Their address."),
        client_tax_id: str("Their tax number."),
        country: str("Two letters: AE, IN, SA, OM, BH, QA, KW, GB, US, CA, SG, AU, DE, FR. Left out, the user\u2019s own country."),
        currency: str("Three letters. Left out, the country\u2019s own."),
        items: {
          type: "array",
          minItems: 1,
          items: { type: "object", properties: { description: str("What it is for."), quantity: num("How many. 1 if left out."), price: num("Price of one.") }, required: ["description", "price"], additionalProperties: false }
        },
        tax_rate: num("Percent. Left out, the country\u2019s standard rate."),
        date: str(DATE),
        due: str(DATE),
        notes: str("A note at the bottom.")
      },
      ["client_name", "items"]
    ),
    (b, a, live) => b.createInvoice(a, live.newId("inv"))
  ),
  write(
    "tijori_mark_invoice_paid",
    "Marks an invoice paid, or unpaid again.",
    obj({ number: str("The invoice number, such as INV-2026-003."), paid: { type: "boolean", description: "False to mark it unpaid. True if left out." } }, ["number"]),
    (b, a) => b.markInvoicePaid(a)
  )
];

// packages/mcp/src/server.ts
var SESSION_TOOLS = [
  {
    name: "tijori_connect",
    description: "Opens the user\u2019s Tijori for this Claude session. A page opens on their computer where they sign in with Google and type their family passphrase. Call this first, and again in each new session: nothing is remembered between sessions. The passphrase is typed on that page, never in the chat. Do not ask the user for it.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }
  },
  { name: "tijori_status", description: "Says whether this session is signed in, as whom, and which family Tijori is open.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "tijori_disconnect", description: "Signs this Claude session out of Tijori and forgets the passphrase and the data.", inputSchema: { type: "object", properties: {}, additionalProperties: false } }
];
var text = (s, isError = false) => ({ content: [{ type: "text", text: s }], ...isError ? { isError: true } : {} });
async function answer(msg, live, tools = TOOLS) {
  const reply = (result) => ({ jsonrpc: "2.0", id: msg.id ?? null, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });
  if (msg.id === void 0 || msg.id === null) return null;
  switch (msg.method) {
    case "initialize":
      return reply({
        protocolVersion: typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "tijori", version: "0.1.0" },
        instructions: "Tijori is the user\u2019s money ledger. Call tijori_connect first: the user signs in and types their passphrase on a local page. Never ask for the passphrase in chat. Read with the list and summary tools. Before a tool that changes something, say what you are about to do. Nothing can be deleted through these tools."
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: [...SESSION_TOOLS, ...tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: !t.writes, destructiveHint: false } }))] });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const args = typeof msg.params?.arguments === "object" && msg.params.arguments !== null ? msg.params.arguments : {};
      try {
        if (name === "tijori_connect") return reply(text(await live.connect()));
        if (name === "tijori_status") return reply(text(live.status()));
        if (name === "tijori_disconnect") return reply(text(live.disconnect()));
        const tool = tools.find((t) => t.name === name);
        if (!tool) return fail(-32602, `No tool called ${name}.`);
        if (!live.ready) return reply(text("Tijori is not open in this session. Call tijori_connect first: the user signs in and types their passphrase on their own computer.", true));
        const missing = (tool.inputSchema.required ?? []).filter((k) => args[k] === void 0 || args[k] === null || args[k] === "");
        if (missing.length) return reply(text(`Missing: ${missing.join(", ")}.`, true));
        const out = await tool.run(live, args);
        return reply(text(typeof out === "string" ? out : JSON.stringify(out, null, 2)));
      } catch (e) {
        return reply(text(e instanceof Error ? e.message : String(e), true));
      }
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}
function serve(live, input = process.stdin, output = process.stdout) {
  let buf = "";
  input.setEncoding("utf8");
  input.on("data", (chunk) => {
    buf += chunk;
    for (let at = buf.indexOf("\n"); at >= 0; at = buf.indexOf("\n")) {
      const line = buf.slice(0, at).trim();
      buf = buf.slice(at + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        output.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}
`);
        continue;
      }
      void answer(msg, live).then((res) => res && output.write(`${JSON.stringify(res)}
`));
    }
  });
  input.on("end", () => {
    live.disconnect();
    process.exit(0);
  });
}

// packages/mcp/src/session.ts
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";

// apps/mobile/lib/cloud/bytes.ts
var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
var B64_INDEX = new Map([...B64].map((c, i) => [c, i]));
var utf8 = (s) => new TextEncoder().encode(s);
function text2(b) {
  let out = "";
  for (let i = 0; i < b.length; ) {
    const c = b[i++];
    let cp = c;
    if (c >= 240) cp = (c & 7) << 18 | (b[i++] & 63) << 12 | (b[i++] & 63) << 6 | b[i++] & 63;
    else if (c >= 224) cp = (c & 15) << 12 | (b[i++] & 63) << 6 | b[i++] & 63;
    else if (c >= 192) cp = (c & 31) << 6 | b[i++] & 63;
    out += String.fromCodePoint(cp);
  }
  return out;
}
function toBase64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += B64[a >> 2] + B64[(a & 3) << 4 | (b ?? 0) >> 4];
    out += b === void 0 ? "=" : B64[(b & 15) << 2 | (c ?? 0) >> 6];
    out += c === void 0 ? "=" : B64[c & 63];
  }
  return out;
}
function fromBase64(s) {
  const clean = s.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  if (clean.length % 4 === 1) throw new Error("Bad base64 length");
  const out = new Uint8Array(Math.floor(clean.length * 3 / 4));
  let acc = 0;
  let bits = 0;
  let n = 0;
  for (const ch of clean) {
    const v = B64_INDEX.get(ch);
    if (v === void 0) throw new Error("Bad base64 character");
    acc = acc << 6 | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = acc >> bits & 255;
    }
  }
  return out;
}
var toBase64Url = (bytes) => toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
var toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
function fromHex(hex) {
  if (hex.length % 2 || /[^0-9a-f]/i.test(hex)) throw new Error("Bad hex");
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// apps/mobile/lib/cloud/kdf.ts
var K = new Uint32Array([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]);
var INIT = [1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225];
var W = new Int32Array(64);
function compress(h, words2, at) {
  for (let i = 0; i < 16; i++) W[i] = words2[at + i];
  for (let i = 16; i < 64; i++) {
    const x = W[i - 15];
    const y = W[i - 2];
    const s0 = (x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3;
    const s1 = (y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10;
    W[i] = W[i - 16] + s0 + W[i - 7] + s1 | 0;
  }
  let a = h[0];
  let b = h[1];
  let c = h[2];
  let d = h[3];
  let e = h[4];
  let f = h[5];
  let g = h[6];
  let hh = h[7];
  for (let i = 0; i < 64; i++) {
    const S1 = (e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7);
    const t1 = hh + S1 + (e & f ^ ~e & g) + K[i] + W[i] | 0;
    const S0 = (a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10);
    const t2 = S0 + (a & b ^ a & c ^ b & c) | 0;
    hh = g;
    g = f;
    f = e;
    e = d + t1 | 0;
    d = c;
    c = b;
    b = a;
    a = t1 + t2 | 0;
  }
  h[0] = h[0] + a | 0;
  h[1] = h[1] + b | 0;
  h[2] = h[2] + c | 0;
  h[3] = h[3] + d | 0;
  h[4] = h[4] + e | 0;
  h[5] = h[5] + f | 0;
  h[6] = h[6] + g | 0;
  h[7] = h[7] + hh | 0;
}
function padded(bytes, before = 0) {
  const total = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(total);
  buf.set(bytes);
  buf[bytes.length] = 128;
  const view = new DataView(buf.buffer);
  const bits = (before + bytes.length) * 8;
  view.setUint32(total - 8, Math.floor(bits / 2 ** 32));
  view.setUint32(total - 4, bits >>> 0);
  const words2 = new Int32Array(total / 4);
  for (let i = 0; i < words2.length; i++) words2[i] = view.getInt32(i * 4);
  return words2;
}
function wordsToBytes(h) {
  const out = new Uint8Array(h.length * 4);
  const view = new DataView(out.buffer);
  for (let i = 0; i < h.length; i++) view.setInt32(i * 4, h[i]);
  return out;
}
function hashFrom(start, bytes, before) {
  const h = Int32Array.from(start);
  const words2 = padded(bytes, before);
  for (let at = 0; at < words2.length; at += 16) compress(h, words2, at);
  return h;
}
var sha256 = (bytes) => wordsToBytes(hashFrom(Int32Array.from(INIT), bytes, 0));
function hmacStates(key) {
  const k = new Uint8Array(64);
  k.set(key.length > 64 ? sha256(key) : key);
  const state = (pad2) => {
    const block = new Int32Array(16);
    const view = new DataView(k.map((b) => b ^ pad2).buffer);
    for (let i = 0; i < 16; i++) block[i] = view.getInt32(i * 4);
    const h = Int32Array.from(INIT);
    compress(h, block, 0);
    return h;
  };
  return { inner: state(54), outer: state(92) };
}
async function pbkdf2(password, salt, rounds, pause = () => new Promise((r) => setTimeout(r, 0))) {
  const { inner, outer } = hmacStates(password);
  const first = new Uint8Array(salt.length + 4);
  first.set(salt);
  first[salt.length + 3] = 1;
  const block = new Int32Array(16);
  block[8] = 2147483648 | 0;
  block[15] = (64 + 32) * 8;
  let u = hashFrom(outer, wordsToBytes(hashFrom(inner, first, 64)), 64);
  const out = Int32Array.from(u);
  const h = new Int32Array(8);
  for (let i = 1; i < rounds; i++) {
    block.set(u);
    h.set(inner);
    compress(h, block, 0);
    block.set(h);
    h.set(outer);
    compress(h, block, 0);
    u = h;
    for (let j = 0; j < 8; j++) out[j] = out[j] ^ h[j];
    if (i % 4e3 === 0) await pause();
  }
  return wordsToBytes(out);
}

// apps/mobile/lib/cloud/auth.ts
var CloudError = class extends Error {
  constructor(message, status = 0, needsLogin = false) {
    super(message);
    this.status = status;
    this.needsLogin = needsLogin;
  }
  status;
  needsLogin;
};
var APP_REDIRECT = "tijori://cloud";
function cleanUrl(url) {
  const u = url.replace(/\s+/g, "");
  const m = /^(?:https:\/\/)?([a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?)(?:[/?#].*)?$/i.exec(u);
  return m ? `https://${m[1].toLowerCase()}` : null;
}
function cleanKey(key) {
  const k = key.replace(/\s+/g, "");
  return k.length >= 20 ? k : null;
}
var isSecretKey = (key) => {
  const k = key.replace(/\s+/g, "");
  if (k.startsWith("sb_secret_")) return true;
  const part = k.split(".")[1];
  if (!k.startsWith("eyJ") || !part) return false;
  try {
    return JSON.parse(text2(fromBase64(part))).role === "service_role";
  } catch {
    return false;
  }
};
function cleanConfig(url, anonKey) {
  const u = cleanUrl(url);
  const k = cleanKey(anonKey);
  return u && k && !isSecretKey(k) ? { url: u, anonKey: k } : null;
}
function newPkce(port) {
  const verifier = toBase64Url(port.random(32));
  return { verifier, challenge: toBase64Url(sha256(utf8(verifier))) };
}
function googleSignInUrl(config, challenge, redirect = APP_REDIRECT) {
  return `${config.url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirect)}&code_challenge=${challenge}&code_challenge_method=s256`;
}
var headers = (config) => ({ apikey: config.anonKey, "Content-Type": "application/json" });
async function body(res) {
  try {
    const b = await res.json();
    return typeof b === "object" && b !== null ? b : {};
  } catch {
    return {};
  }
}
var said = (b, status) => {
  for (const k of ["error_description", "msg", "message", "error"]) if (typeof b[k] === "string" && b[k]) return b[k];
  return `HTTP ${status}`;
};
function toSession(b, nowSeconds) {
  const user = b.user ?? {};
  if (typeof b.access_token !== "string" || typeof b.refresh_token !== "string" || typeof user.id !== "string") throw new CloudError("Sign-in: the server sent no session.");
  const meta = user.user_metadata ?? {};
  const email = typeof user.email === "string" ? user.email : "";
  return {
    accessToken: b.access_token,
    refreshToken: b.refresh_token,
    expiresAt: nowSeconds + (typeof b.expires_in === "number" ? b.expires_in : 3600),
    userId: user.id,
    email,
    name: typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : email
  };
}
async function exchangeCode(config, code, verifier, nowSeconds, http) {
  const res = await http(`${config.url}/auth/v1/token?grant_type=pkce`, { method: "POST", headers: headers(config), body: JSON.stringify({ auth_code: code, code_verifier: verifier }) });
  const b = await body(res);
  if (!res.ok)
    throw new CloudError(
      /invalid api key/i.test(said(b, res.status)) ? "Sign-in: this project refused the key saved in Tijori. Tap Use a different project and paste the Publishable key again, whole." : `Sign-in: ${said(b, res.status)}`,
      res.status,
      true
    );
  return toSession(b, nowSeconds);
}
async function refreshSession(config, session2, nowSeconds, http) {
  const res = await http(`${config.url}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: headers(config), body: JSON.stringify({ refresh_token: session2.refreshToken }) });
  const b = await body(res);
  if (!res.ok) throw new CloudError(`Sign-in ended: ${said(b, res.status)}`, res.status, res.status === 400 || res.status === 401 || res.status === 403);
  return toSession(b, nowSeconds);
}
var sessionStale = (s, nowSeconds) => s.expiresAt - nowSeconds < 60;

// apps/mobile/lib/cloud/api.ts
var PULL_PAGE = 500;
var PUSH_PAGE = 200;
async function call(c, path, init = {}) {
  const res = await c.http(`${c.config.url}/rest/v1/${path}`, {
    method: init.method ?? "GET",
    headers: { apikey: c.config.anonKey, Authorization: `Bearer ${c.token}`, "Content-Type": "application/json", ...init.prefer ? { Prefer: init.prefer } : {} },
    ...init.body === void 0 ? {} : { body: JSON.stringify(init.body) }
  });
  let b = null;
  try {
    b = await res.json();
  } catch {
  }
  if (!res.ok) {
    const o = typeof b === "object" && b !== null ? b : {};
    const msg = typeof o.message === "string" && o.message ? o.message : `HTTP ${res.status}`;
    if (res.status === 401 || o.code === "PGRST301") throw new CloudError("Sign in again to keep syncing.", res.status, true);
    if (res.status === 403 || o.code === "42501") throw new CloudError("You are not allowed to do this in this Tijori.", res.status);
    throw new CloudError(`Cloud: ${msg}`, res.status);
  }
  return b;
}
var q = encodeURIComponent;
var asRole = (r) => r === "owner" || r === "viewer" ? r : "member";
var asLock = (v) => ({ salt: String(v.key_salt ?? ""), wrap: String(v.key_wrap ?? ""), rounds: Number(v.key_rounds) || 0 });
async function myVaults(c, userId) {
  const rows = await call(c, `vault_members?user_id=eq.${q(userId)}&select=role,vaults(id,name,key_salt,key_wrap,key_rounds)`);
  return (rows ?? []).filter((r) => r.vaults).map((r) => ({ id: r.vaults.id, name: r.vaults.name, role: asRole(r.role), lock: asLock(r.vaults) }));
}
async function pullRows(c, vaultId, afterSeq) {
  const out = [];
  let after = afterSeq;
  for (; ; ) {
    const page2 = await call(c, `records?vault_id=eq.${q(vaultId)}&seq=gt.${after}&order=seq.asc&limit=${PULL_PAGE}&select=kind,id,body,deleted,seq`) ?? [];
    for (const r of page2) out.push({ kind: r.kind, id: r.id, body: r.body ?? "", deleted: r.deleted === true, seq: Number(r.seq) });
    if (page2.length < PULL_PAGE) return out;
    after = Number(page2[page2.length - 1].seq);
  }
}
async function pushRows(c, vaultId, rows) {
  for (let i = 0; i < rows.length; i += PUSH_PAGE) {
    const chunk = rows.slice(i, i + PUSH_PAGE).map((r) => ({ vault_id: vaultId, kind: r.kind, id: r.id, body: r.body, deleted: r.deleted }));
    await call(c, "records?on_conflict=vault_id,kind,id", { method: "POST", body: chunk, prefer: "resolution=merge-duplicates,return=minimal" });
  }
}

// apps/mobile/lib/cloud/audit.ts
async function logEvent(c, vaultId, action, detail = "") {
  try {
    await c.http(`${c.config.url}/rest/v1/rpc/log_event`, {
      method: "POST",
      headers: { apikey: c.config.anonKey, Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_vault: vaultId, p_action: action, p_detail: detail.slice(0, 300) })
    });
  } catch {
  }
}

// apps/mobile/lib/cloud/port-subtle.ts
var webCrypto = () => globalThis.crypto;
var subtlePort = {
  random: (count) => webCrypto().getRandomValues(new Uint8Array(count)),
  async seal(key, plain) {
    const c = webCrypto();
    const iv = c.getRandomValues(new Uint8Array(12));
    const k = await c.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
    return toBase64(concat(iv, new Uint8Array(await c.subtle.encrypt({ name: "AES-GCM", iv }, k, plain))));
  },
  async open(key, sealed) {
    const c = webCrypto();
    const all = fromBase64(sealed);
    const k = await c.subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]);
    return new Uint8Array(await c.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, k, all.slice(12)));
  }
};

// apps/mobile/lib/cloud/vault-key.ts
var WrongPassphrase = class extends Error {
  constructor() {
    super("That passphrase does not open this Tijori.");
  }
};
var isTagFailure = (e) => {
  const name = e instanceof Error || typeof e === "object" && e !== null && "name" in e ? String(e.name ?? "") : "";
  const msg = e instanceof Error ? e.message : String(e);
  return name === "OperationError" || /tag|authenticat|decrypt|bad.?data|mac check/i.test(msg);
};
var cleanPassphrase = (p) => p.normalize("NFKC").trim();
var stretch = (passphrase, salt, rounds) => pbkdf2(utf8(cleanPassphrase(passphrase)), salt, rounds);
async function openVaultKey(port, passphrase, lock) {
  const stretched = await stretch(passphrase, fromBase64(lock.salt), lock.rounds);
  let key;
  try {
    key = await port.open(stretched, lock.wrap);
  } catch (e) {
    if (isTagFailure(e)) throw new WrongPassphrase();
    throw new Error(`Could not open the lock on this device: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (key.length !== 32) throw new WrongPassphrase();
  return toHex(key);
}
var sealText = (port, keyHex, plain) => port.seal(fromHex(keyHex), utf8(plain));
var openText = async (port, keyHex, sealed) => text2(await port.open(fromHex(keyHex), sealed));

// packages/mcp/src/session.ts
var DEFAULT_PORT = 8787;
var savedConfigPath = (home = homedir()) => join(home, ".tijori", "mcp-project.json");
function readSaved(path) {
  try {
    const o = JSON.parse(readFileSync(path, "utf8"));
    return typeof o.url === "string" && typeof o.key === "string" ? { url: o.url, key: o.key } : null;
  } catch {
    return null;
  }
}
var tagged = (url, init) => fetch(url, { ...init, headers: { ...init?.headers ?? {}, "X-Client-Info": "tijori-claude" } });
var now = () => Math.floor(Date.now() / 1e3);
var esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
var page = (title, body2) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#17332A;color:#1C1A15;font:17px/1.5 system-ui,sans-serif}
main{width:min(440px,92vw);background:#F3EAD3;border-radius:20px;padding:32px;box-sizing:border-box}h1{margin:0 0 10px;font-size:26px}p{margin:0 0 16px;color:#5B5546}
a.b,button{display:block;width:100%;box-sizing:border-box;text-align:center;padding:14px;border:0;border-radius:12px;background:#17332A;color:#F3EAD3;font:700 17px system-ui;text-decoration:none;cursor:pointer}
input,select{width:100%;box-sizing:border-box;padding:13px;margin:0 0 12px;border:1.5px solid #C9BFA4;border-radius:12px;font:17px system-ui;background:#fff}.e{color:#A8281F}</style>
<main><h1>${esc(title)}</h1>${body2}</main>`;
var Session = class {
  config;
  auth = null;
  vault = null;
  keyHex = "";
  seq = 0;
  data = new Book([]);
  server = null;
  pkce = null;
  vaults = [];
  /** Guards the passphrase form: only the page this process served can post to it. */
  formToken = randomBytes(16).toString("hex");
  waiters = [];
  http;
  port;
  openBrowser;
  savedPath;
  constructor(o = {}) {
    const env = o.env ?? process.env;
    this.savedPath = o.savedPath ?? savedConfigPath();
    const saved = readSaved(this.savedPath);
    this.config = cleanConfig(env.TIJORI_SUPABASE_URL ?? "", env.TIJORI_SUPABASE_KEY ?? "") ?? (saved ? cleanConfig(saved.url, saved.key) : null);
    this.port = Number(env.TIJORI_MCP_PORT ?? DEFAULT_PORT);
    this.http = o.http ?? tagged;
    this.openBrowser = o.openBrowser ?? true;
  }
  /** Where Google sends the person back to: this computer. It must be in the Supabase project's Redirect URLs. */
  get redirect() {
    return `http://127.0.0.1:${this.port}/callback`;
  }
  get ready() {
    return !!this.keyHex && !!this.vault;
  }
  status() {
    if (!this.config) return `Not set up yet. Call tijori_connect: a page on this computer asks once for the Supabase project URL and publishable key.`;
    if (!this.ready) return `Not signed in. Call tijori_connect, then sign in and type the passphrase at http://127.0.0.1:${this.port}/`;
    return `Signed in as ${this.auth?.email ?? "someone"}. Open: ${this.vault.name} (${this.vault.role}). ${this.data.entries().length} entries in memory. Nothing is saved on this computer.`;
  }
  async conn() {
    if (!this.config || !this.auth) throw new Error("Not signed in. Call tijori_connect first.");
    if (sessionStale(this.auth, now())) this.auth = await refreshSession(this.config, this.auth, now(), this.http);
    return { config: this.config, token: this.auth.accessToken, http: this.http };
  }
  /** Starts the sign-in page on this computer and waits for the person to finish there. */
  async connect(waitMs = 17e4) {
    if (this.ready) return this.status();
    await this.listen();
    const url = `http://127.0.0.1:${this.port}/`;
    if (this.openBrowser)
      try {
        const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
        spawn(cmd, process.platform === "win32" ? ["/c", "start", "", url] : [url], { stdio: "ignore", detached: true }).on("error", () => void 0).unref();
      } catch {
      }
    const done = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(false), waitMs);
      this.waiters.push(() => {
        clearTimeout(t);
        resolve(true);
      });
    });
    return done ? this.status() : `Waiting for you. Open ${url} in a browser on this computer, sign in with Google and type your family passphrase. Then ask again.`;
  }
  listen() {
    if (this.server) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = createServer(
        (req, res) => void this.handle(req.url ?? "/", req.method ?? "GET", req, res).catch(
          (e) => this.send(res, 500, page("Something went wrong", `<p class="e">${esc(e instanceof Error ? e.message : String(e))}</p><a class="b" href="/">Start again</a>`))
        )
      );
      s.once("error", (e) => reject(new Error(e.code === "EADDRINUSE" ? `Port ${this.port} on this computer is in use. Close the other Tijori session, or set TIJORI_MCP_PORT.` : e.message)));
      s.listen(this.port, "127.0.0.1", () => {
        this.server = s;
        resolve();
      });
    });
  }
  send(res, code, html, headers2 = {}) {
    res.writeHead(code, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", ...headers2 });
    res.end(html);
  }
  async handle(rawUrl, method, req, res) {
    const url = new URL(rawUrl, `http://127.0.0.1:${this.port}`);
    if (!this.config) return this.setup(url, method, req, res);
    const config = this.config;
    if (this.ready) return this.send(res, 200, page("Tijori is open for Claude", "<p>Go back to Claude and ask away. Close this tab.</p><p>When this Claude session ends, it forgets the passphrase and the data.</p>"));
    if (url.pathname === "/" && !this.auth) {
      return this.send(
        res,
        200,
        page("Let Claude into your Tijori", `<p>Sign in with the Google account you use in Tijori. Then you type your family passphrase here, on this computer. Claude never sees it.</p><a class="b" href="/go">Continue with Google</a>`)
      );
    }
    if (url.pathname === "/go") {
      const p = newPkce(subtlePort);
      this.pkce = { verifier: p.verifier };
      return this.send(res, 302, "", { Location: googleSignInUrl(config, p.challenge, this.redirect) });
    }
    if (url.pathname === "/callback") {
      const code = url.searchParams.get("code");
      if (!code || !this.pkce) {
        const why = url.searchParams.get("error_description") ?? "Google did not send a sign-in code.";
        return this.send(
          res,
          400,
          page("Sign-in did not finish", `<p class="e">${esc(why)}</p><p>In Supabase, Authentication, URL Configuration, the Redirect URLs must include <b>${esc(this.redirect)}</b>.</p><a class="b" href="/">Try again</a>`)
        );
      }
      this.auth = await exchangeCode(config, code, this.pkce.verifier, now(), this.http);
      this.pkce = null;
      this.vaults = await myVaults(await this.conn(), this.auth.userId);
      return this.send(res, 302, "", { Location: "/" });
    }
    if (url.pathname === "/" && method === "GET") return this.send(res, 200, this.form(""));
    if (url.pathname === "/open" && method === "POST") {
      const body2 = new URLSearchParams(
        await new Promise((ok) => {
          let s = "";
          req.on("data", (c) => s += c.toString("utf8").slice(0, 4096 - s.length));
          req.on("end", () => ok(s));
        })
      );
      if (body2.get("token") !== this.formToken) return this.send(res, 403, page("Not from this page", '<p class="e">That request did not come from the sign-in page.</p><a class="b" href="/">Start again</a>'));
      const pick = this.vaults.find((v) => v.id === body2.get("vault")) ?? this.vaults[0];
      if (!pick) return this.send(res, 200, this.form("This Google account is not in any family Tijori."));
      try {
        this.keyHex = await openVaultKey(subtlePort, body2.get("passphrase") ?? "", pick.lock);
      } catch (e) {
        return this.send(res, 200, this.form(e instanceof WrongPassphrase ? "That passphrase does not open this Tijori. Capital letters and spaces inside count." : e instanceof Error ? e.message : String(e)));
      }
      this.vault = pick;
      await this.refresh();
      void logEvent(await this.conn(), pick.id, "claude.connect");
      this.send(res, 200, page("Tijori is open for Claude", `<p>${esc(pick.name)} is open. Go back to Claude and ask away. Close this tab.</p><p>When this Claude session ends, it forgets the passphrase and the data.</p>`));
      for (const w of this.waiters.splice(0)) w();
      this.server?.close();
      this.server = null;
      return;
    }
    return this.send(res, 404, page("Nothing here", '<a class="b" href="/">Start again</a>'));
  }
  /** First time only: the project address and publishable key, the same two the Tijori app uses. */
  async setup(url, method, req, res) {
    const form = (error) => page(
      "Connect to your Tijori project",
      `<p>Once only. Paste the Supabase project URL and publishable key, the same two you put in the Tijori app. Both are public. Never paste the secret or service_role key.</p>${error ? `<p class="e">${esc(error)}</p>` : ""}<form method="post" action="/setup"><input type="hidden" name="token" value="${this.formToken}"><input name="url" placeholder="https://your-project.supabase.co" autocomplete="off" required><input name="key" placeholder="sb_publishable_..." autocomplete="off" required><button>Save</button></form>`
    );
    if (url.pathname !== "/setup" || method !== "POST") return this.send(res, 200, form(""));
    const body2 = new URLSearchParams(
      await new Promise((ok) => {
        let s = "";
        req.on("data", (c) => s += c.toString("utf8").slice(0, 4096 - s.length));
        req.on("end", () => ok(s));
      })
    );
    if (body2.get("token") !== this.formToken) return this.send(res, 403, page("Not from this page", '<a class="b" href="/">Start again</a>'));
    const key = (body2.get("key") ?? "").trim();
    if (isSecretKey(key)) return this.send(res, 200, form("That is a secret key. It gives full access to the database and must never leave Supabase. Use the publishable key."));
    const config = cleanConfig(body2.get("url") ?? "", key);
    if (!config) return this.send(res, 200, form("Check the project URL (https://something.supabase.co) and the publishable key."));
    mkdirSync(join(this.savedPath, ".."), { recursive: true, mode: 448 });
    writeFileSync(this.savedPath, JSON.stringify({ url: config.url, key: config.anonKey }), { mode: 384 });
    this.config = config;
    return this.send(res, 302, "", { Location: "/" });
  }
  form(error) {
    if (this.vaults.length === 0) return page("No family Tijori", `<p class="e">${esc(this.auth?.email ?? "This account")} is not in any family Tijori. Sign in with the account you use in the app.</p>`);
    const pick = this.vaults.length > 1 ? `<select name="vault">${this.vaults.map((v) => `<option value="${esc(v.id)}">${esc(v.name)} (${esc(v.role)})</option>`).join("")}</select>` : `<input type="hidden" name="vault" value="${esc(this.vaults[0].id)}"><p><b>${esc(this.vaults[0].name)}</b></p>`;
    return page(
      "Type your family passphrase",
      `<p>Signed in as ${esc(this.auth?.email ?? "")}. The passphrase stays on this computer, in memory, for this Claude session only.</p>${error ? `<p class="e">${esc(error)}</p>` : ""}<form method="post" action="/open"><input type="hidden" name="token" value="${this.formToken}">${pick}<input type="password" name="passphrase" placeholder="Passphrase" autofocus autocomplete="off" required><button>Open for Claude</button></form>`
    );
  }
  // ---- what the tools use ----
  book = () => this.data;
  newId = (prefix) => `${prefix}_${crypto.randomUUID()}`;
  async refresh() {
    if (!this.ready) throw new Error("Not signed in. Call tijori_connect first.");
    const rows = await pullRows(await this.conn(), this.vault.id, this.seq);
    const fresh = [];
    for (const r of rows) {
      this.seq = Math.max(this.seq, r.seq);
      if (r.deleted) this.data.remove(r.kind, r.id);
      else fresh.push({ kind: r.kind, id: r.id, json: await openText(subtlePort, this.keyHex, r.body) });
    }
    this.data.apply(fresh);
  }
  async save(recs) {
    if (!this.ready) throw new Error("Not signed in. Call tijori_connect first.");
    if (this.vault.role === "viewer") throw new Error("You can only look at this Tijori. Its owner has to let you edit.");
    const rows = [];
    for (const r of recs) rows.push({ kind: r.kind, id: r.id, body: await sealText(subtlePort, this.keyHex, r.json), deleted: false });
    await pushRows(await this.conn(), this.vault.id, rows);
  }
  noteRead(tool) {
    if (!this.ready) return;
    void this.conn().then((c) => logEvent(c, this.vault.id, "claude.read", tool)).catch(() => void 0);
  }
  /** Forgets everything: the session, the key, the data. */
  disconnect() {
    this.auth = null;
    this.vault = null;
    this.keyHex = "";
    this.seq = 0;
    this.data = new Book([]);
    this.server?.close();
    this.server = null;
    return "Signed out of this Claude session. The passphrase and the data are gone from memory.";
  }
};

// packages/mcp/src/index.ts
var session = new Session();
process.on("uncaughtException", (e) => console.error("[tijori-mcp]", e));
process.on("unhandledRejection", (e) => console.error("[tijori-mcp]", e));
console.error("[tijori-mcp] ready.", session.status());
serve(session);
