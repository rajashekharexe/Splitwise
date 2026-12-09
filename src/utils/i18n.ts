import type { LocaleCode } from '../types/splitly';

const DICT = {
  en: {
    tagline: 'Split freely. Live freely.',
    home: 'Home',
    groups: 'Groups',
    activity: 'Activity',
    profile: 'Profile',
    hello: 'Hello',
    youOwe: 'You owe',
    youAreOwed: 'You are owed',
    netBalance: 'Net Balance',
    weeklySpending: 'Your Weekly Spending',
    topCategory: 'Top Category',
    recentActivity: 'Recent Activity',
    addExpense: 'Add Expense',
    settleUp: 'Settle Up',
    splitExpense: 'Split Expense',
    inCredit: "You're in credit!",
    oweOverall: 'You owe overall',
    allSettled: 'All settled up ✓',
    loadDemo: 'Load Demo Data',
    darkMode: 'Dark Mode',
    lightMode: 'Light Mode',
  },
  hi: {
    tagline: 'खर्च बाँटें आज़ादी से।',
    home: 'होम',
    groups: 'ग्रुप्स',
    activity: 'गतिविधि',
    profile: 'प्रोफ़ाइल',
    hello: 'नमस्ते',
    youOwe: 'आपको देना है',
    youAreOwed: 'आपको लेना है',
    netBalance: 'नेट बैलेंस',
    weeklySpending: 'साप्ताहिक खर्च',
    topCategory: 'प्रमुख श्रेणी',
    recentActivity: 'हाल की गतिविधि',
    addExpense: 'खर्च जोड़ें',
    settleUp: 'हिसाब चुकाएं',
    splitExpense: 'खर्च बाँटें',
    inCredit: 'आप क्रेडिट में हैं!',
    oweOverall: 'कुल देय राशि',
    allSettled: 'सब हिसाब साफ़ है ✓',
    loadDemo: 'डेमो डेटा लोड करें',
    darkMode: 'डार्क मोड',
    lightMode: 'लाइट मोड',
  },
} as const;

export function t(locale: LocaleCode, key: keyof (typeof DICT)['en']): string {
  return DICT[locale]?.[key] ?? DICT.en[key];
}
