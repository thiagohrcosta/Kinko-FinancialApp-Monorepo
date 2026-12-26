import type { Transaction } from '@/services/get-transactions';

const iconMap: { [key: string]: string } = {
  // Transfer and payment related
  'transferred to': 'send',
  'sent to': 'send',
  'transfer to': 'send',
  'received from': 'call-received',
  'received': 'call-received',
  'deposit from': 'account-balance-wallet',
  'card payment': 'credit-card',
  'transfer': 'swap-horiz',
  'sent': 'send',
  'payment': 'credit-card',
  'withdrawal': 'money-off',

  // Entertainment
  netflix: 'play-circle',
  spotify: 'music-note',
  hulu: 'play-circle',
  disney: 'play-circle',

  // Food & Dining
  coffee: 'local-cafe',
  cafe: 'local-cafe',
  bartender: 'local-cafe',
  restaurant: 'restaurant',
  food: 'fastfood',
  pizza: 'fastfood',
  burger: 'fastfood',
  sushi: 'restaurant',

  // Transportation
  uber: 'directions-car',
  lyft: 'directions-car',
  taxi: 'directions-car',
  gas: 'local-gas-station',
  parking: 'local-parking',
  bus: 'directions-bus',

  // Shopping
  amazon: 'shopping-bag',
  apple: 'shopping-bag',
  target: 'shopping-bag',
  grocery: 'shopping-cart',
  supermarket: 'shopping-cart',
  walmart: 'shopping-cart',
  costco: 'shopping-cart',

  // Utilities
  salary: 'attach-money',
  income: 'attach-money',
  deposit: 'account-balance-wallet',
  bill: 'receipt',
  rent: 'apartment',
  phone: 'phone',
  internet: 'router',
  electricity: 'flash-on',
  water: 'opacity',

  // Health & Fitness
  gym: 'fitness-center',
  peloton: 'fitness-center',
  hospital: 'local-hospital',
  pharmacy: 'local-pharmacy',
  doctor: 'local-hospital',

  // Education
  education: 'school',
  tuition: 'school',
  course: 'school',
};

const sectorIconMap: { [key: string]: string } = {
  'food & beverage': 'restaurant',
  retail: 'storefront',
  automotive: 'directions-car',
  logistics: 'local-shipping',
  technology: 'memory',
  healthcare: 'local-hospital',
  'professional services': 'business-center',
  hospitality: 'hotel',
  education: 'school',
  construction: 'construction',
};

function getIconForDescription(description: string): string {
  const lowercase = description.toLowerCase();

  // The most specific keywords first ("deposit from" before "deposit")
  const multiWordKeys = Object.keys(iconMap).filter(k => k.includes(' '));
  for (const keyword of multiWordKeys.sort((a, b) => b.length - a.length)) {
    if (lowercase.includes(keyword)) {
      return iconMap[keyword];
    }
  }

  for (const [keyword, icon] of Object.entries(iconMap)) {
    if (!keyword.includes(' ') && lowercase.includes(keyword)) {
      return icon;
    }
  }

  return 'receipt-long';
}

export function getIconForTransaction(txn: Transaction): string {
  if (txn.counterparty_type === 'individual') {
    return 'person';
  }

  if (txn.counterparty_type === 'business') {
    const sector = txn.counterparty_sector?.toLowerCase() || '';
    if (sectorIconMap[sector]) {
      return sectorIconMap[sector];
    }
  }

  return getIconForDescription(txn.description);
}

// The backend writes the full description ("Transfer to Ana", "Payment to Acme
// Store: Order #1001", "Refund from Acme Store: …"), the same text the web app
// shows, so both apps read the same. The counterparty label is only a fallback.
export function getTransactionTitle(txn: Transaction): string {
  if (txn.description?.trim()) {
    return txn.description;
  }

  if (txn.counterparty_name) {
    if (txn.entry_type === 'credit') {
      return `Received from ${txn.counterparty_name}`;
    }
    return `Transfer to ${txn.counterparty_name}`;
  }

  return 'Transaction';
}
