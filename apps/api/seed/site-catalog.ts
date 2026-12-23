// Site catalogue (SEED_CATALOG=site): the real items and on-hand quantities from the site's stock sheets,
// replacing the 200 demo items. Sources:
//   • Cleaning supplies and maintenance spare parts — warehouse count of 20-12-2026 ("الكمية الحالية").
//   • Hospitality consumables — hospitality store count of 30-11-2026 ("الكمية المتوفرة").
// Prices are not in the sources: standard cost is 0 until the first priced receipt.
import type { CategoryDef, ItemRow } from "./catalog.ts";

/** [name_ar, name_en, uom, qty on hand] */
type SiteRow = [string, string, string, number];

const CLEANING_CHEM: SiteRow[] = [
  ["أف جي 11 - صابون سائل فاخر معطر لليدين 5 لتر", "FG11 Perfumed Liquid Luxury Hand Wash 5 Ltr", "EA", 4],
  ["أف جي 7 - منظف متعدد الاستخدامات مضاد للبكتيريا 5 لتر", "FG7 Bactericidal Multi-purpose Cleaner Jerrycan 5 Ltr", "EA", 2],
  ["أف جي 12 - منظف الزجاج 5 لتر", "FG12 Glass Cleaner Jerrycan 5 Ltr", "EA", 1],
  ["أف جي 6 - منظف ومزيل للروائح", "FG6 Cleaner & Deodoriser", "EA", 6],
  ["كيه جي 3 - منظف متعدد الاستخدامات 5 لتر", "KG3 Multi Purpose Manual Cleaning Detergent Jerrycan 5 Ltr", "EA", 3],
  ["أف جي 9 - منظف أسطح مضاد للجراثيم 5 لتر", "FG9 Citrus Multi-Surface & Bactericidal Cleaner Jerrycan 5 L", "EA", 3],
  ["أف جي 14 - شامبو سجاد إكستراكشن 5 لتر", "FG14 Extraction Carpet Shampoo Jerrycan 5 Ltr", "EA", 1],
  ["أف جي 15 - شامبو سجاد دراي فوم 5 لتر", "FG15 Dri Foam Carpet Shampoo 5 Ltr", "EA", 4],
  ["أر جي 6 - منظف مراحيض عالي الكفاءة 750 مل", "RG6 Heavy Duty Toilet Cleaner 750 ml", "EA", 44],
  ["كيه جي 9 بلس - منظف وملمع الستانلس ستيل 250 مل", "KG9 plus SS Cleaner & Polish 250 ml", "EA", 20],
  ["أر جي 4 - ملمع الأثاث 900 مل", "RG4 Furniture Polish 900 ml", "EA", 11],
  ["أف جي 5 - فابريك فريش 5 لتر", "FG5 Fabric Fresh Jerrycan 5 Ltr", "EA", 4],
  ["بروتيكت بلس - جل صحي لليدين مع مرطب 5 لتر", "Protect Plus Hygienic Hand Gel with Moisturiser 5 Ltr", "EA", 6],
  ["معطر جو برائحة نسيم الزهور 75 مل", "RezaHygiene Air Freshener Floral Breeze 75 ml", "CTN", 4],
  ["معطر جو برائحة الحمضيات المنعشة 75 مل", "RezaHygiene Air Freshener Zesty Fresh 75 ml", "CTN", 3],
];
const CLEANING_PAPER: SiteRow[] = [
  ["مناديل فاين (6 علب / 6 ربطات مناديل بيضاء معقمة)", "Fine tissues (6 boxes / 6 bundles, sterile white)", "CTN", 3],
  ["لفة مناديل أوتوكت إيكو بلس 150 متر طبقتين (12 لفة للكرتون)", "Autocut Eco Plus towel roll 150 m 2-ply (12 per carton)", "CTN", 9],
  ["لفة مناديل أوتوكت إيكو بلس 150 متر طبقتين (6 لفات للكرتون)", "Autocut Eco Plus towel roll 150 m 2-ply (6 per carton)", "CTN", 11],
  ["أغطية مقاعد حمامات للاستخدام مرة واحدة (250 قطعة/علبة)", "Paper toilet seat covers (250 sheets/pack)", "EA", 48],
];
const CLEANING_TOOLS: SiteRow[] = [
  ["قفازات الفينيل الواقية - شفاف (100 / علبة)", "Protect Clear Vinyl Gloves (100/pack)", "BOX", 26],
  ["كمامات طبية (50 / علبة)", "Disposable Protective Mask (New Sense, 50/pack)", "BOX", 22],
  ["سلك بالإسفنج موج", "Tough Scrub", "PKT", 15],
  ["فوطة تنظيف مايكروفايبر 40×40 سم - أخضر", "Jumbo Terry Microfiber 40 x 40 cm Green", "EA", 10],
  ["فوطة تنظيف مايكروفايبر 40×40 سم - أزرق", "Jumbo Terry Microfiber 40 x 40 cm Blue", "EA", 10],
  ["فوطة تنظيف مايكروفايبر 40×40 سم - أصفر", "Jumbo Terry Microfiber 40 x 40 cm Yellow", "EA", 10],
  ["فوطة تنظيف مايكروفايبر 40×40 سم - أحمر", "Jumbo Terry Microfiber 40 x 40 cm Red", "EA", 10],
  ["ممسحة كنتاكي حمراء 560 جم", "Kentucky Mop Red 560 g", "EA", 3],
];

const HOSP_DRINKS: SiteRow[] = [
  ["شاي أحمر (عبوة 100 كيس)", "Black tea (100 bags)", "PCK", 14],
  ["شاي أحمر تلقيمة (12 × 400 جرام)", "Loose black tea (12 x 400 g)", "PCK", 41],
  ["قهوة سريعة التحضير (30 مغلف × 20 جرام)", "Instant coffee (30 sachets x 20 g)", "BAG", 5],
  ["حبوب قهوة مختصة 1 كيلو", "Specialty coffee beans 1 kg", "BAG", 22],
  ["قهوة سعودية مطحونة ناعم حمس متوسط 1 كيلو", "Saudi coffee, fine ground, medium roast 1 kg", "BAG", 8],
  ["هيل فاخر 250 جرام", "Premium cardamom 250 g", "BAG", 5],
  ["مسمار (قرنفل) 100 جرام", "Cloves 100 g", "BAG", 1],
  ["زعفران 10 جرام", "Saffron 10 g", "PCK", 3],
  ["زنجبيل مطحون 1 كيلو", "Ground ginger 1 kg", "BAG", 2],
];
const HOSP_FOOD: SiteRow[] = [
  ["حليب طويل الأجل كامل الدسم 1 لتر", "Long-life full-cream milk 1 L", "PCK", 11],
  ["حليب مبخر (10 مغلفات × 15 جرام)", "Evaporated milk portions (10 x 15 g)", "BDL", 15],
  ["أصابع سكر أبيض (كرتون 1000 مغلف × 5 جرام)", "White sugar sticks (1000 x 5 g)", "CTN", 7],
  ["سكر ناعم 5 كيلو", "Fine white sugar 5 kg", "BAG", 4],
  ["تمر سكري / خلاص 500 جرام", "Dates (Sukkari / Khalas) 500 g", "PCK", 12],
];
const HOSP_WATER: SiteRow[] = [
  ["مياه شرب 330 مل (كرتون 40 عبوة)", "Drinking water 330 ml (carton of 40)", "CTN", 248],
  ["مياه شرب 15 لتر (استخدام واحد)", "Drinking water 15 L (single use)", "VIAL", 33],
  ["مياه شرب زجاجية 250 مل (24 عبوة)", "Glass-bottled water 250 ml (24)", "CTN", 6],
];
const HOSP_DISPOSABLE: SiteRow[] = [
  ["فلاتر قهوة ورقية مقاس 1×2 (40 حبة)", "Paper coffee filters size 1x2 (40)", "BAG", 15],
  ["أكواب ورقية 8 أونص (500 كوب)", "Paper cups 8 oz (500)", "BDL", 594],
  ["أكواب ورقية 4 أونص (1000 كوب)", "Paper cups 4 oz (1000)", "BDL", 157],
  ["أعواد خشبية لتحريك المشروبات (250)", "Wooden stirrers (250)", "PCK", 21],
];

const SPR_PLUMBING: SiteRow[] = [
  ["رشاش مياه يدوي", "Hand shower sprayer", "EA", 3],
  ["صفاية مغاسل", "Basin strainer", "EA", 10],
  ["محبس زاوية", "Angle valve", "EA", 5],
  ["لي صرف مغاسل", "Basin drain hose", "EA", 0],
  ["لي جرجور هراب", "Overflow drain hose", "EA", 6],
  ["خلاط مغاسل", "Basin mixer", "EA", 2],
  ["فلاتر خلاطات", "Mixer aerator filters", "EA", 4],
  ["لي سخان 80 سم", "Water-heater hose 80 cm", "EA", 5],
  ["لي سخان 60 سم", "Water-heater hose 60 cm", "EA", 4],
  ["لي سخان 40 سم", "Water-heater hose 40 cm", "EA", 7],
  ["فلاتر مياه", "Water filters", "SET", 2],
  ["عوامة سيفون كرسي فرنجي شنايد", "Toilet cistern float valve (Schneider)", "EA", 2],
  ["شطاف كامل كروم سانتك", "Complete chrome bidet shower (Santec)", "EA", 4],
  ["ربل أبيض 1¼ × 1½", "White rubber coupling 1-1/4 x 1-1/2", "EA", 0],
];
const SPR_ELECTRICAL: SiteRow[] = [
  ["إنارة 7 واط", "LED lamp 7 W", "EA", 7],
  ["إنارة 9 واط", "LED lamp 9 W", "EA", 10],
  ["إنارة 12 واط", "LED lamp 12 W", "EA", 6],
  ["إنارة 30 واط", "LED lamp 30 W", "EA", 4],
  ["لمبات خارجية", "Outdoor lamps", "EA", 2],
  ["مفاتيح إنارة", "Light switches", "EA", 3],
  ["كيبل HD", "HD cable", "EA", 5],
  ["خلايا ضوئية", "Photocell sensors", "EA", 2],
  ["وحدة استشعار ميكرويف سطحية", "Surface microwave motion sensor", "EA", 0],
  ["بطاريات فلم مزدوج", "Twin-pack batteries", "EA", 39],
  ["مشبك تثبيت واير", "Cable clips", "EA", 5],
  ["مروحة سحب هواء مقاس 20 سم", "Exhaust fan 20 cm", "EA", 0],
  ["مروحة مربعة فان تات 20×20", "Square fan 20 x 20 (Fantech)", "EA", 2],
];
const SPR_GENERATOR: SiteRow[] = [
  ["فلتر هواء للمولد", "Generator air filter", "EA", 1],
  ["مياه تبريد للمولد", "Generator coolant", "EA", 7],
  ["زيت محركات ديزل", "Diesel engine oil", "EA", 2],
];
const SPR_HARDWARE: SiteRow[] = [
  ["دفاش باب", "Door closer", "EA", 2],
  ["سيليكون", "Silicone sealant", "EA", 2],
  ["مفصلة باب ألمنيوم", "Aluminium door hinge", "EA", 12],
  ["سندة باب أسود شد 600", "Black door pull handle 600", "EA", 1],
  ["بخاخ صدى", "Sada spray", "EA", 1],
];

/** Opening quantity per item (by Arabic name, unique across the catalogue). */
export const SITE_QTY = new Map<string, number>();

const rows = (list: SiteRow[], type: ItemRow[3], ved: ItemRow[5] = "D"): ItemRow[] =>
  list.map(([ar, en, uom, qty]) => { SITE_QTY.set(ar, qty); return [ar, en, uom, type, "", ved, 0, 0, 0]; });

export const SITE_CATALOG: CategoryDef[] = [
  { code: "CLN", ar: "مواد النظافة", en: "Cleaning supplies", gl: "140102", groups: [
    { code: "CLCHM", ar: "منظفات ومعطرات", en: "Detergents & fresheners", items: rows(CLEANING_CHEM, "consumable") },
    { code: "CLPAP", ar: "مناديل وورقيات", en: "Tissues & paper", items: rows(CLEANING_PAPER, "consumable") },
    { code: "CLTOL", ar: "أدوات ومستلزمات النظافة", en: "Cleaning tools & PPE", items: rows(CLEANING_TOOLS, "consumable") },
  ] },
  { code: "HSP", ar: "مستهلكات الضيافة", en: "Hospitality consumables", gl: "140106", groups: [
    { code: "HPCOF", ar: "قهوة وشاي وبهارات", en: "Coffee, tea & spices", items: rows(HOSP_DRINKS, "consumable") },
    { code: "HPFOD", ar: "حليب وسكر وتمر", en: "Milk, sugar & dates", items: rows(HOSP_FOOD, "consumable") },
    { code: "HPWAT", ar: "مياه الشرب", en: "Drinking water", items: rows(HOSP_WATER, "consumable") },
    { code: "HPDSP", ar: "أكواب ومستلزمات الاستخدام الواحد", en: "Cups & disposables", items: rows(HOSP_DISPOSABLE, "consumable") },
  ] },
  { code: "EQP", ar: "قطع غيار الصيانة", en: "Maintenance spare parts", gl: "140103", groups: [
    { code: "EQPLB", ar: "سباكة", en: "Plumbing", items: rows(SPR_PLUMBING, "stock") },
    { code: "EQGEN", ar: "مستلزمات المولدات", en: "Generator supplies", items: rows(SPR_GENERATOR, "stock", "E") },
    { code: "EQHDW", ar: "أبواب وعدد ومستلزمات عامة", en: "Doors, hardware & general", items: rows(SPR_HARDWARE, "stock") },
  ] },
  { code: "ELC", ar: "المواد الكهربائية والإنارة", en: "Electrical & lighting", gl: "140110", groups: [
    { code: "ELLGT", ar: "إنارة وكهرباء", en: "Lighting & electrical", items: rows(SPR_ELECTRICAL, "stock") },
  ] },
];
