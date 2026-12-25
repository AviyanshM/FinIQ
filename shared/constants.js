export const ASSET_TYPES = {
  STOCK: 'Stocks',
  CRYPTO: 'Crypto',
  ETF: 'ETFs',
  MUTUAL_FUND: 'Mutual funds',
};

export const EXPENSE_CATEGORIES = {
  HOUSING: 'Housing',
  FOOD: 'Food',
  TRANSPORT: 'Transport',
  UTILITIES: 'Utilities',
  SHOPPING: 'Shopping',
  ENTERTAINMENT: 'Entertainment',
  HEALTHCARE: 'Healthcare',
  EDUCATION: 'Education',
  OTHER: 'Other',
};

export const GOAL_CATEGORIES = {
  EMERGENCY_FUND: 'Emergency fund',
  RETIREMENT: 'Retirement',
  HOUSE: 'Home',
  CAR: 'Car',
  VACATION: 'Travel',
  EDUCATION: 'Education',
  OTHER: 'Something else',
};

/**
 * Amounts are stored in INR. Other currencies are a display and entry
 * convenience using fixed, indicative rates (INR per 1 unit).
 */
export const CURRENCIES = {
  INR: { label: 'Indian rupee', perUnit: 1, locale: 'en-IN' },
  USD: { label: 'US dollar', perUnit: 85, locale: 'en-US' },
  EUR: { label: 'Euro', perUnit: 92, locale: 'de-DE' },
  GBP: { label: 'British pound', perUnit: 108, locale: 'en-GB' },
  SGD: { label: 'Singapore dollar', perUnit: 63, locale: 'en-SG' },
};

export const ACCOUNT_KINDS = {
  BANK: { label: 'Bank account', liquid: true },
  CASH: { label: 'Cash in hand', liquid: true },
  DEPOSIT: { label: 'Fixed deposit or PPF', liquid: true },
  PROPERTY: { label: 'Property' },
  OTHER_ASSET: { label: 'Something else you own' },
  CREDIT_CARD: { label: 'Credit card', debt: true },
  LOAN: { label: 'Loan', debt: true },
};

export const RECURRING_KINDS = { EXPENSE: 'Expense', INCOME: 'Income', INVEST: 'Monthly investment (SIP)' };
