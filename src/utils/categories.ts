import {
  CategoryDef,
  CategoryGroupId,
  CategoryOverride,
  CustomCategory,
  CustomParentCategory,
  ErrandCategory,
  Language,
  ParentCategoryDef,
  SubCategoryDef,
} from '../types';
import { isErrandCategoryLinkedToDaily } from './errandCategorySync';

export interface CategoryGroupMeta {
  id: CategoryGroupId;
  nameBn: string;
  nameEn: string;
  color: string;
  emoji: string;
}

// Parent Categories (Level 1)
export const PARENT_CATEGORIES: ParentCategoryDef[] = [
  { id: 'food', nameBn: 'খাবার', nameEn: 'Food', color: '#0F766E', emoji: '🍽️' },
  { id: 'transport', nameBn: 'যাতায়াত', nameEn: 'Transportation', color: '#0284C7', emoji: '🚌' },
  { id: 'stay', nameBn: 'থাকা', nameEn: 'Stay', color: '#0D9488', emoji: '🏠' },
  { id: 'education', nameBn: 'শিক্ষা', nameEn: 'Education', color: '#2563EB', emoji: '🎓' },
  { id: 'health', nameBn: 'স্বাস্থ্য', nameEn: 'Health', color: '#E11D48', emoji: '🏥' },
  { id: 'bills', nameBn: 'বিল ও যোগাযোগ', nameEn: 'Bills & Communication', color: '#D97706', emoji: '🧾' },
  { id: 'personal', nameBn: 'ব্যক্তিগত', nameEn: 'Personal', color: '#7C3AED', emoji: '🛍️' },
  { id: 'home_repair', nameBn: 'বাড়ি ও মেরামত', nameEn: 'Home & Repair', color: '#0891B2', emoji: '🔧' },
  { id: 'social', nameBn: 'সামাজিক ও বিনোদন', nameEn: 'Social & Entertainment', color: '#EC4899', emoji: '🎉' },
  { id: 'tech', nameBn: 'প্রযুক্তি', nameEn: 'Tech', color: '#4F46E5', emoji: '📱' },
  { id: 'others', nameBn: 'অন্যান্য', nameEn: 'Others', color: '#64748B', emoji: '📦' },
  { id: 'savings', nameBn: 'সঞ্চয়', nameEn: 'Savings', color: '#059669', emoji: '🐷' },
  { id: 'system', nameBn: 'ঋণ ও দেনা', nameEn: 'Debt & Loan', color: '#DC2626', emoji: '💸', isSystem: true },
];

export const CATEGORY_GROUPS: CategoryGroupMeta[] = PARENT_CATEGORIES.map((p) => ({
  id: p.id as CategoryGroupId,
  nameBn: p.nameBn,
  nameEn: p.nameEn,
  color: p.color,
  emoji: p.emoji,
}));

// Built-in Sub-categories (Level 2)
export const BUILTIN_SUBCATEGORIES: SubCategoryDef[] = [
  // খাবার (Food) 🍽️
  { id: 'general', parentId: 'food', nameBn: 'সাধারণ', nameEn: 'General', color: '#0F766E', isGeneral: true, aliases: ['খাবার', 'food', 'khabar'] },
  { id: 'tea_coffee', parentId: 'food', nameBn: 'চা কফি', nameEn: 'Tea & Coffee', color: '#B45309', emoji: '☕', aliases: ['চা', 'tea', 'coffee', 'cha', 'কফি'] },
  { id: 'fast_food', parentId: 'food', nameBn: 'ফাস্টফুড', nameEn: 'Fast Food', color: '#EA580C', emoji: '🍔', aliases: ['burger', 'pizza', 'fast food', 'ফাস্ট ফুড', 'নাস্তা'] },
  { id: 'kids_tiffin', parentId: 'food', nameBn: 'বাচ্চাদের টিফিন', nameEn: "Kids' Tiffin", color: '#14B8A6', emoji: '🍱', aliases: ['tiffin', 'টিফিন', 'বাচ্চার টিফিন'] },
  { id: 'groceries', parentId: 'food', nameBn: 'খুচরা বাজার', nameEn: 'Groceries', color: '#15803D', emoji: '🛒', aliases: ['grocery', 'bazar', 'বাজার', 'মুদি', 'সবজি'] },
  { id: 'breakfast_snacks', parentId: 'food', nameBn: 'ডিম-রুটি/নাস্তা', nameEn: 'Breakfast/Snacks', color: '#D97706', emoji: '🍳', aliases: ['nasta', 'নাস্তা', 'breakfast', 'snacks', 'ডিম', 'রুটি'] },
  { id: 'canteen', parentId: 'food', nameBn: 'ক্যান্টিন', nameEn: 'Canteen', color: '#0D9488', emoji: '🍛', aliases: ['canteen', 'হল ডাইনিং', 'ভাত'] },

  // যাতায়াত (Transportation) 🚌
  { id: 'general', parentId: 'transport', nameBn: 'সাধারণ', nameEn: 'General', color: '#0284C7', isGeneral: true, aliases: ['যাতায়াত', 'transport', 'transportation', 'vara', 'ভাড়া'] },
  { id: 'auto', parentId: 'transport', nameBn: 'অটো', nameEn: 'Auto', color: '#0369A1', emoji: '🛺', aliases: ['অটো ভাড়া', 'auto fare', 'auto_fare', 'auto', 'অটো', 'oto', 'easy bike', 'ইজিবাইক'] },
  { id: 'cng', parentId: 'transport', nameBn: 'CNG', nameEn: 'CNG', color: '#0EA5E9', emoji: '🛺', aliases: ['CNG ভাড়া', 'cng fare', 'cng_fare', 'cng', 'সিএনজি', 'সি এন জি'] },
  { id: 'bus', parentId: 'transport', nameBn: 'বাস', nameEn: 'Bus', color: '#0284C7', emoji: '🚌', aliases: ['বাস ভাড়া', 'bus fare', 'bus_fare', 'bus', 'বাস'] },
  { id: 'rickshaw', parentId: 'transport', nameBn: 'রিকশা', nameEn: 'Rickshaw', color: '#38BDF8', emoji: '🚲', aliases: ['রিকশা ভাড়া', 'rickshaw fare', 'rickshaw_fare', 'rickshaw', 'রিশকা', 'রিক্সা', 'riksha'] },
  { id: 'train', parentId: 'transport', nameBn: 'ট্রেন', nameEn: 'Train', color: '#1D4ED8', emoji: '🚆', aliases: ['ট্রেন ভাড়া', 'train fare', 'train_fare', 'train', 'ট্রেন', 'রেল'] },
  { id: 'launch', parentId: 'transport', nameBn: 'লঞ্চ', nameEn: 'Launch', color: '#0E7490', emoji: '⛴️', aliases: ['লঞ্চ ভাড়া', 'launch fare', 'launch_fare', 'launch', 'নৌকা', 'ফেরি'] },
  { id: 'ride_share', parentId: 'transport', nameBn: 'রাইড শেয়ার', nameEn: 'Ride Share', color: '#0284C7', emoji: '🚖', aliases: ['uber', 'pathao', 'indrive', 'obhai', 'উবার', 'পাঠাও', 'বাইক', 'ride share'] },
  { id: 'fuel', parentId: 'transport', nameBn: 'জ্বালানি', nameEn: 'Fuel', color: '#0369A1', emoji: '⛽', aliases: ['petrol', 'octane', 'diesel', 'fuel', 'তেল', 'পেট্রোল', 'অকটেন', 'ডিজেল', 'জ্বালানি'] },
  { id: 'trip_home', parentId: 'transport', nameBn: 'বাড়ি যাওয়া-আসা', nameEn: 'Trip Home', color: '#0369A1', emoji: '🧳', aliases: ['trip_home', 'বাড়ি যাওয়া', 'home trip', 'ticket', 'টিকিট'] },

  // থাকা (Stay) 🏠
  { id: 'general', parentId: 'stay', nameBn: 'সাধারণ', nameEn: 'General', color: '#0D9488', isGeneral: true, aliases: ['থাকা', 'stay', 'ভাড়া', 'বাসা ভাড়া'] },
  { id: 'mess_bill', parentId: 'stay', nameBn: 'মেস বিল', nameEn: 'Mess Bill', color: '#0F766E', emoji: '🍲', aliases: ['মেস', 'mess', 'meal'] },
  { id: 'hostel_rent', parentId: 'stay', nameBn: 'হোস্টেল ভাড়া', nameEn: 'Hostel Rent', color: '#115E59', emoji: '🏠', aliases: ['hostel', 'rent', 'হোস্টেল', 'সিট ভাড়া'] },
  { id: 'gas_cylinder', parentId: 'stay', nameBn: 'গ্যাস সিলিন্ডার', nameEn: 'Gas Cylinder', color: '#EA580C', emoji: '🔥', aliases: ['gas', 'cylinder', 'lpg', 'গ্যাস', 'সিলিন্ডার'] },

  // শিক্ষা (Education) 🎓
  { id: 'general', parentId: 'education', nameBn: 'সাধারণ', nameEn: 'General', color: '#2563EB', isGeneral: true, aliases: ['শিক্ষা', 'education', 'পড়াশোনা'] },
  { id: 'books', parentId: 'education', nameBn: 'বই', nameEn: 'Books', color: '#2563EB', emoji: '📚', aliases: ['book', 'boi', 'বই'] },
  { id: 'stationery', parentId: 'education', nameBn: 'স্টেশনারি', nameEn: 'Stationery', color: '#3B82F6', emoji: '✏️', aliases: ['pen', 'khata', 'খাতা', 'কলম', 'পেন্সিল'] },
  { id: 'tuition_fee', parentId: 'education', nameBn: 'টিউশন ফি', nameEn: 'Tuition Fee', color: '#1D4ED8', emoji: '🎓', aliases: ['tuition', 'টিউশন', 'বেতন', 'স্কুল ফি'] },
  { id: 'coaching_fee', parentId: 'education', nameBn: 'কোচিং ফি', nameEn: 'Coaching Fee', color: '#1E40AF', emoji: '📖', aliases: ['coaching', 'কোচিং', 'ব্যাচ'] },
  { id: 'exam_fee', parentId: 'education', nameBn: 'পরীক্ষার ফি', nameEn: 'Exam Fee', color: '#4338CA', emoji: '📝', aliases: ['exam', 'পরীক্ষা', 'ফরম'] },
  { id: 'admission_form_fee', parentId: 'education', nameBn: 'ভর্তি ও ফর্ম ফিলাপ', nameEn: 'Admission & Form Fee', color: '#6366F1', emoji: '📋', aliases: ['admission', 'form', 'ভর্তি', 'ফর্ম'] },
  { id: 'photocopy_print', parentId: 'education', nameBn: 'ফটোকপি ও প্রিন্ট', nameEn: 'Photocopy & Print', color: '#4F46E5', emoji: '🖨️', aliases: ['photocopy', 'print', 'xerox', 'ফটোকপি', 'প্রিন্ট'] },
  { id: 'notes_guides', parentId: 'education', nameBn: 'নোট ও গাইড', nameEn: 'Notes & Guides', color: '#0284C7', emoji: '📒', aliases: ['notes', 'guide', 'নোট', 'গাইড', 'শীট'] },
  { id: 'online_course', parentId: 'education', nameBn: 'অনলাইন কোর্স', nameEn: 'Online Course', color: '#0891B2', emoji: '💻', aliases: ['course', 'udemy', 'coursera', 'কোর্স'] },
  { id: 'project_assignment', parentId: 'education', nameBn: 'প্রজেক্ট ও অ্যাসাইনমেন্ট', nameEn: 'Project & Assignment', color: '#2563EB', emoji: '📐', aliases: ['project', 'assignment', 'ল্যাব', 'প্রজেক্ট'] },

  // স্বাস্থ্য (Health) 🏥
  { id: 'general', parentId: 'health', nameBn: 'সাধারণ', nameEn: 'General', color: '#E11D48', isGeneral: true, aliases: ['স্বাস্থ্য', 'health'] },
  { id: 'medicine', parentId: 'health', nameBn: 'মেডিসিন', nameEn: 'Medicine', color: '#E11D48', emoji: '💊', aliases: ['ওষুধ', 'oshudh', 'osudh', 'medicine', 'pharmacy', 'ফার্মেসি'] },
  { id: 'treatment', parentId: 'health', nameBn: 'চিকিৎসা', nameEn: 'Treatment', color: '#BE123C', emoji: '🏥', aliases: ['hospital', 'clinic', 'চিকিৎসা', 'হাসপাতাল'] },
  { id: 'medical_tests', parentId: 'health', nameBn: 'মেডিকেল টেস্ট', nameEn: 'Medical Tests', color: '#E11D48', emoji: '🧪', aliases: ['test', 'xray', 'blood test', 'diagnostic', 'টেস্ট', 'ডায়াগনস্টিক', 'পরীক্ষা'] },
  { id: 'doctor_fee', parentId: 'health', nameBn: 'ডাক্তার ফি', nameEn: 'Doctor Fee', color: '#BE123C', emoji: '🩺', aliases: ['doctor', 'ডাক্তার', 'ভিজিট', 'visit', 'daktar'] },

  // বিল ও যোগাযোগ (Bills & Communication) 🧾
  { id: 'general', parentId: 'bills', nameBn: 'সাধারণ', nameEn: 'General', color: '#D97706', isGeneral: true, aliases: ['বিল', 'bill', 'bills'] },
  { id: 'electricity', parentId: 'bills', nameBn: 'বিদ্যুৎ বিল', nameEn: 'Electricity Bill', color: '#F59E0B', emoji: '💡', aliases: ['bijli', 'current', 'electricity', 'desco', 'dpdc', 'nesco', 'কারেন্ট', 'বিদ্যুৎ'] },
  { id: 'water_gas', parentId: 'bills', nameBn: 'পানি ও গ্যাস বিল', nameEn: 'Water & Gas Bill', color: '#0284C7', emoji: '🚰', aliases: ['wasa', 'titas', 'water', 'gas bill', 'পানি', 'গ্যাস বিল'] },
  { id: 'internet_talktime', parentId: 'bills', nameBn: 'ইন্টারনেট ও টকটাইম', nameEn: 'Internet & Talktime', color: '#F59E0B', emoji: '📶', aliases: ['recharge', 'mobile recharge', 'wifi', 'broadband', 'mb', 'রিচার্জ', 'মোবাইল রিচার্জ', 'ওয়াইফাই', 'ইন্টারনেট', 'ফ্লেক্সিলোড'] },

  // ব্যক্তিগত (Personal) 🛍️
  { id: 'general', parentId: 'personal', nameBn: 'সাধারণ', nameEn: 'General', color: '#7C3AED', isGeneral: true, aliases: ['ব্যক্তিগত', 'personal'] },
  { id: 'toiletries', parentId: 'personal', nameBn: 'প্রসাধনী', nameEn: 'Toiletries', color: '#8B5CF6', emoji: '🧴', aliases: ['soap', 'shampoo', 'সাবান', 'শ্যাম্পু', 'পেস্ট'] },
  { id: 'shopping', parentId: 'personal', nameBn: 'কেনাকাটা', nameEn: 'Shopping', color: '#7C3AED', emoji: '🛍️', aliases: ['shopping', 'market', 'কেনাকাটা'] },
  { id: 'clothes', parentId: 'personal', nameBn: 'কাপড়চোপড়', nameEn: 'Clothes', color: '#6D28D9', emoji: '👕', aliases: ['shirt', 'pant', 'dress', 'জুতা', 'জামা', 'কাপড়'] },
  { id: 'laundry', parentId: 'personal', nameBn: 'লন্ড্রি ও ইস্ত্রি', nameEn: 'Laundry & Ironing', color: '#9333EA', emoji: '🧼', aliases: ['laundry', 'iron', 'ধোপা', 'ইস্ত্রি'] },
  { id: 'salon', parentId: 'personal', nameBn: 'সেলুন ও চুল কাটা', nameEn: 'Salon & Haircut', color: '#A855F7', emoji: '✂️', aliases: ['salon', 'haircut', 'সেলুন', 'চুল কাটা'] },

  // বাড়ি ও মেরামত (Home & Repair) 🔧
  { id: 'general', parentId: 'home_repair', nameBn: 'সাধারণ', nameEn: 'General', color: '#0891B2', isGeneral: true, aliases: ['বাড়ি ও মেরামত', 'home repair'] },
  { id: 'repair', parentId: 'home_repair', nameBn: 'মেরামত', nameEn: 'Repair', color: '#0891B2', emoji: '🔧', aliases: ['err_repair', 'mistri', 'মিস্ত্রি', 'রিপেয়ার', 'ঠিক করা', 'plumber', 'electrician'] },
  { id: 'building_materials', parentId: 'home_repair', nameBn: 'নির্মাণ সামগ্রী', nameEn: 'Building Materials', color: '#B45309', emoji: '🧱', aliases: ['cement', 'brick', 'sand', 'rod', 'সিমেন্ট', 'ইট', 'বালু', 'রড'] },
  { id: 'hardware', parentId: 'home_repair', nameBn: 'হার্ডওয়্যার ও যন্ত্রপাতি', nameEn: 'Hardware & Tools', color: '#475569', emoji: '🔨', aliases: ['hardware', 'tools', 'paint', 'রং', 'হার্ডওয়্যার', 'যন্ত্রপাতি'] },
  { id: 'furniture_tools', parentId: 'home_repair', nameBn: 'আসবাব ও সরঞ্জাম', nameEn: 'Furniture & Homeware', color: '#0D9488', emoji: '🛋️', aliases: ['furniture', 'আসবাব', 'ফার্নিচার', 'চেয়ার', 'টেবিল'] },

  // সামাজিক ও বিনোদন (Social & Entertainment) 🎉
  { id: 'general', parentId: 'social', nameBn: 'সাধারণ', nameEn: 'General', color: '#EC4899', isGeneral: true, aliases: ['সামাজিক', 'social'] },
  { id: 'treating_friends', parentId: 'social', nameBn: 'বন্ধুদের ট্রিট', nameEn: 'Treating Friends', color: '#EC4899', emoji: '🍕', aliases: ['treat', 'ট্রিট'] },
  { id: 'hangouts', parentId: 'social', nameBn: 'আড্ডা ও ঘোরাঘুরি', nameEn: 'Hangouts & Outings', color: '#DB2777', emoji: '🎉', aliases: ['hangout', 'tour', 'ঘোরাঘুরি', 'আড্ডা'] },
  { id: 'movies', parentId: 'social', nameBn: 'মুভি ও বিনোদন', nameEn: 'Movies & Entertainment', color: '#BE185D', emoji: '🎬', aliases: ['movie', 'cinema', 'সিনেমা', 'মুভি'] },
  { id: 'gifts', parentId: 'social', nameBn: 'উপহার', nameEn: 'Gifts', color: '#F43F5E', emoji: '🎁', aliases: ['gift', 'উপহার', 'গিফট'] },
  { id: 'charity', parentId: 'social', nameBn: 'দান ও সদকা', nameEn: 'Charity & Sadaqah', color: '#10B981', emoji: '🤝', aliases: ['charity', 'sadaqah', 'zakat', 'দান', 'সদকা', 'যাকাত', 'ভিক্ষা'] },

  // প্রযুক্তি (Tech) 📱
  { id: 'general', parentId: 'tech', nameBn: 'সাধারণ', nameEn: 'General', color: '#4F46E5', isGeneral: true, aliases: ['প্রযুক্তি', 'tech'] },
  { id: 'gadgets', parentId: 'tech', nameBn: 'গ্যাজেট ও অ্যাক্সেসরিজ', nameEn: 'Gadgets & Accessories', color: '#4F46E5', emoji: '🎧', aliases: ['gadget', 'earphone', 'charger', 'cable', 'গ্যাজেট', 'চার্জার', 'হেডফোন'] },
  { id: 'software', parentId: 'tech', nameBn: 'সফটওয়্যার ও সাবস্ক্রিপশন', nameEn: 'Software & Subscriptions', color: '#6366F1', emoji: '💻', aliases: ['software', 'subscription', 'app', 'অ্যাপ', 'সাবস্ক্রিপশন'] },

  // অন্যান্য (Others) 📦
  { id: 'general', parentId: 'others', nameBn: 'সাধারণ', nameEn: 'General', color: '#64748B', isGeneral: true, aliases: ['অন্যান্য', 'others', 'other'] },
  { id: 'missing_money', parentId: 'others', nameBn: 'মিসিং মানি', nameEn: 'Missing Money', color: '#475569', emoji: '❓', aliases: ['missing', 'হারিয়ে যাওয়া'] },
  { id: 'emergency', parentId: 'others', nameBn: 'জরুরি খরচ', nameEn: 'Emergency', color: '#DC2626', emoji: '🚨', aliases: ['emergency', 'জরুরি'] },

  // সঞ্চয় (Savings) 🐷
  { id: 'general', parentId: 'savings', nameBn: 'সাধারণ', nameEn: 'General', color: '#059669', isGeneral: true, aliases: ['সঞ্চয়', 'savings'] },

  // ঋণ ও দেনা (System) 💸
  { id: 'general', parentId: 'system', nameBn: 'সাধারণ', nameEn: 'General', color: '#DC2626', isGeneral: true, isSystem: true },
  { id: 'debt_repayment', parentId: 'system', nameBn: 'দেনা পরিশোধ', nameEn: 'Debt Repayment', color: '#DB2777', emoji: '💸', isSystem: true },
  { id: 'loan_repayment', parentId: 'system', nameBn: 'ঋণ পরিশোধ', nameEn: 'Loan Repayment', color: '#DC2626', emoji: '💳', isSystem: true },
];

// Map any legacy flat ID or old Bengali label into canonical two-level (category, subCategory)
export const LEGACY_FLAT_TO_TWO_LEVEL: Record<string, { category: string; subCategory: string }> = {
  // Food
  food: { category: 'food', subCategory: 'general' },
  খাবার: { category: 'food', subCategory: 'general' },
  tea_coffee: { category: 'food', subCategory: 'tea_coffee' },
  fast_food: { category: 'food', subCategory: 'fast_food' },
  kids_tiffin: { category: 'food', subCategory: 'kids_tiffin' },
  groceries: { category: 'food', subCategory: 'groceries' },
  breakfast_snacks: { category: 'food', subCategory: 'breakfast_snacks' },
  canteen: { category: 'food', subCategory: 'canteen' },

  // Stay
  stay: { category: 'stay', subCategory: 'general' },
  mess_bill: { category: 'stay', subCategory: 'mess_bill' },
  hostel_rent: { category: 'stay', subCategory: 'hostel_rent' },
  gas_cylinder: { category: 'stay', subCategory: 'gas_cylinder' },
  err_gas_cylinder: { category: 'stay', subCategory: 'gas_cylinder' },

  // Transport
  transport: { category: 'transport', subCategory: 'general' },
  যাতায়াত: { category: 'transport', subCategory: 'general' },
  auto_fare: { category: 'transport', subCategory: 'auto' },
  auto: { category: 'transport', subCategory: 'auto' },
  cng_fare: { category: 'transport', subCategory: 'cng' },
  cng: { category: 'transport', subCategory: 'cng' },
  bus_fare: { category: 'transport', subCategory: 'bus' },
  bus: { category: 'transport', subCategory: 'bus' },
  rickshaw_fare: { category: 'transport', subCategory: 'rickshaw' },
  rickshaw: { category: 'transport', subCategory: 'rickshaw' },
  train_fare: { category: 'transport', subCategory: 'train' },
  train: { category: 'transport', subCategory: 'train' },
  launch_fare: { category: 'transport', subCategory: 'launch' },
  launch: { category: 'transport', subCategory: 'launch' },
  ride_share: { category: 'transport', subCategory: 'ride_share' },
  fuel: { category: 'transport', subCategory: 'fuel' },
  trip_home: { category: 'transport', subCategory: 'trip_home' },

  // Education
  education: { category: 'education', subCategory: 'general' },
  books: { category: 'education', subCategory: 'books' },
  stationery: { category: 'education', subCategory: 'stationery' },
  tuition_fee: { category: 'education', subCategory: 'tuition_fee' },
  err_fee_payment: { category: 'education', subCategory: 'tuition_fee' },
  coaching_fee: { category: 'education', subCategory: 'coaching_fee' },
  exam_fee: { category: 'education', subCategory: 'exam_fee' },
  admission_form_fee: { category: 'education', subCategory: 'admission_form_fee' },
  photocopy_print: { category: 'education', subCategory: 'photocopy_print' },
  notes_guides: { category: 'education', subCategory: 'notes_guides' },
  online_course: { category: 'education', subCategory: 'online_course' },
  project_assignment: { category: 'education', subCategory: 'project_assignment' },

  // Health
  health: { category: 'health', subCategory: 'general' },
  medicine: { category: 'health', subCategory: 'medicine' },
  err_medicine: { category: 'health', subCategory: 'medicine' },
  treatment: { category: 'health', subCategory: 'treatment' },
  medical_tests: { category: 'health', subCategory: 'medical_tests' },
  doctor_fee: { category: 'health', subCategory: 'doctor_fee' },

  // Bills
  bills: { category: 'bills', subCategory: 'general' },
  বিল: { category: 'bills', subCategory: 'general' },
  err_bill_payment: { category: 'bills', subCategory: 'general' },
  electricity: { category: 'bills', subCategory: 'electricity' },
  water_gas: { category: 'bills', subCategory: 'water_gas' },
  internet_talktime: { category: 'bills', subCategory: 'internet_talktime' },
  err_mobile_recharge: { category: 'bills', subCategory: 'internet_talktime' },

  // Personal
  personal: { category: 'personal', subCategory: 'general' },
  toiletries: { category: 'personal', subCategory: 'toiletries' },
  shopping: { category: 'personal', subCategory: 'shopping' },
  কেনাকাটা: { category: 'personal', subCategory: 'shopping' },
  clothes: { category: 'personal', subCategory: 'clothes' },
  laundry: { category: 'personal', subCategory: 'laundry' },
  salon: { category: 'personal', subCategory: 'salon' },

  // Home & Repair
  home_repair: { category: 'home_repair', subCategory: 'general' },
  repair: { category: 'home_repair', subCategory: 'repair' },
  err_repair: { category: 'home_repair', subCategory: 'repair' },
  building_materials: { category: 'home_repair', subCategory: 'building_materials' },
  hardware: { category: 'home_repair', subCategory: 'hardware' },
  furniture_tools: { category: 'home_repair', subCategory: 'furniture_tools' },

  // Social
  social: { category: 'social', subCategory: 'general' },
  treating_friends: { category: 'social', subCategory: 'treating_friends' },
  hangouts: { category: 'social', subCategory: 'hangouts' },
  movies: { category: 'social', subCategory: 'movies' },
  gifts: { category: 'social', subCategory: 'gifts' },
  charity: { category: 'social', subCategory: 'charity' },

  // Tech
  tech: { category: 'tech', subCategory: 'general' },
  gadgets: { category: 'tech', subCategory: 'gadgets' },
  software: { category: 'tech', subCategory: 'software' },

  // Others
  others: { category: 'others', subCategory: 'general' },
  অন্যান্য: { category: 'others', subCategory: 'general' },
  missing_money: { category: 'others', subCategory: 'missing_money' },
  emergency: { category: 'others', subCategory: 'emergency' },

  // Savings
  savings: { category: 'savings', subCategory: 'general' },

  // System
  system: { category: 'system', subCategory: 'general' },
  debt_repayment: { category: 'system', subCategory: 'debt_repayment' },
  'দেনা পরিশোধ': { category: 'system', subCategory: 'debt_repayment' },
  loan_repayment: { category: 'system', subCategory: 'loan_repayment' },
  'ঋণ পরিশোধ': { category: 'system', subCategory: 'loan_repayment' },
};

// Old flat names mapped to Bn/En for clearing auto-filled legacy notes during migration
export const LEGACY_FLAT_CATEGORY_NAMES: { id: string; bn: string; en: string }[] = [
  { id: 'food', bn: 'খাবার', en: 'Food' },
  { id: 'tea_coffee', bn: 'চা কফি', en: 'Tea & Coffee' },
  { id: 'fast_food', bn: 'ফাস্টফুড', en: 'Fast Food' },
  { id: 'kids_tiffin', bn: 'বাচ্চাদের টিফিন', en: "Kids' Tiffin" },
  { id: 'groceries', bn: 'খুচরা বাজার', en: 'Groceries' },
  { id: 'breakfast_snacks', bn: 'ডিম-রুটি/নাস্তা', en: 'Breakfast/Snacks' },
  { id: 'canteen', bn: 'ক্যান্টিন', en: 'Canteen' },
  { id: 'mess_bill', bn: 'মেস বিল', en: 'Mess Bill' },
  { id: 'hostel_rent', bn: 'হোস্টেল ভাড়া', en: 'Hostel Rent' },
  { id: 'gas_cylinder', bn: 'গ্যাস সিলিন্ডার', en: 'Gas Cylinder' },
  { id: 'transport', bn: 'যাতায়াত', en: 'Transport' },
  { id: 'auto_fare', bn: 'অটো ভাড়া', en: 'Auto Fare' },
  { id: 'cng_fare', bn: 'CNG ভাড়া', en: 'CNG Fare' },
  { id: 'bus_fare', bn: 'বাস ভাড়া', en: 'Bus Fare' },
  { id: 'rickshaw_fare', bn: 'রিকশা ভাড়া', en: 'Rickshaw Fare' },
  { id: 'train_fare', bn: 'ট্রেন ভাড়া', en: 'Train Fare' },
  { id: 'launch_fare', bn: 'লঞ্চ ভাড়া', en: 'Launch Fare' },
  { id: 'trip_home', bn: 'বাড়ি যাওয়া-আসা', en: 'Trip Home' },
  { id: 'books', bn: 'বই', en: 'Books' },
  { id: 'stationery', bn: 'স্টেশনারি', en: 'Stationery' },
  { id: 'tuition_fee', bn: 'টিউশন ফি', en: 'Tuition Fee' },
  { id: 'coaching_fee', bn: 'কোচিং ফি', en: 'Coaching Fee' },
  { id: 'exam_fee', bn: 'পরীক্ষার ফি', en: 'Exam Fee' },
  { id: 'admission_form_fee', bn: 'ভর্তি ও ফর্ম ফিলাপ', en: 'Admission & Form Fee' },
  { id: 'photocopy_print', bn: 'ফটোকপি ও প্রিন্ট', en: 'Photocopy & Print' },
  { id: 'notes_guides', bn: 'নোট ও গাইড', en: 'Notes & Guides' },
  { id: 'online_course', bn: 'অনলাইন কোর্স', en: 'Online Course' },
  { id: 'project_assignment', bn: 'প্রজেক্ট ও অ্যাসাইনমেন্ট', en: 'Project & Assignment' },
  { id: 'medicine', bn: 'মেডিসিন', en: 'Medicine' },
  { id: 'treatment', bn: 'চিকিৎসা', en: 'Treatment' },
  { id: 'bills', bn: 'বিল', en: 'Bills' },
  { id: 'internet_talktime', bn: 'ইন্টারনেট ও টকটাইম', en: 'Internet & Talktime' },
  { id: 'toiletries', bn: 'প্রসাধনী', en: 'Toiletries' },
  { id: 'shopping', bn: 'কেনাকাটা', en: 'Shopping' },
  { id: 'clothes', bn: 'কাপড়চোপড়', en: 'Clothes' },
  { id: 'laundry', bn: 'লন্ড্রি ও ইস্ত্রি', en: 'Laundry & Ironing' },
  { id: 'salon', bn: 'সেলুন ও চুল কাটা', en: 'Salon & Haircut' },
  { id: 'treating_friends', bn: 'বন্ধুদের ট্রিট', en: 'Treating Friends' },
  { id: 'hangouts', bn: 'আড্ডা ও ঘোরাঘুরি', en: 'Hangouts & Outings' },
  { id: 'movies', bn: 'মুভি ও বিনোদন', en: 'Movies & Entertainment' },
  { id: 'gifts', bn: 'উপহার', en: 'Gifts' },
  { id: 'charity', bn: 'দান ও সদকা', en: 'Charity & Sadaqah' },
  { id: 'gadgets', bn: 'গ্যাজেট ও অ্যাক্সেসরিজ', en: 'Gadgets & Accessories' },
  { id: 'software', bn: 'সফটওয়্যার ও সাবস্ক্রিপশন', en: 'Software & Subscriptions' },
  { id: 'missing_money', bn: 'মিসিং মানি', en: 'Missing Money' },
  { id: 'emergency', bn: 'জরুরি খরচ', en: 'Emergency' },
  { id: 'others', bn: 'অন্যান্য', en: 'Others' },
  { id: 'savings', bn: 'সঞ্চয়', en: 'Savings' },
  { id: 'debt_repayment', bn: 'দেনা পরিশোধ', en: 'Debt Repayment' },
  { id: 'loan_repayment', bn: 'ঋণ পরিশোধ', en: 'Loan Repayment' },
];

// Legacy flattened BUILTIN_CATEGORIES derived from parent & sub-categories for backwards compatibility
export const BUILTIN_CATEGORIES: CategoryDef[] = [
  ...BUILTIN_SUBCATEGORIES.filter((s) => !s.isGeneral).map((s) => ({
    id: s.id,
    groupId: s.parentId as CategoryGroupId,
    nameBn: s.nameBn,
    nameEn: s.nameEn,
    color: s.color || '#64748B',
    emoji: s.emoji,
    isSystem: s.isSystem,
  })),
  ...PARENT_CATEGORIES.map((p) => ({
    id: p.id,
    groupId: p.id as CategoryGroupId,
    nameBn: p.nameBn,
    nameEn: p.nameEn,
    color: p.color,
    emoji: p.emoji,
    isSystem: p.isSystem,
  })),
];

export const LEGACY_CATEGORY_ID_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(LEGACY_FLAT_TO_TWO_LEVEL).map(([k, v]) => [
    k,
    v.subCategory === 'general' ? v.category : v.subCategory,
  ])
);

// Top-level Parent Categories used for monthly budget limits
export const PRIMARY_BUDGET_CATEGORY_IDS: string[] = [
  'food',
  'transport',
  'stay',
  'education',
  'health',
  'bills',
  'personal',
  'home_repair',
  'social',
  'tech',
  'others',
];

const PARENT_MAP = new Map<string, ParentCategoryDef>(PARENT_CATEGORIES.map((p) => [p.id, p]));
const SUB_MAP = new Map<string, SubCategoryDef>();
for (const s of BUILTIN_SUBCATEGORIES) {
  SUB_MAP.set(`${s.parentId}::${s.id}`, s);
}
const GROUP_MAP = new Map<CategoryGroupId, CategoryGroupMeta>(
  CATEGORY_GROUPS.map((g) => [g.id, g])
);

export function subCategoryBudgetKey(categoryId: string, subCategoryId: string): string {
  return `${categoryId}::${subCategoryId}`;
}

export function parseSubCategoryBudgetKey(key: string): { category: string; subCategory: string } {
  const idx = key.indexOf('::');
  if (idx === -1) return { category: key, subCategory: 'general' };
  return { category: key.slice(0, idx), subCategory: key.slice(idx + 2) || 'general' };
}

export function normalizeCategoryId(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return 'others';
  const trimmed = raw.trim();
  const mapped = LEGACY_FLAT_TO_TWO_LEVEL[trimmed];
  if (mapped) {
    return mapped.subCategory === 'general' ? mapped.category : mapped.subCategory;
  }
  return trimmed;
}

export function normalizeParentCategoryId(
  raw: unknown,
  customCategories: CustomCategory[] = [],
  customParents: CustomParentCategory[] = []
): string {
  if (typeof raw !== 'string' || !raw.trim()) return 'others';
  const trimmed = raw.trim();
  if (PARENT_MAP.has(trimmed)) return trimmed;
  if (customParents.some((p) => p.id === trimmed)) return trimmed;
  const legacy = LEGACY_FLAT_TO_TWO_LEVEL[trimmed];
  if (legacy) return legacy.category;
  const custom = customCategories.find((c) => c.id === trimmed);
  if (custom) {
    const pid = custom.parentId || custom.groupId || 'others';
    return PARENT_MAP.has(pid) || customParents.some((p) => p.id === pid) ? pid : 'others';
  }
  return trimmed;
}

/**
 * Resolves any stored (category, subCategory) pair (including legacy flat IDs like
 * category='auto_fare', subCategory=undefined or custom categories) into canonical
 * two-level { category, subCategory }.
 */
export function resolveTwoLevelCategory(
  rawCategory: unknown,
  rawSubCategory?: unknown,
  customCategories: CustomCategory[] = [],
  customParents: CustomParentCategory[] = []
): { category: string; subCategory: string } {
  const catStr = typeof rawCategory === 'string' ? rawCategory.trim() : '';
  const subStr = typeof rawSubCategory === 'string' ? rawSubCategory.trim() : '';

  // Case 1: Custom sub-category ID passed in rawCategory (legacy flat custom)
  if (!subStr && catStr) {
    const customMatch = customCategories.find((c) => c.id === catStr);
    if (customMatch) {
      return {
        category: customMatch.parentId || customMatch.groupId || 'others',
        subCategory: customMatch.id,
      };
    }
  }

  // Case 2: Canonical or custom parent already in rawCategory AND explicit rawSubCategory
  const isKnownParent =
    Boolean(catStr) &&
    (PARENT_MAP.has(catStr) || customParents.some((p) => p.id === catStr));
  if (isKnownParent && subStr) {
    // Check if subStr was itself a legacy alias like auto_fare -> auto
    const subLegacy = LEGACY_FLAT_TO_TWO_LEVEL[subStr];
    if (subLegacy && subLegacy.category === catStr) {
      return { category: catStr, subCategory: subLegacy.subCategory };
    }
    return { category: catStr, subCategory: subStr };
  }

  // Case 3: Legacy flat ID in rawCategory (e.g. 'auto_fare', 'bus_fare', 'groceries', 'food')
  if (catStr && LEGACY_FLAT_TO_TWO_LEVEL[catStr]) {
    const mapped = LEGACY_FLAT_TO_TWO_LEVEL[catStr];
    if (subStr && SUB_MAP.has(`${mapped.category}::${subStr}`)) {
      return { category: mapped.category, subCategory: subStr };
    }
    if (subStr && customCategories.some((c) => c.id === subStr)) {
      return { category: mapped.category, subCategory: subStr };
    }
    return { ...mapped };
  }

  // Case 4: Custom parent category without subCategory -> 'general'
  if (catStr && customParents.some((p) => p.id === catStr)) {
    return { category: catStr, subCategory: subStr || 'general' };
  }

  // Case 5: Custom sub-category specified in subStr
  if (subStr) {
    const customSub = customCategories.find((c) => c.id === subStr);
    if (customSub) {
      return {
        category: catStr || customSub.parentId || customSub.groupId || 'others',
        subCategory: customSub.id,
      };
    }
  }

  if (catStr) {
    return { category: catStr, subCategory: subStr || 'general' };
  }

  return { category: 'others', subCategory: 'general' };
}

export function getParentCategoryDef(
  parentId: string,
  customParents: CustomParentCategory[] = [],
  overrides: Record<string, CategoryOverride> = {}
): ParentCategoryDef {
  const builtin = PARENT_MAP.get(parentId);
  const custom = customParents.find((p) => p.id === parentId);
  const base: ParentCategoryDef = builtin
    ? { ...builtin }
    : custom
      ? {
          id: custom.id,
          nameBn: custom.nameBn || custom.nameEn,
          nameEn: custom.nameEn || custom.nameBn,
          color: custom.color || '#64748B',
          emoji: custom.emoji || '📦',
          isCustom: true,
        }
      : {
          id: parentId || 'others',
          nameBn: parentId || 'অন্যান্য',
          nameEn: parentId || 'Others',
          color: '#64748B',
          emoji: '📦',
        };

  const ov = overrides[`parent:${base.id}`] || overrides[base.id];
  if (ov) {
    if (ov.nameBn) base.nameBn = ov.nameBn;
    if (ov.nameEn) base.nameEn = ov.nameEn;
    if (ov.emoji) base.emoji = ov.emoji;
    if (ov.color) base.color = ov.color;
  }
  return base;
}

export function getParentCategoryLabel(
  parentId: string,
  lang: Language = 'bn',
  customParents: CustomParentCategory[] = [],
  overrides: Record<string, CategoryOverride> = {}
): string {
  const def = getParentCategoryDef(parentId, customParents, overrides);
  return lang === 'en' ? def.nameEn || def.nameBn : def.nameBn || def.nameEn;
}

export function getSubCategoryDef(
  parentId: string,
  subCategoryId: string | undefined,
  customCategories: CustomCategory[] = [],
  customParents: CustomParentCategory[] = [],
  overrides: Record<string, CategoryOverride> = {},
  errandCategories: ErrandCategory[] = []
): SubCategoryDef {
  const subId = (subCategoryId || 'general').trim() || 'general';
  const parentDef = getParentCategoryDef(parentId, customParents, overrides);
  const builtin =
    SUB_MAP.get(`${parentId}::${subId}`) ||
    (subId === 'general'
      ? {
          id: 'general',
          parentId,
          nameBn: 'সাধারণ',
          nameEn: 'General',
          color: parentDef.color,
          isGeneral: true,
        }
      : undefined);

  let resolved: SubCategoryDef;
  if (builtin) {
    resolved = {
      ...builtin,
      color: builtin.color || parentDef.color,
      emoji: builtin.emoji || parentDef.emoji,
    };
  } else {
    const custom = customCategories.find((c) => c.id === subId);
    const unlinkedErrand = !custom
      ? errandCategories.find(
          (ec) => ec.id === subId && !isErrandCategoryLinkedToDaily(ec) && ec.id !== 'err_repair'
        )
      : undefined;
    if (custom) {
      resolved = {
        id: custom.id,
        parentId: custom.parentId || custom.groupId || parentId,
        nameBn: custom.nameBn || custom.nameEn,
        nameEn: custom.nameEn || custom.nameBn,
        color: custom.color || parentDef.color,
        emoji: custom.emoji || parentDef.emoji,
        isCustom: true,
      };
    } else if (unlinkedErrand) {
      resolved = {
        id: unlinkedErrand.id,
        parentId: unlinkedErrand.groupId || parentId,
        nameBn: unlinkedErrand.nameBn || unlinkedErrand.nameEn,
        nameEn: unlinkedErrand.nameEn || unlinkedErrand.nameBn,
        color: unlinkedErrand.color || parentDef.color,
        emoji: unlinkedErrand.emoji || parentDef.emoji,
        isCustom: true,
      };
    } else {
      // Fallback: check if subId matches another parent's builtin
      const anyBuiltin = BUILTIN_SUBCATEGORIES.find((s) => s.id === subId);
      if (anyBuiltin) {
        resolved = {
          ...anyBuiltin,
          color: anyBuiltin.color || parentDef.color,
          emoji: anyBuiltin.emoji || parentDef.emoji,
        };
      } else {
        resolved = {
          id: subId,
          parentId,
          nameBn: subId === 'general' ? 'সাধারণ' : subId,
          nameEn: subId === 'general' ? 'General' : subId,
          color: parentDef.color,
          emoji: parentDef.emoji,
        };
      }
    }
  }

  const ov =
    overrides[`sub:${parentId}::${resolved.id}`] ||
    overrides[`${parentId}::${resolved.id}`] ||
    (resolved.id !== 'general' ? overrides[resolved.id] : undefined);
  if (ov) {
    if (ov.nameBn) resolved.nameBn = ov.nameBn;
    if (ov.nameEn) resolved.nameEn = ov.nameEn;
    if (ov.emoji) resolved.emoji = ov.emoji;
    if (ov.color) resolved.color = ov.color;
  }

  if (!resolved.emoji) resolved.emoji = parentDef.emoji;
  if (!resolved.color) resolved.color = parentDef.color;
  return resolved;
}

export function getSubCategoryLabel(
  parentId: string,
  subCategoryId: string | undefined,
  lang: Language = 'bn',
  customCategories: CustomCategory[] = [],
  customParents: CustomParentCategory[] = [],
  overrides: Record<string, CategoryOverride> = {}
): string {
  const def = getSubCategoryDef(parentId, subCategoryId, customCategories, customParents, overrides);
  return lang === 'en' ? def.nameEn || def.nameBn : def.nameBn || def.nameEn;
}

export interface TwoLevelCategoryDisplay {
  categoryId: string;
  subCategoryId: string;
  categoryLabel: string;
  subCategoryLabel: string;
  primaryLabel: string; // subCategoryLabel (or categoryLabel when subCategory is 'general')
  secondaryLabel: string; // categoryLabel when subCategory != 'general', else ''
  emoji: string;
  categoryEmoji: string;
  subCategoryEmoji: string;
  color: string;
  isGeneral: boolean;
}

export function getTwoLevelCategoryDisplay(
  rawCategory: string,
  rawSubCategory: string | undefined,
  lang: Language = 'bn',
  customCategories: CustomCategory[] = [],
  customParents: CustomParentCategory[] = [],
  overrides: Record<string, CategoryOverride> = {},
  errandCategories: ErrandCategory[] = []
): TwoLevelCategoryDisplay {
  const { category, subCategory } = resolveTwoLevelCategory(
    rawCategory,
    rawSubCategory,
    customCategories,
    customParents
  );
  const parentDef = getParentCategoryDef(category, customParents, overrides);
  const subDef = getSubCategoryDef(
    category,
    subCategory,
    customCategories,
    customParents,
    overrides,
    errandCategories
  );
  const categoryLabel = lang === 'en' ? parentDef.nameEn || parentDef.nameBn : parentDef.nameBn || parentDef.nameEn;
  const subCategoryLabel = lang === 'en' ? subDef.nameEn || subDef.nameBn : subDef.nameBn || subDef.nameEn;
  const isGeneral = subCategory === 'general';

  return {
    categoryId: category,
    subCategoryId: subCategory,
    categoryLabel,
    subCategoryLabel,
    primaryLabel: isGeneral ? categoryLabel : subCategoryLabel,
    secondaryLabel: isGeneral ? '' : categoryLabel,
    emoji: subDef.emoji || parentDef.emoji,
    categoryEmoji: parentDef.emoji,
    subCategoryEmoji: subDef.emoji || parentDef.emoji,
    color: subDef.color || parentDef.color,
    isGeneral,
  };
}

export function getParentCategories(
  customParents: CustomParentCategory[] = [],
  overrides: Record<string, CategoryOverride> = {},
  hiddenIds: string[] = [],
  categoryOrder: Record<string, string[]> = {},
  includeSystem = false,
  includeHidden = false
): ParentCategoryDef[] {
  const hiddenSet = new Set(hiddenIds || []);
  const allBase = [
    ...PARENT_CATEGORIES.filter((p) => (includeSystem ? true : !p.isSystem)),
    ...customParents.map((p) => ({
      id: p.id,
      nameBn: p.nameBn || p.nameEn,
      nameEn: p.nameEn || p.nameBn,
      color: p.color || '#64748B',
      emoji: p.emoji || '📦',
      isCustom: true,
    })),
  ]
    .map((p) => getParentCategoryDef(p.id, customParents, overrides))
    .filter((p) => includeHidden || !hiddenSet.has(`parent:${p.id}`) && !hiddenSet.has(p.id));

  const orderList = categoryOrder['__parents__'];
  if (!orderList || orderList.length === 0) return allBase;
  const rank = new Map(orderList.map((id, i) => [id, i]));
  return [...allBase].sort((a, b) => {
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return 0;
  });
}

export function getSubCategoriesForParent(
  parentId: string,
  customCategories: CustomCategory[] = [],
  customParents: CustomParentCategory[] = [],
  overrides: Record<string, CategoryOverride> = {},
  hiddenIds: string[] = [],
  categoryOrder: Record<string, string[]> = {},
  includeHidden = false,
  errandCategories: ErrandCategory[] = []
): SubCategoryDef[] {
  const hiddenSet = new Set(hiddenIds || []);
  const builtins = BUILTIN_SUBCATEGORIES.filter((s) => s.parentId === parentId);
  const hasGeneral = builtins.some((s) => s.id === 'general');
  const customs = customCategories.filter((c) => {
    const p = c.parentId || c.groupId || 'others';
    return p === parentId;
  });
  const unlinkedErrands = errandCategories.filter(
    (ec) =>
      !isErrandCategoryLinkedToDaily(ec) &&
      ec.id !== 'err_repair' &&
      (ec.groupId || 'others') === parentId
  );

  const merged: SubCategoryDef[] = [];
  const seenIds = new Set<string>();
  if (!hasGeneral) {
    const gen = getSubCategoryDef(
      parentId,
      'general',
      customCategories,
      customParents,
      overrides,
      errandCategories
    );
    merged.push(gen);
    seenIds.add(gen.id);
  }
  for (const s of builtins) {
    const def = getSubCategoryDef(
      parentId,
      s.id,
      customCategories,
      customParents,
      overrides,
      errandCategories
    );
    if (!seenIds.has(def.id)) {
      merged.push(def);
      seenIds.add(def.id);
    }
  }
  for (const c of customs) {
    const def = getSubCategoryDef(
      parentId,
      c.id,
      customCategories,
      customParents,
      overrides,
      errandCategories
    );
    if (!seenIds.has(def.id)) {
      merged.push(def);
      seenIds.add(def.id);
    }
  }
  for (const ec of unlinkedErrands) {
    const def = getSubCategoryDef(
      parentId,
      ec.id,
      customCategories,
      customParents,
      overrides,
      errandCategories
    );
    if (!seenIds.has(def.id)) {
      merged.push(def);
      seenIds.add(def.id);
    }
  }

  const filtered = merged.filter((s) => {
    if (includeHidden || s.id === 'general') return true;
    return !hiddenSet.has(`sub:${parentId}::${s.id}`) && !hiddenSet.has(`${parentId}::${s.id}`) && !hiddenSet.has(s.id);
  });

  const orderList = categoryOrder[parentId];
  if (!orderList || orderList.length === 0) return filtered;
  const rank = new Map(orderList.map((id, i) => [id, i]));
  return [...filtered].sort((a, b) => {
    if (a.id === 'general') return -1;
    if (b.id === 'general') return 1;
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return 0;
  });
}

export function isCategoryHidden(
  parentId: string,
  subCategoryId: string | undefined,
  hiddenIds: string[] = []
): boolean {
  const set = new Set(hiddenIds || []);
  if (!subCategoryId) {
    return set.has(`parent:${parentId}`) || set.has(parentId);
  }
  if (subCategoryId === 'general') return false;
  return (
    set.has(`sub:${parentId}::${subCategoryId}`) ||
    set.has(`${parentId}::${subCategoryId}`) ||
    set.has(subCategoryId)
  );
}

// Legacy getCategoryDef (works with parent IDs, sub-category IDs, or custom categories)
export function getCategoryDef(
  categoryId: string,
  customCategories: CustomCategory[] = [],
  customParents: CustomParentCategory[] = [],
  overrides: Record<string, CategoryOverride> = {}
): CategoryDef {
  const resolved = resolveTwoLevelCategory(categoryId, undefined, customCategories, customParents);
  if (resolved.subCategory === 'general') {
    const p = getParentCategoryDef(resolved.category, customParents, overrides);
    return {
      id: p.id,
      groupId: p.id as CategoryGroupId,
      nameBn: p.nameBn,
      nameEn: p.nameEn,
      color: p.color,
      emoji: p.emoji,
      isSystem: p.isSystem,
    };
  }
  const s = getSubCategoryDef(
    resolved.category,
    resolved.subCategory,
    customCategories,
    customParents,
    overrides
  );
  return {
    id: s.id,
    groupId: resolved.category as CategoryGroupId,
    nameBn: s.nameBn,
    nameEn: s.nameEn,
    color: s.color || '#64748B',
    emoji: s.emoji,
    isSystem: s.isSystem,
  };
}

export function getCategoryLabel(
  categoryId: string,
  lang: Language = 'bn',
  customCategories: CustomCategory[] = [],
  customParents: CustomParentCategory[] = [],
  overrides: Record<string, CategoryOverride> = {}
): string {
  const def = getCategoryDef(categoryId, customCategories, customParents, overrides);
  return lang === 'en' ? def.nameEn || def.nameBn : def.nameBn || def.nameEn;
}

export function getCategoryColor(
  categoryId: string,
  customCategories: CustomCategory[] = [],
  customParents: CustomParentCategory[] = [],
  overrides: Record<string, CategoryOverride> = {}
): string {
  return getCategoryDef(categoryId, customCategories, customParents, overrides).color;
}

export function getCategoryGroupLabel(groupId: CategoryGroupId, lang: Language = 'bn'): string {
  const g = GROUP_MAP.get(groupId);
  if (!g) return lang === 'en' ? 'Others' : 'অন্যান্য';
  return lang === 'en' ? g.nameEn : g.nameBn;
}

export function getAllCategories(
  customCategories: CustomCategory[] = [],
  includeSystem = false
): CategoryDef[] {
  const base = includeSystem
    ? BUILTIN_CATEGORIES
    : BUILTIN_CATEGORIES.filter((c) => !c.isSystem);
  const mappedCustom: CategoryDef[] = customCategories.map((c) => ({
    id: c.id,
    groupId: (c.parentId || c.groupId || 'others') as CategoryGroupId,
    nameBn: c.nameBn || c.nameEn,
    nameEn: c.nameEn || c.nameBn,
    color: c.color || '#0F766E',
    emoji: c.emoji,
  }));
  return [...base, ...mappedCustom];
}

export interface TwoLevelSearchResult {
  categoryId: string;
  subCategoryId: string;
  parentDef: ParentCategoryDef;
  subDef: SubCategoryDef;
  score: number;
}

export function searchTwoLevelCategories(
  query: string,
  customCategories: CustomCategory[] = [],
  customParents: CustomParentCategory[] = [],
  overrides: Record<string, CategoryOverride> = {},
  hiddenIds: string[] = [],
  includeSystem = false,
  errandCategories: ErrandCategory[] = []
): TwoLevelSearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const parents = getParentCategories(
    customParents,
    overrides,
    hiddenIds,
    {},
    includeSystem,
    false
  );
  const results: TwoLevelSearchResult[] = [];

  for (const parent of parents) {
    const subs = getSubCategoriesForParent(
      parent.id,
      customCategories,
      customParents,
      overrides,
      hiddenIds,
      {},
      false,
      errandCategories
    );

    const pBn = parent.nameBn.toLowerCase();
    const pEn = parent.nameEn.toLowerCase();
    const pId = parent.id.toLowerCase();
    const parentExact = pBn === q || pEn === q || pId === q;
    const parentStarts = pBn.startsWith(q) || pEn.startsWith(q);
    const parentContains =
      pBn.includes(q) ||
      pEn.includes(q) ||
      pId.includes(q) ||
      (parent.id === 'transport' && 'transport'.includes(q));

    for (const sub of subs) {
      const sBn = sub.nameBn.toLowerCase();
      const sEn = sub.nameEn.toLowerCase();
      const sId = sub.id.toLowerCase();
      const aliases = (sub.aliases || []).map((a) => a.toLowerCase());

      let score = 0;
      if (sBn === q || sEn === q || sId === q || aliases.includes(q)) {
        score = sub.isGeneral ? 95 : 120;
      } else if (
        sBn.startsWith(q) ||
        sEn.startsWith(q) ||
        aliases.some((a) => a.startsWith(q))
      ) {
        score = sub.isGeneral ? 70 : 90;
      } else if (
        sBn.includes(q) ||
        sEn.includes(q) ||
        sId.includes(q) ||
        aliases.some((a) => a.includes(q))
      ) {
        score = sub.isGeneral ? 50 : 75;
      } else if (parentExact || parentStarts || parentContains) {
        score = sub.isGeneral ? (parentExact ? 85 : 60) : (parentExact ? 45 : 30);
      }

      if (score > 0) {
        results.push({
          categoryId: parent.id,
          subCategoryId: sub.id,
          parentDef: parent,
          subDef: sub,
          score,
        });
      }
    }
  }

  return results.sort((a, b) => b.score - a.score);
}

export function searchCategoriesList(
  query: string,
  customCategories: CustomCategory[] = [],
  includeSystem = false
): CategoryDef[] {
  const q = query.trim().toLowerCase();
  if (!q) return getAllCategories(customCategories, includeSystem);
  const twoLevel = searchTwoLevelCategories(query, customCategories, [], {}, [], includeSystem);
  return twoLevel.map((r) => ({
    id: r.subCategoryId === 'general' ? r.categoryId : r.subCategoryId,
    groupId: r.categoryId as CategoryGroupId,
    nameBn: r.subCategoryId === 'general' ? r.parentDef.nameBn : r.subDef.nameBn,
    nameEn: r.subCategoryId === 'general' ? r.parentDef.nameEn : r.subDef.nameEn,
    color: r.subDef.color || r.parentDef.color,
    emoji: r.subDef.emoji || r.parentDef.emoji,
    isSystem: r.parentDef.isSystem,
  }));
}

function normalizeCompareName(raw: string | undefined): string {
  return (raw || '')
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Checks if a note string is just a duplicate of a category or sub-category name
 * (used to keep Note strictly optional/separate and clear old auto-filled category names).
 */
export function isNoteSameAsCategoryName(
  note: string | undefined,
  categoryId: string,
  subCategoryId?: string,
  customCategories: CustomCategory[] = [],
  customParents: CustomParentCategory[] = [],
  overrides: Record<string, CategoryOverride> = {}
): boolean {
  const normNote = normalizeCompareName(note);
  if (!normNote) return false;

  const { category, subCategory } = resolveTwoLevelCategory(
    categoryId,
    subCategoryId,
    customCategories,
    customParents
  );
  const parentDef = getParentCategoryDef(category, customParents, overrides);
  const subDef = getSubCategoryDef(category, subCategory, customCategories, customParents, overrides);

  const candidates = new Set<string>([
    normalizeCompareName(parentDef.nameBn),
    normalizeCompareName(parentDef.nameEn),
    normalizeCompareName(subDef.nameBn),
    normalizeCompareName(subDef.nameEn),
    normalizeCompareName(`${parentDef.nameBn} ${subDef.nameBn}`),
    normalizeCompareName(`${parentDef.nameEn} ${subDef.nameEn}`),
  ]);

  // Also check legacy flat category names that mapped to this pair or subCategory
  for (const legacy of LEGACY_FLAT_CATEGORY_NAMES) {
    const mapped = LEGACY_FLAT_TO_TWO_LEVEL[legacy.id];
    if (
      mapped &&
      mapped.category === category &&
      (mapped.subCategory === subCategory || subCategory === 'general')
    ) {
      candidates.add(normalizeCompareName(legacy.bn));
      candidates.add(normalizeCompareName(legacy.en));
    }
  }

  for (const al of subDef.aliases || []) {
    if (
      al.includes('ভাড়া') ||
      al.toLowerCase().includes('fare') ||
      al === 'খাবার' ||
      al === 'যাতায়াত' ||
      al === 'বিল'
    ) {
      candidates.add(normalizeCompareName(al));
    }
  }

  return candidates.has(normNote);
}

/**
 * Detects a likely specific (category, subCategory) from an expense's note when
 * it sits in 'others' (used for one-tap suggestion chips in ExpensesView).
 */
export function detectSuggestedCategoryFromNote(
  note: string | undefined,
  customCategories: CustomCategory[] = [],
  customParents: CustomParentCategory[] = []
): { category: string; subCategory: string } | null {
  const raw = (note || '').trim().toLowerCase();
  if (!raw || raw.length < 2) return null;

  const matches = searchTwoLevelCategories(raw, customCategories, customParents, {}, [], false)
    .filter((m) => m.categoryId !== 'others' && m.categoryId !== 'savings');

  if (matches.length > 0 && matches[0].score >= 70) {
    return { category: matches[0].categoryId, subCategory: matches[0].subCategoryId };
  }

  // Try token-by-token matching for multi-word notes
  const words = raw.split(/[\s,.\-+/]+/).filter((w) => w.length >= 2);
  let best: TwoLevelSearchResult | null = null;
  for (const w of words) {
    const tokenMatches = searchTwoLevelCategories(w, customCategories, customParents, {}, [], false)
      .filter((m) => m.categoryId !== 'others' && m.categoryId !== 'savings' && !m.subDef.isGeneral);
    if (tokenMatches.length > 0 && (!best || tokenMatches[0].score > best.score)) {
      best = tokenMatches[0];
    }
  }
  if (best && best.score >= 75) {
    return { category: best.categoryId, subCategory: best.subCategoryId };
  }
  return null;
}

// Legacy compatibility constants
export const CATEGORIES: string[] = ['food', 'transport', 'bills', 'personal', 'others'];
export const ALL_CATEGORIES: string[] = BUILTIN_CATEGORIES.map((c) => c.id);

export const CATEGORY_COLORS: Record<string, string> = {
  ...Object.fromEntries(PARENT_CATEGORIES.map((p) => [p.id, p.color])),
  ...Object.fromEntries(BUILTIN_CATEGORIES.map((c) => [c.id, c.color])),
};

// Built-in Income Sources
export interface IncomeSourceDef {
  id: string;
  nameBn: string;
  nameEn: string;
  color: string;
}

export const INCOME_SOURCES: IncomeSourceDef[] = [
  { id: 'pocket_money', nameBn: 'পকেট মানি', nameEn: 'Pocket Money', color: '#0F766E' },
  { id: 'tuition', nameBn: 'টিউশনি', nameEn: 'Tuition', color: '#0284C7' },
  { id: 'scholarship', nameBn: 'স্কলারশিপ', nameEn: 'Scholarship', color: '#2563EB' },
  { id: 'freelancing', nameBn: 'ফ্রিল্যান্সিং', nameEn: 'Freelancing', color: '#7C3AED' },
  { id: 'from_home', nameBn: 'বাড়ি থেকে পাঠানো', nameEn: 'Sent from Home', color: '#D97706' },
  { id: 'bazar_leftover', nameBn: 'বাজারের বাকি টাকা', nameEn: 'Bazar Leftover', color: '#059669' },
  { id: 'debt_return', nameBn: 'দেনা ফেরত', nameEn: 'Debt Return', color: '#DB2777' },
  { id: 'others', nameBn: 'অন্যান্য', nameEn: 'Others', color: '#64748B' },
];

const INCOME_SOURCE_LEGACY_MAP: Record<string, string> = {
  'পকেট মানি': 'pocket_money',
  'হাতখরচ': 'pocket_money',
  'হাতখরচ / আয়': 'pocket_money',
  'Pocket money / Extra income': 'pocket_money',
  টিউশনি: 'tuition',
  'টিউশনি / হাতখরচ': 'tuition',
  'Tuition / Pocket money': 'tuition',
  স্কলারশিপ: 'scholarship',
  ফ্রিল্যান্সিং: 'freelancing',
  'বাড়ি থেকে পাঠানো': 'from_home',
  'বাজারের বাকি টাকা': 'bazar_leftover',
  'Bazar Leftover': 'bazar_leftover',
  'দেনা ফেরত': 'debt_return',
  'Debt Repayment': 'debt_return',
  অন্যান্য: 'others',
};

export function normalizeIncomeSource(raw?: string): string {
  if (!raw || !raw.trim()) return 'pocket_money';
  const trimmed = raw.trim();
  return INCOME_SOURCE_LEGACY_MAP[trimmed] || trimmed;
}

export function getIncomeSourceLabel(raw: string | undefined, lang: Language = 'bn'): string {
  const norm = normalizeIncomeSource(raw);
  const found = INCOME_SOURCES.find((s) => s.id === norm);
  if (found) return lang === 'en' ? found.nameEn : found.nameBn;
  return raw?.trim() || (lang === 'en' ? 'Pocket Money' : 'পকেট মানি');
}

export function getIncomeSourceColor(raw?: string): string {
  const norm = normalizeIncomeSource(raw);
  return INCOME_SOURCES.find((s) => s.id === norm)?.color || '#0F766E';
}
