# Crop Support Matrix — BloomGuard AI

**Source of Truth:** `src/shared/cropRegistry.ts` (`CROP_REGISTRY`, `PLANTDOC_LEAF_SUPPORTED_IDS`, `getCropProfile()`).

BloomGuard AI no longer labels all crops uniformly as `"supported"`. Every crop exposes six explicit capability dimensions (`CropCapabilities`):
1. `cropRegistered`: Whether the crop has a curated agronomic profile in `CROP_REGISTRY`.
2. `agriculturalKnowledge`: Whether bilingual scouting notes, common problem lists, and non-dosage IPM workflows are available.
3. `flowerDetection`: Whether flower-tissue guidance/visual inspection is `supported`, `experimental`, or `unsupported`.
4. `flowerHealthClassification`: Whether blossom/bud condition screening is `supported`, `experimental` (no curated flower pathology dataset yet; confidence capped <= 72%), or `unsupported`.
5. `leafDiseaseModel`: Whether local PlantDoc leaf screening (`bloomguard-plantdoc-v1.0` & `bloomguard-pathogen-fungal-bacterial-v1.0`) is trained on this species (`supported` vs `unsupported`).
6. `expertValidated`: Whether agronomist-curated local field validation is complete (`false` until regional validation trials are recorded).

---

## Summary Tiers

| Support Tier (`supportLevel`) | Criteria | Leaf CV (`PlantDoc`) | Flower Health CV | Count in `CROP_REGISTRY` |
|---|---|---|---|---|
| `supported` | Registered crop **included in PlantDoc's 13 leaf species** | **Supported** (leaf captures only; suppressed on flower parts) | Experimental if flowering-priority crop (`tomato`), else Unsupported | **6** registered (`tomato`, `potato`, `cucumber`, `grape`, `maize`, `soybean`) + **7** PlantDoc-only leaf IDs recognized via `PLANTDOC_LEAF_SUPPORTED_IDS` (`apple`, `bell_pepper`, `blueberry`, `cherry`, `peach`, `raspberry`, `strawberry`) |
| `partial_flower_experimental` | Registered flowering/ornamental or priority horticultural crop **not in PlantDoc** | **Unsupported** (PlantDoc suppressed) | **Experimental** (Gemini visual inspection capped <= 72%; offline safe fallback) | **18** (`chilli`, `brinjal`, `okra`, `pomegranate`, `mango`, `marigold`, `jasmine`, `rose`, `chrysanthemum`, `hibiscus`, `gerbera`, `carnation`, `lily`, `orchid`, `tuberose`, `bougainvillea`, `sunflower`, `cotton`) |
| `knowledge_only` | Registered agronomic crop with IPM/weather/calendar guidance, OR unregistered custom crop name | **Unsupported** | **Unsupported** | **21** registered crops + any custom user crop fallback |

---

## Complete Registered Crop Matrix (45 Registered Crops)

| Crop (`id`) | Category | `supportLevel` | `leafDiseaseModel` | `flowerDetection` & `flowerHealthClassification` | `agriculturalKnowledge` | `expertValidated` |
|---|---|---|---|---|---|---|
| Tomato (`tomato`) | Vegetables | `supported` | `supported` | `experimental` | `true` | `false` |
| Chilli (`chilli`) | Vegetables | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Brinjal (`brinjal`) | Vegetables | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Okra (`okra`) | Vegetables | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Onion (`onion`) | Vegetables | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Potato (`potato`) | Vegetables | `supported` | `supported` | `unsupported` | `true` | `false` |
| Cabbage / Cauliflower (`cabbage`) | Vegetables | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Cucumber / Gourds (`cucumber`) | Vegetables | `supported` | `supported` | `unsupported` | `true` | `false` |
| Beans / Peas (`beans`) | Vegetables | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Pomegranate (`pomegranate`) | Fruits & Orchards | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Mango (`mango`) | Fruits & Orchards | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Banana (`banana`) | Fruits & Orchards | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Grape (`grape`) | Fruits & Orchards | `supported` | `supported` | `unsupported` | `true` | `false` |
| Papaya (`papaya`) | Fruits & Orchards | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Citrus (`citrus`) | Fruits & Orchards | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Guava (`guava`) | Fruits & Orchards | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Watermelon / Melon (`watermelon`) | Fruits & Orchards | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Marigold (`marigold`) | Flowers & Ornamentals | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Jasmine (`jasmine`) | Flowers & Ornamentals | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Rose (`rose`) | Flowers & Ornamentals | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Chrysanthemum (`chrysanthemum`) | Flowers & Ornamentals | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Hibiscus (`hibiscus`) | Flowers & Ornamentals | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Gerbera (`gerbera`) | Flowers & Ornamentals | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Carnation (`carnation`) | Flowers & Ornamentals | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Lily (`lily`) | Flowers & Ornamentals | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Orchid (`orchid`) | Flowers & Ornamentals | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Tuberose (`tuberose`) | Flowers & Ornamentals | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Bougainvillea (`bougainvillea`) | Flowers & Ornamentals | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Rice (`rice`) | Cereals & Millets | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Wheat (`wheat`) | Cereals & Millets | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Maize (`maize`) | Cereals & Millets | `supported` | `supported` | `unsupported` | `true` | `false` |
| Jowar / Sorghum (`sorghum`) | Cereals & Millets | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Ragi (`ragi`) | Cereals & Millets | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Soybean (`soybean`) | Pulses & Oilseeds | `supported` | `supported` | `unsupported` | `true` | `false` |
| Groundnut (`groundnut`) | Pulses & Oilseeds | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Tur / Pigeon Pea (`pigeonpea`) | Pulses & Oilseeds | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Chickpea (`chickpea`) | Pulses & Oilseeds | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Sunflower (`sunflower`) | Pulses & Oilseeds | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Cotton (`cotton`) | Cash & Plantation Crops | `partial_flower_experimental` | `unsupported` | `experimental` | `true` | `false` |
| Sugarcane (`sugarcane`) | Cash & Plantation Crops | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Coffee (`coffee`) | Cash & Plantation Crops | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Coconut / Arecanut (`coconut`) | Cash & Plantation Crops | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Turmeric (`turmeric`) | Spices | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Ginger (`ginger`) | Spices | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |
| Black Pepper (`black_pepper`) | Spices | `knowledge_only` | `unsupported` | `unsupported` | `true` | `false` |

### Custom Unregistered Crop Fallback
Calling `getCropProfile('Dragon Fruit')` returns:
- `supportLevel: 'knowledge_only'`
- `plantDocLeafSupported: false`
- `capabilities.cropRegistered: false`, `capabilities.agriculturalKnowledge: true`, `capabilities.flowerDetection: 'unsupported'`, `capabilities.flowerHealthClassification: 'unsupported'`, `capabilities.leafDiseaseModel: 'unsupported'`, `capabilities.expertValidated: false`.
