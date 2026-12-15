import React from 'react';
import {
  Banknote,
  BookOpen,
  Bus,
  Coffee,
  Cpu,
  Flame,
  Gift,
  GraduationCap,
  HeartHandshake,
  Home,
  Laptop,
  PiggyBank,
  Pill,
  Receipt,
  Scissors,
  Shirt,
  ShoppingBag,
  Sparkles,
  Stethoscope,
  Tag,
  Train,
  Utensils,
  Wifi,
  Wrench,
} from 'lucide-react';
import {
  CategoryOverride,
  CustomCategory,
  CustomParentCategory,
  ErrandCategory,
} from '../types';
import { getCategoryDef, resolveTwoLevelCategory } from '../utils/categories';
import {
  getCategoryEmoji,
  getTwoLevelCategoryEmoji,
  isEmojiSupported,
} from '../utils/emoji';

interface CategoryIconProps {
  categoryId: string;
  subCategoryId?: string;
  customCategories?: CustomCategory[];
  customParentCategories?: CustomParentCategory[];
  categoryOverrides?: Record<string, CategoryOverride>;
  errandCategories?: ErrandCategory[];
  className?: string;
  tile?: boolean;
  tileSize?: 'sm' | 'md' | 'lg';
  useSvgOnly?: boolean;
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({
  categoryId,
  subCategoryId,
  customCategories = [],
  customParentCategories = [],
  categoryOverrides = {},
  errandCategories = [],
  className = 'w-4 h-4',
  tile = false,
  tileSize = 'md',
  useSvgOnly = false,
}) => {
  const errDef = errandCategories.find((c) => c.id === categoryId);
  const resolved = resolveTwoLevelCategory(
    errDef?.sourceCategoryId || categoryId,
    subCategoryId || errDef?.sourceSubCategoryId,
    customCategories,
    customParentCategories
  );
  const def = getCategoryDef(
    resolved.subCategory === 'general' ? resolved.category : resolved.subCategory,
    customCategories,
    customParentCategories,
    categoryOverrides
  );
  const color = errDef?.color || def.color;
  const emoji =
    subCategoryId || errDef?.sourceSubCategoryId
      ? getTwoLevelCategoryEmoji(
          resolved.category,
          resolved.subCategory,
          customCategories,
          customParentCategories,
          categoryOverrides,
          errandCategories
        )
      : getCategoryEmoji(
          categoryId,
          customCategories,
          errandCategories,
          subCategoryId,
          customParentCategories,
          categoryOverrides
        );
  const emojiReady = !useSvgOnly && isEmojiSupported(emoji);

  const renderFallbackIcon = () => {
    const id = errDef?.id || (resolved.subCategory !== 'general' ? resolved.subCategory : resolved.category);
    switch (id) {
      case 'tea_coffee':
        return <Coffee className={className} />;
      case 'gas_cylinder':
      case 'err_gas_cylinder':
        return <Flame className={className} />;
      case 'bus':
      case 'bus_fare':
      case 'auto':
      case 'auto_fare':
      case 'cng':
      case 'cng_fare':
      case 'rickshaw':
      case 'rickshaw_fare':
      case 'ride_share':
      case 'fuel':
      case 'transport':
        return <Bus className={className} />;
      case 'train':
      case 'train_fare':
      case 'launch':
      case 'launch_fare':
      case 'trip_home':
        return <Train className={className} />;
      case 'internet_talktime':
      case 'err_mobile_recharge':
        return <Wifi className={className} />;
      case 'medicine':
      case 'err_medicine':
        return <Pill className={className} />;
      case 'treatment':
      case 'doctor_fee':
      case 'medical_tests':
        return <Stethoscope className={className} />;
      case 'err_bill_payment':
      case 'bills':
      case 'electricity':
      case 'water_gas':
        return <Receipt className={className} />;
      case 'err_fee_payment':
      case 'tuition_fee':
        return <GraduationCap className={className} />;
      case 'err_repair':
      case 'repair':
      case 'home_repair':
      case 'building_materials':
      case 'hardware':
      case 'furniture_tools':
        return <Wrench className={className} />;
      case 'clothes':
      case 'laundry':
        return <Shirt className={className} />;
      case 'salon':
        return <Scissors className={className} />;
      case 'gifts':
        return <Gift className={className} />;
      case 'charity':
      case 'treating_friends':
      case 'hangouts':
      case 'movies':
        return <HeartHandshake className={className} />;
      case 'gadgets':
        return <Cpu className={className} />;
      case 'software':
        return <Laptop className={className} />;
      case 'savings':
        return <PiggyBank className={className} />;
      case 'debt_repayment':
      case 'loan_repayment':
        return <Banknote className={className} />;
      default:
        break;
    }

    switch (resolved.category) {
      case 'food':
        return <Utensils className={className} />;
      case 'stay':
        return <Home className={className} />;
      case 'transport':
        return <Bus className={className} />;
      case 'education':
        return <BookOpen className={className} />;
      case 'health':
        return <Stethoscope className={className} />;
      case 'bills':
        return <Receipt className={className} />;
      case 'personal':
        return <ShoppingBag className={className} />;
      case 'home_repair':
        return <Wrench className={className} />;
      case 'social':
        return <Sparkles className={className} />;
      case 'tech':
        return <Cpu className={className} />;
      case 'savings':
        return <PiggyBank className={className} />;
      case 'system':
        return <Banknote className={className} />;
      default:
        return <Tag className={className} />;
    }
  };

  if (tile) {
    const dim =
      tileSize === 'sm'
        ? 'w-9 h-9 text-base rounded-xl'
        : tileSize === 'lg'
          ? 'w-12 h-12 text-xl rounded-2xl'
          : 'w-11 h-11 text-lg rounded-[14px]';
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 ${dim}`}
        style={{
          backgroundColor: `${color}16`,
          color,
        }}
        aria-hidden="true"
      >
        {emojiReady ? <span className="leading-none select-none">{emoji}</span> : renderFallbackIcon()}
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center justify-center rounded-lg shrink-0"
      style={{ color }}
      aria-hidden="true"
    >
      {emojiReady ? (
        <span className="text-[15px] leading-none select-none">{emoji}</span>
      ) : (
        renderFallbackIcon()
      )}
    </span>
  );
};
