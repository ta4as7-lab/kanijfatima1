import React, { useState } from 'react';
import { Check, HelpCircle, Info, Mail, MessageSquare, ShieldCheck, X } from 'lucide-react';
import { Language } from '../types';
import { isNativeBackHandlerActive, isNativePlatform } from '../utils/nativeApp';

interface SupportModalProps {
  isOpen: boolean;
  lang: Language;
  onClose: () => void;
}

export const SupportModal: React.FC<SupportModalProps> = ({ isOpen, lang, onClose }) => {
  const isEn = lang === 'en';
  const [copied, setCopied] = useState(false);
  const isNative = isNativePlatform();
  const isBackActive = isNativeBackHandlerActive();

  if (!isOpen) return null;

  const faqs = isEn
    ? [
        {
          q: 'How does automatic month carry-forward work?',
          a: 'Each month’s opening balance is automatically computed from the previous month’s closing balance. Back-dated edits recalculate later months instantly.',
        },
        {
          q: 'Do Family Expense (Bazar & Errands) affect my personal balance?',
          a: 'Spending from Home Budget stays completely separate from your personal bKash, Bank, and Hand Cash balances unless you pay with your own money or keep/return leftover cash.',
        },
        {
          q: 'How is my data stored?',
          a: 'All your financial records live locally on your device. You can create encrypted or JSON backups anytime from Settings.',
        },
      ]
    : [
        {
          q: 'মাসের শুরু ও শেষের ব্যালেন্স কীভাবে স্বয়ংক্রিয়ভাবে আসে?',
          a: 'প্রতিটি মাসের শুরুর ব্যালেন্স আগের মাসের শেষ ব্যালেন্স থেকে স্বয়ংক্রিয়ভাবে হিসাব হয়। আগের তারিখে কিছু বদলালে পরের সব মাস আপডেট হয়ে যায়।',
        },
        {
          q: 'ফ্যামিলি এক্সপেন্স (বাজার ও কাজ) কি ব্যক্তিগত ব্যালেন্স কমায়?',
          a: 'বাড়ির টাকায় করা বাজার বা কাজের খরচ আপনার বিকাশ, ব্যাংক বা হাতে নগদ থেকে কাটে না—শুধু নিজের টাকায় খরচ করলে বা বাড়তি/বাঁচা টাকা হিসাব করলে যুক্ত হয়।',
        },
        {
          q: 'আমার তথ্য কোথায় সংরক্ষিত থাকে?',
          a: 'সব হিসাব সম্পূর্ণ অফলাইনে আপনার ডিভাইসে থাকে। সেটিংস থেকে যেকোনো সময় ব্যাকআপ ফাইল নামিয়ে নিতে পারবেন।',
        },
      ];

  const handleCopyDiagnosticNote = async () => {
    const nativeInfo = isNative ? ` • BackHandler: ${isBackActive ? 'Active' : 'Not active'}` : '';
    const info = `Amar Hisab App (${isEn ? 'English' : 'বাংলা'})${nativeInfo} • ${new Date().toISOString().slice(0, 10)}`;
    try {
      await navigator.clipboard.writeText(info);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed modal-above-nav z-[90] flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Support & Feedback' : 'সাপোর্ট ও মতামত'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[28px] sm:rounded-[24px] bg-white dark:bg-[#211421] border-t sm:border border-[rgba(226,19,110,0.12)] p-4 sm:p-5 shadow-2xl animate-wallet-in space-y-4">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-full bg-[#E6F8FA] dark:bg-[#0891B2]/20 text-[#0891B2] flex items-center justify-center shrink-0">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#1F2430] dark:text-[#F5EFF4]">
                {isEn ? 'Support & Feedback' : 'সাপোর্ট ও মতামত'}
              </h2>
              <p className="text-xs text-[#7A8190] dark:text-[#A496A4]">
                {isEn ? 'Help center, FAQ & app tips' : 'সহায়তা কেন্দ্র ও সাধারণ প্রশ্নোত্তর'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[#7A8190] hover:bg-pink-50 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2.5">
          {faqs.map((item, idx) => (
            <div
              key={idx}
              className="rounded-2xl bg-[#FFF4F9]/60 dark:bg-[#150B14] border border-[rgba(226,19,110,0.10)] p-3.5 space-y-1"
            >
              <p className="text-xs font-bold text-[#1F2430] dark:text-[#F5EFF4] flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-[#E2136E] shrink-0 mt-0.5" />
                <span>{item.q}</span>
              </p>
              <p className="text-xs text-[#7A8190] dark:text-[#A496A4] leading-relaxed pl-5.5">
                {item.a}
              </p>
            </div>
          ))}
        </div>

        <div className="rounded-2xl bg-[#E8F7F0]/70 dark:bg-[#1FA971]/12 border border-[#1FA971]/25 p-3.5 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#1FA971] shrink-0 mt-0.5" />
          <div className="text-xs text-[#1F2430] dark:text-[#F5EFF4] leading-relaxed">
            {isEn
              ? 'Tip: Long-press any Quick Expense chip on Home to edit or remove it.'
              : 'টিপস: হোম স্ক্রিনের দ্রুত খরচ চিপ চেপে ধরলে সেটি এডিট বা ডিলিট করা যায়।'}
          </div>
        </div>

        {isNative && (
          <div className="rounded-2xl bg-slate-100/80 dark:bg-[#150B14] border border-[#ECECF1] dark:border-[#2A2536] p-3 flex items-center justify-between text-xs">
            <span className="text-[#7A8190] dark:text-[#A496A4] font-medium">
              {isEn ? 'Back button handler:' : 'ব্যাক বাটন হ্যান্ডলার:'}
            </span>
            <span
              className={`font-bold inline-flex items-center gap-1.5 ${
                isBackActive
                  ? 'text-[#1FA971] dark:text-[#34D399]'
                  : 'text-[#E8590C] dark:text-[#FB923C]'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isBackActive ? 'bg-[#1FA971]' : 'bg-[#E8590C]'
                }`}
              />
              {isBackActive
                ? isEn
                  ? 'Active'
                  : 'সক্রিয়'
                : isEn
                  ? 'Not active'
                  : 'সক্রিয় নয়'}
            </span>
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleCopyDiagnosticNote}
            className="flex-1 min-h-[46px] px-4 rounded-2xl border border-[rgba(226,19,110,0.22)] text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] flex items-center justify-center gap-1.5 hover:bg-pink-50/70 dark:hover:bg-white/5"
          >
            {copied ? <Check className="w-4 h-4" /> : <MessageSquare className="w-4 h-4" />}
            <span>
              {copied
                ? isEn
                  ? 'App Info Copied'
                  : 'তথ্য কপি হয়েছে'
                : isEn
                  ? 'Copy App Info'
                  : 'অ্যাপ তথ্য কপি করুন'}
            </span>
          </button>
          <a
            href="mailto:support@hisab.local?subject=Amar%20Hisab%20Feedback"
            className="flex-1 min-h-[46px] px-4 rounded-2xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white flex items-center justify-center gap-1.5 shadow-sm"
          >
            <Mail className="w-4 h-4" />
            <span>{isEn ? 'Send Feedback' : 'মতামত পাঠান'}</span>
          </a>
        </div>
      </div>
    </div>
  );
};
