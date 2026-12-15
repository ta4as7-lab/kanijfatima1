import React, { useState } from 'react';
import { Delete, Lock } from 'lucide-react';
import { Language } from '../types';
import { formatDigits, hashPin } from '../utils/bengali';

interface PinLockScreenProps {
  expectedHash: string;
  lang: Language;
  onUnlock: () => void;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  expectedHash,
  lang,
  onUnlock,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const isEn = lang === 'en';

  const handleDigit = (digit: string) => {
    if (pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    setError('');
    if (next.length === 4) {
      if (hashPin(next) === expectedHash) {
        onUnlock();
      } else {
        setTimeout(() => {
          setPin('');
          setError(isEn ? 'Incorrect PIN, please try again' : 'পিন সঠিক নয়, আবার চেষ্টা করুন');
        }, 180);
      }
    }
  };

  const handleBackspace = () => {
    setPin((prev) => prev.slice(0, -1));
    setError('');
  };

  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

  return (
    <div className="app-shell pt-safe pb-safe overflow-y-auto overflow-x-hidden flex flex-col items-center justify-center bg-[#F6F6F8] dark:bg-[#121018] px-4 py-6">
      <div className="w-full max-w-xs flex flex-col items-center">
        <div className="relative w-16 h-16 rounded-2xl bg-[#FFF8EB] dark:bg-[#2A2018] border border-[#F59E0B]/35 flex items-center justify-center mb-4 shadow-sm">
          <img src="./pwa-192x192.png" alt="" className="w-11 h-11 object-contain" />
          <span className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full bg-[#E2136E] dark:bg-[#FF4D94] text-white flex items-center justify-center shadow-xs">
            <Lock className="w-3 h-3" />
          </span>
        </div>
        <h1 className="text-2xl font-bold text-[#1F2430] dark:text-[#F1EEF5]">
          {isEn ? 'Amar Hisab' : 'আমার হিসাব'}
        </h1>
        <p className="mt-1 text-sm text-[#7A8190] dark:text-slate-400">
          {isEn ? 'Enter your 4-digit PIN to unlock' : 'প্রবেশ করতে ৪ সংখ্যার পিন দিন'}
        </p>

        <div className="mt-6 flex items-center gap-4" aria-label={isEn ? 'PIN input' : 'পিন ইনপুট'}>
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`w-4 h-4 rounded-full border-2 transition-colors ${
                idx < pin.length
                  ? 'bg-[#E2136E] border-[#E2136E] dark:bg-[#FF4D94] dark:border-[#FF4D94]'
                  : 'border-[#D5D5DF] dark:border-[#2A2536]'
              }`}
            />
          ))}
        </div>

        <div className="h-6 mt-3 flex items-center justify-center">
          {error && <p className="text-xs font-medium text-[#E8590C] dark:text-[#FB923C]">{error}</p>}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3 w-full">
          {digits.map((item, idx) => {
            if (item === '') {
              return <div key={idx} />;
            }
            if (item === 'del') {
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={handleBackspace}
                  aria-label={isEn ? 'Backspace' : 'মুছুন'}
                  className="h-14 rounded-[16px] flex items-center justify-center text-[#1F2430] dark:text-[#F1EEF5] hover:bg-[#FDE7F1]/60 dark:hover:bg-[#FF4D94]/15 active:scale-95 transition-transform"
                >
                  <Delete className="w-6 h-6" />
                </button>
              );
            }
            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleDigit(item)}
                className="h-14 rounded-[16px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xl font-bold text-[#1F2430] dark:text-[#F1EEF5] hover:bg-[#FDE7F1]/50 dark:hover:bg-[#FF4D94]/10 active:scale-95 transition-transform tabular-nums shadow-xs"
              >
                {formatDigits(item, lang)}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
