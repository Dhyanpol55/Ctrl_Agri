export type CropSupportLevel = 'supported' | 'partial_flower_experimental' | 'knowledge_only';
export type SupportDimensionStatus = 'supported' | 'experimental' | 'unsupported';

export type CropCategory =
  | 'Vegetables'
  | 'Fruits & Orchards'
  | 'Flowers & Ornamentals'
  | 'Cereals & Millets'
  | 'Pulses & Oilseeds'
  | 'Cash & Plantation Crops'
  | 'Spices';

export interface CropCapabilities {
  cropRegistered: boolean;
  agriculturalKnowledge: boolean;
  flowerDetection: SupportDimensionStatus;
  flowerHealthClassification: SupportDimensionStatus;
  leafDiseaseModel: SupportDimensionStatus;
  expertValidated: boolean;
}

export interface EnvironmentalRiskRule {
  id: string;
  crop: string;
  growthStage: string;
  variable: 'relative_humidity_pct' | 'temperature_c' | 'rainfall_mm' | 'estimated_leaf_wetness_hours';
  operator: '>' | '<' | '>=';
  threshold: number;
  unit: string;
  advisoryEn: string;
  advisoryKn: string;
  source: string;
  publicationDate: string;
  regionApplicability: string;
  validationStatus: 'published_reference';
}

export interface CropProfile {
  id: string;
  nameEn: string;
  nameKn: string;
  botanicalName: string;
  category: CropCategory;
  supportLevel: CropSupportLevel;
  plantDocLeafSupported: boolean;
  flowerSupportStatus: SupportDimensionStatus;
  leafSupportStatus: SupportDimensionStatus;
  capabilities: CropCapabilities;
  enabledClasses: string[];
  stages: Array<{ id: string; labelEn: string; labelKn: string }>;
  commonRealWorldProblems: string[];
  scoutingNoteEn: string;
  scoutingNoteKn: string;
}

// PlantDoc public dataset covers ONLY 13 plant species using leaf photographs (0 flower/bud classes).
export const PLANTDOC_LEAF_SUPPORTED_IDS = new Set([
  'tomato',
  'potato',
  'bell_pepper',
  'apple',
  'blueberry',
  'cherry',
  'maize',
  'grape',
  'peach',
  'raspberry',
  'soybean',
  'cucumber',
  'strawberry',
]);

const STANDARD_STAGES = [
  { id: 'seedling', labelEn: 'Seedling / Nursery', labelKn: 'ಸಸಿ / ನರ್ಸರಿ ಹಂತ' },
  { id: 'vegetative', labelEn: 'Vegetative / Leaf & Stem', labelKn: 'ಎಲೆ ಮತ್ತು ಕಾಂಡದ ಬೆಳವಣಿಗೆ ಹಂತ' },
  { id: 'bud_initiation', labelEn: 'Bud / Panicle Initiation', labelKn: 'ಮೊಗ್ಗು / ತೆನೆ ಹಂತ' },
  { id: 'flowering', labelEn: 'Flowering / Pollination', labelKn: 'ಹೂವು ಬಿಡುವ ಹಂತ' },
  { id: 'fruit_set', labelEn: 'Fruit / Pod / Grain Development', labelKn: 'ಕಾಯಿ / ಕಾಳು ಕಟ್ಟುವ ಹಂತ' },
  { id: 'maturity', labelEn: 'Harvest / Maturity', labelKn: 'ಕೊಯ್ಲು / ಪಕ್ವ ಹಂತ' },
];

const ALL_PROBLEM_CLASSES = [
  'healthy',
  'suspected_fungal',
  'suspected_bacterial',
  'suspected_viral',
  'insect_damage',
  'nutrient_stress',
  'abiotic_stress',
  'physical_damage',
  'natural_senescence',
  'uncertain',
];

function makeCrop(
  id: string,
  nameEn: string,
  nameKn: string,
  botanicalName: string,
  category: CropCategory,
  commonRealWorldProblems: string[],
  scoutingNoteEn: string,
  scoutingNoteKn: string
): CropProfile {
  const plantDocLeafSupported = PLANTDOC_LEAF_SUPPORTED_IDS.has(id);
  const isOrnamentalOrFloweringPriority =
    category === 'Flowers & Ornamentals' ||
    ['tomato', 'chilli', 'mango', 'pomegranate', 'okra', 'brinjal', 'cotton', 'sunflower', 'apple'].includes(id);

  const leafSupportStatus: SupportDimensionStatus = plantDocLeafSupported ? 'supported' : 'unsupported';
  const flowerSupportStatus: SupportDimensionStatus = isOrnamentalOrFloweringPriority ? 'experimental' : 'unsupported';
  const supportLevel: CropSupportLevel = plantDocLeafSupported
    ? 'supported'
    : flowerSupportStatus === 'experimental'
      ? 'partial_flower_experimental'
      : 'knowledge_only';

  return {
    id,
    nameEn,
    nameKn,
    botanicalName,
    category,
    supportLevel,
    plantDocLeafSupported,
    flowerSupportStatus,
    leafSupportStatus,
    capabilities: {
      cropRegistered: true,
      agriculturalKnowledge: true,
      flowerDetection: flowerSupportStatus,
      flowerHealthClassification: flowerSupportStatus,
      leafDiseaseModel: leafSupportStatus,
      expertValidated: false,
    },
    enabledClasses: ALL_PROBLEM_CLASSES,
    stages: STANDARD_STAGES,
    commonRealWorldProblems,
    scoutingNoteEn,
    scoutingNoteKn,
  };
}

export const CROP_REGISTRY: CropProfile[] = [
  // Vegetables
  makeCrop(
    'tomato',
    'Tomato',
    'ಟೊಮ್ಯಾಟೊ (Tomato)',
    'Solanum lycopersicum',
    'Vegetables',
    ['Early Blight', 'Late Blight', 'Tomato Leaf Curl Virus', 'Blossom End Rot', 'Fruit Borer', 'Heat Blossom Drop'],
    'Inspect lower leaves for concentric blight rings, curled top shoots for whiteflies, and fruits/blossoms.',
    'ಕೆಳಗಿನ ಎಲೆಗಳಲ್ಲಿ ಕಂದು ಚುಕ್ಕೆಗಳು, ಮೇಲಿನ ಎಲೆ ಮುದುರುವಿಕೆ ಮತ್ತು ಹೂವು/ಕಾಯಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'chilli',
    'Chilli',
    'ಮೆಣಸಿನಕಾಯಿ (Chilli)',
    'Capsicum annuum',
    'Vegetables',
    ['Chilli Leaf Curl (Thrips/Mites)', 'Anthracnose / Die-back', 'Powdery Mildew', 'Bacterial Wilt', 'Flower Drop'],
    'Check upward or downward leaf curling, underside mites/thrips, and sunken fruit lesions.',
    'ಎಲೆಗಳು ಮೇಲಕ್ಕೆ ಅಥವಾ ಕೆಳಕ್ಕೆ ಮುದುರುವುದನ್ನು, ನುಸಿ/ಥ್ರಿಪ್ಸ್ ಮತ್ತು ಕಾಯಿ ಕೊಳೆಯುವಿಕೆಯನ್ನು ಗಮನಿಸಿ.'
  ),
  makeCrop(
    'brinjal',
    'Brinjal (Eggplant)',
    'ಬದನೆಕಾಯಿ (Brinjal)',
    'Solanum melongena',
    'Vegetables',
    ['Shoot & Fruit Borer', 'Little Leaf Phytoplasma', 'Phomopsis Blight', 'Bacterial Wilt', 'Aphids'],
    'Look for drooping terminal shoots with bore holes, yellowing leaves, or fruit entry holes.',
    'ಕುಡಿ ಒಣಗುವುದು, ಕಾಯಿಯಲ್ಲಿ ಹುಳುವಿನ ರಂಧ್ರಗಳು ಮತ್ತು ಎಲೆ ಚುಕ್ಕೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'okra',
    'Okra (Bhindi)',
    'ಬೆಂಡೆಕಾಯಿ (Okra)',
    'Abelmoschus esculentus',
    'Vegetables',
    ['Yellow Vein Mosaic Virus', 'Powdery Mildew', 'Shoot & Fruit Borer', 'Jassids / Leafhoppers'],
    'Check leaf veins for yellow mosaic networks, white powdery patches, and pod borer damage.',
    'ಎಲೆಯ ನರಗಳು ಹಳದಿಯಾಗುವುದು, ಬಿಳಿ ಬೂದಿ ರೋಗ ಮತ್ತು ಕಾಯಿ ಕೊರೆಯುವ ಹುಳುವನ್ನು ಗಮನಿಸಿ.'
  ),
  makeCrop(
    'onion',
    'Onion',
    'ಈರುಳ್ಳಿ (Onion)',
    'Allium cepa',
    'Vegetables',
    ['Purple Blotch', 'Stemphylium Blight', 'Onion Thrips', 'Basal Rot'],
    'Check hollow leaves for sunken purple-bordered lesions or silvery thrips streaks.',
    'ಎಲೆಗಳ ಮೇಲೆ ನೇರಳೆ ಮಚ್ಚೆಗಳು ಅಥವಾ ಥ್ರಿಪ್ಸ್ ಬಿಳಿ ಗೆರೆಗಳಿವೆಯೇ ಎಂದು ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'potato',
    'Potato',
    'ಆಲೂಗಡ್ಡೆ (Potato)',
    'Solanum tuberosum',
    'Vegetables',
    ['Late Blight', 'Early Blight', 'Black Scurf', 'Aphids & Leaf Roll Virus'],
    'Inspect leaf undersides for white downy mildew growth under cool humid conditions.',
    'ತಂಪಾದ ತೇವಾಂಶದಲ್ಲಿ ಎಲೆಗಳ ಕೆಳಭಾಗದಲ್ಲಿ ಅಂಗಮಾರಿ ಲಕ್ಷಣಗಳಿವೆಯೇ ನೋಡಿ.'
  ),
  makeCrop(
    'cabbage',
    'Cabbage / Cauliflower',
    'ಎಲೆಕೋಸು / ಹೂಕೋಸು',
    'Brassica oleracea',
    'Vegetables',
    ['Black Rot', 'Diamondback Moth', 'Downy Mildew', 'Boron / Molybdenum Deficiency'],
    'Check leaf margins for V-shaped yellowing and underside caterpillars.',
    'ಎಲೆಗಳ ಅಂಚಿನಲ್ಲಿ V-ಆಕಾರದ ಹಳದಿ ಲಕ್ಷಣ ಮತ್ತು ಹುಳುಗಳ ಹಾವಳಿ ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'cucumber',
    'Cucumber / Gourds',
    'ಸೌತೆಕಾಯಿ / ಬಳ್ಳಿ ತರಕಾರಿಗಳು',
    'Cucumis sativus',
    'Vegetables',
    ['Downy Mildew', 'Powdery Mildew', 'Cucurbit Fruit Fly', 'Mosaic Virus'],
    'Look for angular yellow spots bounded by leaf veins and powdery white coating.',
    'ಎಲೆಗಳ ನರಗಳ ಮಧ್ಯೆ ಹಳದಿ ಚುಕ್ಕೆಗಳು ಮತ್ತು ಬಿಳಿ ಬೂದಿ ರೋಗವನ್ನು ಗಮನಿಸಿ.'
  ),
  makeCrop(
    'beans',
    'Beans / Peas',
    'ಬೀನ್ಸ್ / ಬಟಾಣಿ',
    'Phaseolus vulgaris',
    'Vegetables',
    ['Bean Rust', 'Anthracnose', 'Pod Borer', 'Powdery Mildew'],
    'Check undersides of leaves for rust pustules and pods for dark sunken spots.',
    'ಎಲೆಯ ಕೆಳಭಾಗದಲ್ಲಿ ತುಕ್ಕು ರೋಗ ಮತ್ತು ಕಾಯಿಗಳ ಮೇಲಿನ ಕಪ್ಪು ಚುಕ್ಕೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
  ),

  // Fruits & Orchards
  makeCrop(
    'pomegranate',
    'Pomegranate',
    'ದಾಳಿಂಬೆ (Pomegranate)',
    'Punica granatum',
    'Fruits & Orchards',
    ['Bacterial Blight (Telya)', 'Fruit Spot / Cercospora', 'Fruit Borer (Anar Butterfly)', 'Wilt'],
    'Inspect leaves and fruit rind for oily water-soaked black spots with yellow halos.',
    'ಎಲೆ ಮತ್ತು ಕಾಯಿಯ ಸಿಪ್ಪೆಯಲ್ಲಿ ಎಣ್ಣೆಯುಕ್ತ ಕಪ್ಪು ಮಚ್ಚೆಗಳಿವೆಯೇ ಎಂದು ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'mango',
    'Mango',
    'ಮಾವು (Mango)',
    'Mangifera indica',
    'Fruits & Orchards',
    ['Powdery Mildew on Panicles', 'Mango Hopper', 'Anthracnose', 'Bacterial Canker'],
    'Check flower panicles for white powdery coating, sticky honeydew, or black blossom blight.',
    'ಮಾವಿನ ಹೂಗೊಂಚಲಿನಲ್ಲಿ ಬಿಳಿ ಬೂದಿ ರೋಗ, ಜಿಗಿಹುಳು ಅಥವಾ ಕಪ್ಪು ಮಚ್ಚೆಗಳನ್ನು ನೋಡಿ.'
  ),
  makeCrop(
    'banana',
    'Banana',
    'ಬಾಳೆ (Banana)',
    'Musa spp.',
    'Fruits & Orchards',
    ['Sigatoka Leaf Spot', 'Panama Wilt', 'Bunchy Top Virus', 'Pseudostem Weevil'],
    'Check leaf margins for yellowing streaks turning necrotic and crown rosette bunching.',
    'ಎಲೆಗಳ ಅಂಚಿನಲ್ಲಿ ಹಳದಿ/ಕಂದು ಗೆರೆಗಳು ಮತ್ತು ಸುಳಿ ರೋಗದ ಲಕ್ಷಣಗಳನ್ನು ಗಮನಿಸಿ.'
  ),
  makeCrop(
    'grape',
    'Grape',
    'ದ್ರಾಕ್ಷಿ (Grape)',
    'Vitis vinifera',
    'Fruits & Orchards',
    ['Downy Mildew', 'Powdery Mildew', 'Anthracnose', 'Thrips & Mealybug'],
    'Inspect upper leaf oily yellow spots, white downy underside patches, and berry scarring.',
    'ಎಲೆಗಳಲ್ಲಿ ಎಣ್ಣೆಯುಕ್ತ ಹಳದಿ ಚುಕ್ಕೆ, ಬೂದಿ ರೋಗ ಮತ್ತು ಕಾಯಿಗಳ ಮೇಲಿನ ಗೀರುಗಳನ್ನು ನೋಡಿ.'
  ),
  makeCrop(
    'papaya',
    'Papaya',
    'ಪಪ್ಪಾಯಿ (Papaya)',
    'Carica papaya',
    'Fruits & Orchards',
    ['Papaya Ringspot Virus', 'Mealybug Infestation', 'Stem / Collar Rot', 'Powdery Mildew'],
    'Look for distorted shoestring young leaves, concentric fruit rings, and cottony mealybugs.',
    'ಎಳೆ ಎಲೆಗಳು ಮುದುರುವುದು, ಕಾಯಿಯ ಮೇಲಿನ ಉಂಗುರ ಚುಕ್ಕೆ ಮತ್ತು ಬಿಳಿ ತಿಗಣೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'citrus',
    'Citrus / Lemon / Orange',
    'ನಿಂಬೆ / ಕಿತ್ತಳೆ (Citrus)',
    'Citrus spp.',
    'Fruits & Orchards',
    ['Citrus Canker', 'Citrus Leaf Miner', 'Gummosis', 'Greening (HLB) Mottling'],
    'Inspect leaves and fruits for raised corky canker lesions and silvery serpentine leaf mines.',
    'ಎಲೆ ಮತ್ತು ಕಾಯಿಯಲ್ಲಿ ಗಜಕರ್ಣದಂತಹ ಚುಕ್ಕೆಗಳು ಮತ್ತು ಎಲೆ ಸುರಂಗ ಹುಳುವನ್ನು ಗಮನಿಸಿ.'
  ),
  makeCrop(
    'guava',
    'Guava',
    'ಸೀಬೆ / ಪೇರಲ (Guava)',
    'Psidium guajava',
    'Fruits & Orchards',
    ['Guava Wilt', 'Fruit Fly Maggots', 'Canker / Scab', 'Mealybugs'],
    'Check branches for sudden wilting and fruits for corky scab or soft punctures.',
    'ಗಿಡ ಒಣಗುವುದು ಮತ್ತು ಕಾಯಿಯ ಮೇಲಿನ ಹುಳು ಅಥವಾ ಚುಕ್ಕೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'watermelon',
    'Watermelon / Melon',
    'ಕಲ್ಲಂಗಡಿ / ಕರ್ಬೂಜ',
    'Citrullus lanatus',
    'Fruits & Orchards',
    ['Downy Mildew', 'Gummy Stem Blight', 'Bud Necrosis Virus', 'Aphids / Thrips'],
    'Inspect crown stems for gummy amber exudate and leaves for mosaic or blight.',
    'ಕಾಂಡದಲ್ಲಿ ಅಂಟು ಸ್ರಾವ ಮತ್ತು ಎಲೆಗಳಲ್ಲಿ ಅಂಗಮಾರಿ ಲಕ್ಷಣಗಳನ್ನು ನೋಡಿ.'
  ),
  makeCrop(
    'apple',
    'Apple',
    'ಸೇಬು (Apple)',
    'Malus domestica',
    'Fruits & Orchards',
    ['Blossom Blight / Fire Blight', 'Apple Scab', 'Cedar Apple Rust', 'Powdery Mildew'],
    'Inspect open blossoms and spurs for water-soaked brown blight spots and leaves for olive-black scab lesions.',
    'ಅರಳಿದ ಹೂವುಗಳಲ್ಲಿ ಕಂದು ಕೊಳೆ ಚುಕ್ಕೆಗಳು ಮತ್ತು ಎಲೆಗಳಲ್ಲಿ ಕಪ್ಪು ಹುರುಪು ಮಚ್ಚೆಗಳಿವೆಯೇ ಪರಿಶೀಲಿಸಿ.'
  ),

  // Flowers & Ornamentals
  makeCrop(
    'marigold',
    'Marigold',
    'ಚೆಂಡು ಹೂವು (Marigold)',
    'Tagetes erecta',
    'Flowers & Ornamentals',
    ['Alternaria Petal Blight', 'Spider Mites', 'Thrips', 'Damping Off / Wilt'],
    'Check dense ray petals for browning/rot after rain and undersides of leaves for mite webbing.',
    'ಮಳೆಯ ನಂತರ ದಳಗಳಲ್ಲಿ ಕೊಳೆಯುವಿಕೆ ಮತ್ತು ಎಲೆಗಳ ಕೆಳಭಾಗದಲ್ಲಿ ಜೇಡರ ಬಲೆ ಇದೆಯೇ ನೋಡಿ.'
  ),
  makeCrop(
    'jasmine',
    'Jasmine',
    'ಮಲ್ಲಿಗೆ (Jasmine)',
    'Jasminum sambac',
    'Flowers & Ornamentals',
    ['Jasmine Budworm', 'Blossom Midge', 'Leaf Blight', 'Iron Chlorosis'],
    'Inspect tight buds sideways for pin-sized bore holes and pinkish discoloration.',
    'ಮೊಗ್ಗುಗಳ ಬುಡದಲ್ಲಿ ಸಣ್ಣ ರಂಧ್ರಗಳು ಅಥವಾ ಗುಲಾಬಿ ಬಣ್ಣಕ್ಕೆ ತಿರುಗಿದೆಯೇ ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'rose',
    'Rose',
    'ಗುಲಾಬಿ (Rose)',
    'Rosa spp.',
    'Flowers & Ornamentals',
    ['Black Spot', 'Powdery Mildew', 'Rose Thrips', 'Die-back'],
    'Check leaves for circular fringed black spots, white powdery buds, and brown petal edges.',
    'ಎಲೆಗಳಲ್ಲಿ ಕಪ್ಪು ಚುಕ್ಕೆ, ಮೊಗ್ಗಿನಲ್ಲಿ ಬಿಳಿ ಬೂದಿ ಮತ್ತು ದಳಗಳ ಅಂಚು ಕಂದು ಬಣ್ಣಕ್ಕೆ ತಿರುಗುವುದನ್ನು ನೋಡಿ.'
  ),
  makeCrop(
    'chrysanthemum',
    'Chrysanthemum',
    'ಸೇವಂತಿಗೆ (Chrysanthemum)',
    'Chrysanthemum indicum',
    'Flowers & Ornamentals',
    ['Septoria Leaf Spot', 'White Rust', 'Aphids & Thrips', 'Petal Blight'],
    'Inspect lower leaves for black blotches and white pustules, and blooms for deformed petals.',
    'ಕೆಳಗಿನ ಎಲೆಗಳಲ್ಲಿ ಕಪ್ಪು ಚುಕ್ಕೆ, ಬಿಳಿ ತುಕ್ಕು ಮತ್ತು ಹೂವಿನ ದಳಗಳ ವಿಕೃತಿಯನ್ನು ಗಮನಿಸಿ.'
  ),
  makeCrop(
    'hibiscus',
    'Hibiscus',
    'ದಾಸವಾಳ (Hibiscus)',
    'Hibiscus rosa-sinensis',
    'Flowers & Ornamentals',
    ['Pink Mealybug', 'Aphids on Buds', 'Leaf Spot', 'Bud Drop'],
    'Check tender shoots and flower buds for cottony white mealybugs and sooty mold.',
    'ಮೊಗ್ಗು ಮತ್ತು ಕುಡಿಗಳಲ್ಲಿ ಬಿಳಿ ತಿಗಣೆ ಅಥವಾ ಕಪ್ಪು ಮಸಿ ರೋಗವನ್ನು ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'gerbera',
    'Gerbera',
    'ಜೆರ್ಬೆರಾ (Gerbera)',
    'Gerbera jamesonii',
    'Flowers & Ornamentals',
    ['Botrytis Gray Mold', 'Powdery Mildew', 'Whitefly / Leaf Miner', 'Crown Rot'],
    'Check flower center and petal bases for gray fuzzy mold and winding leaf-miner trails.',
    'ಹೂವಿನ ಮಧ್ಯಭಾಗದಲ್ಲಿ ಬೂದು ಶಿಲೀಂಧ್ರ ಮತ್ತು ಎಲೆಗಳಲ್ಲಿ ಸುರಂಗ ಗುರುತುಗಳನ್ನು ನೋಡಿ.'
  ),
  makeCrop(
    'carnation',
    'Carnation',
    'ಕಾರ್ನೇಷನ್ (Carnation)',
    'Dianthus caryophyllus',
    'Flowers & Ornamentals',
    ['Fusarium Wilt', 'Alternaria Blight', 'Bud Rot / Botrytis', 'Thrips & Red Spider Mite'],
    'Check calyx and petal bases for soft gray mold or silver thrips streaks and stem base for browning.',
    'ಹೂವಿನ ತಳಭಾಗದಲ್ಲಿ ಬೂದು ಶಿಲೀಂಧ್ರ, ಥ್ರಿಪ್ಸ್ ಗೆರೆಗಳು ಮತ್ತು ಕಾಂಡದ ಕೊಳೆಯನ್ನು ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'lily',
    'Lily',
    'ಲಿಲ್ಲಿ (Lily)',
    'Lilium spp.',
    'Flowers & Ornamentals',
    ['Botrytis Leaf & Petal Blight (Fire)', 'Aphids', 'Bulb / Root Rot', 'Bud Blast'],
    'Inspect petals and buds for water-soaked oval spots turning brown and aphids on tender flower buds.',
    'ದಳಗಳು ಮತ್ತು ಮೊಗ್ಗುಗಳ ಮೇಲೆ ನೀರಿನಿಂದ ನೆನೆದ ಕಂದು ಚುಕ್ಕೆಗಳು ಮತ್ತು ಹೇನುಗಳನ್ನು ಗಮನಿಸಿ.'
  ),
  makeCrop(
    'orchid',
    'Orchid',
    'ಆರ್ಕಿಡ್ (Orchid)',
    'Orchidaceae spp.',
    'Flowers & Ornamentals',
    ['Botrytis Petal Blight', 'Bacterial Soft Rot', 'Black Rot (Pythium/Phytophthora)', 'Scale / Thrips'],
    'Check blossoms for tiny pinpoint necrotic spots, water-soaked soft tissue, and scale insects.',
    'ಹೂವುಗಳ ಮೇಲೆ ಸಣ್ಣ ಕಪ್ಪು ಚುಕ್ಕೆಗಳು, ಮೃದುವಾದ ಕೊಳೆ ಮತ್ತು ಕೀಟಗಳಿವೆಯೇ ನೋಡಿ.'
  ),
  makeCrop(
    'tuberose',
    'Tuberose',
    'ಸುಗಂಧರಾಜ (Tuberose)',
    'Polianthes tuberosa',
    'Flowers & Ornamentals',
    ['Botrytis Blossom Blight', 'Alternaria Leaf Spot', 'Stem Rot (Sclerotium)', 'Bud Borer / Thrips'],
    'Inspect floral spikes and unopened white buds for browning petal tips, borer holes, or basal rot.',
    'ಹೂವಿನ ಗೊಂಚಲು ಮತ್ತು ಮೊಗ್ಗುಗಳಲ್ಲಿ ಕಂದು ಬಣ್ಣಕ್ಕೆ ತಿರುಗುವಿಕೆ, ಹುಳು ರಂಧ್ರ ಅಥವಾ ಬುಡ ಕೊಳೆಯನ್ನು ನೋಡಿ.'
  ),
  makeCrop(
    'bougainvillea',
    'Bougainvillea',
    'ಬೋಗನ್‌ವಿಲ್ಲಾ (Bougainvillea)',
    'Bougainvillea spp.',
    'Flowers & Ornamentals',
    ['Cercospora Leaf & Bract Spot', 'Aphids / Mealybugs', 'Caterpillar Looper Damage', 'Overwatering Bract Drop'],
    'Check colorful bracts and young shoots for brown necrotic spots, loopers, and cottony mealybugs.',
    'ಬಣ್ಣದ ದಳಗಳು ಮತ್ತು ಕುಡಿಗಳಲ್ಲಿ ಕಂದು ಮಚ್ಚೆ, ಹುಳು ಹಾನಿ ಅಥವಾ ಬಿಳಿ ತಿಗಣೆಗಳಿವೆಯೇ ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'lotus',
    'Lotus',
    'ತಾವರೆ (Lotus)',
    'Nelumbo nucifera',
    'Flowers & Ornamentals',
    ['Alternaria Leaf Blight', 'Rhizome Rot', 'Aphids on Floating Pads', 'Petal Blight'],
    'Inspect raised broad petals and shield-shaped floating pads for water-soaked blotches or aphids.',
    'ತಾವರೆಯ ದಳಗಳು ಮತ್ತು ಎಲೆಗಳಲ್ಲಿ ಕಂದು ಮಚ್ಚೆ ಅಥವಾ ಹೇನುಗಳಿವೆಯೇ ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'water_lily',
    'Water Lily',
    'ನೈದಿಲೆ (Water Lily)',
    'Nymphaea alba',
    'Flowers & Ornamentals',
    ['Leaf Spot (Cercospora)', 'Waterlily Aphid', 'Crown / Rhizome Rot'],
    'Check floating pads for circular brown lesions and stem bases for soft crown decay.',
    'ನೀರಿನ ಮೇಲಿನ ಎಲೆಗಳಲ್ಲಿ ವೃತ್ತಾಕಾರದ ಕಂದು ಚುಕ್ಕೆ ಮತ್ತು ಬುಡದ ಕೊಳೆಯನ್ನು ಗಮನಿಸಿ.'
  ),
  makeCrop(
    'tulip',
    'Tulip',
    'ಟುಲಿಪ್ (Tulip)',
    'Tulipa gesneriana',
    'Flowers & Ornamentals',
    ['Tulip Fire (Botrytis tulipae)', 'Color-Breaking Virus', 'Bulb Basal Rot'],
    'Inspect cup-shaped petals and broad leaves for scorched edges, gray mold, or feathering streaks.',
    'ದಳಗಳು ಮತ್ತು ಎಲೆಗಳಲ್ಲಿ ಬೂದು ಶಿಲೀಂಧ್ರ ಅಥವಾ ಸುಟ್ಟಂತಹ ಅಂಚುಗಳಿವೆಯೇ ನೋಡಿ.'
  ),
  makeCrop(
    'dahlia',
    'Dahlia',
    'ಡಾಲಿಯಾ (Dahlia)',
    'Dahlia pinnata',
    'Flowers & Ornamentals',
    ['Powdery Mildew', 'Botrytis Petal Blight', 'Spider Mites', 'Tobacco Streak Virus'],
    'Check layered florets for brown tips, leaves for white powdery patches, and undersides for mites.',
    'ದಳಗಳ ತುದಿ ಕಂದು ಬಣ್ಣಕ್ಕೆ ತಿರುಗುವುದು ಮತ್ತು ಎಲೆಯಲ್ಲಿ ಬಿಳಿ ಬೂದಿ ರೋಗವನ್ನು ಗಮನಿಸಿ.'
  ),
  makeCrop(
    'daisy',
    'Daisy',
    'ಡೈಸಿ (Daisy)',
    'Bellis perennis',
    'Flowers & Ornamentals',
    ['Powdery Mildew', 'Aster Yellows', 'Botrytis Blight', 'Aphids'],
    'Check white/pink ray florets and central yellow disc for distorted petals or leaf spots.',
    'ಹೂವಿನ ದಳಗಳಲ್ಲಿ ವಿಕೃತಿ ಅಥವಾ ಎಲೆ ಚುಕ್ಕೆಗಳಿವೆಯೇ ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'lavender',
    'Lavender',
    'ಲ್ಯಾವೆಂಡರ್ (Lavender)',
    'Lavandula angustifolia',
    'Flowers & Ornamentals',
    ['Root Rot (Phytophthora)', 'Botrytis Blight', 'Septoria Leaf Spot', 'Spittlebugs'],
    'Inspect purple flower spikes and narrow silvery foliage for sudden branch die-back or leaf spots.',
    'ನೇರಳೆ ಹೂವಿನ ಗೊಂಚಲು ಮತ್ತು ಎಲೆಗಳಲ್ಲಿ ಒಣಗುವಿಕೆ ಇದೆಯೇ ನೋಡಿ.'
  ),
  makeCrop(
    'zinnia',
    'Zinnia',
    'ಜಿನ್ನಿಯಾ (Zinnia)',
    'Zinnia elegans',
    'Flowers & Ornamentals',
    ['Powdery Mildew', 'Alternaria Leaf Blight', 'Bacterial Leaf Spot', 'Thrips'],
    'Check rough opposite leaves for powdery white mildew and angular dark bacterial spots.',
    'ಎಲೆಗಳಲ್ಲಿ ಬಿಳಿ ಬೂದಿ ರೋಗ ಮತ್ತು ಕಂದು ಬಣ್ಣದ ಚುಕ್ಕೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
  ),

  // Cereals & Millets
  makeCrop(
    'rice',
    'Rice (Paddy)',
    'ಭತ್ತ (Rice / Paddy)',
    'Oryza sativa',
    'Cereals & Millets',
    ['Rice Blast', 'Brown Spot', 'Bacterial Leaf Blight', 'Sheath Blight', 'Brown Planthopper / Stem Borer'],
    'Inspect leaves for spindle-shaped blast lesions, yellowing leaf tips, or dead-heart tillers.',
    'ಎಲೆಗಳಲ್ಲಿ ಬೆಂಕಿ ರೋಗದ ಚುಕ್ಕೆಗಳು, ಸುಳಿ ಒಣಗುವಿಕೆ ಮತ್ತು ಕಂದು ಜಿಗಿಹುಳುವನ್ನು ಗಮನಿಸಿ.'
  ),
  makeCrop(
    'wheat',
    'Wheat',
    'ಗೋಧಿ (Wheat)',
    'Triticum aestivum',
    'Cereals & Millets',
    ['Yellow / Brown / Black Rust', 'Powdery Mildew', 'Spot Blotch', 'Aphids'],
    'Check leaves for yellow-orange powdery rust stripes and earheads for aphids.',
    'ಎಲೆಗಳಲ್ಲಿ ಹಳದಿ/ಕಂದು ತುಕ್ಕು ಗೆರೆಗಳು ಮತ್ತು ತೆನೆಯಲ್ಲಿ ಹೇನುಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'maize',
    'Maize (Corn)',
    'ಮೆಕ್ಕೆಜೋಳ (Maize)',
    'Zea mays',
    'Cereals & Millets',
    ['Fall Armyworm', 'Turcicum Leaf Blight', 'Stalk Rot', 'Nitrogen / Zinc Deficiency'],
    'Inspect central leaf whorl for ragged Fall Armyworm feeding and sawdust-like frass.',
    'ಸುಳಿಯಲ್ಲಿ ಸೈನಿಕ ಹುಳುವಿನ ಹಾನಿ ಮತ್ತು ಎಲೆಗಳಲ್ಲಿ ಉದ್ದನೆಯ ಕಂದು ಮಚ್ಚೆಗಳನ್ನು ನೋಡಿ.'
  ),
  makeCrop(
    'sorghum',
    'Jowar (Sorghum)',
    'ಜೋಳ (Sorghum)',
    'Sorghum bicolor',
    'Cereals & Millets',
    ['Shoot Fly', 'Anthracnose / Charcoal Rot', 'Grain Mold', 'Downy Mildew'],
    'Check seedlings for dead hearts and panicles for black/pinkish grain mold.',
    'ಸಸಿಯಲ್ಲಿ ಸುಳಿ ಒಣಗುವಿಕೆ ಮತ್ತು ತೆನೆಯಲ್ಲಿ ಕಾಳು ಕೊಳೆಯುವಿಕೆಯನ್ನು ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'ragi',
    'Ragi (Finger Millet)',
    'ರಾಗಿ (Finger Millet)',
    'Eleusine coracana',
    'Cereals & Millets',
    ['Finger / Neck Blast', 'Leaf Blight', 'Pink Stem Borer'],
    'Check panicle neck and fingers for brownish-black blast lesions causing chaffy grains.',
    'ತೆನೆಯ ಕುತ್ತಿಗೆ ಭಾಗದಲ್ಲಿ ಕಪ್ಪು ಬೆಂಕಿ ರೋಗ ಮತ್ತು ಕಾಳು ಜೊಳ್ಳಾಗುವುದನ್ನು ನೋಡಿ.'
  ),

  // Pulses & Oilseeds
  makeCrop(
    'soybean',
    'Soybean',
    'ಸೋಯಾಬೀನ್ (Soybean)',
    'Glycine max',
    'Pulses & Oilseeds',
    ['Soybean Rust', 'Yellow Mosaic Virus', 'Stem Fly', 'Girdle Beetle'],
    'Inspect leaves for yellow mosaic patches, rust pustules, and drooping ringed stems.',
    'ಎಲೆಗಳಲ್ಲಿ ಹಳದಿ ನಂಜು ರೋಗ, ತುಕ್ಕು ರೋಗ ಮತ್ತು ಕಾಂಡ ಕೊರೆಯುವ ಹುಳುವನ್ನು ಗಮನಿಸಿ.'
  ),
  makeCrop(
    'groundnut',
    'Groundnut (Peanut)',
    'ಶೇಂಗಾ / ಕಡಲೆಕಾಯಿ (Groundnut)',
    'Arachis hypogaea',
    'Pulses & Oilseeds',
    ['Tikka Leaf Spot', 'Groundnut Rust', 'Bud Necrosis', 'Spodoptera Leaf Caterpillar'],
    'Check leaves for circular dark brown Tikka spots with yellow halos and rust pustules.',
    'ಎಲೆಗಳಲ್ಲಿ ಕಂದು ಟಿಕ್ಕಾ ಚುಕ್ಕೆಗಳು, ತುಕ್ಕು ರೋಗ ಮತ್ತು ಸುಳಿ ಒಣಗುವಿಕೆಯನ್ನು ನೋಡಿ.'
  ),
  makeCrop(
    'pigeonpea',
    'Tur / Pigeon Pea',
    'ತೊಗರಿ (Pigeon Pea)',
    'Cajanus cajan',
    'Pulses & Oilseeds',
    ['Fusarium Wilt', 'Sterility Mosaic Disease', 'Pod Borer (Helicoverpa)', 'Pod Fly'],
    'Inspect green pods for round borer holes and pale-green bushy stunted mosaic foliage.',
    'ಕಾಯಿಗಳಲ್ಲಿ ಹುಳು ಕೊರೆದ ರಂಧ್ರಗಳು ಮತ್ತು ಎಲೆಗಳ ಬಂಜೆತನ ನಂಜು ರೋಗವನ್ನು ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'chickpea',
    'Chickpea (Bengal Gram)',
    'ಕಡಲೆ (Chickpea)',
    'Cicer arietinum',
    'Pulses & Oilseeds',
    ['Fusarium Wilt', 'Ascochyta Blight', 'Pod Borer'],
    'Check plants for sudden wilting/yellowing and pods for feeding holes.',
    'ಗಿಡ ಸೊರಗುವಿಕೆ ಮತ್ತು ಕಾಯಿ ಕೊರೆಯುವ ಹುಳುವಿನ ಹಾವಳಿಯನ್ನು ಗಮನಿಸಿ.'
  ),
  makeCrop(
    'sunflower',
    'Sunflower',
    'ಸೂರ್ಯಕಾಂತಿ (Sunflower)',
    'Helianthus annuus',
    'Pulses & Oilseeds',
    ['Alternaria Leaf Blight', 'Sunflower Necrosis Virus', 'Downy Mildew', 'Head Borer'],
    'Check broad leaves for concentric necrotic spots and flower heads for larvae.',
    'ಎಲೆಗಳಲ್ಲಿ ಕಂದು ಚುಕ್ಕೆಗಳು ಮತ್ತು ಹೂವಿನ ತಲೆಯಲ್ಲಿ ಹುಳುಗಳಿವೆಯೇ ಪರಿಶೀಲಿಸಿ.'
  ),

  // Cash & Plantation Crops
  makeCrop(
    'cotton',
    'Cotton',
    'ಹತ್ತಿ (Cotton)',
    'Gossypium hirsutum',
    'Cash & Plantation Crops',
    ['Pink Bollworm', 'Whitefly / Jassid Hopperburn', 'Alternaria Leaf Spot', 'Bacterial Blight'],
    'Inspect rosette flowers and open bolls for pink bollworm larvae and leaf edges for hopperburn.',
    'ಗುಲಾಬಿ ಕಾಯಿಕೊರಕ ಹುಳು, ಬಿಳಿ ನೊಣ ಮತ್ತು ಎಲೆ ಅಂಚು ಒಣಗುವಿಕೆಯನ್ನು ನೋಡಿ.'
  ),
  makeCrop(
    'sugarcane',
    'Sugarcane',
    'ಕಬ್ಬು (Sugarcane)',
    'Saccharum officinarum',
    'Cash & Plantation Crops',
    ['Red Rot', 'Smut (Whip-like shoot)', 'Woolly Aphid', 'Early Shoot Borer'],
    'Check leaf midribs for red lesions, whip-like black smut shoots, and white woolly aphids.',
    'ಎಲೆ ನರದಲ್ಲಿ ಕೆಂಪು ಕೊಳೆ, ಕಪ್ಪು ಚಾಟಿ ಕಾಡಿಗೆ ರೋಗ ಮತ್ತು ಬಿಳಿ ಉಣ್ಣೆ ಹೇನುಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'coffee',
    'Coffee',
    'ಕಾಫಿ (Coffee)',
    'Coffea arabica',
    'Cash & Plantation Crops',
    ['Coffee Leaf Rust', 'White Stem Borer', 'Berry Borer', 'Black Rot'],
    'Check leaf undersides for bright orange powdery rust spots and stems for borer ridges.',
    'ಎಲೆಗಳ ಕೆಳಭಾಗದಲ್ಲಿ ಕಿತ್ತಳೆ ಬಣ್ಣದ ತುಕ್ಕು ರೋಗ ಮತ್ತು ಕಾಂಡ ಕೊರಕವನ್ನು ಗಮನಿಸಿ.'
  ),
  makeCrop(
    'coconut',
    'Coconut / Arecanut',
    'ತೆಂಗು / ಅಡಿಕೆ',
    'Cocos nucifera / Areca catechu',
    'Cash & Plantation Crops',
    ['Bud Rot', 'Kole Roga (Fruit Rot)', 'Rhinoceros Beetle', 'Rugose Spiraling Whitefly'],
    'Inspect frond undersides for spiraling whiteflies, V-cut fronds, and fallen immature nuts.',
    'ಗರಿಗಳ ಕೆಳಗೆ ಬಿಳಿ ನೊಣ, ಕೊಳೆ ರೋಗ ಮತ್ತು ಎಳೆ ಕಾಯಿ ಉದುರುವುದನ್ನು ಪರಿಶೀಲಿಸಿ.'
  ),

  // Spices
  makeCrop(
    'turmeric',
    'Turmeric',
    'ಅರಿಶಿನ (Turmeric)',
    'Curcuma longa',
    'Spices',
    ['Leaf Blotch (Taphrina)', 'Leaf Spot (Colletotrichum)', 'Rhizome Rot', 'Shoot Borer'],
    'Look for small oval spots on leaves, yellowing clumps, or wet collar rot.',
    'ಎಲೆಗಳ ಮೇಲೆ ಚುಕ್ಕೆಗಳು, ಗಿಡ ಹಳದಿಯಾಗುವುದು ಮತ್ತು ಗಡ್ಡೆ ಕೊಳೆ ರೋಗವನ್ನು ನೋಡಿ.'
  ),
  makeCrop(
    'ginger',
    'Ginger',
    'ಶುಂಠಿ (Ginger)',
    'Zingiber officinale',
    'Spices',
    ['Soft Rhizome Rot', 'Bacterial Wilt', 'Phyllosticta Leaf Spot', 'Shoot Borer'],
    'Check pseudostem collar for water-soaked yellowing/rotting and leaf spotting.',
    'ಕಾಂಡದ ಬುಡದಲ್ಲಿ ನೀರಿನಿಂದ ಕೊಳೆಯುವಿಕೆ ಮತ್ತು ಎಲೆ ಚುಕ್ಕೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
  ),
  makeCrop(
    'black_pepper',
    'Black Pepper / Cardamom',
    'ಕಾಳುಮೆಣಸು / ಏಲಕ್ಕಿ',
    'Piper nigrum',
    'Spices',
    ['Quick Wilt (Foot Rot)', 'Slow Wilt', 'Pollu Beetle', 'Azhukal Capsule Rot'],
    'Inspect collar region and berries for black rot lesions and leaf drop.',
    'ಬುಡ ಕೊಳೆ ರೋಗ, ಎಲೆ ಉದುರುವಿಕೆ ಮತ್ತು ಕಾಳು ಕಪ್ಪಾಗುವುದನ್ನು ನೋಡಿ.'
  ),
];

export const CROP_CATEGORIES: CropCategory[] = [
  'Vegetables',
  'Fruits & Orchards',
  'Flowers & Ornamentals',
  'Cereals & Millets',
  'Pulses & Oilseeds',
  'Cash & Plantation Crops',
  'Spices',
];

export function getCropProfile(cropName: string): CropProfile {
  const normalized = cropName.trim().toLowerCase();
  const match = CROP_REGISTRY.find(
    (c) =>
      c.id === normalized ||
      c.nameEn.toLowerCase() === normalized ||
      c.nameEn.toLowerCase().includes(normalized) ||
      normalized.includes(c.id)
  );
  if (match) return match;

  const cleanName = cropName.trim() || 'Field Crop';
  return {
    id: normalized.replace(/[^a-z0-9]+/g, '_') || 'custom_crop',
    nameEn: cleanName,
    nameKn: cleanName,
    botanicalName: 'General agricultural/horticultural crop',
    category: 'Vegetables',
    supportLevel: 'knowledge_only',
    plantDocLeafSupported: false,
    flowerSupportStatus: 'unsupported',
    leafSupportStatus: 'unsupported',
    capabilities: {
      cropRegistered: false,
      agriculturalKnowledge: true,
      flowerDetection: 'unsupported',
      flowerHealthClassification: 'unsupported',
      leafDiseaseModel: 'unsupported',
      expertValidated: false,
    },
    enabledClasses: ALL_PROBLEM_CLASSES,
    stages: STANDARD_STAGES,
    commonRealWorldProblems: ['Fungal Leaf Spot / Blight', 'Bacterial Wilt / Spot', 'Insect / Mite Feeding', 'Nutrient or Moisture Stress'],
    scoutingNoteEn: `Visual crop inspection active for ${cleanName}: capture clear daylight photos of affected leaves, stems, flowers, or fruits.`,
    scoutingNoteKn: `${cleanName} ಬೆಳೆಗೆ ದೃಶ್ಯ ತಪಾಸಣೆ ಸಕ್ರಿಯವಾಗಿದೆ: ಬಾಧಿತ ಎಲೆ, ಕಾಂಡ, ಹೂವು ಅಥವಾ ಕಾಯಿಯ ಸ್ಪಷ್ಟ ಫೋಟೋ ತೆಗೆಯಿರಿ.`,
  };
}

export const ENVIRONMENTAL_RISK_RULES: EnvironmentalRiskRule[] = [
  {
    id: 'tomato_heat_blossom_drop',
    crop: 'tomato',
    growthStage: 'flowering',
    variable: 'temperature_c',
    operator: '>',
    threshold: 35,
    unit: '°C',
    advisoryEn: 'Daytime temperatures above 35°C during tomato flowering can reduce pollen viability and contribute to flower drop.',
    advisoryKn: 'ಟೊಮ್ಯಾಟೊ ಹೂವು ಹಂತದಲ್ಲಿ 35°C ಕ್ಕಿಂತ ಹೆಚ್ಚಿನ ತಾಪಮಾನವು ಪರಾಗಸ್ಪರ್ಶವನ್ನು ಕುಂಠಿತಗೊಳಿಸಿ ಹೂವು ಉದುರಲು ಕಾರಣವಾಗಬಹುದು.',
    source: 'ICAR-IIHR Bengaluru Tomato Production & Stress Management Bulletin',
    publicationDate: '2023-06-15',
    regionApplicability: 'Karnataka / Semi-arid tropics',
    validationStatus: 'published_reference',
  },
  {
    id: 'tomato_high_rh_blight',
    crop: 'tomato',
    growthStage: 'flowering',
    variable: 'relative_humidity_pct',
    operator: '>=',
    threshold: 85,
    unit: '% RH',
    advisoryEn: 'Sustained relative humidity >= 85% increases risk of early/late blight and blossom fungal spotting.',
    advisoryKn: '85% ಕ್ಕಿಂತ ಹೆಚ್ಚಿನ ತೇವಾಂಶವು ಅಂಗಮಾರಿ ಮತ್ತು ಶಿಲೀಂಧ್ರ ರೋಗಗಳ ಅಪಾಯವನ್ನು ಹೆಚ್ಚಿಸಬಹುದು.',
    source: 'UAS Dharwad Package of Practices for Horticultural Crops',
    publicationDate: '2024-02-10',
    regionApplicability: 'North Karnataka / Belagavi Zone',
    validationStatus: 'published_reference',
  },
  {
    id: 'marigold_wet_blight',
    crop: 'marigold',
    growthStage: 'flowering',
    variable: 'rainfall_mm',
    operator: '>',
    threshold: 15,
    unit: 'mm/24h',
    advisoryEn: 'Heavy rainfall (>15 mm) during open marigold flowering can trap moisture in dense petals and increase Alternaria petal blight risk.',
    advisoryKn: 'ಚೆಂಡು ಹೂವು ಅರಳಿದಾಗ 15 ಮಿ.ಮೀ.ಗಿಂತ ಹೆಚ್ಚು ಮಳೆಯಾದರೆ ದಳಗಳಲ್ಲಿ ನೀರು ನಿಂತು ಶಿಲೀಂಧ್ರ ಸಮಸ್ಯೆ ಹೆಚ್ಚಾಗಬಹುದು.',
    source: 'ICAR-DFR Marigold Integrated Crop Management Advisory',
    publicationDate: '2023-09-01',
    regionApplicability: 'Karnataka Floriculture Belt',
    validationStatus: 'published_reference',
  },
  {
    id: 'chilli_heat_drop',
    crop: 'chilli',
    growthStage: 'flowering',
    variable: 'temperature_c',
    operator: '>',
    threshold: 36,
    unit: '°C',
    advisoryEn: 'Hot dry conditions above 36°C combined with irregular irrigation are associated with chilli flower shedding.',
    advisoryKn: '36°C ಕ್ಕಿಂತ ಹೆಚ್ಚಿನ ಬಿಸಿಲು ಮತ್ತು ಅನಿಯಮಿತ ನೀರಾವರಿಯು ಮೆಣಸಿನ ಹೂವು ಉದುರುವಿಕೆಗೆ ಕಾರಣವಾಗಬಹುದು.',
    source: 'UAS Dharwad / KVK Belagavi Chilli Cultivation Guidelines',
    publicationDate: '2024-01-20',
    regionApplicability: 'Belagavi & Dharwad Districts',
    validationStatus: 'published_reference',
  },
  {
    id: 'general_high_humidity_disease',
    crop: 'general',
    growthStage: 'all',
    variable: 'relative_humidity_pct',
    operator: '>=',
    threshold: 85,
    unit: '% RH',
    advisoryEn: 'High relative humidity (>= 85% RH) favors foliar fungal diseases (blights, mildews, rusts) across crops.',
    advisoryKn: '85% ಕ್ಕಿಂತ ಹೆಚ್ಚಿನ ತೇವಾಂಶವು ಎಲ್ಲಾ ಬೆಳೆಗಳಲ್ಲಿ ಎಲೆ ರೋಗಗಳು ಮತ್ತು ಶಿಲೀಂಧ್ರ ಸೋಂಕಿನ ಅಪಾಯವನ್ನು ಹೆಚ್ಚಿಸುತ್ತದೆ.',
    source: 'ICAR Agromet Advisory Guidelines',
    publicationDate: '2024-03-01',
    regionApplicability: 'All Agricultural Zones',
    validationStatus: 'published_reference',
  },
];

export function evaluateEnvironmentalContext(
  cropName: string,
  growthStage: string,
  weather: { temperatureC?: number | null; relativeHumidity?: number | null; rainfallMm?: number | null; estimatedLeafWetnessHours?: number | null } | null
) {
  if (!weather) {
    return {
      available: false,
      status: 'unavailable' as const,
      triggeredRules: [],
      noteEn: 'Weather data was not available for this observation; no environmental conditions were fabricated.',
      noteKn: 'ಈ ವೀಕ್ಷಣೆಗೆ ಹವಾಮಾನ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ; ಯಾವುದೇ ಊಹಾತ್ಮಕ ಮಾಹಿತಿ ಸೇರಿಸಲಾಗಿಲ್ಲ.',
    };
  }

  const profile = getCropProfile(cropName);
  const matchingRules = ENVIRONMENTAL_RISK_RULES.filter(
    (r) =>
      (r.crop === profile.id && (r.growthStage === growthStage || growthStage === 'flowering')) ||
      r.crop === 'general'
  );

  const triggeredRules = matchingRules.filter((rule) => {
    const val =
      rule.variable === 'temperature_c'
        ? weather.temperatureC
        : rule.variable === 'relative_humidity_pct'
          ? weather.relativeHumidity
          : rule.variable === 'rainfall_mm'
            ? weather.rainfallMm
            : weather.estimatedLeafWetnessHours;

    if (val === null || val === undefined) return false;
    if (rule.operator === '>') return val > rule.threshold;
    if (rule.operator === '>=') return val >= rule.threshold;
    return val < rule.threshold;
  });

  return {
    available: true,
    status: triggeredRules.length > 0 ? ('elevated_context' as const) : ('normal_context' as const),
    triggeredRules,
    noteEn:
      triggeredRules.length > 0
        ? `${triggeredRules.length} environmental reference condition(s) observed. Environmental risk is tracked separately from visual symptoms.`
        : 'Current observed weather conditions are within normal reference ranges for this crop.',
    noteKn:
      triggeredRules.length > 0
        ? `${triggeredRules.length} ಹವಾಮಾನ ಎಚ್ಚರಿಕೆ ಅಂಶಗಳು ಕಂಡುಬಂದಿವೆ. ಹವಾಮಾನ ಅಪಾಯವನ್ನು ದೃಶ್ಯ ಲಕ್ಷಣಗಳಿಂದ ಪ್ರತ್ಯೇಕವಾಗಿ ತೋರಿಸಲಾಗಿದೆ.`
        : 'ಪ್ರಸ್ತುತ ಹವಾಮಾನವು ಈ ಬೆಳೆಗೆ ಸಾಮಾನ್ಯ ಮಿತಿಯಲ್ಲಿದೆ.',
  };
}
