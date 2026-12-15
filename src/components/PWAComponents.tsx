import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { Language } from '../types';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const PWAInstallButton: React.FC<{
  variant?: 'compact' | 'full';
  lang?: Language;
}> = ({ variant = 'full', lang = 'bn' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const isEn = lang === 'en';

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'compact'
            ? 'inline-flex items-center gap-1.5 rounded-[12px] wallet-btn-primary px-3 min-h-[40px] text-xs font-semibold whitespace-nowrap shrink-0'
            : 'w-full flex items-center justify-center gap-2 rounded-[14px] wallet-btn-primary px-4 min-h-[48px] text-sm font-bold'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{isEn ? 'Install App' : 'অ্যাপ ইনস্টল করুন'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'compact'
              ? 'inline-flex items-center gap-1.5 rounded-[12px] wallet-btn-secondary px-3 min-h-[40px] text-xs font-semibold whitespace-nowrap shrink-0'
              : 'w-full flex items-center justify-center gap-2 rounded-[14px] wallet-btn-secondary px-4 min-h-[48px] text-sm font-semibold'
          }
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>{isEn ? 'Add to Home Screen' : 'হোম স্ক্রিনে যোগ করুন'}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed modal-above-nav z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
            <div className="w-full max-w-sm rounded-[20px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Install on iPhone / iPad' : 'আইফোন / আইপ্যাডে ইনস্টল করুন'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]"
                  aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {isEn ? (
                <ol className="mt-3 space-y-2 text-sm text-[#7A8190] dark:text-slate-300 list-decimal list-inside">
                  <li>Tap the <strong>Share</strong> button in Safari toolbar.</li>
                  <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                  <li>Tap <strong>Add</strong> at the top right.</li>
                </ol>
              ) : (
                <ol className="mt-3 space-y-2 text-sm text-[#7A8190] dark:text-slate-300 list-decimal list-inside">
                  <li>সাফারি ব্রাউজারের নিচে <strong>শেয়ার (Share)</strong> বোতামে ট্যাপ করুন।</li>
                  <li>নিচে স্ক্রল করে <strong>Add to Home Screen</strong> নির্বাচন করুন।</li>
                  <li>উপরে <strong>Add</strong> বোতামে ট্যাপ করুন।</li>
                </ol>
              )}
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-[14px] wallet-btn-primary min-h-[46px] text-sm font-bold"
              >
                {isEn ? 'Got it' : 'বুঝেছি'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC<{ lang?: Language }> = ({ lang = 'bn' }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="mx-4 mt-2 flex items-center justify-center gap-2 rounded-[14px] bg-[#F5A524]/15 border border-[#F5A524]/30 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-300"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0 text-[#F5A524]" />
      <span>
        {lang === 'en'
          ? 'Offline mode — all your records are saved locally'
          : 'অফলাইন মোড — আপনার সব হিসাব ফোনে সংরক্ষিত আছে'}
      </span>
    </div>
  );
};
