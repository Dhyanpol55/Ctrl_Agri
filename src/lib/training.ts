import { type CropCategory, getCropProfile } from '../shared/cropRegistry.ts';

export type DatasetId =
  | 'plantvillage'
  | 'plantdoc'
  | 'mendeley_crop_pest'
  | 'kaggle_crop_pest'
  | 'mendeley_cauliflower'
  | 'bloomguard_hard_cases';

export type DatasetDomain = 'lab_controlled' | 'field_in_the_wild' | 'mixed_field_and_lab';

export type PlantPart =
  | 'leaf'
  | 'stem'
  | 'flower_bud'
  | 'open_blossom'
  | 'fruit_pod'
  | 'whole_plant'
  | 'non_plant';

export type VisualCondition =
  | 'healthy'
  | 'suspected_fungal'
  | 'suspected_bacterial'
  | 'suspected_viral'
  | 'insect_damage'
  | 'nutrient_stress'
  | 'abiotic_stress'
  | 'physical_damage'
  | 'natural_senescence'
  | 'uncertain';

export type ProblemCategory =
  | 'fungal_disease'
  | 'bacterial_disease'
  | 'viral_disease'
  | 'pest_insect'
  | 'mite_damage'
  | 'nutrient_deficiency'
  | 'water_or_heat_stress'
  | 'frost_or_cold_injury'
  | 'physical_damage'
  | 'healthy'
  | 'uncertain';

export type SplitName = 'train' | 'val' | 'test';

export interface DatasetSourceDescriptor {
  id: DatasetId;
  name: string;
  domain: DatasetDomain;
  primaryStrength: string;
  knownLimitation: string;
  defaultSampleWeight: number;
  supportsBoundingBoxes: boolean;
  recommendedRole: 'baseline_symptom_patterns' | 'field_generalization' | 'pest_and_disease_expansion' | 'crop_specific_depth' | 'hard_case_calibration';
}

export const DATASET_SOURCES: Record<DatasetId, DatasetSourceDescriptor> = {
  plantvillage: {
    id: 'plantvillage',
    name: 'PlantVillage Dataset',
    domain: 'lab_controlled',
    primaryStrength: 'Large baseline collection of healthy and diseased leaf patterns across tomato, potato, maize, grape, apple, pepper, and squash.',
    knownLimitation: 'Uniform/clean lab backgrounds cause domain shift on messy outdoor farm photos.',
    defaultSampleWeight: 0.75,
    supportsBoundingBoxes: false,
    recommendedRole: 'baseline_symptom_patterns',
  },
  plantdoc: {
    id: 'plantdoc',
    name: 'PlantDoc Dataset (pratikkayal/PlantDoc-Dataset)',
    domain: 'field_in_the_wild',
    primaryStrength: '2,598 real-world field images across 13 species and 28 classes with leaf bounding boxes and natural outdoor lighting.',
    knownLimitation: 'Smaller sample counts per class; benefits from pairing with PlantVillage and field augmentations.',
    defaultSampleWeight: 1.35,
    supportsBoundingBoxes: true,
    recommendedRole: 'field_generalization',
  },
  mendeley_crop_pest: {
    id: 'mendeley_crop_pest',
    name: 'Dataset for Crop Pest and Disease Detection (Mendeley Data)',
    domain: 'mixed_field_and_lab',
    primaryStrength: 'Covers 22 classes across tomato, maize, cassava, and cashew including both foliar diseases and insect/mite pests.',
    knownLimitation: 'Limited floral/blossom coverage; pairs well with BloomGuard flower/bud hard cases.',
    defaultSampleWeight: 1.15,
    supportsBoundingBoxes: false,
    recommendedRole: 'pest_and_disease_expansion',
  },
  kaggle_crop_pest: {
    id: 'kaggle_crop_pest',
    name: 'Crop Pest and Disease Dataset (Kaggle)',
    domain: 'mixed_field_and_lab',
    primaryStrength: 'Expert-validated multi-crop pest and disease image collection for broader generalization.',
    knownLimitation: 'Requires label normalization before merging with PlantDoc/PlantVillage.',
    defaultSampleWeight: 1.0,
    supportsBoundingBoxes: false,
    recommendedRole: 'pest_and_disease_expansion',
  },
  mendeley_cauliflower: {
    id: 'mendeley_cauliflower',
    name: 'Cauliflower Field Disease Dataset (Mendeley Data)',
    domain: 'field_in_the_wild',
    primaryStrength: 'Deep regional vegetable coverage for Alternaria leaf spot, black rot, bacterial spot, and downy mildew.',
    knownLimitation: 'Single crop family (Brassica oleracea).',
    defaultSampleWeight: 1.25,
    supportsBoundingBoxes: false,
    recommendedRole: 'crop_specific_depth',
  },
  bloomguard_hard_cases: {
    id: 'bloomguard_hard_cases',
    name: 'BloomGuard Opt-In Field & Agronomist Hard Cases',
    domain: 'field_in_the_wild',
    primaryStrength: 'Real farmer captures and agronomist-corrected flower/bud edge cases (marigold, jasmine, chilli, tomato blossoms).',
    knownLimitation: 'Grows incrementally from consented usage and Active Learning review.',
    defaultSampleWeight: 1.6,
    supportsBoundingBoxes: true,
    recommendedRole: 'hard_case_calibration',
  },
};

export interface RawBoundingBox {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
  label?: string;
}

export interface RawDatasetSample {
  sampleId: string;
  datasetId: DatasetId;
  rawLabel: string;
  imageUri: string;
  plantPartHint?: PlantPart;
  splitHint?: SplitName;
  boundingBoxes?: RawBoundingBox[];
  qualityScore?: number; // 0..1 client/ingest sharpness+exposure score
  lightingCondition?: 'harsh_sun' | 'shade' | 'overcast' | 'indoor_lab' | 'mixed';
  verifiedByExpert?: boolean;
  groupId?: string; // Prevents leakage when multiple crops/patches come from the same source photo
  metadata?: Record<string, unknown>;
}

export interface TaxonomyMappingRule {
  datasetId: DatasetId | '*';
  rawLabel: string;
  canonicalCropId: string;
  canonicalCropName: string;
  plantPart: PlantPart;
  visualCondition: VisualCondition;
  problemCategory: ProblemCategory;
  issueName: string;
  isHealthy: boolean;
  isRejectClass?: boolean;
}

export interface FieldAugmentationPlan {
  brightnessRange: [number, number];
  contrastRange: [number, number];
  maxRotationDeg: number;
  randomCropScale: [number, number];
  gaussianBlurProbability: number;
  horizontalFlipProbability: number;
  colorJitterProbability: number;
}

export const DEFAULT_FIELD_AUGMENTATIONS: FieldAugmentationPlan = {
  brightnessRange: [0.7, 1.35], // Harsh noon sunlight vs. canopy shade
  contrastRange: [0.75, 1.3],
  maxRotationDeg: 25,
  randomCropScale: [0.65, 1.0],
  gaussianBlurProbability: 0.25, // Simulates handheld mobile motion/focus softness
  horizontalFlipProbability: 0.5,
  colorJitterProbability: 0.4,
};

export interface IngestionPipelineConfig {
  minQualityScoreForDiagnosis: number;
  splitRatios: { train: number; val: number; test: number };
  maxLabToFieldRatio: number; // Caps PlantVillage dominance over field datasets
  seed: number;
  includeRejectClass: boolean;
  augmentations: FieldAugmentationPlan;
}

export const DEFAULT_PIPELINE_CONFIG: IngestionPipelineConfig = {
  minQualityScoreForDiagnosis: 0.35,
  splitRatios: { train: 0.75, val: 0.15, test: 0.1 },
  maxLabToFieldRatio: 2.0,
  seed: 42,
  includeRejectClass: true,
  augmentations: DEFAULT_FIELD_AUGMENTATIONS,
};

export interface MappedTrainingSample {
  sampleId: string;
  datasetId: DatasetId;
  domain: DatasetDomain;
  rawLabel: string;
  imageUri: string;
  cropId: string;
  cropName: string;
  cropCategory: CropCategory;
  plantPart: PlantPart;
  visualCondition: VisualCondition;
  problemCategory: ProblemCategory;
  issueName: string;
  isHealthy: boolean;
  isRejectClass: boolean;
  /** Routing key used to condition training & inference per Crop + Plant Part */
  cropPartRouteKey: string;
  /** Canonical fine-tuning target class identifier */
  targetClassKey: string;
  sampleWeight: number;
  split: SplitName;
  groupId: string;
  boundingBoxes: RawBoundingBox[];
  qualityScore: number;
  verifiedByExpert: boolean;
  recommendedAugmentations: string[];
}

export interface UnmappedSampleRecord {
  sampleId: string;
  datasetId: DatasetId;
  rawLabel: string;
  reason: string;
}

export interface TrainingManifestSummary {
  totalRawSamples: number;
  acceptedSamples: number;
  rejectedForQualityGate: number;
  deduplicatedCount: number;
  unmappedCount: number;
  splitCounts: Record<SplitName, number>;
  datasetCounts: Record<DatasetId, number>;
  domainCounts: Record<DatasetDomain, number>;
  cropPartRoutes: Record<string, number>;
  classCounts: Record<string, number>;
  classWeights: Record<string, number>;
  labDownsampledCount: number;
}

export interface TrainingPreparationManifest {
  pipelineVersion: string;
  createdAt: string;
  config: IngestionPipelineConfig;
  summary: TrainingManifestSummary;
  splits: Record<SplitName, MappedTrainingSample[]>;
  unmappedSamples: UnmappedSampleRecord[];
}

function rule(
  datasetId: DatasetId | '*',
  rawLabel: string,
  canonicalCropName: string,
  plantPart: PlantPart,
  visualCondition: VisualCondition,
  problemCategory: ProblemCategory,
  issueName: string,
  isHealthy = false,
  isRejectClass = false
): TaxonomyMappingRule {
  const profile = getCropProfile(canonicalCropName);
  return {
    datasetId,
    rawLabel,
    canonicalCropId: profile.id,
    canonicalCropName: profile.nameEn,
    plantPart,
    visualCondition,
    problemCategory,
    issueName,
    isHealthy,
    isRejectClass,
  };
}

/**
 * Curated cross-dataset label mappings uniting PlantVillage, PlantDoc, Mendeley,
 * crop-specific vegetable sets, and BloomGuard field hard cases into one taxonomy.
 */
export const TAXONOMY_MAPPING_RULES: TaxonomyMappingRule[] = [
  // --- Reject / Unclear Quality Gate ---
  rule('*', 'Unclear / Reject', 'Field Crop', 'non_plant', 'uncertain', 'uncertain', 'Unclear / Reject (Retake Needed)', false, true),
  rule('*', 'non_plant', 'Field Crop', 'non_plant', 'uncertain', 'uncertain', 'Non-Plant Subject', false, true),
  rule('*', 'blurry', 'Field Crop', 'non_plant', 'uncertain', 'uncertain', 'Blurry / Unreadable Capture', false, true),

  // --- PlantVillage Baseline Leaf Mappings ---
  rule('plantvillage', 'Tomato___Early_blight', 'Tomato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Early Blight (Alternaria solani)'),
  rule('plantvillage', 'Tomato___Late_blight', 'Tomato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Late Blight (Phytophthora infestans)'),
  rule('plantvillage', 'Tomato___Bacterial_spot', 'Tomato', 'leaf', 'suspected_bacterial', 'bacterial_disease', 'Bacterial Leaf Spot (Xanthomonas)'),
  rule('plantvillage', 'Tomato___Leaf_Mold', 'Tomato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Tomato Leaf Mold (Passalora fulva)'),
  rule('plantvillage', 'Tomato___Septoria_leaf_spot', 'Tomato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Septoria Leaf Spot'),
  rule('plantvillage', 'Tomato___Spider_mites Two-spotted_spider_mite', 'Tomato', 'leaf', 'insect_damage', 'mite_damage', 'Two-Spotted Spider Mite Damage'),
  rule('plantvillage', 'Tomato___Target_Spot', 'Tomato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Target Spot (Corynespora cassiicola)'),
  rule('plantvillage', 'Tomato___Tomato_Yellow_Leaf_Curl_Virus', 'Tomato', 'leaf', 'suspected_viral', 'viral_disease', 'Tomato Yellow Leaf Curl Virus (TYLCV)'),
  rule('plantvillage', 'Tomato___Tomato_mosaic_virus', 'Tomato', 'leaf', 'suspected_viral', 'viral_disease', 'Tomato Mosaic Virus (ToMV)'),
  rule('plantvillage', 'Tomato___healthy', 'Tomato', 'leaf', 'healthy', 'healthy', 'Healthy Tomato Leaf', true),
  rule('plantvillage', 'Pepper,_bell___Bacterial_spot', 'Chilli', 'leaf', 'suspected_bacterial', 'bacterial_disease', 'Bell Pepper / Chilli Bacterial Leaf Spot'),
  rule('plantvillage', 'Pepper,_bell___healthy', 'Chilli', 'leaf', 'healthy', 'healthy', 'Healthy Pepper / Chilli Leaf', true),
  rule('plantvillage', 'Potato___Early_blight', 'Potato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Potato Early Blight (Alternaria solani)'),
  rule('plantvillage', 'Potato___Late_blight', 'Potato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Potato Late Blight (Phytophthora infestans)'),
  rule('plantvillage', 'Potato___healthy', 'Potato', 'leaf', 'healthy', 'healthy', 'Healthy Potato Leaf', true),
  rule('plantvillage', 'Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot', 'Maize (Corn)', 'leaf', 'suspected_fungal', 'fungal_disease', 'Corn Gray Leaf Spot (Cercospora)'),
  rule('plantvillage', 'Corn_(maize)___Common_rust_', 'Maize (Corn)', 'leaf', 'suspected_fungal', 'fungal_disease', 'Common Corn Rust (Puccinia sorghi)'),
  rule('plantvillage', 'Corn_(maize)___Northern_Leaf_Blight', 'Maize (Corn)', 'leaf', 'suspected_fungal', 'fungal_disease', 'Northern Corn Leaf Blight'),
  rule('plantvillage', 'Corn_(maize)___healthy', 'Maize (Corn)', 'leaf', 'healthy', 'healthy', 'Healthy Maize Leaf', true),
  rule('plantvillage', 'Grape___Black_rot', 'Grape', 'leaf', 'suspected_fungal', 'fungal_disease', 'Grape Black Rot'),
  rule('plantvillage', 'Grape___Esca_(Black_Measles)', 'Grape', 'leaf', 'suspected_fungal', 'fungal_disease', 'Grape Esca (Black Measles)'),
  rule('plantvillage', 'Grape___Leaf_blight_(Isariopsis_Leaf_Spot)', 'Grape', 'leaf', 'suspected_fungal', 'fungal_disease', 'Grape Leaf Blight'),
  rule('plantvillage', 'Grape___healthy', 'Grape', 'leaf', 'healthy', 'healthy', 'Healthy Grape Leaf', true),
  rule('plantvillage', 'Apple___Apple_scab', 'Apple', 'leaf', 'suspected_fungal', 'fungal_disease', 'Apple Scab (Venturia inaequalis)'),
  rule('plantvillage', 'Apple___Black_rot', 'Apple', 'leaf', 'suspected_fungal', 'fungal_disease', 'Apple Black Rot'),
  rule('plantvillage', 'Apple___Cedar_apple_rust', 'Apple', 'leaf', 'suspected_fungal', 'fungal_disease', 'Cedar Apple Rust'),
  rule('plantvillage', 'Apple___healthy', 'Apple', 'leaf', 'healthy', 'healthy', 'Healthy Apple Leaf', true),
  rule('plantvillage', 'Soybean___healthy', 'Soybean', 'leaf', 'healthy', 'healthy', 'Healthy Soybean Leaf', true),
  rule('plantvillage', 'Squash___Powdery_mildew', 'Cucumber / Gourds', 'leaf', 'suspected_fungal', 'fungal_disease', 'Squash Powdery Mildew'),
  rule('plantvillage', 'Strawberry___Leaf_scorch', 'Strawberry', 'leaf', 'suspected_fungal', 'fungal_disease', 'Strawberry Leaf Scorch'),
  rule('plantvillage', 'Strawberry___healthy', 'Strawberry', 'leaf', 'healthy', 'healthy', 'Healthy Strawberry Leaf', true),

  // --- PlantDoc Field-In-The-Wild Mappings ---
  rule('plantdoc', 'Apple leaf', 'Apple', 'leaf', 'healthy', 'healthy', 'Healthy Apple Leaf', true),
  rule('plantdoc', 'Apple rust leaf', 'Apple', 'leaf', 'suspected_fungal', 'fungal_disease', 'Cedar Apple Rust'),
  rule('plantdoc', 'Apple Scab Leaf', 'Apple', 'leaf', 'suspected_fungal', 'fungal_disease', 'Apple Scab (Venturia inaequalis)'),
  rule('plantdoc', 'Bell_pepper leaf', 'Chilli', 'leaf', 'healthy', 'healthy', 'Healthy Bell Pepper / Chilli Leaf', true),
  rule('plantdoc', 'Bell_pepper leaf spot', 'Chilli', 'leaf', 'suspected_bacterial', 'bacterial_disease', 'Bell Pepper / Chilli Bacterial Leaf Spot'),
  rule('plantdoc', 'Blueberry leaf', 'Blueberry', 'leaf', 'healthy', 'healthy', 'Healthy Blueberry Leaf', true),
  rule('plantdoc', 'Cherry leaf', 'Cherry', 'leaf', 'healthy', 'healthy', 'Healthy Cherry Leaf', true),
  rule('plantdoc', 'Corn Gray leaf spot', 'Maize (Corn)', 'leaf', 'suspected_fungal', 'fungal_disease', 'Corn Gray Leaf Spot (Cercospora)'),
  rule('plantdoc', 'Corn leaf blight', 'Maize (Corn)', 'leaf', 'suspected_fungal', 'fungal_disease', 'Northern Corn Leaf Blight'),
  rule('plantdoc', 'Corn rust leaf', 'Maize (Corn)', 'leaf', 'suspected_fungal', 'fungal_disease', 'Common Corn Rust (Puccinia sorghi)'),
  rule('plantdoc', 'grape leaf', 'Grape', 'leaf', 'healthy', 'healthy', 'Healthy Grape Leaf', true),
  rule('plantdoc', 'grape leaf black rot', 'Grape', 'leaf', 'suspected_fungal', 'fungal_disease', 'Grape Black Rot'),
  rule('plantdoc', 'Peach leaf', 'Peach', 'leaf', 'healthy', 'healthy', 'Healthy Peach Leaf', true),
  rule('plantdoc', 'Potato leaf early blight', 'Potato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Potato Early Blight (Alternaria solani)'),
  rule('plantdoc', 'Potato leaf late blight', 'Potato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Potato Late Blight (Phytophthora infestans)'),
  rule('plantdoc', 'Raspberry leaf', 'Raspberry', 'leaf', 'healthy', 'healthy', 'Healthy Raspberry Leaf', true),
  rule('plantdoc', 'Soyabean leaf', 'Soybean', 'leaf', 'healthy', 'healthy', 'Healthy Soybean Leaf', true),
  rule('plantdoc', 'Squash Powdery mildew leaf', 'Cucumber / Gourds', 'leaf', 'suspected_fungal', 'fungal_disease', 'Squash Powdery Mildew'),
  rule('plantdoc', 'Strawberry leaf', 'Strawberry', 'leaf', 'healthy', 'healthy', 'Healthy Strawberry Leaf', true),
  rule('plantdoc', 'Tomato Early blight leaf', 'Tomato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Early Blight (Alternaria solani)'),
  rule('plantdoc', 'Tomato leaf', 'Tomato', 'leaf', 'healthy', 'healthy', 'Healthy Tomato Leaf', true),
  rule('plantdoc', 'Tomato leaf bacterial spot', 'Tomato', 'leaf', 'suspected_bacterial', 'bacterial_disease', 'Bacterial Leaf Spot (Xanthomonas)'),
  rule('plantdoc', 'Tomato leaf late blight', 'Tomato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Late Blight (Phytophthora infestans)'),
  rule('plantdoc', 'Tomato leaf mosaic virus', 'Tomato', 'leaf', 'suspected_viral', 'viral_disease', 'Tomato Mosaic Virus (ToMV)'),
  rule('plantdoc', 'Tomato leaf yellow virus', 'Tomato', 'leaf', 'suspected_viral', 'viral_disease', 'Tomato Yellow Leaf Curl Virus (TYLCV)'),
  rule('plantdoc', 'Tomato mold leaf', 'Tomato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Tomato Leaf Mold (Passalora fulva)'),
  rule('plantdoc', 'Tomato Septoria leaf spot', 'Tomato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Septoria Leaf Spot'),
  rule('plantdoc', 'Tomato two spotted spider mites leaf', 'Tomato', 'leaf', 'insect_damage', 'mite_damage', 'Two-Spotted Spider Mite Damage'),

  // --- Mendeley Crop Pest & Disease Detection (22 Classes) ---
  rule('mendeley_crop_pest', 'Tomato_healthy', 'Tomato', 'leaf', 'healthy', 'healthy', 'Healthy Tomato Leaf', true),
  rule('mendeley_crop_pest', 'Tomato_leaf_blight', 'Tomato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Tomato Leaf Blight'),
  rule('mendeley_crop_pest', 'Tomato_leaf_curl', 'Tomato', 'leaf', 'suspected_viral', 'viral_disease', 'Tomato Yellow Leaf Curl Virus (TYLCV)'),
  rule('mendeley_crop_pest', 'Tomato_septoria_leaf_spot', 'Tomato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Septoria Leaf Spot'),
  rule('mendeley_crop_pest', 'Tomato_verticillium_wilt', 'Tomato', 'leaf', 'suspected_fungal', 'fungal_disease', 'Verticillium Wilt'),
  rule('mendeley_crop_pest', 'Maize_healthy', 'Maize (Corn)', 'leaf', 'healthy', 'healthy', 'Healthy Maize Leaf', true),
  rule('mendeley_crop_pest', 'Maize_fall_armyworm', 'Maize (Corn)', 'leaf', 'insect_damage', 'pest_insect', 'Fall Armyworm (Spodoptera frugiperda)'),
  rule('mendeley_crop_pest', 'Maize_grasshoper', 'Maize (Corn)', 'leaf', 'insect_damage', 'pest_insect', 'Grasshopper Foliar Feeding'),
  rule('mendeley_crop_pest', 'Maize_grasshopper', 'Maize (Corn)', 'leaf', 'insect_damage', 'pest_insect', 'Grasshopper Foliar Feeding'),
  rule('mendeley_crop_pest', 'Maize_leaf_beetle', 'Maize (Corn)', 'leaf', 'insect_damage', 'pest_insect', 'Maize Leaf Beetle Damage'),
  rule('mendeley_crop_pest', 'Maize_leaf_blight', 'Maize (Corn)', 'leaf', 'suspected_fungal', 'fungal_disease', 'Northern Corn Leaf Blight'),
  rule('mendeley_crop_pest', 'Maize_leaf_spot', 'Maize (Corn)', 'leaf', 'suspected_fungal', 'fungal_disease', 'Corn Leaf Spot'),
  rule('mendeley_crop_pest', 'Maize_streak_virus', 'Maize (Corn)', 'leaf', 'suspected_viral', 'viral_disease', 'Maize Streak Virus'),
  rule('mendeley_crop_pest', 'Cassava_healthy', 'Cassava', 'leaf', 'healthy', 'healthy', 'Healthy Cassava Leaf', true),
  rule('mendeley_crop_pest', 'Cassava_bacterial_blight', 'Cassava', 'leaf', 'suspected_bacterial', 'bacterial_disease', 'Cassava Bacterial Blight'),
  rule('mendeley_crop_pest', 'Cassava_brown_spot', 'Cassava', 'leaf', 'suspected_fungal', 'fungal_disease', 'Cassava Brown Leaf Spot'),
  rule('mendeley_crop_pest', 'Cassava_green_mite', 'Cassava', 'leaf', 'insect_damage', 'mite_damage', 'Cassava Green Mite Damage'),
  rule('mendeley_crop_pest', 'Cassava_mosaic', 'Cassava', 'leaf', 'suspected_viral', 'viral_disease', 'Cassava Mosaic Disease'),
  rule('mendeley_crop_pest', 'Cashew_healthy', 'Cashew', 'leaf', 'healthy', 'healthy', 'Healthy Cashew Leaf', true),
  rule('mendeley_crop_pest', 'Cashew_anthracnose', 'Cashew', 'leaf', 'suspected_fungal', 'fungal_disease', 'Cashew Anthracnose'),
  rule('mendeley_crop_pest', 'Cashew_gumosis', 'Cashew', 'stem', 'suspected_fungal', 'fungal_disease', 'Cashew Gummosis'),
  rule('mendeley_crop_pest', 'Cashew_leaf_miner', 'Cashew', 'leaf', 'insect_damage', 'pest_insect', 'Cashew Leaf Miner'),
  rule('mendeley_crop_pest', 'Cashew_red_rust', 'Cashew', 'leaf', 'suspected_fungal', 'fungal_disease', 'Cashew Red Rust (Algal / Foliar Spot)'),

  // --- Crop-Specific Cauliflower Dataset (Mendeley) ---
  rule('mendeley_cauliflower', 'Alternaria_Leaf_Spot', 'Cabbage / Cauliflower', 'leaf', 'suspected_fungal', 'fungal_disease', 'Alternaria Leaf Spot'),
  rule('mendeley_cauliflower', 'Black_Rot', 'Cabbage / Cauliflower', 'leaf', 'suspected_bacterial', 'bacterial_disease', 'Black Rot (Xanthomonas campestris)'),
  rule('mendeley_cauliflower', 'Bacterial_spot_rot', 'Cabbage / Cauliflower', 'flower_bud', 'suspected_bacterial', 'bacterial_disease', 'Cauliflower Bacterial Spot / Curd Rot'),
  rule('mendeley_cauliflower', 'Downy_Mildew', 'Cabbage / Cauliflower', 'leaf', 'suspected_fungal', 'fungal_disease', 'Downy Mildew (Hyaloperonospora)'),
  rule('mendeley_cauliflower', 'Healthy', 'Cabbage / Cauliflower', 'whole_plant', 'healthy', 'healthy', 'Healthy Cauliflower', true),

  // --- BloomGuard Horticultural Flower & Blossom Hard Cases ---
  rule('bloomguard_hard_cases', 'Marigold_Alternaria_Petal_Blight', 'Marigold', 'open_blossom', 'suspected_fungal', 'fungal_disease', 'Alternaria Petal Blight'),
  rule('bloomguard_hard_cases', 'Marigold_Healthy_Blossom', 'Marigold', 'open_blossom', 'healthy', 'healthy', 'Healthy Marigold Blossom', true),
  rule('bloomguard_hard_cases', 'Jasmine_Budworm', 'Jasmine', 'flower_bud', 'insect_damage', 'pest_insect', 'Jasmine Budworm Damage'),
  rule('bloomguard_hard_cases', 'Jasmine_Healthy_Bud', 'Jasmine', 'flower_bud', 'healthy', 'healthy', 'Healthy Jasmine Bud', true),
  rule('bloomguard_hard_cases', 'Chilli_Blossom_Thrips_Drop', 'Chilli', 'open_blossom', 'insect_damage', 'pest_insect', 'Chilli Blossom Thrips / Flower Drop'),
  rule('bloomguard_hard_cases', 'Tomato_Heat_Blossom_Drop', 'Tomato', 'open_blossom', 'abiotic_stress', 'water_or_heat_stress', 'Heat Blossom Drop'),
  rule('bloomguard_hard_cases', 'Gerbera_Botrytis_Gray_Mold', 'Gerbera', 'open_blossom', 'suspected_fungal', 'fungal_disease', 'Botrytis Gray Mold'),
];

function normalizeLabelKey(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[_/,-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const RULE_LOOKUP = new Map<string, TaxonomyMappingRule>();
for (const entry of TAXONOMY_MAPPING_RULES) {
  RULE_LOOKUP.set(`${entry.datasetId}::${normalizeLabelKey(entry.rawLabel)}`, entry);
}

function deterministicHash(input: string, seed = 42): number {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function inferHeuristicsFromRawLabel(rawLabel: string): {
  cropName: string;
  plantPart: PlantPart;
  visualCondition: VisualCondition;
  problemCategory: ProblemCategory;
  issueName: string;
  isHealthy: boolean;
} {
  const lower = normalizeLabelKey(rawLabel);

  let plantPart: PlantPart = 'leaf';
  if (/blossom|flower|petal|corolla|panicle/.test(lower)) plantPart = 'open_blossom';
  else if (/bud|curd/.test(lower)) plantPart = 'flower_bud';
  else if (/fruit|pod|berry|boll/.test(lower)) plantPart = 'fruit_pod';
  else if (/stem|collar|gumosis|gummosis/.test(lower)) plantPart = 'stem';

  const isHealthy = /\bhealthy\b/.test(lower);
  let visualCondition: VisualCondition = 'uncertain';
  let problemCategory: ProblemCategory = 'uncertain';

  if (isHealthy) {
    visualCondition = 'healthy';
    problemCategory = 'healthy';
  } else if (/bacterial|xanthomonas|pseudomonas|black rot|canker/.test(lower)) {
    visualCondition = 'suspected_bacterial';
    problemCategory = 'bacterial_disease';
  } else if (/virus|mosaic|curl|streak/.test(lower)) {
    visualCondition = 'suspected_viral';
    problemCategory = 'viral_disease';
  } else if (/mite/.test(lower)) {
    visualCondition = 'insect_damage';
    problemCategory = 'mite_damage';
  } else if (/armyworm|borer|thrips|whitefly|aphid|miner|beetle|grasshop|hopper|budworm|insect/.test(lower)) {
    visualCondition = 'insect_damage';
    problemCategory = 'pest_insect';
  } else if (/blight|mildew|rust|mold|scab|rot|anthracnose|septoria|spot|fungal/.test(lower)) {
    visualCondition = 'suspected_fungal';
    problemCategory = 'fungal_disease';
  } else if (/heat|drought|water/.test(lower)) {
    visualCondition = 'abiotic_stress';
    problemCategory = 'water_or_heat_stress';
  } else if (/frost|cold/.test(lower)) {
    visualCondition = 'abiotic_stress';
    problemCategory = 'frost_or_cold_injury';
  }

  const firstToken = lower.split(' ')[0] || 'Field Crop';
  const cropName = getCropProfile(firstToken).nameEn;

  return {
    cropName,
    plantPart,
    visualCondition,
    problemCategory,
    issueName: rawLabel.replace(/[_]+/g, ' ').trim(),
    isHealthy,
  };
}

function selectAugmentations(
  sample: RawDatasetSample,
  domain: DatasetDomain,
  config: IngestionPipelineConfig
): string[] {
  const ops: string[] = [];
  if (domain === 'lab_controlled') {
    ops.push(
      `brightness(${config.augmentations.brightnessRange[0]}-${config.augmentations.brightnessRange[1]})`,
      `contrast(${config.augmentations.contrastRange[0]}-${config.augmentations.contrastRange[1]})`,
      `random_crop_scale(${config.augmentations.randomCropScale[0]}-${config.augmentations.randomCropScale[1]})`,
      'synthetic_soil_foliage_background_mix'
    );
  } else {
    ops.push(
      `brightness(${config.augmentations.brightnessRange[0]}-${config.augmentations.brightnessRange[1]})`,
      `contrast(${config.augmentations.contrastRange[0]}-${config.augmentations.contrastRange[1]})`,
      `rotate(±${config.augmentations.maxRotationDeg}deg)`,
      `horizontal_flip(p=${config.augmentations.horizontalFlipProbability})`
    );
  }
  if (config.augmentations.gaussianBlurProbability > 0 && !sample.verifiedByExpert) {
    ops.push(`slight_motion_blur(p=${config.augmentations.gaussianBlurProbability})`);
  }
  return ops;
}

/**
 * Maps a single raw dataset record to BloomGuard AI's canonical crop/plant-part/pest taxonomy.
 */
export function mapRawSampleToTaxonomy(
  sample: RawDatasetSample,
  config: IngestionPipelineConfig = DEFAULT_PIPELINE_CONFIG
): MappedTrainingSample | UnmappedSampleRecord {
  const descriptor = DATASET_SOURCES[sample.datasetId];
  const qualityScore = typeof sample.qualityScore === 'number' ? sample.qualityScore : 1;

  // Enforce the "Unclear / Reject" gate before forcing a crop/disease diagnosis
  if (qualityScore < config.minQualityScoreForDiagnosis) {
    if (!config.includeRejectClass) {
      return {
        sampleId: sample.sampleId,
        datasetId: sample.datasetId,
        rawLabel: sample.rawLabel,
        reason: `Rejected by quality gate (score ${qualityScore.toFixed(2)} < ${config.minQualityScoreForDiagnosis})`,
      };
    }
    const profile = getCropProfile('Field Crop');
    return {
      sampleId: sample.sampleId,
      datasetId: sample.datasetId,
      domain: descriptor.domain,
      rawLabel: sample.rawLabel,
      imageUri: sample.imageUri,
      cropId: profile.id,
      cropName: profile.nameEn,
      cropCategory: profile.category,
      plantPart: 'non_plant',
      visualCondition: 'uncertain',
      problemCategory: 'uncertain',
      issueName: 'Unclear / Reject (Low Image Quality)',
      isHealthy: false,
      isRejectClass: true,
      cropPartRouteKey: `${profile.id}::non_plant`,
      targetClassKey: 'reject::unclear_or_blurry',
      sampleWeight: 1.0,
      split: sample.splitHint || 'train',
      groupId: sample.groupId || sample.sampleId,
      boundingBoxes: sample.boundingBoxes || [],
      qualityScore,
      verifiedByExpert: Boolean(sample.verifiedByExpert),
      recommendedAugmentations: [],
    };
  }

  const normKey = normalizeLabelKey(sample.rawLabel);
  const matchedRule =
    RULE_LOOKUP.get(`${sample.datasetId}::${normKey}`) ||
    RULE_LOOKUP.get(`*::${normKey}`) ||
    null;

  let cropId: string;
  let cropName: string;
  let cropCategory: CropCategory;
  let plantPart: PlantPart;
  let visualCondition: VisualCondition;
  let problemCategory: ProblemCategory;
  let issueName: string;
  let isHealthy: boolean;
  let isRejectClass = false;

  if (matchedRule) {
    const profile = getCropProfile(matchedRule.canonicalCropName);
    cropId = profile.id;
    cropName = profile.nameEn;
    cropCategory = profile.category;
    plantPart = sample.plantPartHint || matchedRule.plantPart;
    visualCondition = matchedRule.visualCondition;
    problemCategory = matchedRule.problemCategory;
    issueName = matchedRule.issueName;
    isHealthy = matchedRule.isHealthy;
    isRejectClass = Boolean(matchedRule.isRejectClass);
  } else {
    const inferred = inferHeuristicsFromRawLabel(sample.rawLabel);
    if (inferred.visualCondition === 'uncertain' && !sample.plantPartHint) {
      return {
        sampleId: sample.sampleId,
        datasetId: sample.datasetId,
        rawLabel: sample.rawLabel,
        reason: `No canonical taxonomy mapping found for label "${sample.rawLabel}" in dataset "${sample.datasetId}"`,
      };
    }
    const profile = getCropProfile(inferred.cropName);
    cropId = profile.id;
    cropName = profile.nameEn;
    cropCategory = profile.category;
    plantPart = sample.plantPartHint || inferred.plantPart;
    visualCondition = inferred.visualCondition;
    problemCategory = inferred.problemCategory;
    issueName = inferred.issueName;
    isHealthy = inferred.isHealthy;
  }

  const cropPartRouteKey = `${cropId}::${plantPart}`;
  const targetClassKey = isRejectClass
    ? 'reject::unclear_or_blurry'
    : `${cropId}::${plantPart}::${visualCondition}::${slugify(issueName)}`;

  const expertBonus = sample.verifiedByExpert ? 1.25 : 1.0;
  const sampleWeight = Number((descriptor.defaultSampleWeight * expertBonus).toFixed(3));

  return {
    sampleId: sample.sampleId,
    datasetId: sample.datasetId,
    domain: descriptor.domain,
    rawLabel: sample.rawLabel,
    imageUri: sample.imageUri,
    cropId,
    cropName,
    cropCategory,
    plantPart,
    visualCondition,
    problemCategory,
    issueName,
    isHealthy,
    isRejectClass,
    cropPartRouteKey,
    targetClassKey,
    sampleWeight,
    split: sample.splitHint || 'train',
    groupId: sample.groupId || sample.sampleId,
    boundingBoxes: sample.boundingBoxes || [],
    qualityScore,
    verifiedByExpert: Boolean(sample.verifiedByExpert),
    recommendedAugmentations: selectAugmentations(sample, descriptor.domain, config),
  };
}

function assignGroupSplits(
  samples: MappedTrainingSample[],
  config: IngestionPipelineConfig
): void {
  // Respect explicit split hints first, then stratify remaining groupIds deterministically per class
  const byClass = new Map<string, MappedTrainingSample[]>();
  for (const s of samples) {
    const arr = byClass.get(s.targetClassKey) || [];
    arr.push(s);
    byClass.set(s.targetClassKey, arr);
  }

  const groupSplitCache = new Map<string, SplitName>();
  for (const [, classSamples] of byClass) {
    classSamples.sort(
      (a, b) =>
        deterministicHash(`${a.groupId}::${a.sampleId}`, config.seed) -
        deterministicHash(`${b.groupId}::${b.sampleId}`, config.seed)
    );

    const trainCut = Math.max(1, Math.round(classSamples.length * config.splitRatios.train));
    const valCut = Math.min(
      classSamples.length,
      trainCut + Math.round(classSamples.length * config.splitRatios.val)
    );

    for (let i = 0; i < classSamples.length; i++) {
      const s = classSamples[i];
      if (groupSplitCache.has(s.groupId)) {
        s.split = groupSplitCache.get(s.groupId)!;
        continue;
      }
      const assigned: SplitName = i < trainCut ? 'train' : i < valCut ? 'val' : 'test';
      s.split = assigned;
      groupSplitCache.set(s.groupId, assigned);
    }
  }
}

/**
 * End-to-end structured dataset ingestion pipeline:
 * 1. Deduplicates samples by imageUri/sampleId
 * 2. Applies quality gate -> Unclear/Reject class
 * 3. Maps PlantVillage, PlantDoc, Mendeley, and field hard cases to canonical Crop + PlantPart + Condition taxonomy
 * 4. Caps lab-only dominance over field-in-the-wild training samples
 * 5. Produces group-aware stratified train/val/test splits + balanced class weights
 */
export function buildTrainingPreparationManifest(
  rawSamples: RawDatasetSample[],
  overrides: Partial<IngestionPipelineConfig> = {}
): TrainingPreparationManifest {
  const config: IngestionPipelineConfig = {
    ...DEFAULT_PIPELINE_CONFIG,
    ...overrides,
    splitRatios: {
      ...DEFAULT_PIPELINE_CONFIG.splitRatios,
      ...(overrides.splitRatios || {}),
    },
    augmentations: {
      ...DEFAULT_FIELD_AUGMENTATIONS,
      ...(overrides.augmentations || {}),
    },
  };

  const seenUris = new Set<string>();
  const mapped: MappedTrainingSample[] = [];
  const unmappedSamples: UnmappedSampleRecord[] = [];
  let deduplicatedCount = 0;
  let rejectedForQualityGate = 0;

  for (const raw of rawSamples) {
    const dedupKey = `${raw.datasetId}::${raw.imageUri.trim()}`;
    if (seenUris.has(dedupKey)) {
      deduplicatedCount += 1;
      continue;
    }
    seenUris.add(dedupKey);

    const res = mapRawSampleToTaxonomy(raw, config);
    if ('reason' in res) {
      unmappedSamples.push(res);
      continue;
    }
    if (res.isRejectClass && (raw.qualityScore ?? 1) < config.minQualityScoreForDiagnosis) {
      rejectedForQualityGate += 1;
    }
    mapped.push(res);
  }

  // Rebalance lab-only samples per targetClassKey so PlantVillage doesn't drown out field photos
  const fieldCountByClass = new Map<string, number>();
  for (const s of mapped) {
    if (s.domain !== 'lab_controlled') {
      fieldCountByClass.set(s.targetClassKey, (fieldCountByClass.get(s.targetClassKey) || 0) + 1);
    }
  }

  const balanced: MappedTrainingSample[] = [];
  const labSeenByClass = new Map<string, number>();
  let labDownsampledCount = 0;

  for (const s of mapped) {
    if (s.domain === 'lab_controlled') {
      const fieldCount = fieldCountByClass.get(s.targetClassKey) || 0;
      if (fieldCount > 0) {
        const cap = Math.max(fieldCount, Math.round(fieldCount * config.maxLabToFieldRatio));
        const used = labSeenByClass.get(s.targetClassKey) || 0;
        if (used >= cap) {
          labDownsampledCount += 1;
          continue;
        }
        labSeenByClass.set(s.targetClassKey, used + 1);
      }
    }
    balanced.push(s);
  }

  // Only assign stratified splits for samples without an explicit dataset splitHint
  const needsSplit = balanced.filter((s, idx) => !rawSamples[idx]?.splitHint);
  if (needsSplit.length > 0) {
    assignGroupSplits(balanced, config);
  }

  const splits: Record<SplitName, MappedTrainingSample[]> = {
    train: [],
    val: [],
    test: [],
  };
  const datasetCounts: Record<DatasetId, number> = {
    plantvillage: 0,
    plantdoc: 0,
    mendeley_crop_pest: 0,
    kaggle_crop_pest: 0,
    mendeley_cauliflower: 0,
    bloomguard_hard_cases: 0,
  };
  const domainCounts: Record<DatasetDomain, number> = {
    lab_controlled: 0,
    field_in_the_wild: 0,
    mixed_field_and_lab: 0,
  };
  const cropPartRoutes: Record<string, number> = {};
  const classCounts: Record<string, number> = {};

  for (const s of balanced) {
    splits[s.split].push(s);
    datasetCounts[s.datasetId] += 1;
    domainCounts[s.domain] += 1;
    cropPartRoutes[s.cropPartRouteKey] = (cropPartRoutes[s.cropPartRouteKey] || 0) + 1;
    classCounts[s.targetClassKey] = (classCounts[s.targetClassKey] || 0) + 1;
  }

  const totalTrain = Math.max(1, splits.train.length);
  const numClasses = Math.max(1, Object.keys(classCounts).length);
  const classWeights: Record<string, number> = {};
  for (const [cls, count] of Object.entries(classCounts)) {
    const trainClsCount = splits.train.filter((s) => s.targetClassKey === cls).length || count;
    const rawWeight = totalTrain / (numClasses * Math.max(1, trainClsCount));
    classWeights[cls] = Number(Math.min(8, Math.max(0.25, rawWeight)).toFixed(3));
  }

  return {
    pipelineVersion: 'bloomguard-training-ingestion-v1.0',
    createdAt: new Date().toISOString(),
    config,
    summary: {
      totalRawSamples: rawSamples.length,
      acceptedSamples: balanced.length,
      rejectedForQualityGate,
      deduplicatedCount,
      unmappedCount: unmappedSamples.length,
      splitCounts: {
        train: splits.train.length,
        val: splits.val.length,
        test: splits.test.length,
      },
      datasetCounts,
      domainCounts,
      cropPartRoutes,
      classCounts,
      classWeights,
      labDownsampledCount,
    },
    splits,
    unmappedSamples,
  };
}

/**
 * Serializes a split of canonicalized samples into JSONL format ready for
 * multimodal or vision classifier fine-tuning jobs.
 */
export function toFineTuningJsonl(
  samples: MappedTrainingSample[],
  classWeights: Record<string, number> = {}
): string {
  return samples
    .map((s) =>
      JSON.stringify({
        sampleId: s.sampleId,
        imageUri: s.imageUri,
        sourceDataset: s.datasetId,
        domain: s.domain,
        cropPartRoute: s.cropPartRouteKey,
        targetClass: s.targetClassKey,
        labels: {
          cropId: s.cropId,
          cropName: s.cropName,
          cropCategory: s.cropCategory,
          plantPart: s.plantPart,
          visualCondition: s.visualCondition,
          problemCategory: s.problemCategory,
          issueName: s.issueName,
          isHealthy: s.isHealthy,
          isRejectClass: s.isRejectClass,
        },
        boundingBoxes: s.boundingBoxes,
        sampleWeight: Number((s.sampleWeight * (classWeights[s.targetClassKey] ?? 1)).toFixed(3)),
        augmentations: s.recommendedAugmentations,
      })
    )
    .join('\n');
}
