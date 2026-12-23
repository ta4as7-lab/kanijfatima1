import { BUILTIN_SUBCATEGORIES, PARENT_CATEGORIES } from './categories';

export interface OfflineKeywordSeed {
  terms: string[];
  canonical: string;
  parentId: string;
  subId: string;
  priority?: number;
}

const RAW_OFFLINE_SEEDS: OfflineKeywordSeed[] = [
  // =========================================================================
  // Food -> Tea & Coffee
  // =========================================================================
  {
    terms: ['coffee', 'cofi', 'cofee', 'coffe', 'kofi', 'kafi', 'coffie', 'capuccino', 'cappuccino', 'latte', 'espresso', 'কফি'],
    canonical: 'Coffee',
    parentId: 'food',
    subId: 'tea_coffee',
    priority: 10,
  },
  {
    terms: ['tea', 'cha', 'chaa', 'chay', 'chayer', 'rong cha', 'milk tea', 'green tea', 'চা', 'রং চা', 'দুধ চা'],
    canonical: 'Cha',
    parentId: 'food',
    subId: 'tea_coffee',
    priority: 10,
  },
  {
    terms: ['cold coffee', 'iced coffee', 'milkshake', 'lassi', 'borhani', 'juice', 'জুস', 'লাচ্ছি', 'বোরহানি'],
    canonical: 'Drink',
    parentId: 'food',
    subId: 'tea_coffee',
    priority: 8,
  },

  // =========================================================================
  // Food -> Breakfast / Snacks
  // =========================================================================
  {
    terms: ['ruti', 'roti', 'রুটি'],
    canonical: 'Ruti',
    parentId: 'food',
    subId: 'breakfast_snacks',
    priority: 10,
  },
  {
    terms: ['paratha', 'porota', 'parota', 'পরোটা'],
    canonical: 'Paratha',
    parentId: 'food',
    subId: 'breakfast_snacks',
    priority: 10,
  },
  {
    terms: ['dim', 'deem', 'egg', 'eggs', 'omlette', 'omelette', 'ডিম'],
    canonical: 'Dim',
    parentId: 'food',
    subId: 'breakfast_snacks',
    priority: 10,
  },
  {
    terms: ['bread', 'pauruti', 'paoruti', 'loaf', 'পাউরুটি', 'ব্রেড'],
    canonical: 'Bread',
    parentId: 'food',
    subId: 'breakfast_snacks',
    priority: 9,
  },
  {
    terms: ['nasta', 'nashta', 'breakfast', 'snack', 'snacks', 'snaks', 'snak', 'brekfast', 'breakfst', 'নাস্তা'],
    canonical: 'Nasta',
    parentId: 'food',
    subId: 'breakfast_snacks',
    priority: 9,
  },
  {
    terms: ['singara', 'shingara', 'samosa', 'somucha', 'puri', 'jilapi', 'পিঠা', 'pitha', 'সিঙ্গারা', 'সমুচা', 'পুরি'],
    canonical: 'Singara',
    parentId: 'food',
    subId: 'breakfast_snacks',
    priority: 9,
  },
  {
    terms: ['fuchka', 'fuska', 'phuchka', 'chotpoti', 'chatpati', 'velpuri', 'ফুচকা', 'চটপটি'],
    canonical: 'Fuchka',
    parentId: 'food',
    subId: 'breakfast_snacks',
    priority: 9,
  },
  {
    terms: ['biscuit', 'biskut', 'biscuits', 'cake', 'muri', 'chanachur', 'chips', 'chocolate', 'বিস্কুট', 'কেক', 'চানাচুর', 'মুড়ি', 'চিপস'],
    canonical: 'Snacks',
    parentId: 'food',
    subId: 'breakfast_snacks',
    priority: 8,
  },

  // =========================================================================
  // Food -> Fast Food & Meals / Canteen
  // =========================================================================
  {
    terms: ['biryani', 'biriyani', 'birani', 'kacchi', 'tehari', 'teheri', 'khichuri', 'khicuri', 'পোলাও', 'polao', 'বিরিয়ানি', 'কাচ্চি', 'তেহারি', 'খিচুড়ি'],
    canonical: 'Biryani',
    parentId: 'food',
    subId: 'fast_food',
    priority: 9,
  },
  {
    terms: ['burger', 'pizza', 'sandwich', 'shawarma', 'shorma', 'roll', 'fried chicken', 'pasta', 'noodles', 'নুডুলস', 'বার্গার', 'পিজ্জা', 'শর্মা'],
    canonical: 'Fast Food',
    parentId: 'food',
    subId: 'fast_food',
    priority: 9,
  },
  {
    terms: ['lunch', 'luch', 'dinner', 'dinneer', 'diner', 'meal', 'bhat', 'vhat', 'canteen', 'khana', 'khabar', 'hotel', 'দুপুরের খাবার', 'রাতের খাবার', 'ভাত', 'ক্যান্টিন', 'হোটেল'],
    canonical: 'Meal',
    parentId: 'food',
    subId: 'canteen',
    priority: 8,
  },
  {
    terms: ['tiffin', 'kids tiffin', 'টিফিন'],
    canonical: 'Tiffin',
    parentId: 'food',
    subId: 'kids_tiffin',
    priority: 9,
  },

  // =========================================================================
  // Food -> Groceries (Bazar staples, vegetables, fish, meat, dairy)
  // =========================================================================
  {
    terms: ['chal', 'chaal', 'rice', 'miniket', 'najirshail', 'nazirshail', 'চাল'],
    canonical: 'Chal',
    parentId: 'food',
    subId: 'groceries',
    priority: 10,
  },
  {
    terms: ['dal', 'daal', 'lentil', 'lentils', 'mosur', 'masoor', 'mug dal', 'ডাল', 'মসুর'],
    canonical: 'Dal',
    parentId: 'food',
    subId: 'groceries',
    priority: 10,
  },
  {
    terms: ['alu', 'aloo', 'potato', 'potatoes', 'আলু'],
    canonical: 'Alu',
    parentId: 'food',
    subId: 'groceries',
    priority: 10,
  },
  {
    terms: ['peyaj', 'piyaj', 'piaj', 'peaj', 'onion', 'onions', 'পেঁয়াজ', 'পেয়াজ', 'পিঁয়াজ'],
    canonical: 'Peyaj',
    parentId: 'food',
    subId: 'groceries',
    priority: 10,
  },
  {
    terms: ['tomato', 'tomatoes', 'tomatos', 'টমেটো'],
    canonical: 'Tomatoes',
    parentId: 'food',
    subId: 'groceries',
    priority: 10,
  },
  {
    terms: ['roshun', 'rosun', 'garlic', 'রসুন'],
    canonical: 'Roshun',
    parentId: 'food',
    subId: 'groceries',
    priority: 9,
  },
  {
    terms: ['ada', 'ginger', 'আদা'],
    canonical: 'Ada',
    parentId: 'food',
    subId: 'groceries',
    priority: 9,
  },
  {
    terms: ['morich', 'marich', 'chili', 'chilli', 'মরিচ', 'কাঁচা মরিচ'],
    canonical: 'Morich',
    parentId: 'food',
    subId: 'groceries',
    priority: 9,
  },
  {
    terms: ['mach', 'maach', 'fish', 'ilish', 'hilsa', 'rui', 'katla', 'pangash', 'tilapia', 'chingri', 'মাছ', 'ইলিশ', 'চিংড়ি'],
    canonical: 'Mach',
    parentId: 'food',
    subId: 'groceries',
    priority: 10,
  },
  {
    terms: ['murgi', 'morgi', 'murg', 'chicken', 'broiler', 'sonali', 'মুরগি'],
    canonical: 'Murgi',
    parentId: 'food',
    subId: 'groceries',
    priority: 10,
  },
  {
    terms: ['goru', 'beef', 'mangsho', 'mangso', 'meat', 'mutton', 'khashi', 'গরুর মাংস', 'মাংস', 'খাসি'],
    canonical: 'Meat',
    parentId: 'food',
    subId: 'groceries',
    priority: 10,
  },
  {
    terms: ['dudh', 'dud', 'milk', 'powder milk', 'দই', 'doi', 'yogurt', 'দুধ'],
    canonical: 'Milk',
    parentId: 'food',
    subId: 'groceries',
    priority: 10,
  },
  {
    terms: ['tel', 'oil', 'soybean', 'soyabean', 'mustard oil', 'sorishar tel', 'সয়াবিন তেল', 'তেল'],
    canonical: 'Oil',
    parentId: 'food',
    subId: 'groceries',
    priority: 9,
  },
  {
    terms: ['chini', 'sugar', 'lobon', 'labon', 'salt', 'ata', 'aata', 'moyda', 'flour', 'মসলা', 'mosla', 'চিনি', 'লবণ', 'আটা', 'ময়দা'],
    canonical: 'Groceries',
    parentId: 'food',
    subId: 'groceries',
    priority: 8,
  },
  {
    terms: ['sobji', 'shobji', 'shak', 'vegetable', 'vegetables', 'veggies', 'bazar', 'bajar', 'grocery', 'groceries', 'begun', 'potol', 'lau', 'kumra', 'fulkopi', 'badhakopi', 'শাক', 'সবজি', 'বাজার', 'বেগুন', 'মুদি'],
    canonical: 'Bazar',
    parentId: 'food',
    subId: 'groceries',
    priority: 9,
  },
  {
    terms: ['fol', 'fruit', 'fruits', 'kola', 'banana', 'mango', 'aam', 'apple', 'apel', 'orange', 'komola', 'কলা', 'আম', 'আপেল', 'ফল'],
    canonical: 'Fruits',
    parentId: 'food',
    subId: 'groceries',
    priority: 8,
  },

  // =========================================================================
  // Transport
  // =========================================================================
  {
    terms: ['rickshaw', 'ricsa', 'ricsha', 'riksha', 'rikshaw', 'ricksha', 'rickshw', 'rick', 'রিকশা', 'রিক্সা', 'রিশকা'],
    canonical: 'Rickshaw',
    parentId: 'transport',
    subId: 'rickshaw',
    priority: 10,
  },
  {
    terms: ['cng', 'সিএনজি', 'সি এন জি'],
    canonical: 'CNG',
    parentId: 'transport',
    subId: 'cng',
    priority: 10,
  },
  {
    terms: ['auto', 'oto', 'easybike', 'easy bike', 'অটো', 'ইজিবাইক', 'টমটম'],
    canonical: 'Auto',
    parentId: 'transport',
    subId: 'auto',
    priority: 10,
  },
  {
    terms: ['bus', 'bas', 'bus fare', 'বাস', 'বাস ভাড়া'],
    canonical: 'Bus',
    parentId: 'transport',
    subId: 'bus',
    priority: 10,
  },
  {
    terms: ['train', 'metro', 'metrorail', 'mrt', 'rail', 'ট্রেন', 'মেট্রো', 'মেট্রোরেল', 'রেল'],
    canonical: 'Train',
    parentId: 'transport',
    subId: 'train',
    priority: 10,
  },
  {
    terms: ['launch', 'lonch', 'ferry', 'boat', 'nouka', 'লঞ্চ', 'নৌকা', 'ফেরি', 'ট্রলার'],
    canonical: 'Launch',
    parentId: 'transport',
    subId: 'launch',
    priority: 10,
  },
  {
    terms: ['uber', 'pathao', 'indrive', 'obhai', 'ride', 'cab', 'bike', 'taxi', 'উবার', 'পাঠাও', 'বাইক', 'রাইড'],
    canonical: 'Pathao',
    parentId: 'transport',
    subId: 'ride_share',
    priority: 10,
  },
  {
    terms: ['petrol', 'octane', 'diesel', 'fuel', 'mobil', 'জ্বালানি', 'পেট্রোল', 'অকটেন', 'ডিজেল'],
    canonical: 'Fuel',
    parentId: 'transport',
    subId: 'fuel',
    priority: 10,
  },
  {
    terms: ['ticket', 'home trip', 'bari jawa', 'টিকিট', 'ভাড়া', 'vara', 'bhara'],
    canonical: 'Fare',
    parentId: 'transport',
    subId: 'general',
    priority: 7,
  },

  // =========================================================================
  // Stay
  // =========================================================================
  {
    terms: ['house rent', 'basha vara', 'basa bhara', 'hostel', 'rent', 'rentt', 'seat rent', 'বাসা ভাড়া', 'হোস্টেল', 'সিট ভাড়া'],
    canonical: 'House Rent',
    parentId: 'stay',
    subId: 'hostel_rent',
    priority: 10,
  },
  {
    terms: ['mess', 'mess bill', 'mes', 'dining', 'মেস', 'মেস বিল'],
    canonical: 'Mess Bill',
    parentId: 'stay',
    subId: 'mess_bill',
    priority: 10,
  },
  {
    terms: ['gas', 'gash', 'cylinder', 'silindar', 'lpg', 'গ্যাস', 'সিলিন্ডার'],
    canonical: 'Gas Cylinder',
    parentId: 'stay',
    subId: 'gas_cylinder',
    priority: 10,
  },

  // =========================================================================
  // Bills & Communication
  // =========================================================================
  {
    terms: ['mobile', 'mobail', 'sim', 'grameenphone', 'robi', 'banglalink', 'airtel', 'teletalk', 'মোবাইল'],
    canonical: 'Mobile',
    parentId: 'bills',
    subId: 'internet_talktime',
    priority: 10,
  },
  {
    terms: ['recharge', 'rechage', 'rechrge', 'flexiload', 'flexi', 'topup', 'talktime', 'minute', 'mb', 'data', 'রিচার্জ', 'ফ্লেক্সিলোড', 'টকটাইম', 'মিনিট'],
    canonical: 'Recharge',
    parentId: 'bills',
    subId: 'internet_talktime',
    priority: 10,
  },
  {
    terms: ['internet', 'internat', 'internt', 'wifi', 'broadband', 'net', 'ওয়াইফাই', 'ইন্টারনেট', 'নেট বিল'],
    canonical: 'Internet',
    parentId: 'bills',
    subId: 'internet_talktime',
    priority: 10,
  },
  {
    terms: ['electricity', 'elctricity', 'eletricity', 'current', 'bijli', 'desco', 'dpdc', 'nesco', 'pdb', 'polli biddut', 'কারেন্ট', 'বিদ্যুৎ', 'বিদ্যুৎ বিল'],
    canonical: 'Electricity',
    parentId: 'bills',
    subId: 'electricity',
    priority: 10,
  },
  {
    terms: ['wasa', 'water bill', 'pani', 'titas', 'gas bill', 'পানির বিল', 'গ্যাস বিল', 'ওয়াসা', 'তিতাস'],
    canonical: 'Water & Gas Bill',
    parentId: 'bills',
    subId: 'water_gas',
    priority: 10,
  },

  // =========================================================================
  // Health
  // =========================================================================
  {
    terms: ['medicine', 'medisin', 'medicin', 'medicen', 'oushudh', 'oshudh', 'osudh', 'pharmacy', 'tablet', 'syrup', 'napa', 'tablet', 'ওষুধ', 'মেডিসিন', 'ফার্মেসি'],
    canonical: 'Medicine',
    parentId: 'health',
    subId: 'medicine',
    priority: 10,
  },
  {
    terms: ['doctor', 'docter', 'doctr', 'daktar', 'dr', 'visit', 'ডাক্তার', 'ভিজিট'],
    canonical: 'Doctor',
    parentId: 'health',
    subId: 'doctor_fee',
    priority: 10,
  },
  {
    terms: ['xray', 'blood test', 'diagnostic', 'pathology', 'ecg', 'ডায়াগনস্টিক', 'রক্ত পরীক্ষা', 'টেস্ট'],
    canonical: 'Medical Test',
    parentId: 'health',
    subId: 'medical_tests',
    priority: 9,
  },
  {
    terms: ['hospital', 'clinic', 'treatment', 'হাসপাতাল', 'ক্লিনিক', 'চিকিৎসা'],
    canonical: 'Treatment',
    parentId: 'health',
    subId: 'treatment',
    priority: 9,
  },

  // =========================================================================
  // Education
  // =========================================================================
  {
    terms: ['tuition', 'tuision', 'tution', 'school fee', 'college fee', 'university fee', 'টিউশন', 'বেতন', 'স্কুল ফি'],
    canonical: 'Tuition',
    parentId: 'education',
    subId: 'tuition_fee',
    priority: 10,
  },
  {
    terms: ['coaching', 'batch', 'কোচিং', 'ব্যাচ'],
    canonical: 'Coaching',
    parentId: 'education',
    subId: 'coaching_fee',
    priority: 10,
  },
  {
    terms: ['book', 'books', 'boi', 'বই'],
    canonical: 'Books',
    parentId: 'education',
    subId: 'books',
    priority: 10,
  },
  {
    terms: ['pen', 'khata', 'pencil', 'notebook', 'stationery', 'stationary', 'খাতা', 'কলম', 'পেন্সিল', 'স্টেশনারি'],
    canonical: 'Stationery',
    parentId: 'education',
    subId: 'stationery',
    priority: 10,
  },
  {
    terms: ['photocopy', 'print', 'printing', 'xerox', 'scan', 'ফটোকপি', 'প্রিন্ট'],
    canonical: 'Photocopy',
    parentId: 'education',
    subId: 'photocopy_print',
    priority: 10,
  },
  {
    terms: ['exam', 'exam fee', 'admission', 'form', 'পরীক্ষার ফি', 'ভর্তি', 'ফর্ম'],
    canonical: 'Exam Fee',
    parentId: 'education',
    subId: 'exam_fee',
    priority: 9,
  },
  {
    terms: ['notes', 'guide', 'sheet', 'নোট', 'গাইড', 'শীট'],
    canonical: 'Notes & Guide',
    parentId: 'education',
    subId: 'notes_guides',
    priority: 9,
  },

  // =========================================================================
  // Personal
  // =========================================================================
  {
    terms: ['haircut', 'hair cut', 'salon', 'selun', 'shave', 'barber', 'চুল কাটা', 'সেলুন', 'শেভ'],
    canonical: 'Haircut',
    parentId: 'personal',
    subId: 'salon',
    priority: 10,
  },
  {
    terms: ['laundry', 'iron', 'istri', 'dhopa', 'লন্ড্রি', 'ইস্ত্রি', 'ধোপা'],
    canonical: 'Laundry',
    parentId: 'personal',
    subId: 'laundry',
    priority: 10,
  },
  {
    terms: ['soap', 'saban', 'shaban', 'shampoo', 'toothpaste', 'brush', 'detergent', 'surf', 'wheel', 'harpic', 'tissue', 'perfume', 'attar', 'সাবান', 'শ্যাম্পু', 'পেস্ট', 'ডিটারজেন্ট', 'টিস্যু'],
    canonical: 'Toiletries',
    parentId: 'personal',
    subId: 'toiletries',
    priority: 10,
  },
  {
    terms: ['shirt', 'pant', 'panjabi', 'saree', 'dress', 'shoe', 'shoes', 'juta', 'jama', 'kapoor', 'kapor', 'clothes', 'জামা', 'কাপড়', 'জুতা', 'পাঞ্জাবি', 'শার্ট'],
    canonical: 'Clothes',
    parentId: 'personal',
    subId: 'clothes',
    priority: 10,
  },
  {
    terms: ['shopping', 'shoping', 'shooping', 'market', 'কেনাকাটা', 'শপিং'],
    canonical: 'Shopping',
    parentId: 'personal',
    subId: 'shopping',
    priority: 9,
  },

  // =========================================================================
  // Home & Repair
  // =========================================================================
  {
    terms: ['repair', 'mistri', 'plumber', 'electrician', 'mechanic', 'servicing', 'মেরামত', 'মিস্ত্রি', 'ঠিক করা'],
    canonical: 'Repair',
    parentId: 'home_repair',
    subId: 'repair',
    priority: 9,
  },
  {
    terms: ['hardware', 'tools', 'bulb', 'switch', 'fan', 'wire', 'বাল্ব', 'সুইচ', 'হার্ডওয়্যার'],
    canonical: 'Hardware',
    parentId: 'home_repair',
    subId: 'hardware',
    priority: 8,
  },
  {
    terms: ['furniture', 'chair', 'table', 'bed', 'আসবাব', 'চেয়ার', 'টেবিল'],
    canonical: 'Furniture',
    parentId: 'home_repair',
    subId: 'furniture_tools',
    priority: 8,
  },

  // =========================================================================
  // Social & Entertainment
  // =========================================================================
  {
    terms: ['treat', 'party', 'ট্রিট', 'পার্টি'],
    canonical: 'Treat',
    parentId: 'social',
    subId: 'treating_friends',
    priority: 9,
  },
  {
    terms: ['hangout', 'tour', 'outing', 'adda', 'picnic', 'আড্ডা', 'ঘোরাঘুরি', 'ট্যুর'],
    canonical: 'Hangout',
    parentId: 'social',
    subId: 'hangouts',
    priority: 9,
  },
  {
    terms: ['movie', 'cinema', 'cineplex', 'netflix', 'মুভি', 'সিনেমা'],
    canonical: 'Movie',
    parentId: 'social',
    subId: 'movies',
    priority: 9,
  },
  {
    terms: ['gift', 'present', 'birthday', 'bouquet', 'উপহার', 'গিফট'],
    canonical: 'Gift',
    parentId: 'social',
    subId: 'gifts',
    priority: 9,
  },
  {
    terms: ['charity', 'sadaqah', 'sadka', 'zakat', 'donation', 'দান', 'সদকা', 'যাকাত', 'ভিক্ষা'],
    canonical: 'Charity',
    parentId: 'social',
    subId: 'charity',
    priority: 9,
  },

  // =========================================================================
  // Tech
  // =========================================================================
  {
    terms: ['charger', 'cable', 'earphone', 'headphone', 'earbuds', 'mouse', 'keyboard', 'powerbank', 'gadget', 'চার্জার', 'হেডফোন', 'কেবল', 'মাউস'],
    canonical: 'Gadget',
    parentId: 'tech',
    subId: 'gadgets',
    priority: 9,
  },
  {
    terms: ['software', 'subscription', 'app', 'icloud', 'google one', 'youtube', 'spotify', 'সাবস্ক্রিপশন', 'অ্যাপ'],
    canonical: 'Subscription',
    parentId: 'tech',
    subId: 'software',
    priority: 9,
  },

  // =========================================================================
  // Others
  // =========================================================================
  {
    terms: ['emergency', 'জরুরি'],
    canonical: 'Emergency',
    parentId: 'others',
    subId: 'emergency',
    priority: 8,
  },
  {
    terms: ['missing', 'lost', 'হারানো'],
    canonical: 'Missing Money',
    parentId: 'others',
    subId: 'missing_money',
    priority: 8,
  },
];

const validParentIds = new Set(PARENT_CATEGORIES.map((p) => p.id));
const validSubPairs = new Set(
  BUILTIN_SUBCATEGORIES.map((s) => `${s.parentId}::${s.id}`)
);
for (const p of PARENT_CATEGORIES) {
  validSubPairs.add(`${p.id}::general`);
}

export const OFFLINE_SEED_KEYWORDS: OfflineKeywordSeed[] = RAW_OFFLINE_SEEDS.filter(
  (seed) => {
    const ok =
      validParentIds.has(seed.parentId) &&
      validSubPairs.has(`${seed.parentId}::${seed.subId}`);
    if (!ok && typeof import.meta !== 'undefined' && import.meta.env?.DEV) {
      console.warn(
        `[offlineKeywords] Skipping invalid category seed: ${seed.parentId}::${seed.subId} (${seed.canonical})`
      );
    }
    return ok;
  }
);

/**
 * Plain-English words used ONLY for offline spelling correction (never for categories).
 */
export const SEED_WORDS: readonly string[] = [
  'envelope',
  'pencil',
  'eraser',
  'notebook',
  'marker',
  'stapler',
  'scissors',
  'folder',
  'file',
  'paper',
  'chocolate',
  'biscuit',
  'juice',
  'beverage',
  'pasta',
  'noodles',
  'burger',
  'sandwich',
  'shampoo',
  'soap',
  'toothpaste',
  'towel',
  'shirt',
  'shoes',
  'polish',
  'repair',
  'battery',
  'charger',
  'cable',
  'headphone',
  'medicine',
  'bandage',
  'ticket',
  'gift',
  'birthday',
  'treat',
  'party',
  'parcel',
  'courier',
  'photocopy',
  'printing',
  'recharge',
  'internet',
  'electricity',
];

