import {
  Building2,
  Gamepad2,
  Plane,
  Receipt,
  ShoppingBag,
  Utensils,
  Zap,
} from 'lucide-react';
import type { ExpenseCategory, Member } from '../types/splitly';

const CATEGORY_STYLE: Record<
  ExpenseCategory,
  { bg: string; fg: string; Icon: typeof Utensils }
> = {
  'Food & Dining': { bg: '#FFF4E5', fg: '#D97706', Icon: Utensils },
  Travel: { bg: '#E8F3FF', fg: '#2563EB', Icon: Plane },
  'Stay & Rent': { bg: '#EEF2FF', fg: '#4F46E5', Icon: Building2 },
  Shopping: { bg: '#FDF2F8', fg: '#DB2777', Icon: ShoppingBag },
  Entertainment: { bg: '#F3E8FF', fg: '#7C3AED', Icon: Gamepad2 },
  Utilities: { bg: '#E0F7FA', fg: '#0891B2', Icon: Zap },
  Other: { bg: '#F1F5F9', fg: '#475569', Icon: Receipt },
};

export function CategoryIcon({
  category,
  size = 'md',
}: {
  category: ExpenseCategory;
  size?: 'sm' | 'md';
}) {
  const cfg = CATEGORY_STYLE[category] ?? CATEGORY_STYLE.Other;
  const Icon = cfg.Icon;
  const box = size === 'sm' ? 'w-9 h-9 rounded-lg' : 'w-11 h-11 rounded-xl';
  const iconDim = size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  return (
    <div
      className={`${box} flex items-center justify-center shrink-0`}
      style={{ backgroundColor: cfg.bg, color: cfg.fg }}
    >
      <Icon className={iconDim} strokeWidth={2} />
    </div>
  );
}

export function MemberAvatar({
  member,
  size = 'md',
}: {
  member?: Member;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const dims =
    size === 'xs'
      ? 'w-6 h-6 text-[10px]'
      : size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
      ? 'w-11 h-11 text-base'
      : 'w-9 h-9 text-xs';
  return (
    <div
      className={`${dims} rounded-full font-bold text-white flex items-center justify-center shrink-0 select-none shadow-xs`}
      style={{ backgroundColor: member?.avatarBg ?? '#0F9D58' }}
      title={member?.name}
    >
      {member?.initials ?? '?'}
    </div>
  );
}
