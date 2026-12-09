export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED';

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
  amount: number;
}

export interface SplitAllocation {
  memberId: string;
  amount: number;
  percentage?: number;
  shares?: number;
}

export interface ReceiptItem {
  id: string;
  name: string;
  price: number;
  assignedTo: string[];
}

export interface ExpenseComment {
  id: string;
  memberId: string;
  text: string;
  createdAt: string;
}

export interface Expense {
  id: string;
  groupId: string;
  title: string;
  category: ExpenseCategory;
  originalAmount: number;
  currency: CurrencyCode;
  amountInr: number;
  date: string;
  createdBy: string;
  createdAt: string;
  payers: PayerShare[];
  splitMode: SplitMode;
  splits: SplitAllocation[];
  items?: ReceiptItem[];
  taxPercent?: number;
  tipAmount?: number;
  receiptDataUrl?: string;
  notes?: string;
  recurrence: RecurrenceInterval;
  locked?: boolean;
  deleted?: boolean;
  comments: ExpenseComment[];
}

export interface Settlement {
  id: string;
  groupId: string;
  fromMemberId: string;
  toMemberId: string;
  amountInr: number;
  method: 'UPI' | 'Cash' | 'Bank Transfer' | 'Card';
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

export interface ChatReaction {
  emoji: string;
  memberIds: string[];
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
  memberUids: string[];
  memberIds: string[];
  members?: Member[];
  budget: number;
  simplifyDebts: boolean;
  defaultSplitMode: SplitMode;
  defaultPercentages?: Record<string, number>;
  createdAt: string;
}

export interface ActivityEntry {
  id: string;
  type: 'expense_added' | 'expense_deleted' | 'expense_restored' | 'settlement' | 'group_created';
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
}
