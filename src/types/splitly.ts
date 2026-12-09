export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED';
export type LocaleCode = 'en' | 'hi';
export type ThemeMode = 'light' | 'dark';

export type ExpenseCategory =
  | 'Food & Dining'
  | 'Travel'
  | 'Stay & Rent'
  | 'Shopping'
  | 'Entertainment'
  | 'Utilities'
  | 'Other';

export type SplitMode = 'equal' | 'percentage' | 'exact' | 'shares' | 'items';
export type RecurrenceInterval = 'none' | 'weekly' | 'monthly' | 'yearly';

export interface Member {
  id: string;
  name: string;
  email: string;
  upiId: string;
  avatarBg: string;
  initials: string;
  isCurrentUser?: boolean;
  createdAt?: string;
}

export interface PayerShare {
  memberId: string;
  amount: number; // INR rupees (derived from paise)
  amountPaise?: number;
}

export interface SplitAllocation {
  memberId: string;
  amount: number; // INR rupees
  amountPaise?: number;
  percentage?: number;
  shares?: number;
}

export interface ReceiptItem {
  id: string;
  name: string;
  quantity: number;
  price: number; // unit price in expense currency
  assignedTo: string[];
}

export interface ExpenseComment {
  id: string;
  memberId: string;
  text: string;
  createdAt: string;
}

export interface ChatReaction {
  emoji: string;
  memberIds: string[];
}

export interface Expense {
  id: string;
  groupId: string;
  title: string;
  category: ExpenseCategory;
  originalAmount: number;
  currency: CurrencyCode;
  exchangeRateUsed: number; // immutable historical INR rate stored at creation
  rateSource: 'ecb-live' | 'cached' | 'manual' | 'base';
  amountInr: number;
  amountPaise: number;
  date: string;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
  payers: PayerShare[];
  splitMode: SplitMode;
  splits: SplitAllocation[];
  items?: ReceiptItem[];
  taxPercent?: number;
  discountAmount?: number;
  serviceChargePercent?: number;
  tipAmount?: number;
  receiptDataUrl?: string;
  notes?: string;
  recurrence: RecurrenceInterval;
  locked?: boolean;
  deleted?: boolean;
  comments: ExpenseComment[];
  reactions?: ChatReaction[];
}

export interface Settlement {
  id: string;
  idempotencyKey: string;
  groupId: string;
  fromMemberId: string;
  toMemberId: string;
  amountInr: number;
  amountPaise: number;
  method: 'UPI' | 'Cash' | 'Bank Transfer' | 'Card';
  confirmedByReceiver?: boolean;
  note?: string;
  date: string;
  createdBy: string;
  createdAt: string;
}

export interface PollOption {
  id: string;
  label: string;
  voterIds: string[];
}

export interface GroupPoll {
  question: string;
  endsInLabel: string;
  options: PollOption[];
}

export interface ChatMessage {
  id: string;
  groupId: string;
  senderId: string;
  text?: string;
  expenseId?: string;
  poll?: GroupPoll;
  reactions: ChatReaction[];
  createdAt: string;
}

export interface Group {
  id: string;
  name: string;
  type: 'Trip Group' | 'Home & Flat' | 'Friends' | 'Couple' | 'Event';
  emoji: string;
  coverPreset: 'goa-beach' | 'city-flat' | 'mountain-trip' | 'turf-night';
  customCoverUrl?: string;
  ownerId: string;
  inviteCode?: string;
  memberIds: string[];
  members?: Member[];
  budget: number;
  pinned?: boolean;
  archived?: boolean;
  simplifyDebts: boolean;
  defaultSplitMode: SplitMode;
  defaultCurrency?: CurrencyCode;
  defaultCategory?: ExpenseCategory;
  defaultPercentages?: Record<string, number>;
  createdAt: string;
}

export interface ActivityEntry {
  id: string;
  type:
    | 'expense_added'
    | 'expense_edited'
    | 'expense_deleted'
    | 'expense_restored'
    | 'settlement'
    | 'group_created';
  groupId?: string;
  expenseId?: string;
  title: string;
  subtitle: string;
  amountDelta?: number;
  createdBy: string;
  createdAt: string;
}

export interface DebtEdge {
  from: string;
  to: string;
  amount: number;
  amountPaise?: number;
}
