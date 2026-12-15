import { Friend, HisabData } from '../types';
import {
  computeAccountBalances,
  daysBetween,
  formatTaka,
  getAccountLabel,
  getTodayISO,
} from './bengali';
import {
  getCreditKind,
  getCreditRemaining,
  isCreditRecord,
  roundMoney,
} from './creditRecords';

interface CapLocalNotificationsPlugin {
  checkPermissions?: () => Promise<{ display: string }>;
  requestPermissions?: () => Promise<{ display: string }>;
  schedule?: (opts: { notifications: unknown[] }) => Promise<void>;
  cancel?: (opts: { notifications: { id: number }[] }) => Promise<void>;
  getPending?: () => Promise<{ notifications: { id: number }[] }>;
}

function getCapacitorLocalNotifications(): CapLocalNotificationsPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: { LocalNotifications?: CapLocalNotificationsPlugin };
    };
  }).Capacitor;
  if (cap?.isNativePlatform?.() && cap.Plugins?.LocalNotifications) {
    return cap.Plugins.LocalNotifications;
  }
  return null;
}

export function isNativeCapacitor(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export async function requestNotificationPermission(): Promise<boolean> {
  const capPlugin = getCapacitorLocalNotifications();
  if (capPlugin?.requestPermissions) {
    try {
      const check = await capPlugin.checkPermissions?.();
      if (check?.display === 'granted') return true;
      const res = await capPlugin.requestPermissions();
      return res.display === 'granted';
    } catch {
      return false;
    }
  }
  if (typeof Notification !== 'undefined') {
    if (Notification.permission === 'granted') return true;
    if (Notification.permission !== 'denied') {
      try {
        const perm = await Notification.requestPermission();
        return perm === 'granted';
      } catch {
        return false;
      }
    }
  }
  return false;
}

async function sendLocalNotification(
  id: number,
  title: string,
  body: string,
  scheduleAt?: Date,
  repeatsEvery?: 'day'
): Promise<void> {
  const capPlugin = getCapacitorLocalNotifications();
  if (capPlugin?.schedule) {
    try {
      const check = await capPlugin.checkPermissions?.();
      if (check && check.display !== 'granted') return;
      const notification: Record<string, unknown> = {
        id,
        title,
        body,
      };
      if (scheduleAt) {
        notification.schedule = repeatsEvery
          ? {
              on: {
                hour: scheduleAt.getHours(),
                minute: scheduleAt.getMinutes(),
              },
              repeats: true,
              allowWhileIdle: true,
            }
          : { at: scheduleAt, allowWhileIdle: true };
      } else {
        notification.schedule = { at: new Date(Date.now() + 800) };
      }
      await capPlugin.schedule({ notifications: [notification] });
      return;
    } catch {
      // fall through gracefully
    }
  }

  // Browser fallback (only for immediate / due-now notifications when permission granted)
  if (!scheduleAt && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: '/pwa-192x192.png' });
    } catch {
      // ignore in restricted WebViews
    }
  }
}

export async function sendTestNotification(lang: 'bn' | 'en'): Promise<boolean> {
  const granted = await requestNotificationPermission();
  const title = lang === 'en' ? 'Amar Hisab Reminder' : 'আমার হিসাব রিমাইন্ডার';
  const body =
    lang === 'en'
      ? 'Did you log today’s expenses?'
      : 'আজকের খরচ লিখেছেন?';
  if (granted) {
    await sendLocalNotification(9001, title, body);
  }
  return granted;
}

const NOTIF_SENT_STORAGE = 'hisab_notified_flags_v1';

function getSentFlags(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(NOTIF_SENT_STORAGE) || '{}') || {};
  } catch {
    return {};
  }
}

function markSentFlag(key: string): void {
  try {
    const flags = getSentFlags();
    flags[key] = true;
    // keep recent 80 keys
    const keys = Object.keys(flags);
    if (keys.length > 80) {
      for (const k of keys.slice(0, keys.length - 80)) {
        delete flags[k];
      }
    }
    localStorage.setItem(NOTIF_SENT_STORAGE, JSON.stringify(flags));
  } catch {
    // ignore
  }
}

/**
 * Syncs native Capacitor scheduled notifications and fires deduplicated daily due/low-balance checks.
 */
export async function syncAppNotifications(data: HisabData): Promise<void> {
  const reminders = data.settings.reminders;
  if (!reminders) return;

  const lang = data.settings.language;
  const isEn = lang === 'en';
  const today = getTodayISO();
  const flags = getSentFlags();

  const capPlugin = getCapacitorLocalNotifications();
  if (capPlugin?.getPending && capPlugin?.cancel) {
    try {
      const pending = await capPlugin.getPending();
      if (pending.notifications.length > 0) {
        await capPlugin.cancel({ notifications: pending.notifications });
      }
    } catch {
      // ignore
    }
  }

  // 1. Daily expense reminder ("আজকের খরচ লিখেছেন?")
  if (reminders.dailyEnabled) {
    const [hhStr, mmStr] = (reminders.dailyTime || '21:00').split(':');
    const hh = Number(hhStr) || 21;
    const mm = Number(mmStr) || 0;
    const target = new Date();
    target.setHours(hh, mm, 0, 0);
    if (capPlugin) {
      await sendLocalNotification(
        1001,
        isEn ? 'Amar Hisab Daily Check' : 'আমার হিসাব দৈনিক রিমাইন্ডার',
        isEn ? 'Did you log today’s expenses?' : 'আজকের খরচ লিখেছেন?',
        target,
        'day'
      );
    }
  }

  // 2. Upcoming expenses due today or tomorrow
  if (reminders.upcomingEnabled) {
    const tomorrowDt = new Date();
    tomorrowDt.setDate(tomorrowDt.getDate() + 1);
    const tomorrowIso = `${tomorrowDt.getFullYear()}-${String(tomorrowDt.getMonth() + 1).padStart(2, '0')}-${String(tomorrowDt.getDate()).padStart(2, '0')}`;

    const dueUpcoming = data.upcoming.filter(
      (u) => !u.completed && (u.expectedDate === today || u.expectedDate === tomorrowIso)
    );
    if (dueUpcoming.length > 0) {
      const flagKey = `upcoming_${today}_${dueUpcoming.length}`;
      if (!flags[flagKey]) {
        const first = dueUpcoming[0];
        const title = isEn ? 'Upcoming Expense Due' : 'আপকামিং খরচের তারিখ';
        const body = isEn
          ? `${first.name} (${formatTaka(first.amount, { lang })}) is due ${first.expectedDate === today ? 'today' : 'tomorrow'}.`
          : `${first.name} (${formatTaka(first.amount, { lang })}) ${first.expectedDate === today ? 'আজ' : 'আগামীকাল'} পরিশোধের কথা।`;
        await sendLocalNotification(2001, title, body);
        markSentFlag(flagKey);
      }
    }
  }

  // 3. Loan & Credit due dates
  const friendMap = new Map<string, Friend>();
  for (const f of data.friends || []) friendMap.set(f.id, f);

  if (reminders.debtDueEnabled) {
    const dueLoans = (data.loans || []).filter(
      (l) => Boolean(l.dueDate) && l.dueDate! <= today
    );
    if (dueLoans.length > 0) {
      const first = dueLoans[0];
      const flagKey = `loan_due_${today}_${first.id}`;
      if (!flags[flagKey]) {
        await sendLocalNotification(
          3001,
          isEn ? 'Loan Repayment Due' : 'ঋণ পরিশোধের তারিখ',
          isEn
            ? `Reminder: repayment to ${first.lenderName} (${formatTaka(first.amount, { lang })}) is due.`
            : `${first.lenderName}-কে ঋণ পরিশোধের তারিখ হয়েছে (${formatTaka(first.amount, { lang })})।`
        );
        markSentFlag(flagKey);
      }
    }

    const dueCredits = (data.debtTransactions || []).filter(
      (tx) => isCreditRecord(tx) && Boolean(tx.dueDate) && tx.dueDate! <= today && getCreditRemaining(tx) > 0
    );
    if (dueCredits.length > 0) {
      const first = dueCredits[0];
      const partyName = friendMap.get(first.friendId)?.name || (isEn ? 'Store' : 'দোকান');
      const rem = getCreditRemaining(first);
      const isStore = getCreditKind(first, friendMap) === 'store_credit';
      const flagKey = `credit_due_${today}_${first.id}`;
      if (!flags[flagKey]) {
        await sendLocalNotification(
          3002,
          isStore
            ? isEn
              ? 'Store Credit Payment Due'
              : 'বাকিতে ক্রয় পরিশোধের তারিখ'
            : isEn
              ? 'Loan Expense Payment Due'
              : 'ঋণের খরচ পরিশোধের তারিখ',
          isEn
            ? `Payment due for ${partyName}: ${formatTaka(rem, { lang })}`
            : `${partyName}-কে পরিশোধের তারিখ হয়েছে: ${formatTaka(rem, { lang })}`
        );
        markSentFlag(flagKey);
      }
    }
  }

  // 3b. Weekly store credit reminder ("আপনার ৳... বাকি আছে, দোকান: ...")
  if (reminders.storeCreditWeeklyEnabled !== false) {
    const openStores = new Map<string, { name: string; total: number }>();
    let totalStoreRemaining = 0;
    for (const tx of data.debtTransactions || []) {
      if (!isCreditRecord(tx)) continue;
      if (getCreditKind(tx, friendMap) !== 'store_credit') continue;
      const rem = getCreditRemaining(tx);
      if (rem <= 0) continue;
      totalStoreRemaining = roundMoney(totalStoreRemaining + rem);
      const storeName = friendMap.get(tx.friendId)?.name || (isEn ? 'Store' : 'দোকান');
      const prev = openStores.get(tx.friendId);
      openStores.set(tx.friendId, {
        name: storeName,
        total: roundMoney((prev?.total || 0) + rem),
      });
    }

    if (totalStoreRemaining > 0 && openStores.size > 0) {
      const weeklyStorageKey = 'hisab_store_credit_weekly_last_v1';
      let lastSentDate = '';
      try {
        lastSentDate = localStorage.getItem(weeklyStorageKey) || '';
      } catch {
        lastSentDate = '';
      }
      const shouldSend =
        !lastSentDate || (lastSentDate <= today && daysBetween(lastSentDate, today) >= 7);
      if (shouldSend) {
        const storeNames = Array.from(openStores.values())
          .sort((a, b) => b.total - a.total)
          .slice(0, 3)
          .map((s) => s.name)
          .join(', ');
        await sendLocalNotification(
          3501,
          isEn ? 'Open Store Credit Reminder' : 'দোকানের বাকি রিমাইন্ডার',
          isEn
            ? `You have ${formatTaka(totalStoreRemaining, { lang })} due, stores: ${storeNames}`
            : `আপনার ${formatTaka(totalStoreRemaining, { lang })} বাকি আছে, দোকান: ${storeNames}`
        );
        try {
          localStorage.setItem(weeklyStorageKey, today);
        } catch {
          // ignore
        }
      }
    }
  }

  // 4. Low balance alert
  if (reminders.lowBalanceEnabled) {
    const balances = computeAccountBalances(data);
    const totalAvail = balances.bkash + balances.bank + balances.cash;
    const minTotal = data.settings.lowBalanceTotal || 0;
    const warnings: string[] = [];

    if (minTotal > 0 && totalAvail < minTotal) {
      warnings.push(
        isEn
          ? `Total balance ${formatTaka(totalAvail, { lang })} is below ${formatTaka(minTotal, { lang })}`
          : `মোট ব্যালেন্স ${formatTaka(totalAvail, { lang })} নির্ধারিত সীমা ${formatTaka(minTotal, { lang })}-এর নিচে`
      );
    }

    for (const acc of ['bkash', 'bank', 'cash'] as const) {
      const minAcc = data.settings.lowBalanceByAccount?.[acc] || 0;
      if (minAcc > 0 && balances[acc] < minAcc) {
        warnings.push(
          isEn
            ? `${getAccountLabel(acc, lang)}: ${formatTaka(balances[acc], { lang })} (< ${formatTaka(minAcc, { lang })})`
            : `${getAccountLabel(acc, lang)}: ${formatTaka(balances[acc], { lang })} (সীমা ${formatTaka(minAcc, { lang })})`
        );
      }
    }

    if (warnings.length > 0) {
      const flagKey = `lowbal_${today}_${warnings.join('|')}`;
      if (!flags[flagKey]) {
        await sendLocalNotification(
          4001,
          isEn ? 'Low Balance Alert' : 'ব্যালেন্স কম সতর্কতা',
          warnings[0]
        );
        markSentFlag(flagKey);
      }
    }
  }

  // 5. Active Family Errands open >= 3 days
  if (reminders.errandStaleEnabled !== false) {
    const staleErrands = (data.errands || []).filter(
      (e) => e.status === 'active' && e.date <= today && daysBetween(e.date, today) >= 3
    );
    if (staleErrands.length > 0) {
      const first = staleErrands[0];
      const age = daysBetween(first.date, today);
      const flagKey = `errand_stale_${today}_${staleErrands.length}`;
      if (!flags[flagKey]) {
        await sendLocalNotification(
          3601,
          isEn ? 'Pending Family Errand' : 'চলমান ফ্যামিলি কাজ',
          isEn
            ? `"${first.title}" has been open for ${age} days. Finish and settle when done.`
            : `"${first.title}" কাজটি ${age} দিন ধরে চলমান। শেষ হলে হিসাব ক্লোজ করুন।`
        );
        markSentFlag(flagKey);
      }
    }
  }
}
