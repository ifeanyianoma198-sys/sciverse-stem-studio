export type AnimalCategoryId =
  | 'mammals'
  | 'birds'
  | 'reptiles'
  | 'amphibians'
  | 'fish'
  | 'insects'
  | 'arachnids'
  | 'invertebrates'
  | 'extinct'
  | 'fruits'
  | 'plants';

export type IucnCode = 'LC' | 'NT' | 'VU' | 'EN' | 'CR' | 'EW' | 'EX' | 'DD';

export type TaxonomicRank = 'Order' | 'Family' | 'Genus' | 'Species' | 'Subspecies';

export interface SubspeciesEntry {
  scientificName: string;
  commonName: string;
  parentSpecies?: string;
  parentCommonName?: string;
  region: string;
  distinction: string;
  iucnStatus: IucnCode;
  wikipediaUrl?: string;
  imageUrl?: string;
}

export interface SpeciesEntry {
  scientificName: string;
  commonName: string;
  family?: string;
  genus?: string;
  region: string;
  summary: string;
  iucnStatus: IucnCode;
  isPopular?: boolean;
  popularityRank?: number;
  subspeciesCount?: number;
  wikipediaUrl?: string;
  imageUrl?: string;
  subspecies?: SubspeciesEntry[];
}

export interface RelatedAnimalEntry {
  scientificName: string;
  commonName: string;
  rank?: TaxonomicRank;
  relationship: string;
  iucnStatus?: IucnCode;
  wikipediaUrl?: string;
  imageUrl?: string;
}

export interface GalleryImage {
  url: string;
  caption?: string;
  sourceName: string;
  sourceUrl?: string;
}

export interface TaxonCitation {
  name: string;
  url: string;
  note?: string;
}

export interface AnimalTaxonomy {
  kingdom: string;
  phylum: string;
  className: string;
  order: string;
  family: string;
  genus: string;
  species: string;
  subspecies?: string;
  recognizedSpeciesCount?: number;
  subspeciesCount?: number;
}

export interface AnimalVitalStats {
  topSpeed?: string;
  biteOrStrikeForce?: string;
  gestationOrIncubation?: string;
  offspringCount?: string;
  activityPattern?: string;
  socialStructure?: string;
  populationEstimate?: string;
  scientificEtymology?: string;
}

export interface AnimalDossier {
  id: string;
  commonName: string;
  scientificName: string;
  rank: TaxonomicRank;
  category: AnimalCategoryId;
  accentHex: string;
  iucnCode: IucnCode;
  iucnLabel: string;
  isExtinct?: boolean;
  eraOrExtinction?: string;
  parentSpecies?: {
    commonName: string;
    scientificName: string;
  };
  taxonomy: AnimalTaxonomy;
  habitat: string;
  distribution: string;
  diet: string;
  lifespan: string;
  sizeWeight: string;
  averageSize?: string;
  maximumSize?: string;
  weightKgLb?: string;
  predators?: string;
  threats?: string;
  sexualDimorphism?: string;
  subspeciesDifferences?: string;
  disputedClassification?: string;
  totalSpeciesInTaxon?: number;
  signatureTrait: string;
  summary: string;
  adaptations: string[];
  ecologicalRole: string;
  recognizedSpecies?: SpeciesEntry[];
  subspecies: SubspeciesEntry[];
  relatedAnimals?: RelatedAnimalEntry[];
  source?: 'curated' | 'gbif_ai' | 'gbif';
  anatomyAndMorphology?: string;
  behaviorAndSocial?: string;
  communication?: string;
  reproductionAndLifecycle?: string;
  evolutionAndOrigins?: string;
  conservationThreats?: string;
  funFacts?: string[];
  vitalStats?: AnimalVitalStats;
  wikipediaUrl?: string;
  imageUrl?: string;
  imageSource?: string;
  galleryImages?: GalleryImage[];
  citations?: TaxonCitation[];
  gbifKey?: number;
  videoUrl?: string;
  videoPoster?: string;
  videoCaption?: string;
  videoSource?: string;
  videoSources?: Array<{ url: string; mime: string; width?: number; height?: number }>;
}

export const ANIMAL_CATEGORIES: { id: 'all' | AnimalCategoryId; label: string }[] = [
  { id: 'all', label: 'All Life' },
  { id: 'fruits', label: 'Fruits & Berries' },
  { id: 'plants', label: 'Plants & Trees' },
  { id: 'mammals', label: 'Mammals' },
  { id: 'birds', label: 'Birds' },
  { id: 'reptiles', label: 'Reptiles' },
  { id: 'amphibians', label: 'Amphibians' },
  { id: 'fish', label: 'Fish & Sharks' },
  { id: 'insects', label: 'Insects' },
  { id: 'arachnids', label: 'Arachnids' },
  { id: 'invertebrates', label: 'Other Invertebrates' },
  { id: 'extinct', label: 'Extinct Animals' },
];

export const IUCN_BADGE_MAP: Record<IucnCode, { label: string; hex: string }> = {
  LC: { label: 'Least Concern', hex: '#22C55E' },
  NT: { label: 'Near Threatened', hex: '#84CC16' },
  VU: { label: 'Vulnerable', hex: '#EAB308' },
  EN: { label: 'Endangered', hex: '#F97316' },
  CR: { label: 'Critically Endangered', hex: '#EF4444' },
  EW: { label: 'Extinct in the Wild', hex: '#A855F7' },
  EX: { label: 'Extinct', hex: '#71717A' },
  DD: { label: 'Data Deficient', hex: '#64748B' },
};

export const CURATED_ANIMALS: AnimalDossier[] = [
  {
    id: 'panthera_tigris',
    commonName: 'Tiger',
    scientificName: 'Panthera tigris',
    rank: 'Species',
    category: 'mammals',
    accentHex: '#F97316',
    iucnCode: 'EN',
    iucnLabel: 'Endangered',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Mammalia',
      order: 'Carnivora',
      family: 'Felidae',
      genus: 'Panthera',
      species: 'P. tigris',
    },
    habitat: 'Tropical rainforests, mangrove swamps, taiga forests & alluvial grasslands',
    distribution: 'Indian Subcontinent, Russian Far East, Sumatra & Indochina',
    diet: 'Obligate apex carnivore (sambar deer, wild boar, gaur, chital)',
    lifespan: '10–15 years (wild), up to 20–24 years (protected)',
    sizeWeight: '2.2–3.3 m length · 90–300 kg',
    signatureTrait: 'Unique individual stripe patterns extending onto skin pigmentation',
    summary:
      'The largest extant felid species. Modern genetic taxonomy recognizes continental and Sunda subspecies lineages adapted to environments ranging from frozen Siberian cedar forests to tropical Sundarbans mangroves.',
    adaptations: [
      'Retractable curved claws & flexible spine delivering 4,500 N bite force',
      'Reflective tapetum lucidum granting six times better low-light night vision than humans',
      'Disruptive vertical striping breaking body silhouette in tall grass & canopy shadows',
      'Muscular forelimbs capable of subduing prey over three times body weight',
    ],
    ecologicalRole:
      'Keystone umbrella apex predator regulating wild herbivore populations and maintaining trophic forest regeneration.',
    subspecies: [
      {
        scientificName: 'Panthera tigris tigris',
        commonName: 'Bengal Tiger',
        region: 'India, Bangladesh, Nepal, Bhutan',
        distinction: 'Dense orange coat, thick dark stripes, thrives in Sundarbans mangroves',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Panthera tigris altaica',
        commonName: 'Siberian (Amur) Tiger',
        region: 'Russian Far East & Northeast China',
        distinction: 'Largest subspecies; pale winter fur, extra fat layer & sprawling home ranges',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Panthera tigris sondaica',
        commonName: 'Sumatran Tiger',
        region: 'Sumatra Island, Indonesia',
        distinction: 'Smallest surviving subspecies; darkest coat & closely spaced narrow stripes',
        iucnStatus: 'CR',
      },
      {
        scientificName: 'Panthera tigris jacksoni',
        commonName: 'Malayan Tiger',
        region: 'Malay Peninsula',
        distinction: 'Genetically distinct mainland population occupying closed-canopy Dipterocarp forests',
        iucnStatus: 'CR',
      },
      {
        scientificName: 'Panthera tigris corbetti',
        commonName: 'Indochinese Tiger',
        region: 'Thailand, Myanmar, Laos upland forests',
        distinction: 'Smaller skull morphology and darker base ochre fur than Bengal tigers',
        iucnStatus: 'EN',
      },
    ],
    relatedAnimals: [
      {
        scientificName: 'Panthera leo',
        commonName: 'Lion',
        rank: 'Species',
        relationship: 'Closest sister apex species in Genus Panthera',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Panthera uncia',
        commonName: 'Snow Leopard',
        rank: 'Species',
        relationship: 'Closely allied sister species in Genus Panthera',
        iucnStatus: 'VU',
      },
    ],
  },
  {
    id: 'canis_lupus',
    commonName: 'Gray Wolf',
    scientificName: 'Canis lupus',
    rank: 'Species',
    category: 'mammals',
    accentHex: '#94A3B8',
    iucnCode: 'LC',
    iucnLabel: 'Least Concern',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Mammalia',
      order: 'Carnivora',
      family: 'Canidae',
      genus: 'Canis',
      species: 'C. lupus',
    },
    habitat: 'Arctic tundra, boreal taiga, temperate mountains & arid steppe',
    distribution: 'North America, Europe, Central Asia, Himalayas & Arctic Archipelago',
    diet: 'Social cooperative carnivore (caribou, elk, moose, bison, lagomorphs)',
    lifespan: '6–8 years (wild), up to 14 years (captivity)',
    sizeWeight: '1.05–1.60 m head-body · 24–72 kg',
    signatureTrait: 'Cooperative pack hunting and long-range harmonic howling communication',
    summary:
      'The most widely distributed large wild canid and ancestor of the domestic dog (Canis lupus familiaris). Over 30 recognized living and historical subspecies show extreme Bergmann-rule size scaling from desert wolves to Arctic wolves.',
    adaptations: [
      'Carnassial shearing molars + 1,800 N bone-crushing bite force',
      'Broad webbed-toe paws functioning as snowshoes across deep powder and thin crust ice',
      'Counter-current heat exchange in limb capillaries preventing frostbite down to -45 °C',
      'High-endurance slow-twitch muscle fibers enabling 60+ km daily trotting',
    ],
    ecologicalRole:
      'Triggers trophic cascades: stabilizes riparian willow vegetation by keeping elk and deer browsing pressure mobile.',
    subspecies: [
      {
        scientificName: 'Canis lupus arctos',
        commonName: 'Arctic Wolf',
        region: 'Canadian Arctic Islands & Northern Greenland',
        distinction: 'Thick insulated cream-white pelage, shorter ears & snout reducing heat loss',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Canis lupus occidentalis',
        commonName: 'Northwestern (Mackenzie Valley) Wolf',
        region: 'Alaska, Western Canada, Northern Rockies',
        distinction: 'Largest extant wolf subspecies (males frequently exceeding 60 kg)',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Canis lupus baileyi',
        commonName: 'Mexican Gray Wolf',
        region: 'Southwestern USA & Northern Mexico',
        distinction: 'Smallest North American wolf; grizzled ochre-black ruff around shoulders',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Canis lupus pallipes',
        commonName: 'Indian Gray Wolf',
        region: 'Indian Subcontinent & Southwest Asia',
        distinction: 'Short tan summer coat lacking dense underfur; adapted to hot semi-arid scrub',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Canis lupus dingo',
        commonName: 'Australian Dingo',
        region: 'Mainland Australia',
        distinction: 'Sandy-ginger feral-ancient canid lineage with flexible wrists for climbing',
        iucnStatus: 'VU',
      },
    ],
    relatedAnimals: [
      {
        scientificName: 'Canis latrans',
        commonName: 'Coyote',
        rank: 'Species',
        relationship: 'Close North American congener in Genus Canis',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Lycaon pictus',
        commonName: 'African Wild Dog',
        rank: 'Species',
        relationship: 'Pack-hunting social relative in Family Canidae',
        iucnStatus: 'EN',
      },
    ],
  },
  {
    id: 'panthera_pardus',
    commonName: 'Leopard',
    scientificName: 'Panthera pardus',
    rank: 'Species',
    category: 'mammals',
    accentHex: '#F59E0B',
    iucnCode: 'VU',
    iucnLabel: 'Vulnerable',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Mammalia',
      order: 'Carnivora',
      family: 'Felidae',
      genus: 'Panthera',
      species: 'P. pardus',
    },
    habitat: 'Savanna woodlands, mountain cliffs, temperate broadleaf & dense rainforests',
    distribution: 'Sub-Saharan Africa, Arabia, Anatolia, Caucasus, India, Sri Lanka & Amur basin',
    diet: 'Opportunistic ambush carnivore (impala, baboons, roe deer, rodents)',
    lifespan: '12–17 years',
    sizeWeight: '1.0–1.9 m body + tail · 30–90 kg',
    signatureTrait: 'Extraordinary neck & jaw power to hoist heavy carcasses up vertical tree trunks',
    summary:
      'The master generalist big cat spanning tropical equatorial jungles and snowy Far Eastern forests across eight recognized subspecies, ranging from common African savanna populations to critically imperiled Amur and Javan leopards.',
    adaptations: [
      'Hollow-centered rosettes camouflaging seamlessly in dappled canopy light',
      'Rotating shoulder blade joints + heavy dewclaws for vertical bark climbing head-first',
      'Elastic spine and Achilles tendon producing 6 m horizontal & 3 m vertical leaps',
    ],
    ecologicalRole:
      'Mid-to-top mesocarnivore that caches prey arboreally, keeping scavengers in check and culling weak ungulates.',
    subspecies: [
      {
        scientificName: 'Panthera pardus orientalis',
        commonName: 'Amur Leopard',
        region: 'Primorye (Russia) & Jilin (China)',
        distinction: 'Rarest wild cat subspecies (~120 left); 7 cm winter coat & pale spaced rosettes',
        iucnStatus: 'CR',
      },
      {
        scientificName: 'Panthera pardus pardus',
        commonName: 'African Leopard',
        region: 'Sub-Saharan Africa',
        distinction: 'High genetic & coat-pattern diversity across deserts, bushveld, and rainforests',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Panthera pardus kotiya',
        commonName: 'Sri Lankan Leopard',
        region: 'Sri Lanka',
        distinction: 'Top terrestrial predator on island; noticeably large rusty-gold coat without lion competition',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Panthera pardus melas',
        commonName: 'Javan Leopard',
        region: 'Java Island, Indonesia',
        distinction: 'Highest natural rate of melanistic ("black panther") morphs in damp montane forest',
        iucnStatus: 'CR',
      },
    ],
    relatedAnimals: [
      {
        scientificName: 'Panthera onca',
        commonName: 'Jaguar',
        rank: 'Species',
        relationship: 'Rosette-patterned New World sister species in Genus Panthera',
        iucnStatus: 'NT',
      },
      {
        scientificName: 'Neofelis nebulosa',
        commonName: 'Clouded Leopard',
        rank: 'Species',
        relationship: 'Arboreal sister genus in Subfamily Pantherinae',
        iucnStatus: 'VU',
      },
    ],
  },
  {
    id: 'giraffe_camelopardalis',
    commonName: 'Giraffe',
    scientificName: 'Giraffa camelopardalis',
    rank: 'Species',
    category: 'mammals',
    accentHex: '#D97706',
    iucnCode: 'VU',
    iucnLabel: 'Vulnerable',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Mammalia',
      order: 'Artiodactyla',
      family: 'Giraffidae',
      genus: 'Giraffa',
      species: 'G. camelopardalis',
    },
    habitat: 'Acacia savannas, open woodlands & dry scrubland',
    distribution: 'East, Southern, Central & West Africa',
    diet: 'Specialized high-canopy herbivore (Acacia/Vachellia leaves & thorns)',
    lifespan: '20–25 years (wild)',
    sizeWeight: '4.3–5.7 m tall · 800–1,400 kg',
    signatureTrait: 'Seven elongated cervical vertebrae + specialized rete mirabile cranial blood pressure valves',
    summary:
      'Earth’s tallest living terrestrial mammal. Distinct coat reticulation patterns and skull ossicone shapes distinguish regional subspecies and taxonomic lineages across the African continent.',
    adaptations: [
      '11 kg thick-walled heart generating ~280 mmHg systolic blood pressure to pump blood 2 m up to the brain',
      '45 cm prehensile slate-blue tongue with UV-protective melanin & thick papillae resisting Acacia thorns',
      'Tight collagen leg skin ("anti-gravity suit") preventing blood pooling in lower ankles',
    ],
    ecologicalRole:
      'High-browser pollinator & seed disperser shaping Acacia canopy architecture above lower herbivore reach.',
    subspecies: [
      {
        scientificName: 'Giraffa camelopardalis reticulata',
        commonName: 'Reticulated Giraffe',
        region: 'Northern Kenya, Southern Ethiopia & Somalia',
        distinction: 'Crisp polygonal chestnut-red patches framed by razor-thin bright white lines',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Giraffa camelopardalis tippelskirchi',
        commonName: 'Masai Giraffe',
        region: 'Central & Southern Kenya, Tanzania',
        distinction: 'Jagged, vine-leaf shaped dark brown spots extending all the way down hooves',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Giraffa camelopardalis camelopardalis',
        commonName: 'Nubian Giraffe (incl. Rothschild’s)',
        region: 'South Sudan, Ethiopia, Uganda & Western Kenya',
        distinction: 'Blocky pale-edged spots with clean white unspotted stockings below knees',
        iucnStatus: 'CR',
      },
      {
        scientificName: 'Giraffa camelopardalis peralta',
        commonName: 'West African Giraffe',
        region: 'Kouré region, Southwestern Niger',
        distinction: 'Very light, pale tan rectangular blotches & cream limbs',
        iucnStatus: 'VU',
      },
    ],
    relatedAnimals: [
      {
        scientificName: 'Okapia johnstoni',
        commonName: 'Okapi',
        rank: 'Species',
        relationship: 'Only other living species in Family Giraffidae',
        iucnStatus: 'EN',
      },
    ],
  },
  {
    id: 'gorilla_beringei',
    commonName: 'Eastern Gorilla',
    scientificName: 'Gorilla beringei',
    rank: 'Species',
    category: 'mammals',
    accentHex: '#10B981',
    iucnCode: 'CR',
    iucnLabel: 'Critically Endangered',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Mammalia',
      order: 'Primates',
      family: 'Hominidae',
      genus: 'Gorilla',
      species: 'G. beringei',
    },
    habitat: 'Albertine Rift montane cloud forests & subalpine bamboo zones (1,400–4,000 m)',
    distribution: 'DR Congo, Rwanda & Uganda',
    diet: 'Folivorous/herbivorous primate (wild celery, bamboo shoots, thistles, pith)',
    lifespan: '35–45 years',
    sizeWeight: '1.6–1.85 m standing · 140–210 kg (silverback males)',
    signatureTrait: 'Sagittal cranial crest anchoring massive temporalis jaw muscles for fibrous stems',
    summary:
      'The largest living primate species, divided into two geographically isolated subspecies across Central-East Africa sharing over 98% DNA homology with humans.',
    adaptations: [
      'Dense, thick long black pelage insulating Mountain Gorillas against freezing 0 °C volcanic slopes',
      'Fermentative enlarged hindgut colon digesting tough cellulose stems without fruit abundance',
      'Unique individual nose-print crease patterns used by field researchers for identification',
    ],
    ecologicalRole:
      'Forest gardener clearing understory tangles and dispersing giant forest tree seeds across steep watersheds.',
    subspecies: [
      {
        scientificName: 'Gorilla beringei beringei',
        commonName: 'Mountain Gorilla',
        region: 'Virunga Massif (Rwanda/Uganda/DRC) & Bwindi',
        distinction: 'Longest, shaggiest coat; broader chest & slightly shorter arms adapted to cold highlands',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Gorilla beringei graueri',
        commonName: 'Eastern Lowland (Grauer’s) Gorilla',
        region: 'Kahuzi-Biega & Maiko basins, Eastern DRC',
        distinction: 'Largest primate subspecies on Earth by weight; shorter fur and longer face',
        iucnStatus: 'CR',
      },
    ],
    relatedAnimals: [
      {
        scientificName: 'Gorilla gorilla',
        commonName: 'Western Gorilla',
        rank: 'Species',
        relationship: 'Sister species in Genus Gorilla (includes Western Lowland & Cross River subspecies)',
        iucnStatus: 'CR',
      },
      {
        scientificName: 'Pan troglodytes',
        commonName: 'Chimpanzee',
        rank: 'Species',
        relationship: 'Close hominid relative in Family Hominidae',
        iucnStatus: 'EN',
      },
    ],
  },
  {
    id: 'elephas_maximus',
    commonName: 'Asian Elephant',
    scientificName: 'Elephas maximus',
    rank: 'Species',
    category: 'mammals',
    accentHex: '#64748B',
    iucnCode: 'EN',
    iucnLabel: 'Endangered',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Mammalia',
      order: 'Proboscidea',
      family: 'Elephantidae',
      genus: 'Elephas',
      species: 'E. maximus',
    },
    habitat: 'Moist tropical broadleaf forests, grasslands & bamboo thickets',
    distribution: 'South & Southeast Asia (India, Sri Lanka, Sumatra, Borneo)',
    diet: 'Megaherbivore (grasses, palms, bark, figs — 150 kg/day)',
    lifespan: '60–70 years',
    sizeWeight: '2.4–3.2 m shoulder height · 2,500–5,000 kg',
    signatureTrait: 'Single prehensile finger tip at end of a 150,000-fascicle muscular trunk',
    summary:
      'Distinguished from African elephants by twin-domed cranial bosses, smaller rounded ears, and single-lip trunk tips. Includes insular dwarf Borneo and Sumatran subspecies.',
    adaptations: [
      'Infrasonic vocalizations (14–24 Hz) propagating kilometers through seismic ground vibrations',
      'Five-toed cushioned fibro-fatty foot pads absorbing shock and reading sub-surface tremors',
      'Six sequential sets of ridged grinding molars replacing worn teeth across a 65-year lifespan',
    ],
    ecologicalRole:
      'Ecosystem engineer opening light gaps in closed forest canopies and excelling in long-distance seed germination.',
    subspecies: [
      {
        scientificName: 'Elephas maximus indicus',
        commonName: 'Indian / Mainland Elephant',
        region: 'India, Nepal, Thailand, Myanmar, Vietnam',
        distinction: 'Lighter grey hide with smaller depigmented pink patches; males often tusked',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Elephas maximus maximus',
        commonName: 'Sri Lankan Elephant',
        region: 'Sri Lanka',
        distinction: 'Darkest skin with vibrant mottled pink spots on ears/face; <10% males carry tusks',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Elephas maximus sumatranus',
        commonName: 'Sumatran Elephant',
        region: 'Sumatra, Indonesia',
        distinction: '20 pairs of ribs (vs 19 in mainland); lighter coloration & sleeker build',
        iucnStatus: 'CR',
      },
      {
        scientificName: 'Elephas maximus borneensis',
        commonName: 'Borneo Pygmy Elephant',
        region: 'Sabah & Kalimantan, Borneo',
        distinction: 'Compact stature, disproportionately long tail touching ground, gentle rounded face',
        iucnStatus: 'EN',
      },
    ],
    relatedAnimals: [
      {
        scientificName: 'Loxodonta africana',
        commonName: 'African Bush Elephant',
        rank: 'Species',
        relationship: 'African sister genus in Family Elephantidae',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Loxodonta cyclotis',
        commonName: 'African Forest Elephant',
        rank: 'Species',
        relationship: 'Central African forest-dwelling relative in Family Elephantidae',
        iucnStatus: 'CR',
      },
    ],
  },
  {
    id: 'orcinus_orca',
    commonName: 'Orca (Killer Whale)',
    scientificName: 'Orcinus orca',
    rank: 'Species',
    category: 'mammals',
    accentHex: '#38BDF8',
    iucnCode: 'DD',
    iucnLabel: 'Data Deficient (Distinct Ecotypes)',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Mammalia',
      order: 'Artiodactyla (Cetacea)',
      family: 'Delphinidae',
      genus: 'Orcinus',
      species: 'O. orca',
    },
    habitat: 'All Earth oceans — polar pack ice to tropical pelagic zones',
    distribution: 'Cosmopolitan marine',
    diet: 'Culture-specific apex predator (salmon, herring, seals, baleen whales)',
    lifespan: '50–90 years (post-reproductive matriarchs up to 90+)',
    sizeWeight: '6–9.5 m · 3,600–6,000 kg',
    signatureTrait: 'Matrilineal cultural dialects & specialized cooperative wave-washing hunts',
    summary:
      'The largest member of the oceanic dolphin family. Distinct culturally isolated marine ecotypes (Resident, Bigg’s Transient, Offshore, Antarctic Type A/B/C/D) are increasingly recognized by cetologists as emerging subspecies or sibling species.',
    adaptations: [
      'Acoustic melon focusing high-frequency echolocation clicks through seawater',
      'Counter-shaded black-and-white patterning disrupting visual target lock underwater',
      'Unfused cervical vertebrae & 1.8 m male dorsal fin stabilizing high-speed 56 km/h sprints',
    ],
    ecologicalRole:
      'Global oceanic apex regulator structuring coastal pinniped, shark, and schooling fish dynamics.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Pseudorca crassidens',
        commonName: 'False Killer Whale',
        rank: 'Species',
        relationship: 'Fellow large predatory delphinid in Family Delphinidae',
        iucnStatus: 'NT',
      },
      {
        scientificName: 'Globicephala melas',
        commonName: 'Long-finned Pilot Whale',
        rank: 'Species',
        relationship: 'Matrilineal pod-living relative in Family Delphinidae',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'falco_peregrinus',
    commonName: 'Peregrine Falcon',
    scientificName: 'Falco peregrinus',
    rank: 'Species',
    category: 'birds',
    accentHex: '#3B82F6',
    iucnCode: 'LC',
    iucnLabel: 'Least Concern',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Aves',
      order: 'Falconiformes',
      family: 'Falconidae',
      genus: 'Falco',
      species: 'F. peregrinus',
    },
    habitat: 'Sea cliffs, mountain crags, river gorges & skyscraper ledges',
    distribution: 'All continents except Antarctica (19 recognized subspecies)',
    diet: 'Aerial avian predator (pigeons, shorebirds, starlings, ducks)',
    lifespan: '12–18 years',
    sizeWeight: '0.8–1.2 m wingspan · 0.6–1.5 kg',
    signatureTrait: 'Fastest animal on Earth: aerodynamic hunting stoop exceeding 320 km/h',
    summary:
      'A cosmopolitan raptor possessing 19 geographically specialized subspecies. Tomial notch beaks sever cervical vertebrae cleanly in mid-air strikes.',
    adaptations: [
      'Conical nasal tubercles inside nostrils act as aerodynamic baffles preventing lung rupture at 320+ km/h',
      'Third transparent nictitating eyelid sweeps moisture & dust clear during high-G dives',
      'Swept-back stiff narrow wings minimizing induced drag during teardrop diving tuck',
    ],
    ecologicalRole:
      'High-altitude aerial mesopredator regulating medium flocking bird populations along coastal flyways.',
    subspecies: [
      {
        scientificName: 'Falco peregrinus tundrius',
        commonName: 'Arctic Tundra Peregrine',
        region: 'Arctic Tundra (breeds), South America (winters)',
        distinction: 'Palish slate crown, ultra-long pointed migratory wings traveling 25,000 km/yr',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Falco peregrinus anatum',
        commonName: 'American Peregrine Falcon',
        region: 'North & Central America',
        distinction: 'Rich dark helmet hood and rufous-tinted barred breast',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Falco peregrinus pealei',
        commonName: 'Peale’s Peregrine',
        region: 'Aleutian Islands to Pacific Northwest',
        distinction: 'Largest & darkest falcon subspecies; heavily barred chest adapted to cold rain',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Falco peregrinus minor',
        commonName: 'African Peregrine',
        region: 'Sub-Saharan Africa',
        distinction: 'Compact resident subspecies nesting on dramatic inselberg granite faces',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'aquila_chrysaetos',
    commonName: 'Golden Eagle',
    scientificName: 'Aquila chrysaetos',
    rank: 'Species',
    category: 'birds',
    accentHex: '#CA8A04',
    iucnCode: 'LC',
    iucnLabel: 'Least Concern',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Aves',
      order: 'Accipitriformes',
      family: 'Accipitridae',
      genus: 'Aquila',
      species: 'A. chrysaetos',
    },
    habitat: 'Alpine tundra, rugged canyons, moorland & open steppe',
    distribution: 'Northern Hemisphere (North America, Europe, North Africa, Central & East Asia)',
    diet: 'Carnivore (hares, marmots, grouse, mountain goat kids)',
    lifespan: '20–32 years (wild)',
    sizeWeight: '1.8–2.34 m wingspan · 3.0–6.6 kg',
    signatureTrait: 'Golden-bronze nape hackles + 3,000+ kPa crushing hallux talon grip',
    summary:
      'Holarctic apex raptor holding sprawling 100 km² cliff territories across six recognized subspecies from Japan’s forest crags to Scottish moors.',
    adaptations: [
      'Dual-fovea binocular retinas resolve tiny hares over 3 km away cleanly',
      'Feathered tarsi protecting ankles down to the toes against bites and alpine frost',
      'Ratcheting flexor tendon locks clamp talons shut without sustained conscious muscle strain',
    ],
    ecologicalRole:
      'Controls mountain lagomorph and ground-squirrel populations across high-elevation ecosystems.',
    subspecies: [
      {
        scientificName: 'Aquila chrysaetos canadensis',
        commonName: 'North American Golden Eagle',
        region: 'Alaska, Western Canada, USA & Central Mexico',
        distinction: 'Broad pale golden nape ruff; long soaring primaries built for ridge thermals',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Aquila chrysaetos daphanea',
        commonName: 'Himalayan / Berkut Golden Eagle',
        region: 'Altai, Tien Shan & Himalayas',
        distinction: 'Largest subspecies (up to 7+ kg females); used for traditional horseback falconry',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Aquila chrysaetos japonica',
        commonName: 'Japanese Golden Eagle',
        region: 'Honshu & Hokkaido, Japan',
        distinction: 'Smallest & darkest subspecies maneuvering through steep forested valleys',
        iucnStatus: 'EN',
      },
    ],
  },
  {
    id: 'varanus_komodoensis',
    commonName: 'Komodo Dragon',
    scientificName: 'Varanus komodoensis',
    rank: 'Species',
    category: 'reptiles',
    accentHex: '#84CC16',
    iucnCode: 'EN',
    iucnLabel: 'Endangered',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Reptilia',
      order: 'Squamata',
      family: 'Varanidae',
      genus: 'Varanus',
      species: 'V. komodoensis',
    },
    habitat: 'Dry volcanic savanna grasslands, monsoon forest & rocky beaches',
    distribution: 'Komodo, Rinca, Flores, Gili Motang (Lesser Sunda Islands, Indonesia)',
    diet: 'Apex carnivore & carrion feeder (Timor deer, water buffalo, wild pigs)',
    lifespan: '30+ years',
    sizeWeight: '2.3–3.1 m · 70–130 kg',
    signatureTrait: 'Serrated ziphodont teeth paired with anticoagulant mandibular venom glands',
    summary:
      'Earth’s largest living lizard species, protected inside Lesser Sunda volcanic islands. Displays rare biological traits including facultative parthenogenesis in isolated females.',
    adaptations: [
      'Chainmail-like bony osteoderms embedded beneath scales acting as natural plate armor',
      'Jacobson’s vomeronasal organ tasting airborne carrion molecules up to 9.5 km downwind',
      'Venom proteins lower blood pressure violently and prevent clotting to induce rapid shock',
    ],
    ecologicalRole:
      'Sole island apex predator maintaining herbivore balance without mammalian competitors.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Varanus varius',
        commonName: 'Lace Monitor',
        rank: 'Species',
        relationship: 'Close Australian sister species in Genus Varanus sharing mandibular venom proteins',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Varanus salvator',
        commonName: 'Asian Water Monitor',
        rank: 'Species',
        relationship: 'Second-largest living lizard in Family Varanidae',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'ambystoma_mexicanum',
    commonName: 'Axolotl',
    scientificName: 'Ambystoma mexicanum',
    rank: 'Species',
    category: 'amphibians',
    accentHex: '#F472B6',
    iucnCode: 'CR',
    iucnLabel: 'Critically Endangered',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Amphibia',
      order: 'Urodela',
      family: 'Ambystomatidae',
      genus: 'Ambystoma',
      species: 'A. mexicanum',
    },
    habitat: 'High-altitude cool freshwater canals & remnant spring lakes',
    distribution: 'Lake Xochimilco & Chalco basin, Mexico City (Wild endemic)',
    diet: 'Benthic suction carnivore (aquatic worms, insect larvae, mollusks, small fish)',
    lifespan: '10–15 years',
    sizeWeight: '20–30 cm · 60–200 g',
    signatureTrait: 'Neotenic retention of feathery external gills + complete limb, spinal cord & heart regeneration',
    summary:
      'A neotenic salamander that reaches sexual maturity strictly in its aquatic larval body form without undergoing terrestrial metamorphosis, serving as biology’s premier model for scarless tissue regeneration.',
    adaptations: [
      'Dedifferentiates blastema stem cells to regrow entire amputated limbs, jawbones & brain regions cleanly',
      'Three pairs of branching fimbriated external rami gills extracting dissolved O₂ in cool canals',
      '32 billion base-pair genome (10× human size) packed with developmental repair switches',
    ],
    ecologicalRole:
      'Top benthic aquatic amphibian inside Mexico Valley spring canals, extremely sensitive to water quality & invasive carp.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Ambystoma andersoni',
        commonName: 'Anderson’s Salamander',
        rank: 'Species',
        relationship: 'Sister neotenic species in Genus Ambystoma endemic to Lake Zacapu',
        iucnStatus: 'CR',
      },
      {
        scientificName: 'Ambystoma tigrinum',
        commonName: 'Eastern Tiger Salamander',
        rank: 'Species',
        relationship: 'Closest widespread metamorphic relative in Genus Ambystoma',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'carcharodon_carcharias',
    commonName: 'Great White Shark',
    scientificName: 'Carcharodon carcharias',
    rank: 'Species',
    category: 'fish',
    accentHex: '#0EA5E9',
    iucnCode: 'VU',
    iucnLabel: 'Vulnerable',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Chondrichthyes',
      order: 'Lamniformes',
      family: 'Lamnidae',
      genus: 'Carcharodon',
      species: 'C. carcharias',
    },
    habitat: 'Temperate coastal shelves, seal rookeries & trans-oceanic pelagic corridors',
    distribution: 'Circumglobal temperate & subtropical oceans (Californian, South African, Australian & Mediterranean clades)',
    diet: 'Ontogenetic carnivore (fish as juveniles; pinnipeds, cetacean blubber & sea turtles as adults)',
    lifespan: '70+ years',
    sizeWeight: '4.0–6.1 m · 680–2,000+ kg',
    signatureTrait: 'Regional mesothermy heating swimming muscles + Ampullae of Lorenzini electroreception',
    summary:
      'The largest living predatory lamnid shark. Genetic studies reveal deep maternal philopatry dividing Pacific, North Atlantic/Mediterranean, and Indo-Pacific populations into distinct evolutionary lineages.',
    adaptations: [
      'Rete mirabile vascular heat exchangers keep core muscles 10–14 °C warmer than cold ocean water',
      'Snout electroreceptors detect micro-volt muscular heartbeats of hidden prey buried under sand',
      'Conveyor-belt rows of triangular serrated enamel teeth continuously shed and replace damaged blades',
    ],
    ecologicalRole:
      'Pelagic apex predator protecting coastal kelp forests indirectly by patrolling sea otter & pinniped zones.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Isurus oxyrinchus',
        commonName: 'Shortfin Mako Shark',
        rank: 'Species',
        relationship: 'Fastest lamnid sister species in Family Lamnidae',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Lamna nasus',
        commonName: 'Porbeagle Shark',
        rank: 'Species',
        relationship: 'Endothermic mackerel shark relative in Family Lamnidae',
        iucnStatus: 'VU',
      },
    ],
  },
  {
    id: 'octopus_vulgaris',
    commonName: 'Common Octopus',
    scientificName: 'Octopus vulgaris',
    rank: 'Species',
    category: 'invertebrates',
    accentHex: '#A855F7',
    iucnCode: 'LC',
    iucnLabel: 'Least Concern',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Mollusca',
      className: 'Cephalopoda',
      order: 'Octopoda',
      family: 'Octopodidae',
      genus: 'Octopus',
      species: 'O. vulgaris',
    },
    habitat: 'Rocky reefs, seagrass beds & coastal benthic crevices down to 200 m',
    distribution: 'Mediterranean, Eastern Atlantic & sister complex species globally',
    diet: 'Intelligent invertebrate predator (crabs, bivalves, lobsters, polychaetes)',
    lifespan: '1–2 years (semelparous reproduction)',
    sizeWeight: '0.6–1.3 m arm span · 1–5 kg',
    signatureTrait: 'Three hearts, copper-based blue hemocyanin blood & millisecond chromatophore skin camouflage',
    summary:
      'An invertebrate cognition benchmark possessing ~500 million neurons, two-thirds distributed directly along its eight semi-autonomous sucker-lined arms.',
    adaptations: [
      'Elastic skin papillae morph from glassy smooth to jagged coral-like texture in <200 milliseconds',
      'Extensive RNA editing recodes neural proteins rapidly for cold or warm thermal ocean shifts',
      'Chitinous parrot-beak + venomous posterior salivary gland drilling straight into clam shells',
    ],
    ecologicalRole:
      'Highly agile benthic crustacean regulator bridging reef invertebrate webs and marine predators.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Octopus sinensis',
        commonName: 'East Asian Common Octopus',
        rank: 'Species',
        relationship: 'Recently separated sister species in Genus Octopus',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Enteroctopus dofleini',
        commonName: 'Giant Pacific Octopus',
        rank: 'Species',
        relationship: 'Largest living octopus species in Family Enteroctopodidae',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'danaus_plexippus',
    commonName: 'Monarch Butterfly',
    scientificName: 'Danaus plexippus',
    rank: 'Species',
    category: 'insects',
    accentHex: '#FB923C',
    iucnCode: 'VU',
    iucnLabel: 'Vulnerable',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Arthropoda',
      className: 'Insecta',
      order: 'Lepidoptera',
      family: 'Nymphalidae',
      genus: 'Danaus',
      species: 'D. plexippus',
    },
    habitat: 'Milkweed meadows, open fields & high-altitude Mexican oyamel fir forests',
    distribution: 'Americas, Pacific Islands & Atlantic archipelagos',
    diet: 'Caterpillar: toxic Asclepias milkweed; Adult: floral nectar',
    lifespan: '2–5 weeks (summer generations); 8–9 months ("Methuselah" migratory generation)',
    sizeWeight: '8.9–10.2 cm wingspan · 0.5 g',
    signatureTrait: 'Multi-generational 4,800 km migration navigated via antennal sun-compass circadian clocks',
    summary:
      'Famous for one of the longest regular insect migrations on Earth. Separate migratory and non-migratory Caribbean/South American subspecies show genetic adaptations to wind endurance.',
    adaptations: [
      'Sequesters cardiac glycoside toxins from milkweed as caterpillars to become unpalatable to birds',
      'Light-sensitive cryptochromes inside antennae fuse daylight angle with geomagnetic field bearings',
      'Bright aposematic orange-and-black wing scales warn visual predators immediately',
    ],
    ecologicalRole:
      'Flagship pollinator linking summer prairie wildflower ecosystems to Mexican highland winter sanctuaries.',
    subspecies: [
      {
        scientificName: 'Danaus plexippus plexippus',
        commonName: 'Migratory North American Monarch',
        parentSpecies: 'Danaus plexippus',
        parentCommonName: 'Monarch Butterfly',
        region: 'Southern Canada, USA to Central Mexico oyamel forests',
        distinction: 'Elongated apex forewings specialized for 4,500+ km gliding thermals',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Danaus plexippus megalippe',
        commonName: 'Southern Non-Migratory Monarch',
        parentSpecies: 'Danaus plexippus',
        parentCommonName: 'Monarch Butterfly',
        region: 'Caribbean, Central America to Northern South America',
        distinction: 'Rounder shorter wings, darker hindwing borders & year-round resident breeding',
        iucnStatus: 'LC',
      },
    ],
    relatedAnimals: [
      {
        scientificName: 'Danaus gilippus',
        commonName: 'Queen Butterfly',
        rank: 'Species',
        relationship: 'Close congener in Genus Danaus sharing milkweed host plants',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'chiroptera_bat',
    commonName: 'Bat (Order Chiroptera)',
    scientificName: 'Chiroptera',
    rank: 'Order',
    category: 'mammals',
    accentHex: '#6366F1',
    iucnCode: 'LC',
    iucnLabel: 'Order Overview (1,400+ Species)',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Mammalia',
      order: 'Chiroptera',
      family: 'Multiple (21 Families)',
      genus: 'Multiple (230+ Genera)',
      species: '1,400+ living species',
    },
    habitat: 'Caves, hollow trees, tropical canopies, rock crevices, bridges & urban roosts',
    distribution: 'All continents except Antarctica',
    diet: 'Diverse across families: insectivores (~70%), frugivores/nectarivores, piscivores, carnivores & hematophages (3 vampire bat species)',
    lifespan: '10–30+ years (remarkably long-lived for small mammals; Brandt’s bat recorded at 41+ years)',
    sizeWeight: '2 g (Kitti’s hog-nosed bat) to 1.6 kg & 1.7 m wingspan (Giant golden-crowned flying fox)',
    signatureTrait: 'Only mammals capable of true powered flight using elongated phalanges supporting an elastic patagium wing membrane',
    summary:
      'Chiroptera is the second-largest order of mammals, comprising over 1,400 scientifically recognized species divided into Yinpterochiroptera (megabats and horseshoe bats) and Yangochiroptera (most echolocating microbats).',
    anatomyAndMorphology:
      'Bat wings are modified mammalian forelimbs in which four elongated fingers stretch a double-layered, vascularized skin membrane (patagium) rich in elastin and touch-sensitive Merkel cells. Most families possess specialized laryngeal muscles and intricate nose-leaves or tragus ear flaps for high-frequency ultrasonic echolocation.',
    behaviorAndSocial:
      'Predominantly nocturnal, many bats roost in colonies numbering from dozens to millions (such as Mexican free-tailed bats). Social grooming, vocal dialects, and communal pup nurseries are widespread.',
    reproductionAndLifecycle:
      'Most temperate species mate in autumn and females store sperm over winter (delayed fertilization) before giving birth to 1–2 altricial pups in late spring. Mothers nurse pups for 4–10 weeks until wing bones ossify.',
    evolutionAndOrigins:
      'Fossil bats such as Onychonycteris finneyi (Early Eocene, ~52.5 Ma) already possessed fully formed wings. Molecular phylogenetics places Chiroptera within Laurasiatheria alongside ungulates and carnivorans.',
    adaptations: [
      'True powered flapping flight enabled by lightweight fused bones and elongated digits II–V',
      'Ultrasonic laryngeal echolocation resolving millimeter-scale insect prey in total darkness',
      'Locking flexor tendons in hind claws allowing effortless upside-down hanging while asleep',
      'Specialized antiviral innate immunity suppressing inflammatory damage during high-metabolism flight',
    ],
    funFacts: [
      'Bats account for roughly 20% of all classified mammal species on Earth.',
      'A single little brown bat (Myotis lucifugus) can consume up to 1,000 mosquito-sized insects in one hour.',
      'Only 3 of the 1,400+ bat species feed on blood; hundreds pollinate mangoes, bananas, cacao, and agave.',
    ],
    ecologicalRole:
      'Essential nocturnal insect regulators, tropical rainforest seed dispersers, and pollinators saving billions in agricultural pest control annually.',
    recognizedSpecies: [
      {
        scientificName: 'Myotis lucifugus',
        commonName: 'Little Brown Bat',
        family: 'Vespertilionidae',
        region: 'North America',
        summary: 'Insectivorous vesper bat once among the most abundant North American bats, heavily impacted by white-nose syndrome.',
        iucnStatus: 'EN',
        subspecies: [
          {
            scientificName: 'Myotis lucifugus lucifugus',
            commonName: 'Eastern Little Brown Myotis',
            parentSpecies: 'Myotis lucifugus',
            parentCommonName: 'Little Brown Bat',
            region: 'Eastern & Central North America',
            distinction: 'Glossy dark brown pelage and shorter forearm compared to western subspecies',
            iucnStatus: 'EN',
          },
          {
            scientificName: 'Myotis lucifugus carissima',
            commonName: 'Yellowstone Little Brown Myotis',
            parentSpecies: 'Myotis lucifugus',
            parentCommonName: 'Little Brown Bat',
            region: 'Western North America & Rocky Mountains',
            distinction: 'Paler buff-ochre fur adapted to semi-arid mountain basins',
            iucnStatus: 'EN',
          },
        ],
      },
      {
        scientificName: 'Desmodus rotundus',
        commonName: 'Common Vampire Bat',
        family: 'Phyllostomidae',
        region: 'Mexico, Central & South America',
        summary: 'Heat-sensing leaf-nosed bat feeding strictly on mammalian blood using anticoagulant draculin saliva.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Pteropus vampyrus',
        commonName: 'Large Flying Fox',
        family: 'Pteropodidae',
        region: 'Southeast Asia',
        summary: 'One of the world’s largest fruit bats (up to 1.5 m wingspan), navigating visually without laryngeal echolocation.',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Tadarida brasiliensis',
        commonName: 'Mexican Free-tailed Bat',
        family: 'Molossidae',
        region: 'Americas',
        summary: 'High-speed high-altitude aerial insectivore forming the largest mammal colonies on Earth (20M+ at Bracken Cave).',
        iucnStatus: 'LC',
        subspecies: [
          {
            scientificName: 'Tadarida brasiliensis mexicana',
            commonName: 'Mexican Migratory Free-tailed Bat',
            parentSpecies: 'Tadarida brasiliensis',
            parentCommonName: 'Mexican Free-tailed Bat',
            region: 'Southwestern USA & Mexico',
            distinction: 'Long-distance migratory populations occupying massive limestone cavern roosts',
            iucnStatus: 'LC',
          },
        ],
      },
      {
        scientificName: 'Craseonycteris thonglongyai',
        commonName: 'Kitti’s Hog-nosed Bat (Bumblebee Bat)',
        family: 'Craseonycteridae',
        region: 'Western Thailand & Southeastern Myanmar',
        summary: 'Arguably the world’s smallest mammal by body mass (2 grams, 3 cm body length).',
        iucnStatus: 'NT',
      },
      {
        scientificName: 'Plecotus auritus',
        commonName: 'Brown Long-eared Bat',
        family: 'Vespertilionidae',
        region: 'Europe & Northern Asia',
        summary: 'Gleaning woodland bat with massive ears nearly as long as its body for detecting quiet moth wingbeats.',
        iucnStatus: 'LC',
      },
    ],
    subspecies: [
      {
        scientificName: 'Myotis lucifugus lucifugus',
        commonName: 'Eastern Little Brown Myotis',
        parentSpecies: 'Myotis lucifugus',
        parentCommonName: 'Little Brown Bat',
        region: 'Eastern & Central North America',
        distinction: 'Glossy dark brown fur with slightly shorter forearms',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Myotis lucifugus carissima',
        commonName: 'Yellowstone Little Brown Myotis',
        parentSpecies: 'Myotis lucifugus',
        parentCommonName: 'Little Brown Bat',
        region: 'Western North America',
        distinction: 'Paler buff-ochre dorsal pelage',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Tadarida brasiliensis mexicana',
        commonName: 'Mexican Migratory Free-tailed Bat',
        parentSpecies: 'Tadarida brasiliensis',
        parentCommonName: 'Mexican Free-tailed Bat',
        region: 'Southwestern USA & Mexico',
        distinction: 'Migratory cavern-roosting lineage',
        iucnStatus: 'LC',
      },
    ],
    relatedAnimals: [
      {
        scientificName: 'Cynocephalus volans',
        commonName: 'Philippine Flying Lemur (Colugo)',
        rank: 'Species',
        relationship: 'Gliding mammal often compared morphologically with bats (Order Dermoptera)',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Erinaceus europaeus',
        commonName: 'European Hedgehog',
        rank: 'Species',
        relationship: 'Fellow Laurasiatherian insectivorous mammal order (Eulipotyphla)',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'araneae_spider',
    commonName: 'Spiders (Order Araneae)',
    scientificName: 'Araneae',
    rank: 'Order',
    category: 'arachnids',
    accentHex: '#EF4444',
    iucnCode: 'LC',
    iucnLabel: 'Order Overview (51,000+ Species)',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Arthropoda',
      className: 'Arachnida',
      order: 'Araneae',
      family: 'Multiple (132+ Families)',
      genus: 'Multiple (4,300+ Genera)',
      species: '51,000+ living species',
    },
    habitat: 'Terrestrial biomes worldwide (forests, deserts, caves, grasslands & freshwater margins)',
    distribution: 'All continents except Antarctica',
    diet: 'Obligate carnivores & insectivores (insects, other arthropods, occasionally small vertebrates)',
    lifespan: '1–2 years (most orb-weavers & jumping spiders) up to 25–35+ years (female tarantulas & trapdoor spiders)',
    sizeWeight: '0.37 mm (Patu digua) up to 30 cm leg span (Goliath birdeater, Theraphosa blondi)',
    signatureTrait: 'Chelicerae with venom glands paired with abdominal spinnerets extruding up to 7 specialized types of protein silk',
    summary:
      'Araneae is the largest order of arachnids and one of the most ecologically significant terrestrial predator groups, encompassing more than 51,000 formally described species across Mesothelae, Mygalomorphae (tarantulas & funnel-webs), and Araneomorphae (true spiders).',
    anatomyAndMorphology:
      'All spiders share a two-part body plan: a cephalothorax (prosoma) bearing eight walking legs, sensory pedipalps, simple eyes (typically 8), and hollow venom-injecting chelicerae, joined by a narrow pedicel to an unsegmented abdomen (opisthosoma) housing book lungs/tracheae and silk-spinning spinnerets.',
    behaviorAndSocial:
      'Hunting strategies span geometric orb-webs, irregular cobwebs, silk-lined trapdoor burrows, active visual stalking (jumping spiders), and aquatic diving bells (Argyroneta aquatica). Most species are solitary, though ~25 species form cooperative social colonies.',
    reproductionAndLifecycle:
      'Males transfer sperm via modified bulb-tipped pedipalps after species-specific courtship dances, vibrations, or silk gifts. Females wrap dozens to thousands of eggs in protective silk sacs and disperse spiderlings either by walking or airborne silk ballooning.',
    evolutionAndOrigins:
      'True spiders diverged from Carboniferous uraraneid ancestors over 315 million years ago, diversifying alongside winged insects and flowering plants.',
    adaptations: [
      'Hydraulic leg extension powered by hemolymph pressure rather than extensor muscles at major joints',
      'Multi-spigot abdominal silk glands producing dragline, capture-spiral, swathing, and egg-sac silks',
      'Trichobothria and slit sensilla detecting micron-scale air currents and substrate vibrations',
      'Principal anterior-median eyes in salticids capable of high-resolution telephoto color vision',
    ],
    funFacts: [
      'By weight, spider dragline silk is roughly five times stronger than steel and far more elastic.',
      'Spiders globally consume an estimated 400–800 million metric tons of insect and arthropod prey every year.',
      'The diving bell spider (Argyroneta aquatica) lives its entire life underwater inside an oxygen-filled silk dome.',
    ],
    ecologicalRole:
      'Primary terrestrial regulators of herbivorous and disease-vector insect populations across every non-polar land ecosystem.',
    recognizedSpecies: [
      {
        scientificName: 'Latrodectus mactans',
        commonName: 'Southern Black Widow',
        family: 'Theridiidae',
        region: 'Southeastern & Central USA',
        summary: 'Cobweb spider bearing a crimson abdominal hourglass and potent alpha-latrotoxin venom.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Brachypelma hamorii',
        commonName: 'Mexican Redknee Tarantula',
        family: 'Theraphosidae',
        region: 'Pacific Coast of Mexico',
        summary: 'Long-lived terrestrial burrowing tarantula famous for orange-red leg joints and urticating bristles.',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Maratus volans',
        commonName: 'Peacock Spider',
        family: 'Salticidae',
        region: 'Eastern Australia',
        summary: 'Tiny jumping spider whose males unfurl iridescent turquoise-and-red abdominal flaps during courtship dances.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Phidippus audax',
        commonName: 'Bold Jumping Spider',
        family: 'Salticidae',
        region: 'North America',
        summary: 'Active diurnal stalker with iridescent green-blue chelicerae and acute binocular vision.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Argiope aurantia',
        commonName: 'Yellow Garden Spider',
        family: 'Araneidae',
        region: 'North & Central America',
        summary: 'Large orb-weaver known for striking black-and-yellow patterning and zigzag silk stabilimenta.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Theraphosa blondi',
        commonName: 'Goliath Birdeater',
        family: 'Theraphosidae',
        region: 'Northern South America (Amazon Basin)',
        summary: 'World’s largest spider by body mass (up to 175 g) and 28–30 cm leg span.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Atrax robustus',
        commonName: 'Sydney Funnel-web Spider',
        family: 'Atracidae',
        region: 'Eastern New South Wales, Australia',
        summary: 'Burrowing mygalomorph spider with massive downward-striking fangs and potent delta-hexatoxin venom.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Loxosceles reclusa',
        commonName: 'Brown Recluse Spider',
        family: 'Sicariidae',
        region: 'South-Central United States',
        summary: 'Six-eyed wandering hunter distinguished by a dark violin marking on its cephalothorax.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Heteropoda venatoria',
        commonName: 'Pantropical Huntsman Spider',
        family: 'Sparassidae',
        region: 'Tropical & subtropical regions worldwide',
        summary: 'Fast-running ambush predator that hunts cockroaches and insects without building webs.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Hogna carolinensis',
        commonName: 'Carolina Wolf Spider',
        family: 'Lycosidae',
        region: 'North America',
        summary: 'Largest North American wolf spider; mothers carry egg sacs and newly hatched spiderlings on their backs.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Nephila pilipes',
        commonName: 'Giant Golden Orb-weaver',
        family: 'Araneidae',
        region: 'East & Southeast Asia to Australasia',
        summary: 'Weaves meter-wide golden silk orb webs in tropical forest canopies; exhibits extreme sexual size dimorphism.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Araneus diadematus',
        commonName: 'European Garden Cross Spider',
        family: 'Araneidae',
        region: 'Europe & North America',
        summary: 'Classic temperate orb-weaver bearing a white cruciform spot pattern across its dorsal abdomen.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Portia fimbriata',
        commonName: 'Fringed Jumping Spider',
        family: 'Salticidae',
        region: 'Australia, Southeast Asia & Sri Lanka',
        summary: 'Spider-hunting specialist using deceptive web plucking and multi-step detour planning.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Argyroneta aquatica',
        commonName: 'Diving Bell Spider',
        family: 'Dictynidae',
        region: 'Europe & Northern Asia',
        summary: 'Only spider species that spends nearly its entire life submerged inside an air-trapping silk diving bell.',
        iucnStatus: 'LC',
      },
    ],
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Pandinus imperator',
        commonName: 'Emperor Scorpion',
        rank: 'Species',
        relationship: 'Fellow Class Arachnida order (Scorpiones)',
        iucnStatus: 'DD',
      },
      {
        scientificName: 'Limulus polyphemus',
        commonName: 'Atlantic Horseshoe Crab',
        rank: 'Species',
        relationship: 'Marine chelicerate sister lineage sharing chelicerae ancestry',
        iucnStatus: 'VU',
      },
    ],
  },
  {
    id: 'ursidae_bear',
    commonName: 'Bears (Family Ursidae)',
    scientificName: 'Ursidae',
    rank: 'Family',
    category: 'mammals',
    accentHex: '#B45309',
    iucnCode: 'VU',
    iucnLabel: 'Family Overview (8 Extant Species)',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Mammalia',
      order: 'Carnivora',
      family: 'Ursidae',
      genus: 'Multiple (5 Genera)',
      species: '8 extant species',
    },
    habitat: 'Arctic sea ice, boreal taiga, temperate mountains, tropical cloud forests & bamboo highlands',
    distribution: 'North America, South America, Europe & Asia',
    diet: 'Ranges from obligate hypercarnivore (Polar bear) and specialized folivore (Giant panda) to broad omnivores',
    lifespan: '20–30 years (wild), up to 35–45 years (captivity)',
    sizeWeight: '27–65 kg (Sun bear) up to 450–800 kg (Polar & Kodiak brown bears)',
    signatureTrait: 'Large plantigrade paws with five non-retractile claws, short tail, and exceptional olfactory sensitivity',
    summary:
      'Ursidae comprises eight extant species of large carnivoran mammals classified into three subfamilies: Ailuropodinae (giant panda), Tremarctinae (spectacled bear), and Ursinae (brown, polar, black, sun, and sloth bears).',
    anatomyAndMorphology:
      'Bears walk flat-footed (plantigrade) on broad, heavily padded soles tipped with curved non-retractile digging claws. Their skulls feature elongated snouts housing expansive olfactory turbinates and flat-crowned bunodont molars adapted for crushing plant matter, tubers, or bone.',
    behaviorAndSocial:
      'Mostly solitary outside mother-cub bonds and seasonal salmon-spawning congregations. Northern species enter deep winter torpor (hibernation) for up to 5–7 months without eating, drinking, or losing bone density.',
    reproductionAndLifecycle:
      'Females exhibit delayed implantation so embryos implant only if sufficient autumn fat reserves are built up. Cubs are born tiny and altricial mid-winter and remain with their mother for 1.5–3 years.',
    evolutionAndOrigins:
      'Descended from Miocene bear-dogs and early ursids such as Ursavus; Polar bears diverged from Brown bears relatively recently (~400,000–500,000 years ago).',
    adaptations: [
      'Delayed embryonic implantation synchronizing cub birth with maternal winter fat stores',
      'Urea recycling during hibernation preserving lean muscle mass and bone mineral density',
      'Plantigrade stance allowing upright bipedal scanning and tremendous forelimb digging leverage',
      'Extreme dietary plasticity across the family from 99% bamboo to 100% marine mammals',
    ],
    funFacts: [
      'Only eight living bear species exist worldwide, and all eight are included in the list below.',
      'A polar bear’s sense of smell can detect a seal breathing hole through a meter of ice over 1 km away.',
      'Andean (spectacled) bears are the only bear species native to South America.',
    ],
    ecologicalRole:
      'Keystone seed dispersers, soil aerators, and marine-to-terrestrial nutrient transporters (via salmon carcasses).',
    recognizedSpecies: [
      {
        scientificName: 'Ursus arctos',
        commonName: 'Brown Bear',
        family: 'Ursidae',
        region: 'North America, Europe & Northern Asia',
        summary: 'Widespread holarctic bear featuring a distinctive muscular shoulder hump; includes Grizzly and Kodiak subspecies.',
        iucnStatus: 'LC',
        subspecies: [
          {
            scientificName: 'Ursus arctos horribilis',
            commonName: 'Grizzly Bear',
            parentSpecies: 'Ursus arctos',
            parentCommonName: 'Brown Bear',
            region: 'Western Canada, Alaska & Northwestern USA',
            distinction: 'Silver-tipped guard hairs, concave facial profile, and inland montane ecology',
            iucnStatus: 'LC',
          },
          {
            scientificName: 'Ursus arctos middendorffi',
            commonName: 'Kodiak Bear',
            parentSpecies: 'Ursus arctos',
            parentCommonName: 'Brown Bear',
            region: 'Kodiak Archipelago, Alaska',
            distinction: 'Largest brown bear subspecies reaching >650 kg on rich coastal salmon runs',
            iucnStatus: 'LC',
          },
        ],
      },
      {
        scientificName: 'Ursus maritimus',
        commonName: 'Polar Bear',
        family: 'Ursidae',
        region: 'Circumpolar Arctic Circle',
        summary: 'Apex hypercarnivorous marine bear insulated by dense hollow guard hairs and thick blubber.',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Ursus americanus',
        commonName: 'American Black Bear',
        family: 'Ursidae',
        region: 'North America (Canada, USA & northern Mexico)',
        summary: 'Most abundant and agile forest-climbing bear species in North America.',
        iucnStatus: 'LC',
        subspecies: [
          {
            scientificName: 'Ursus americanus kermodei',
            commonName: 'Kermode (Spirit) Bear',
            parentSpecies: 'Ursus americanus',
            parentCommonName: 'American Black Bear',
            region: 'Coastal British Columbia, Canada',
            distinction: 'Recessive MC1R gene variant producing creamy-white pelage in ~10–20% of individuals',
            iucnStatus: 'LC',
          },
        ],
      },
      {
        scientificName: 'Ursus thibetanus',
        commonName: 'Asian Black Bear (Moon Bear)',
        family: 'Ursidae',
        region: 'Himalayas, East & Southeast Asia',
        summary: 'Arboreal mountain bear distinguished by a bright cream V-shaped chest crescent.',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Ailuropoda melanoleuca',
        commonName: 'Giant Panda',
        family: 'Ursidae',
        region: 'Central China (Sichuan, Shaanxi & Gansu)',
        summary: 'Bamboo-specialist bear with an enlarged radial sesamoid "pseudo-thumb" for stripping stalks.',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Helarctos malayanus',
        commonName: 'Sun Bear',
        family: 'Ursidae',
        region: 'Southeast Asian tropical rainforests',
        summary: 'World’s smallest bear species, featuring a golden chest bib and an extra-long tongue for extracting honey and termites.',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Melursus ursinus',
        commonName: 'Sloth Bear',
        family: 'Ursidae',
        region: 'Indian Subcontinent & Sri Lanka',
        summary: 'Myrmecophagous nocturnal bear that lacks upper middle incisors to vacuum termites cleanly from mounds.',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Tremarctos ornatus',
        commonName: 'Spectacled Bear (Andean Bear)',
        family: 'Ursidae',
        region: 'Andes Mountains of South America',
        summary: 'Only extant South American bear and last surviving member of the short-faced tremarctine lineage.',
        iucnStatus: 'VU',
      },
    ],
    subspecies: [
      {
        scientificName: 'Ursus arctos horribilis',
        commonName: 'Grizzly Bear',
        parentSpecies: 'Ursus arctos',
        parentCommonName: 'Brown Bear',
        region: 'Western North America',
        distinction: 'Grizzled silver-tipped dorsal fur and pronounced shoulder hump',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Ursus arctos middendorffi',
        commonName: 'Kodiak Bear',
        parentSpecies: 'Ursus arctos',
        parentCommonName: 'Brown Bear',
        region: 'Kodiak Archipelago, Alaska',
        distinction: 'Insular gigantism reaching ~680 kg',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Ursus americanus kermodei',
        commonName: 'Kermode (Spirit) Bear',
        parentSpecies: 'Ursus americanus',
        parentCommonName: 'American Black Bear',
        region: 'Great Bear Rainforest, British Columbia',
        distinction: 'Rare white-coat morph of American black bear',
        iucnStatus: 'LC',
      },
    ],
    relatedAnimals: [
      {
        scientificName: 'Ailurus fulgens',
        commonName: 'Red Panda',
        rank: 'Species',
        relationship: 'Convergent bamboo-specialist musteloid (Family Ailuridae, not a true bear)',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Odobenus rosmarus',
        commonName: 'Walrus',
        rank: 'Species',
        relationship: 'Arctoidea pinniped cousin within Suborder Caniformia',
        iucnStatus: 'VU',
      },
    ],
  },
  {
    id: 'panthera_leo',
    commonName: 'Lion',
    scientificName: 'Panthera leo',
    rank: 'Species',
    category: 'mammals',
    accentHex: '#F59E0B',
    iucnCode: 'VU',
    iucnLabel: 'Vulnerable',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Mammalia',
      order: 'Carnivora',
      family: 'Felidae',
      genus: 'Panthera',
      species: 'P. leo',
    },
    habitat: 'Open savannas, thorny acacia woodlands, semi-arid scrub & Gir deciduous forest',
    distribution: 'Sub-Saharan Africa & Gir Forest National Park (Gujarat, India)',
    diet: 'Apex social carnivore (wildebeest, Cape buffalo, zebra, gemsbok, nilgai)',
    lifespan: '10–14 years (wild females), 8–10 years (wild males), up to 20 years (protected)',
    sizeWeight: '1.7–2.5 m head-body · 120–225 kg (males) · 110–150 kg (females)',
    signatureTrait: 'Only truly social felid living in cooperative prides + pronounced dark/golden mane in adult males',
    summary:
      'Panthera leo is the second-largest extant cat species and the only felid that routinely lives in structured multi-generational prides. Modern taxonomic revisions recognize two primary extant subspecies: Panthera leo leo and Panthera leo melanochaita.',
    anatomyAndMorphology:
      'Muscular forequarters and massive retractable claws anchor struggling megaherbivores while females suffocate prey with a crushing throat or muzzle clamp. An unossified hyoid epihyal ligament allows roars audible up to 8 km across open savanna.',
    behaviorAndSocial:
      'Related pride females hunt cooperatively, nurse cubs communally, and defend territory jointly, while coalitions of 1–4 males patrol pride boundaries and deter nomadic rivals.',
    reproductionAndLifecycle:
      'Following a ~110-day gestation, lionesses birth 2–4 spotted cubs hidden in dense cover before integrating them into the pride nursery crèche at 6–8 weeks.',
    evolutionAndOrigins:
      'Diverged from jaguar and leopard ancestors ~1.9–2.5 Ma; Pleistocene sister species included the Eurasian cave lion (Panthera spelaea) and American lion (Panthera atrox).',
    adaptations: [
      'Cooperative pride hunting allowing takedown of prey >5× an individual lion’s mass (such as adult Cape buffalo)',
      'Darkened thick male mane signaling testosterone health while shielding the neck during territorial fights',
      'Retinal tapetum lucidum providing 6× greater low-light sensitivity than human vision',
    ],
    funFacts: [
      'A lion’s roar reaches ~114 decibels and can travel 8 km (5 miles) across open plains at dusk.',
      'India’s Gir Forest preserves the last wild Asiatic population of Panthera leo leo outside Africa.',
    ],
    ecologicalRole:
      'Top savanna predator regulating large herbivore grazing pressure and supporting scavenger guilds.',
    subspecies: [
      {
        scientificName: 'Panthera leo leo',
        commonName: 'Northern / Asiatic Lion',
        parentSpecies: 'Panthera leo',
        parentCommonName: 'Lion',
        region: 'West & Central Africa and Gir Forest, India',
        distinction: 'Smaller pride sizes, pronounced longitudinal belly fold, and less-dense mane in Asiatic populations',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Panthera leo melanochaita',
        commonName: 'Southern & East African Lion',
        parentSpecies: 'Panthera leo',
        parentCommonName: 'Lion',
        region: 'Eastern & Southern Africa',
        distinction: 'Often forms large savannas prides with heavier black-tipped manes in cool highlands',
        iucnStatus: 'VU',
      },
    ],
    relatedAnimals: [
      {
        scientificName: 'Panthera tigris',
        commonName: 'Tiger',
        rank: 'Species',
        relationship: 'Closest extant sister species in Genus Panthera',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Panthera pardus',
        commonName: 'Leopard',
        rank: 'Species',
        relationship: 'Sympatric African-Asian congener in Genus Panthera',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Panthera onca',
        commonName: 'Jaguar',
        rank: 'Species',
        relationship: 'Neotropical sister species in Genus Panthera',
        iucnStatus: 'NT',
      },
      {
        scientificName: 'Panthera spelaea',
        commonName: 'Eurasian Cave Lion',
        rank: 'Species',
        relationship: 'Extinct Pleistocene sister lion species across Eurasia',
        iucnStatus: 'EX',
      },
      {
        scientificName: 'Puma concolor',
        commonName: 'Cougar (Mountain Lion)',
        rank: 'Species',
        relationship: 'Subfamily Felinae big cat sharing the vernacular name "lion"',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'latrodectus_mactans',
    commonName: 'Southern Black Widow',
    scientificName: 'Latrodectus mactans',
    rank: 'Species',
    category: 'arachnids',
    accentHex: '#EF4444',
    iucnCode: 'LC',
    iucnLabel: 'Least Concern',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Arthropoda',
      className: 'Arachnida',
      order: 'Araneae',
      family: 'Theridiidae',
      genus: 'Latrodectus',
      species: 'L. mactans',
    },
    habitat: 'Dark dry crevices, woodpiles, rock overhangs & garden sheds',
    distribution: 'Southeastern & Central United States',
    diet: 'Carnivorous arachnid (beetles, flies, grasshoppers, woodlice)',
    lifespan: '1–3 years (females); 2–4 months (males)',
    sizeWeight: '8–13 mm body (females) · ~1 g',
    signatureTrait: 'Jet-black glossy abdomen marked by a bright crimson hourglass + alpha-latrotoxin neurotoxic venom',
    summary:
      'A cobweb-weaving theridiid spider renowned for its high-tensile irregular tangle webs and potent neurotoxic venom used primarily to immobilize tough armored beetles.',
    adaptations: [
      'Comb-footed tarsal bristles fling sticky viscid silk strands cleanly over struggling prey',
      'Major ampullate dragline silk rivals high-tensile steel in strength-to-weight ratio',
      'Warning crimson hourglass aposematism deters diurnal avian and mammalian predators',
    ],
    ecologicalRole:
      'Controls ground-dwelling beetle, cockroach, and agricultural pest insect populations.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Latrodectus hesperus',
        commonName: 'Western Black Widow',
        rank: 'Species',
        relationship: 'Sister species in Genus Latrodectus native to western North America',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Latrodectus hasselti',
        commonName: 'Australian Redback Spider',
        rank: 'Species',
        relationship: 'Close congener in Genus Latrodectus',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'tyrannosaurus_rex',
    commonName: 'Tyrannosaurus rex',
    scientificName: 'Tyrannosaurus rex',
    rank: 'Species',
    category: 'extinct',
    accentHex: '#71717A',
    iucnCode: 'EX',
    iucnLabel: 'Extinct (Late Cretaceous)',
    isExtinct: true,
    eraOrExtinction: 'Late Cretaceous (Maastrichtian, ~68–66 million years ago)',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Reptilia (Dinosauria)',
      order: 'Saurischia',
      family: 'Tyrannosauridae',
      genus: 'Tyrannosaurus',
      species: 'T. rex',
    },
    habitat: 'Subtropical coastal floodplains, river valleys & forested deltas of Laramidia',
    distribution: 'Western North America (Montana, South Dakota, Wyoming, Alberta, Saskatchewan)',
    diet: 'Apex theropod carnivore & bone-crushing predator/scavenger (Triceratops, Edmontosaurus)',
    lifespan: '28–30 years (determined via bone growth rings / lines of arrested growth)',
    sizeWeight: '12–13 m length · 4 m hip height · 7,000–9,000 kg',
    signatureTrait: 'Deep, fused nasal bones & banana-sized serrated teeth delivering >35,000–57,000 N bone-pulverizing bite force',
    summary:
      'One of the largest terrestrial carnivorous dinosaurs ever discovered. Tyrannosaurus rex combined keen forward-facing stereoscopic vision, massive olfactory bulbs, and unmatched skull reinforcement to hunt armored Late Cretaceous herbivores.',
    anatomyAndMorphology:
      'Featured a 1.5-meter reinforced skull with wide posterior temporal fenestrae anchoring enormous jaw adductor muscles, robust D-shaped incisor-like front teeth, tiny two-fingered forelimbs with powerful biceps, and shock-absorbing arctometatarsalian hind feet.',
    behaviorAndSocial:
      'Bone histology shows rapid adolescent growth spurts gaining up to 2 kg/day between ages 14 and 18. Bite marks on healed Triceratops frills confirm active predation alongside opportunistic scavenging.',
    evolutionAndOrigins:
      'Evolved as the terminal apex member of Tyrannosauridae; extinct 66 million years ago during the Chicxulub K–Pg asteroid mass extinction event.',
    conservationThreats:
      'Extinct during the Cretaceous–Paleogene (K–Pg) boundary mass extinction 66 million years ago; preserved in Hell Creek, Lance, and Scollard fossil formations.',
    adaptations: [
      'Stereoscopic binocular depth perception spanning ~55 degrees — wider than modern hawks',
      'Fused nasal bridge transferring >50,000 N biting loads without fracturing snout bones',
      'Arctometatarsalian pinched middle ankle bone distributing immense running/striding stress',
    ],
    funFacts: [
      'More than 50 skeletal specimens have been recovered, including "Sue" (FMNH PR 2081) at 90% bone completeness.',
      'A study of fossilized olfactory bulbs suggests T. rex had one of the sharpest senses of smell among dinosaurs.',
    ],
    ecologicalRole:
      'Late Cretaceous apex theropod regulating megaherbivore populations across western North American floodplains.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Tarbosaurus bataar',
        commonName: 'Tarbosaurus',
        rank: 'Species',
        relationship: 'Closest Asian sister tyrannosaurid from Late Cretaceous Mongolia',
        iucnStatus: 'EX',
      },
      {
        scientificName: 'Albertosaurus sarcophagus',
        commonName: 'Albertosaurus',
        rank: 'Species',
        relationship: 'Earlier, more slender member of Family Tyrannosauridae',
        iucnStatus: 'EX',
      },
    ],
  },
  {
    id: 'formicidae_ant',
    commonName: 'Ants (Family Formicidae)',
    scientificName: 'Formicidae',
    rank: 'Family',
    category: 'insects',
    accentHex: '#D97706',
    iucnCode: 'LC',
    iucnLabel: '14,000+ Described Species Globally',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Arthropoda',
      className: 'Insecta',
      order: 'Hymenoptera',
      family: 'Formicidae',
      genus: 'Multiple (340+ Genera)',
      species: '14,000+ recognized ant species',
    },
    habitat: 'Terrestrial soils, leaf litter, tropical canopies, deserts, savannas & urban environments on every continent except Antarctica',
    distribution: 'Global (absent only from Antarctica, Greenland, Iceland & remote oceanic islands)',
    diet: 'Omnivorous, predatory, fungivorous (leafcutters), granivorous (harvesters) & nectarivorous (aphid honeydew)',
    lifespan: 'Workers: 1–3 years; Queens: 10–30 years',
    sizeWeight: '0.75–52 mm body length · 1–150 mg',
    signatureTrait: 'Eusocial superorganism colonies with elbowed antennae, metapleural antibiotic glands, and node-like waist petioles',
    summary:
      'Eusocial insects forming the single most ecologically dominant arthropod family on Earth, estimated at ~20 quadrillion individuals globally. Click any ant species below to view its photo, Wikipedia entry, and wildlife video.',
    anatomyAndMorphology:
      'Characterized by geniculate (elbowed) antennae used for high-precision chemosensory pheromone tracking, a constricted waist (petiole/postpetiole) granting exceptional abdominal agility, strong mandibles, and antibiotic-secreting metapleural glands.',
    behaviorAndSocial:
      'Divided into reproductive queens, winged males, and sterile female worker/soldier castes communicating through complex trails of pheromones, stridulation, and trophallaxis (mouth-to-mouth food sharing).',
    communication:
      'Uses over 20 distinct trail, alarm, recruitment, and colony-recognition cuticular hydrocarbon chemical signals.',
    reproductionAndLifecycle:
      'Seasonal nuptial flights unite winged virgin queens and males; mated queens shed wings, found subterranean or arboreal colonies, and store sperm for up to three decades.',
    evolutionAndOrigins:
      'Evolved from wasp-like ancestors during the Early Cretaceous (~110–130 Ma) and radiated alongside flowering angiosperms.',
    conservationThreats:
      'While invasive ants like Linepithema humile threaten island ecosystems, endemic rainforest and narrow-range ant species suffer from deforestation and habitat loss.',
    adaptations: [
      'Capable of carrying 10–50× own body weight via dense neck-joint muscle anchorage',
      'Antibiotic metapleural glands suppressing fungal and bacterial outbreaks inside crowded underground nests',
      'Trap-jaw species (Odontomachus) snap mandibles at >200 km/h — among the fastest biological movements on Earth',
    ],
    funFacts: [
      'Leafcutter ants (Atta cephalotes) do not eat leaves directly—they chew them into compost to farm underground gardens of Leucoagaricus fungus.',
      'Pogonomyrmex and Pogonomyrmex/Pogonomyrmex-allies aside, black garden ant queens (Lasius niger) can live up to 29 years in captivity.',
    ],
    ecologicalRole:
      'Aerates soil more extensively than earthworms globally, disperses plant seeds (myrmecochory), pollinates flora, and recycles organic biomass.',
    recognizedSpecies: [
      {
        scientificName: 'Solenopsis invicta',
        commonName: 'Red Imported Fire Ant',
        family: 'Formicidae',
        region: 'Native to South America; invasive globally',
        summary: 'Aggressive mound-building ant capable of forming floating living rafts during floods and delivering venomous stings.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Atta cephalotes',
        commonName: 'Leafcutter Ant',
        family: 'Formicidae',
        region: 'Neotropical rainforests (Mexico to Brazil)',
        summary: 'Fungus-farming agricultural superorganism harvesting fresh canopy leaf discs to cultivate underground fungal gardens.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Paraponera clavata',
        commonName: 'Bullet Ant',
        family: 'Formicidae',
        region: 'Central & South American lowland rainforests',
        summary: 'Large arboreal poneromorph ant famous for poneratoxin venom ranked #1 on the Schmidt sting pain index.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Oecophylla smaragdina',
        commonName: 'Asian Weaver Ant',
        family: 'Formicidae',
        region: 'Tropical Asia & Northern Australia',
        summary: 'Arboreal ants that weave living leaves together using silk extruded by their own larvae.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Camponotus pennsylvanicus',
        commonName: 'Black Carpenter Ant',
        family: 'Formicidae',
        region: 'Eastern & Central North America',
        summary: 'Large woodland ant that excavates intricate galleries inside damp decaying timber without eating wood.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Eciton burchellii',
        commonName: 'Army Ant',
        family: 'Formicidae',
        region: 'Central & South American tropical forests',
        summary: 'Nomadic swarm raider forming living bivouac nests made entirely of interlocking worker bodies.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Linepithema humile',
        commonName: 'Argentine Ant',
        family: 'Formicidae',
        region: 'Native to Paraná River basin; cosmopolitan supercolonies',
        summary: 'Forms cooperative transcontinental supercolonies spanning thousands of kilometers without inter-nest aggression.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Odontomachus bauri',
        commonName: 'Trap-Jaw Ant',
        family: 'Formicidae',
        region: 'Central & South America, Caribbean',
        summary: 'Spring-loaded mandibles snap shut in 0.13 milliseconds to capture agile prey or catapult away from predators.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Myrmecocystus mexicanus',
        commonName: 'Honeypot Ant',
        family: 'Formicidae',
        region: 'Southwestern United States & Mexico',
        summary: 'Specialized repletes workers swell their gasters like translucent amber spheres to store liquid nectar for desert droughts.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Myrmecia pyriformis',
        commonName: 'Bulldog Ant',
        family: 'Formicidae',
        region: 'Australia',
        summary: 'Large solitary-foraging Australian ant possessing acute compound-eye vision and a powerful sting.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Lasius niger',
        commonName: 'Black Garden Ant',
        family: 'Formicidae',
        region: 'Europe & temperate Asia',
        summary: 'Classic Palearctic soil-nesting ant famous for farming root aphids and exceptional queen longevity.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Pogonomyrmex barbatus',
        commonName: 'Red Harvester Ant',
        family: 'Formicidae',
        region: 'Southwestern United States & northern Mexico',
        summary: 'Seed-collecting desert ant constructing cleared gravel disk mounds and deep granary chambers.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Dinoponera gigantea',
        commonName: 'Giant Amazonian Ant',
        family: 'Formicidae',
        region: 'Amazon Basin, South America',
        summary: 'One of the largest ant species on Earth (up to 3–4 cm); queenless colonies led by dominant gamergates.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Monomorium pharaonis',
        commonName: 'Pharaoh Ant',
        family: 'Formicidae',
        region: 'Cosmopolitan in warm structures & tropics',
        summary: 'Tiny yellow-amber polygynous ant capable of colony budding with hundreds of fertile queens.',
        iucnStatus: 'LC',
      },
    ],
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Apis mellifera',
        commonName: 'Western Honey Bee',
        rank: 'Species',
        relationship: 'Fellow eusocial hymenopteran pollinator in Order Hymenoptera',
        iucnStatus: 'DD',
      },
      {
        scientificName: 'Vespa mandarinia',
        commonName: 'Asian Giant Hornet',
        rank: 'Species',
        relationship: 'Stinging aculeate hymenopteran relative in Superfamily Vespoidea/Apoidea',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'felidae_cat',
    commonName: 'Cats (Family Felidae)',
    scientificName: 'Felidae',
    rank: 'Family',
    category: 'mammals',
    accentHex: '#F59E0B',
    iucnCode: 'LC',
    iucnLabel: '41 Extant Wild Species + Domestic Cat',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Mammalia',
      order: 'Carnivora',
      family: 'Felidae',
      genus: 'Multiple (14 Genera)',
      species: '41+ recognized felid species',
    },
    habitat: 'Tropical rainforests, savannas, deserts, boreal taiga, alpine peaks & domestic human homes across every continent except Antarctica and Australia',
    distribution: 'Global (all continents except Antarctica; Australia via introduced Felis catus)',
    diet: 'Obligate hypercarnivores lacking functional sweet-taste receptors (TAS1R2 pseudogene)',
    lifespan: '10–18 years (wild); up to 22–28 years (captivity / domestic)',
    sizeWeight: '1.1 kg (Rusty-spotted Cat) to 300+ kg (Siberian Tiger)',
    signatureTrait: 'Retractable razor-sharp claws, digitigrade stealth paws, and specialized carnassial slicing dentition',
    summary:
      'The biological family of all living cats—spanning the Domestic Cat (Felis catus), small wildcats like the Ocelot and Lynx, and apex roaring big cats including the Lion, Tiger, Leopard, and Jaguar. Click any species below to open its full dossier, image, Wikipedia article, and wildlife video.',
    anatomyAndMorphology:
      'Built for explosive ambush acceleration with flexible vertebral columns, protractile keratin claws sheathed inside protective dermal pockets to stay razor-sharp, forward-facing binocular eyes, and sensory facial vibrissae (whiskers).',
    behaviorAndSocial:
      'Primarily solitary territorial ambush hunters (with notable exceptions like social African lion prides and male cheetah coalitions) relying on scent-marking, scraping, and silent stalking.',
    communication:
      'Subfamily Felinae purrs continuously (ossified hyoid), whereas Genus Panthera (except Snow Leopard) produces thunderous low-frequency roars via elastic vocal ligaments.',
    reproductionAndLifecycle:
      'Induced ovulators with gestation ranging from ~63 days (small cats) to ~110 days (lions and tigers); kittens/cubs are born altricial and blind.',
    evolutionAndOrigins:
      'Originated in Eurasia during the Miocene (~10–12 Ma) before dispersing across Beringia and the Panamanian land bridge into the Americas and Africa.',
    conservationThreats:
      'Big cats face severe habitat fragmentation, human-wildlife conflict, and poaching; smaller wild felids are threatened by wetland drainage and deforestation.',
    adaptations: [
      'Tapetum lucidum ocular mirror amplifies twilight/starlight vision roughly six-fold',
      'Barbed keratinized filiform tongue papillae strip meat off bone and groom fur cleanly',
      'Vestibular righting reflex rotates spine in mid-air during falls',
    ],
    funFacts: [
      'All cats lack the functional gene for tasting sweetness due to an ancient mutation in the TAS1R2 sweet-receptor gene.',
      'The Rusty-spotted Cat (Prionailurus rubiginosus) weighs only ~1–1.6 kg—roughly 200 times smaller than a Siberian Tiger.',
    ],
    ecologicalRole:
      'Meso- and apex terrestrial carnivores structuring herbivore and small-mammal populations across forests, grasslands, and mountains.',
    recognizedSpecies: [
      {
        scientificName: 'Felis catus',
        commonName: 'Domestic Cat',
        family: 'Felidae',
        region: 'Global (domesticated from Felis lybica)',
        summary: 'Agile companion felid prized for nocturnal rodent predation and flexible crepuscular behavior.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Panthera leo',
        commonName: 'Lion',
        family: 'Felidae',
        region: 'Sub-Saharan Africa & Gir Forest, India',
        summary: 'The only truly pride-living social cat, famous for sexually dimorphic male manes and cooperative hunts.',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Panthera tigris',
        commonName: 'Tiger',
        family: 'Felidae',
        region: 'India, Russian Far East, Sumatra & Indochina',
        summary: 'Earth’s largest living cat species, distinguished by unique vertical dark stripes across orange fur.',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Panthera pardus',
        commonName: 'Leopard',
        family: 'Felidae',
        region: 'Sub-Saharan Africa, Middle East & Asia',
        summary: 'Supreme arboreal climber capable of hoisting heavy antelope carcasses high into canopy forks.',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Panthera onca',
        commonName: 'Jaguar',
        family: 'Felidae',
        region: 'South & Central America',
        summary: 'Third-largest cat possessing the highest bite force relative to size—able to pierce caiman skulls and turtle shells.',
        iucnStatus: 'NT',
      },
      {
        scientificName: 'Panthera uncia',
        commonName: 'Snow Leopard',
        family: 'Felidae',
        region: 'Central & South Asian high mountains',
        summary: 'Elusive high-alpine phantom equipped with oversized snowshoe paws and a thick balancing tail.',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Acinonyx jubatus',
        commonName: 'Cheetah',
        family: 'Felidae',
        region: 'Southern & Eastern Africa, Iran',
        summary: 'Fastest land mammal (up to 105–120 km/h) using semi-retractable cleat claws and elongated flexible spine.',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Puma concolor',
        commonName: 'Cougar (Mountain Lion)',
        family: 'Felidae',
        region: 'Western North America to Patagonian Andes',
        summary: 'Broadest-ranging wild land mammal in the Western Hemisphere; Guinness record holder for longest horizontal leap among cats.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Lynx lynx',
        commonName: 'Eurasian Lynx',
        family: 'Felidae',
        region: 'European & Siberian boreal forests',
        summary: 'Tufted-eared cold-climate predator specialized for ambushing roe deer and snowshoe hares.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Leopardus pardalis',
        commonName: 'Ocelot',
        family: 'Felidae',
        region: 'South Texas through Amazonia',
        summary: 'Patterned Neotropical nocturnal cat with sleek chain-like rosettes and strong swimming ability.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Caracal caracal',
        commonName: 'Caracal',
        family: 'Felidae',
        region: 'Africa, Middle East & Indian Subcontinent',
        summary: 'Acrobatic desert & savanna cat known for long black ear tufts and 3-meter vertical leaps to snatch birds mid-flight.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Leptailurus serval',
        commonName: 'Serval',
        family: 'Felidae',
        region: 'Sub-Saharan African wetlands & savannas',
        summary: 'Slender tall-grass hunter possessing the longest legs relative to body size in Family Felidae.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Neofelis nebulosa',
        commonName: 'Clouded Leopard',
        family: 'Felidae',
        region: 'Himalayan foothills & Southeast Asian rainforests',
        summary: 'Arboreal forest felid sporting the longest upper canine teeth relative to skull size of any living cat.',
        iucnStatus: 'VU',
      },
      {
        scientificName: 'Prionailurus viverrinus',
        commonName: 'Fishing Cat',
        family: 'Felidae',
        region: 'South & Southeast Asian wetlands and mangroves',
        summary: 'Semi-aquatic cat with partially webbed toes that dives underwater to catch fish and waterfowl.',
        iucnStatus: 'VU',
      },
    ],
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Smilodon fatalis',
        commonName: 'Saber-toothed Cat',
        rank: 'Species',
        relationship: 'Extinct Pleistocene machairodont sister branch of Family Felidae',
        iucnStatus: 'EX',
      },
      {
        scientificName: 'Crocuta crocuta',
        commonName: 'Spotted Hyena',
        rank: 'Species',
        relationship: 'Feliformia sister-family carnivore (Family Hyaenidae)',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'canidae_dog',
    commonName: 'Dogs, Wolves & Foxes (Family Canidae)',
    scientificName: 'Canidae',
    rank: 'Family',
    category: 'mammals',
    accentHex: '#38BDF8',
    iucnCode: 'LC',
    iucnLabel: '36+ Extant Wild Species + Domestic Dog',
    taxonomy: {
      kingdom: 'Animalia',
      phylum: 'Chordata',
      className: 'Mammalia',
      order: 'Carnivora',
      family: 'Canidae',
      genus: 'Multiple (13 Genera)',
      species: '36+ recognized canid species',
    },
    habitat: 'Arctic tundra, boreal taiga, temperate woodlands, prairies, deserts, tropical savannas & human communities worldwide',
    distribution: 'Global across every continent except Antarctica',
    diet: 'Endurance-chasing carnivores & omnivores (ungulates, rodents, lagomorphs, fruit, insects)',
    lifespan: '6–14 years (wild); 10–16 years (domestic)',
    sizeWeight: '1 kg (Fennec Fox) to 80 kg (Gray Wolf)',
    signatureTrait: 'Non-retractable stamina claws, cursorial endurance physiology, and hyper-acute olfactory bulbs',
    summary:
      'The biological carnivore family uniting wolves, foxes, jackals, coyotes, wild dogs, and the Domestic Dog (Canis lupus familiaris). Click any species below to inspect its image, Wikipedia article, and wildlife video.',
    anatomyAndMorphology:
      'Adapted for long-distance endurance pursuit with fused scapholunar wrist bones, deep narrow chests housing oversized hearts/lungs, non-retractable blunt traction claws, and up to 300 million olfactory receptor cells.',
    behaviorAndSocial:
      'Exhibits extraordinary behavioral plasticity ranging from solitary pouncing foxes to hyper-cooperative African wild dog packs sharing regurgitated meals with pups and injured elders.',
    communication:
      'Coordinates packs over kilometers using harmonic group howls, barks, tail posture geometry, and urinary territory scent-marking.',
    reproductionAndLifecycle:
      'Monogamous breeding pairs or dominant pack alphas typically raise annual litters in earthen dens, with extended paternal and alloparental sibling care.',
    evolutionAndOrigins:
      'Evolved exclusively in North America ~40 million years ago before crossing the Bering Land Bridge into Eurasia and South America during the Miocene–Pliocene.',
    conservationThreats:
      'Rare species such as the African Wild Dog and Ethiopian Wolf face severe threats from rabies/distemper spillover and habitat loss.',
    adaptations: [
      'Olfactory cortex ~40× larger proportionally than humans, enabling tracking scent trails hours old',
      'Nuchal ligament stabilizes heavy head effortlessly during miles-long trotting pursuits',
      'Biphasic counter-current heat exchange inside desert foxes and Arctic paws',
    ],
    funFacts: [
      'All domestic dog breeds—from Chihuahuas to Great Danes—belong to one subspecies (Canis lupus familiaris) domesticated from Eurasian gray wolves.',
      'African Wild Dogs (Lycaon pictus) boast a ~75–85% hunting success rate, far higher than lions (~25–30%).',
    ],
    ecologicalRole:
      'Apex and mesocarnivores preventing herbivore overgrazing and triggering trophic cascades that stabilize riverbanks and forests.',
    recognizedSpecies: [
      {
        scientificName: 'Canis lupus',
        commonName: 'Gray Wolf',
        family: 'Canidae',
        region: 'North America, Europe & Asia',
        summary: 'Largest wild canid and ancestor of the Domestic Dog (Canis lupus familiaris).',
        iucnStatus: 'LC',
        subspecies: [
          {
            scientificName: 'Canis lupus familiaris',
            commonName: 'Domestic Dog',
            parentSpecies: 'Canis lupus',
            parentCommonName: 'Gray Wolf',
            region: 'Global human-associated populations',
            distinction: 'Neotenized social companion subspecies encompassing 350+ morphologically diverse breeds.',
            iucnStatus: 'LC',
          },
          {
            scientificName: 'Canis lupus arctos',
            commonName: 'Arctic Wolf',
            parentSpecies: 'Canis lupus',
            parentCommonName: 'Gray Wolf',
            region: 'Canadian Arctic Archipelago & Greenland',
            distinction: 'Cream-white insulating coat, rounded frost-resistant ears, and shorter muzzle.',
            iucnStatus: 'LC',
          },
        ],
      },
      {
        scientificName: 'Vulpes vulpes',
        commonName: 'Red Fox',
        family: 'Canidae',
        region: 'Northern Hemisphere & Australia (introduced)',
        summary: 'Most widely distributed wild carnivore on Earth, famous for magnetic-field-aligned mouse pounces.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Canis latrans',
        commonName: 'Coyote',
        family: 'Canidae',
        region: 'North & Central America',
        summary: 'Highly adaptable North American song-dog thriving across prairies, deserts, and metropolitan parks.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Lycaon pictus',
        commonName: 'African Wild Dog (Painted Wolf)',
        family: 'Canidae',
        region: 'Sub-Saharan Africa',
        summary: 'Egalitarian endurance pack hunter possessing patchwork coats and the highest hunt success rate of large African predators.',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Vulpes lagopus',
        commonName: 'Arctic Fox',
        family: 'Canidae',
        region: 'Circumpolar Arctic tundra',
        summary: 'Seasonal coat shifts from charcoal summer brown to pure winter white; resists -50 °C windchill.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Vulpes zerda',
        commonName: 'Fennec Fox',
        family: 'Canidae',
        region: 'Sahara Desert, North Africa',
        summary: 'Smallest living canid (~1 kg) featuring giant 15 cm radar ears that radiate desert heat.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Cuon alpinus',
        commonName: 'Dhole (Asiatic Wild Dog)',
        family: 'Canidae',
        region: 'South & Southeast Asia',
        summary: 'Social forest pack hunter communicating through distinctive high-pitched whistles rather than barks.',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Chrysocyon brachyurus',
        commonName: 'Maned Wolf',
        family: 'Canidae',
        region: 'South American Cerrado grasslands',
        summary: 'Tall stilt-legged omnivorous canid consuming ~50% lobeira wolf-apple fruit alongside small prey.',
        iucnStatus: 'NT',
      },
      {
        scientificName: 'Canis aureus',
        commonName: 'Golden Jackal',
        family: 'Canidae',
        region: 'Southeastern Europe, Middle East & South Asia',
        summary: 'Monogamous omnivorous canid expanding northward across Europe.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Nyctereutes procyonoides',
        commonName: 'Raccoon Dog',
        family: 'Canidae',
        region: 'East Asia (native) & Europe (introduced)',
        summary: 'Uniquely masked nocturnal omnivore—the only canid known to enter winter torpor/hibernation.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Canis simensis',
        commonName: 'Ethiopian Wolf',
        family: 'Canidae',
        region: 'Afroalpine Bale Mountains, Ethiopia',
        summary: 'Africa’s rarest carnivore (~500 individuals), specialized for hunting high-altitude giant mole-rats.',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Otocyon megalotis',
        commonName: 'Bat-eared Fox',
        family: 'Canidae',
        region: 'Eastern & Southern African savannas',
        summary: 'Insectivorous fox carrying extra molar teeth (46–50 total) to crunch harvester termites underground.',
        iucnStatus: 'LC',
      },
    ],
    subspecies: [
      {
        scientificName: 'Canis lupus familiaris',
        commonName: 'Domestic Dog',
        parentSpecies: 'Canis lupus',
        parentCommonName: 'Gray Wolf',
        region: 'Worldwide human-associated & feral',
        distinction: 'Domesticated subspecies of Gray Wolf with cooperative social cognition.',
        iucnStatus: 'LC',
      },
    ],
    relatedAnimals: [
      {
        scientificName: 'Thylacinus cynocephalus',
        commonName: 'Thylacine (Tasmanian Tiger)',
        rank: 'Species',
        relationship: 'Convergent marsupial canid-like predator (Family Thylacinidae)',
        iucnStatus: 'EX',
      },
      {
        scientificName: 'Ursus arctos',
        commonName: 'Brown Bear',
        rank: 'Species',
        relationship: 'Fellow suborder Caniformia carnivore (Family Ursidae)',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'mangifera_indica',
    commonName: 'Mango',
    scientificName: 'Mangifera indica',
    rank: 'Species',
    category: 'fruits',
    accentHex: '#F59E0B',
    iucnCode: 'DD',
    iucnLabel: 'Cultivated & Wild Tropical Fruit',
    taxonomy: {
      kingdom: 'Plantae',
      phylum: 'Tracheophyta',
      className: 'Magnoliopsida',
      order: 'Sapindales',
      family: 'Anacardiaceae',
      genus: 'Mangifera',
      species: 'M. indica',
    },
    habitat: 'Tropical & subtropical lowland forests, orchards, and warm frost-free valleys',
    distribution: 'Native to South Asia (India, Myanmar, Bangladesh); cultivated pantropically',
    diet: 'Autotrophic angiosperm; stone-fruit (drupe) rich in Vitamin C, Vitamin A, and beta-carotene',
    predators: 'Pollinated by flies, bees, and wasps; fruit dispersed by fruit bats, primates, and birds',
    lifespan: 'Perennial evergreen tree living 100–300+ years',
    sizeWeight: 'Tree 10–40 m tall · Fruit 150–900 g',
    signatureTrait: 'Large fleshy drupe containing a single flattened fibrous stone (endocarp)',
    summary:
      'One of the world’s most widely cultivated tropical stone fruits (drupes). Domesticated in South Asia over 4,000 years ago, modern mango orchards grow hundreds of aromatic cultivars prized for sweet golden-orange mesocarp.',
    adaptations: [
      'Deep taproot reaching up to 6 m to survive seasonal tropical dry spells',
      'Leathery evergreen leaves with waxy cuticle reducing water loss in intense sun',
      'Sweet fragrant carotenoid-rich pulp attracting frugivorous mammals and birds for seed dispersal',
    ],
    ecologicalRole:
      'Keystone tropical orchard and forest canopy producer supporting pollinators, fruit bats, and frugivores.',
    subspecies: [
      {
        scientificName: 'Mangifera indica cv. Alphonso',
        commonName: 'Alphonso Mango',
        parentSpecies: 'Mangifera indica',
        parentCommonName: 'Mango',
        region: 'Western India (Ratnagiri & Devgad)',
        distinction: 'Saffron-colored, fiberless, intensely aromatic pulp.',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Mangifera indica cv. Ataulfo',
        commonName: 'Ataulfo (Honey) Mango',
        parentSpecies: 'Mangifera indica',
        parentCommonName: 'Mango',
        region: 'Mexico & Central America',
        distinction: 'Small flattened golden fruit with velvety low-fiber flesh.',
        iucnStatus: 'LC',
      },
    ],
    relatedAnimals: [
      {
        scientificName: 'Anacardium occidentale',
        commonName: 'Cashew Tree',
        rank: 'Species',
        relationship: 'Fellow tropical fruit-and-nut tree in Family Anacardiaceae',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Carica papaya',
        commonName: 'Papaya',
        rank: 'Species',
        relationship: 'Co-cultivated tropical orchard fruit',
        iucnStatus: 'DD',
      },
    ],
  },
  {
    id: 'malus_domestica',
    commonName: 'Apple',
    scientificName: 'Malus domestica',
    rank: 'Species',
    category: 'fruits',
    accentHex: '#EF4444',
    iucnCode: 'LC',
    iucnLabel: 'Domesticated Temperate Fruit',
    taxonomy: {
      kingdom: 'Plantae',
      phylum: 'Tracheophyta',
      className: 'Magnoliopsida',
      order: 'Rosales',
      family: 'Rosaceae',
      genus: 'Malus',
      species: 'M. domestica',
    },
    habitat: 'Temperate deciduous orchards, cool-winter highland valleys, and mixed woodlands',
    distribution: 'Originated from wild Malus sieversii in Central Asia; grown worldwide in temperate zones',
    diet: 'Autotrophic deciduous tree; pome fruit rich in soluble fiber (pectin) and polyphenols',
    predators: 'Insect-pollinated (honeybees & mason bees); seeds dispersed by birds and mammals',
    lifespan: 'Deciduous fruiting tree living 50–100+ years',
    sizeWeight: 'Tree 2–12 m tall · Fruit 120–250 g',
    signatureTrait: 'Accessory pome fruit formed from an enlarged floral hypanthium surrounding a 5-carpel core',
    summary:
      'A globally iconic temperate deciduous fruit tree in the rose family (Rosaceae). Botanically, an apple is a pome whose crisp edible flesh develops from the swollen floral receptacle around a five-chambered seed core.',
    adaptations: [
      'Winter vernalization chilling requirement prevents premature bud break before frost',
      'Self-incompatibility genetics force cross-pollination by bees, maximizing genetic vigor',
      'Pectin-rich crisp mesocarp protects developing seeds until ripe detachment',
    ],
    ecologicalRole:
      'Vital spring nectar source for temperate bees and seasonal autumn forage for wildlife.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Pyrus communis',
        commonName: 'European Pear',
        rank: 'Species',
        relationship: 'Closely related pome fruit in Subtribe Malinae (Rosaceae)',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Prunus persica',
        commonName: 'Peach',
        rank: 'Species',
        relationship: 'Fellow temperate orchard tree in Family Rosaceae',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'musa_acuminata',
    commonName: 'Banana',
    scientificName: 'Musa acuminata',
    rank: 'Species',
    category: 'fruits',
    accentHex: '#EAB308',
    iucnCode: 'LC',
    iucnLabel: 'Least Concern',
    taxonomy: {
      kingdom: 'Plantae',
      phylum: 'Tracheophyta',
      className: 'Liliopsida',
      order: 'Zingiberales',
      family: 'Musaceae',
      genus: 'Musa',
      species: 'M. acuminata',
    },
    habitat: 'Humid tropical rainforests, riverbanks, and tropical agricultural plantations',
    distribution: 'Native to Maritime Southeast Asia; cultivated across tropical Africa, Asia, and Latin America',
    diet: 'Giant herbaceous monocot; botanical berry rich in potassium, Vitamin B6, and starch/sugars',
    predators: 'Wild flowers pollinated by nectar bats and sunbirds; fruit eaten by primates and birds',
    lifespan: 'Fruiting pseudostem lasts 9–15 months; underground rhizome regenerates indefinitely',
    sizeWeight: 'Pseudostem 2–7 m tall · Fruit 100–200 g',
    signatureTrait: 'World’s largest herbaceous flowering plant; fruit is botanically a parthenocarpic berry',
    summary:
      'Despite its tree-like height, the banana plant is a giant perennial herb whose trunk is a pseudostem of tightly overlapping leaf sheaths. Cultivated dessert bananas develop seedless berries via triploid parthenocarpy.',
    adaptations: [
      'Overlapping petiole sheaths form a flexible wind-resistant pseudostem without woody lignin',
      'Underground corm (rhizome) sends up continuous daughter suckers after fruiting',
      'Broad paddle-shaped leaves maximize light capture in humid tropical understories',
    ],
    ecologicalRole:
      'Primary tropical understory producer providing high-energy carbohydrate fruit for wildlife and humans.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Musa balbisiana',
        commonName: 'Wild Plantain Ancestor',
        rank: 'Species',
        relationship: 'Parent species hybridized with Musa acuminata to form cooking plantains',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Ananas comosus',
        commonName: 'Pineapple',
        rank: 'Species',
        relationship: 'Fellow tropical monocot fruit (Order Poales)',
        iucnStatus: 'DD',
      },
    ],
  },
  {
    id: 'citrus_sinensis',
    commonName: 'Sweet Orange',
    scientificName: 'Citrus × sinensis',
    rank: 'Species',
    category: 'fruits',
    accentHex: '#FB923C',
    iucnCode: 'LC',
    iucnLabel: 'Cultivated Hybrid Citrus',
    taxonomy: {
      kingdom: 'Plantae',
      phylum: 'Tracheophyta',
      className: 'Magnoliopsida',
      order: 'Sapindales',
      family: 'Rutaceae',
      genus: 'Citrus',
      species: 'C. × sinensis',
    },
    habitat: 'Subtropical & Mediterranean evergreen groves with well-drained sunlit soils',
    distribution: 'Originated as an ancient pomelo × mandarin hybrid in Southern China/Northeast India; grown globally',
    diet: 'Autotrophic evergreen citrus tree; hesperidium fruit rich in Vitamin C, folate, and citric acid',
    predators: 'Pollinated by honeybees; aromatic peel glands deter herbivorous insects',
    lifespan: 'Evergreen orchard tree living 50–100 years',
    sizeWeight: 'Tree 5–10 m tall · Fruit 130–250 g',
    signatureTrait: 'Modified berry (hesperidium) with oil-gland aromatic rind (flavedo) and juice vesicles',
    summary:
      'An ancient cultivated hybrid between pomelo (Citrus maxima) and mandarin (Citrus reticulata). Its fruit is a classic hesperidium divided into carpellary segments packed with fluid-filled juice vesicles.',
    adaptations: [
      'Volatile terpenoid oils (limonene) in rind glands repel pests and microbial rot',
      'Glossy evergreen leaves allow year-round photosynthesis in subtropical climates',
      'Winged leaf petioles and fragrant white blossoms attract insect pollinators',
    ],
    ecologicalRole:
      'Important subtropical nectar crop supporting pollinators and agricultural biodiversity.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Citrus limon',
        commonName: 'Lemon',
        rank: 'Species',
        relationship: 'Fellow hybrid citrus in Genus Citrus (Family Rutaceae)',
        iucnStatus: 'DD',
      },
      {
        scientificName: 'Citrus reticulata',
        commonName: 'Mandarin Orange',
        rank: 'Species',
        relationship: 'Ancestral parent species of sweet orange',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'fragaria_ananassa',
    commonName: 'Strawberry',
    scientificName: 'Fragaria × ananassa',
    rank: 'Species',
    category: 'fruits',
    accentHex: '#F43F5E',
    iucnCode: 'LC',
    iucnLabel: 'Cultivated Hybrid Fruit',
    taxonomy: {
      kingdom: 'Plantae',
      phylum: 'Tracheophyta',
      className: 'Magnoliopsida',
      order: 'Rosales',
      family: 'Rosaceae',
      genus: 'Fragaria',
      species: 'F. × ananassa',
    },
    habitat: 'Temperate meadows, sunny woodland margins, and raised garden beds',
    distribution: 'Bred in 18th-century France from North & South American Fragaria species; grown worldwide',
    diet: 'Low-growing perennial herb; aggregate accessory fruit rich in Vitamin C and anthocyanins',
    predators: 'Pollinated by bees; red fruit eaten by birds and small mammals which disperse achenes',
    lifespan: 'Clonal perennial producing runners for 3–5+ years per plantlet',
    sizeWeight: 'Plant 15–30 cm tall · Fruit 15–45 g',
    signatureTrait: 'Aggregate accessory fruit where the bright red flesh is a swollen receptacle dotted with external achenes',
    summary:
      'Botanically not a true berry: the juicy red strawberry is an enlarged floral receptacle bearing hundreds of tiny dry one-seeded fruits (achenes) on its outer surface.',
    adaptations: [
      'Horizontal creeping stolons (runners) rapidly clone new rooted daughter plants',
      'Bright anthocyanin pigment shifts from green to crimson only when achenes are viable',
      'Trifoliate serrated leaves capture sunlight low to the ground while shading weeds',
    ],
    ecologicalRole:
      'Early-season groundcover nectar producer and wildlife forage plant.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Rubus idaeus',
        commonName: 'Red Raspberry',
        rank: 'Species',
        relationship: 'Fellow aggregate-fruited Rosaceae member',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Malus domestica',
        commonName: 'Apple',
        rank: 'Species',
        relationship: 'Fellow edible fruit in Family Rosaceae',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'ananas_comosus',
    commonName: 'Pineapple',
    scientificName: 'Ananas comosus',
    rank: 'Species',
    category: 'fruits',
    accentHex: '#FACC15',
    iucnCode: 'DD',
    iucnLabel: 'Cultivated Tropical Fruit',
    taxonomy: {
      kingdom: 'Plantae',
      phylum: 'Tracheophyta',
      className: 'Liliopsida',
      order: 'Poales',
      family: 'Bromeliaceae',
      genus: 'Ananas',
      species: 'A. comosus',
    },
    habitat: 'Warm tropical savannas, sandy well-drained slopes, and sunlit clearings',
    distribution: 'Native to South America (Paraná–Paraguay basin); cultivated globally in the tropics',
    diet: 'CAM-photosynthetic terrestrial bromeliad; multiple fruit containing bromelain enzyme & Vitamin C',
    predators: 'Wild flowers pollinated by hummingbirds; tough spiny rosette deters ground herbivores',
    lifespan: 'Perennial monocot fruiting in 14–22 months and regenerating from basal suckers',
    sizeWeight: 'Plant 0.8–1.5 m tall · Fruit 1–2.5 kg',
    signatureTrait: 'Collective multiple fruit (syncarp) formed by 100–200 coalesced individual berrylets',
    summary:
      'The most economically important edible bromeliad. Its spiky rosette uses Crassulacean Acid Metabolism (CAM) to conserve water, fusing scores of spiral florets into a single golden multiple fruit.',
    adaptations: [
      'CAM photosynthesis opens leaf stomata only at night to minimize daytime transpiration',
      'Guttered sword-shaped rosette leaves funnel dew and rain straight to aerial/basal roots',
      'Bromelain proteolytic enzyme protects developing tissue from insect larvae',
    ],
    ecologicalRole:
      'Drought-resilient tropical bromeliad demonstrating specialized night-time CO₂ fixation.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Musa acuminata',
        commonName: 'Banana',
        rank: 'Species',
        relationship: 'Fellow tropical monocot fruit crop',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Carica papaya',
        commonName: 'Papaya',
        rank: 'Species',
        relationship: 'Fellow proteolytic tropical fruit (papain vs bromelain)',
        iucnStatus: 'DD',
      },
    ],
  },
  {
    id: 'citrullus_lanatus',
    commonName: 'Watermelon',
    scientificName: 'Citrullus lanatus',
    rank: 'Species',
    category: 'fruits',
    accentHex: '#10B981',
    iucnCode: 'LC',
    iucnLabel: 'Least Concern',
    taxonomy: {
      kingdom: 'Plantae',
      phylum: 'Tracheophyta',
      className: 'Magnoliopsida',
      order: 'Cucurbitales',
      family: 'Cucurbitaceae',
      genus: 'Citrullus',
      species: 'C. lanatus',
    },
    habitat: 'Warm sandy riverbeds, semi-arid African savannas, and sunny agricultural plains',
    distribution: 'Originated in Northeast/Southern Africa; cultivated globally in warm climates',
    diet: 'Trailing annual vine; pepo fruit ~92% water and rich in lycopene and L-citrulline',
    predators: 'Bee-pollinated flowers; wild desert melons dispersed by elephants, antelope, and ostriches',
    lifespan: 'Annual vine completing growth and fruiting within 75–100 days',
    sizeWeight: 'Vine 3–6 m long · Fruit 3–15 kg',
    signatureTrait: 'Giant pepo (thick-rinded botanical berry) engineered for desert water storage',
    summary:
      'A trailing flowering vine of the gourd family (Cucurbitaceae) domesticated in Africa millennia ago. Its thick striped exocarp shields sweet lycopene-rich flesh composed of over 90% water.',
    adaptations: [
      'Deep branching root system extracts subsoil moisture in arid sandy environments',
      'Lobed hairy leaves reflect excess heat and reduce boundary-layer water loss',
      'Thick fibrous rind acts as a natural desert canteen keeping seeds hydrated',
    ],
    ecologicalRole:
      'Crucial dry-season moisture source in ancestral African savanna ecosystems.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Cucumis melo',
        commonName: 'Melon (Cantaloupe)',
        rank: 'Species',
        relationship: 'Fellow pepo-fruited vine in Family Cucurbitaceae',
        iucnStatus: 'DD',
      },
      {
        scientificName: 'Cucurbita pepo',
        commonName: 'Pumpkin / Squash',
        rank: 'Species',
        relationship: 'Fellow gourd-family vine (Cucurbitaceae)',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'persea_americana',
    commonName: 'Avocado',
    scientificName: 'Persea americana',
    rank: 'Species',
    category: 'fruits',
    accentHex: '#16A34A',
    iucnCode: 'LC',
    iucnLabel: 'Least Concern',
    taxonomy: {
      kingdom: 'Plantae',
      phylum: 'Tracheophyta',
      className: 'Magnoliopsida',
      order: 'Laurales',
      family: 'Lauraceae',
      genus: 'Persea',
      species: 'P. americana',
    },
    habitat: 'Subtropical cloud forests, volcanic slopes, and frost-free Mediterranean orchards',
    distribution: 'Native to south-central Mexico & Central America; grown globally in mild climates',
    diet: 'Evergreen tree; large single-seeded berry rich in monounsaturated oleic acid and folate',
    predators: 'Synchronous dichogamy pollination; coevolved for seed dispersal by Pleistocene megafauna',
    lifespan: 'Evergreen tree living 50–200+ years',
    sizeWeight: 'Tree 10–20 m tall · Fruit 150–500 g',
    signatureTrait: 'Lipid-rich single-seeded botanical berry with synchronous A/B flowering dichogamy',
    summary:
      'Unlike sugar-rich fruits, the avocado stores dense monounsaturated fatty acids inside its creamy mesocarp—an evolutionary adaptation that once attracted giant ground sloths and gomphotheres to swallow its oversized seed whole.',
    adaptations: [
      'Type A & Type B flowers open first as female then reopen as male to enforce outcrossing',
      'High-calorie lipid pulp rewards large seed-dispersing frugivores',
      'Evergreen laurel canopy shades shallow feeder roots to preserve topsoil humidity',
    ],
    ecologicalRole:
      'Classic example of an evolutionary anachronism preserved through Mesoamerican domestication.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Cinnamomum verum',
        commonName: 'Ceylon Cinnamon',
        rank: 'Species',
        relationship: 'Fellow aromatic evergreen tree in Family Lauraceae',
        iucnStatus: 'DD',
      },
      {
        scientificName: 'Mangifera indica',
        commonName: 'Mango',
        rank: 'Species',
        relationship: 'Co-occurring tropical evergreen tree with large central seed',
        iucnStatus: 'DD',
      },
    ],
  },
  {
    id: 'helianthus_annuus',
    commonName: 'Common Sunflower',
    scientificName: 'Helianthus annuus',
    rank: 'Species',
    category: 'plants',
    accentHex: '#FACC15',
    iucnCode: 'LC',
    iucnLabel: 'Least Concern',
    taxonomy: {
      kingdom: 'Plantae',
      phylum: 'Tracheophyta',
      className: 'Magnoliopsida',
      order: 'Asterales',
      family: 'Asteraceae',
      genus: 'Helianthus',
      species: 'H. annuus',
    },
    habitat: 'Sunny temperate prairies, grasslands, disturbed plains, and cultivated fields',
    distribution: 'Native to North America; cultivated worldwide for oil, seeds, and ornament',
    diet: 'Autotrophic annual forb; composite inflorescence (capitulum) yielding oil-rich achenes',
    predators: 'Pollinated by native solitary bees and honeybees; seeds eaten by finches and rodents',
    lifespan: 'Annual herbaceous plant (90–120 days)',
    sizeWeight: 'Height 1.5–3.5 m · Flower head 15–35 cm across',
    signatureTrait: 'Young buds track the sun east-to-west (heliotropism), while mature heads face east',
    summary:
      'What appears as one giant flower is a composite inflorescence (capitulum) containing hundreds to thousands of fertile disc florets arranged in Fibonacci spirals, ringed by bright sterile ray florets.',
    adaptations: [
      'Circadian auxin-driven stem elongation rotates immature buds to track sunlight',
      'Fibonacci spiral phyllotaxis packs maximum seeds without empty radial gaps',
      'East-facing mature flower heads warm faster at dawn, attracting 5× more bee visits',
    ],
    ecologicalRole:
      'Major prairie nectar source for pollinators and energy-dense winter food for songbirds.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Helianthus tuberosus',
        commonName: 'Jerusalem Artichoke',
        rank: 'Species',
        relationship: 'Perennial tuber-forming relative in Genus Helianthus',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Bellis perennis',
        commonName: 'Common Daisy',
        rank: 'Species',
        relationship: 'Fellow composite flower in Family Asteraceae',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'dionaea_muscipula',
    commonName: 'Venus Flytrap',
    scientificName: 'Dionaea muscipula',
    rank: 'Species',
    category: 'plants',
    accentHex: '#22C55E',
    iucnCode: 'VU',
    iucnLabel: 'Vulnerable',
    taxonomy: {
      kingdom: 'Plantae',
      phylum: 'Tracheophyta',
      className: 'Magnoliopsida',
      order: 'Caryophyllales',
      family: 'Droseraceae',
      genus: 'Dionaea',
      species: 'D. muscipula',
    },
    habitat: 'Nitrogen-poor acidic wet pine savannas and peat bogs',
    distribution: 'Endemic to the coastal plain of North and South Carolina, USA',
    diet: 'Photosynthetic carnivorous plant supplementing nitrogen & phosphorus by digesting insects',
    predators: 'Tall flower stalks keep pollinating bees far above ground-level snap traps',
    lifespan: 'Perennial herbaceous rosette living 10–20+ years',
    sizeWeight: 'Rosette 10–15 cm wide · Traps 2–4 cm long',
    signatureTrait: 'Bistable bilobed snap-trap triggered by two mechanical touches within ~20 seconds',
    summary:
      'Famous for rapid plant movement, the Venus flytrap fires an action potential when an insect brushes its inner trigger hairs twice within twenty seconds, snapping shut in ~100 milliseconds via elastic curvature inversion.',
    adaptations: [
      'Action-potential counting prevents false closure from raindrops or wind debris',
      'Nectar-secreting marginal rim lures flies, ants, and beetles onto sensitive trigger hairs',
      'Elevated floral scape keeps flying pollinators safe from the carnivorous traps below',
    ],
    ecologicalRole:
      'Specialized bog carnivorous producer adapted to fire-maintained oligotrophic wetlands.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Drosera capensis',
        commonName: 'Cape Sundew',
        rank: 'Species',
        relationship: 'Sticky-tentacled carnivorous relative in Family Droseraceae',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Nepenthes rajah',
        commonName: 'Giant Pitcher Plant',
        rank: 'Species',
        relationship: 'Convergent carnivorous plant in Order Caryophyllales',
        iucnStatus: 'EN',
      },
    ],
  },
  {
    id: 'aloe_vera',
    commonName: 'Aloe Vera',
    scientificName: 'Aloe vera',
    rank: 'Species',
    category: 'plants',
    accentHex: '#10B981',
    iucnCode: 'LC',
    iucnLabel: 'Cultivated Succulent Plant',
    taxonomy: {
      kingdom: 'Plantae',
      phylum: 'Tracheophyta',
      className: 'Liliopsida',
      order: 'Asparagales',
      family: 'Asphodelaceae',
      genus: 'Aloe',
      species: 'A. vera',
    },
    habitat: 'Arid rocky slopes, dry scrublands, coastal sandy soils, and sunny windowsills',
    distribution: 'Originated in the Arabian Peninsula; naturalized and cultivated worldwide',
    diet: 'CAM succulent plant storing clear mucilaginous polysaccharide water-gel inside thick leaves',
    predators: 'Tubular yellow flowers pollinated by sunbirds and bees; bitter aloin deters herbivores',
    lifespan: 'Perennial succulent living 12–25+ years',
    sizeWeight: 'Rosette 40–90 cm tall · Leaves 30–60 cm long',
    signatureTrait: 'Fleshy water-storing succulent leaves filled with clear soothing acemannan gel',
    summary:
      'A stemless succulent monocot prized in ethnobotany and dermatology for its moisture-retaining leaf parenchyma gel. Like cacti and pineapple, Aloe vera conducts CAM photosynthesis to thrive in arid heat.',
    adaptations: [
      'Thick waxy leaf epidermis and sunken stomata minimize evaporative loss',
      'Central mucilage parenchyma swells to store water through prolonged droughts',
      'Bitter yellow anthraquinone sap (aloin) near the rind deters grazing animals',
    ],
    ecologicalRole:
      'Xerophytic pioneer and pollinator nectar plant during winter-spring blooms.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Aloe arborescens',
        commonName: 'Krantz Aloe',
        rank: 'Species',
        relationship: 'Close woody-stemmed medicinal relative in Genus Aloe',
        iucnStatus: 'LC',
      },
      {
        scientificName: 'Agave americana',
        commonName: 'Century Plant',
        rank: 'Species',
        relationship: 'Convergent rosette succulent in Order Asparagales',
        iucnStatus: 'LC',
      },
    ],
  },
  {
    id: 'adansonia_digitata',
    commonName: 'African Baobab',
    scientificName: 'Adansonia digitata',
    rank: 'Species',
    category: 'plants',
    accentHex: '#22C55E',
    iucnCode: 'LC',
    iucnLabel: 'Least Concern',
    taxonomy: {
      kingdom: 'Plantae',
      phylum: 'Tracheophyta',
      className: 'Magnoliopsida',
      order: 'Malvales',
      family: 'Malvaceae',
      genus: 'Adansonia',
      species: 'A. digitata',
    },
    habitat: 'Semi-arid sub-Saharan savannas, dry bushlands, and coastal plains',
    distribution: 'Widespread across sub-Saharan Africa (West, East & Southern Africa)',
    diet: 'Massive pachycaul tree; produces velvety gourd-like pods filled with Vitamin-C-rich dry pulp',
    predators: 'Large nocturnal flowers pollinated by fruit bats; fruit pods dispersed by baboons and elephants',
    lifespan: 'Extraordinary longevity reaching 1,000–2,500+ years',
    sizeWeight: 'Height 15–25 m · Trunk circumference up to 28+ m',
    signatureTrait: 'Immense fibrous water-storing trunk and nutrient-dense dry powdery fruit pods',
    summary:
      'Known as the "Tree of Life," the African baobab stores tens of thousands of liters of water inside its spongy trunk fibers and yields tart powdery baobab fruit rich in Vitamin C, calcium, and prebiotic fiber.',
    adaptations: [
      'Shedding leaves during dry season drastically cuts water loss for 6–8 months',
      'Fire-resistant smooth gray bark regenerates rapidly after savanna brushfires',
      'Large downward-hanging white flowers open at dusk to attract pollinating fruit bats',
    ],
    ecologicalRole:
      'Keystone savanna tree providing nesting cavities for birds, bat pollination, and drought water reserves.',
    subspecies: [],
    relatedAnimals: [
      {
        scientificName: 'Adansonia grandidieri',
        commonName: 'Grandidier’s Baobab',
        rank: 'Species',
        relationship: 'Endemic Malagasy sister species in Genus Adansonia',
        iucnStatus: 'EN',
      },
      {
        scientificName: 'Theobroma cacao',
        commonName: 'Cacao Tree',
        rank: 'Species',
        relationship: 'Fellow tropical fruit-bearing tree in Family Malvaceae',
        iucnStatus: 'LC',
      },
    ],
  },
];

function matchesWordStart(text: string, query: string): boolean {
  const lower = text.toLowerCase();
  if (lower.startsWith(query)) return true;
  return lower.split(/[\s(),/-]+/).some((token) => token.startsWith(query));
}

export function searchLocalAnimals(query: string, category: 'all' | AnimalCategoryId): AnimalDossier[] {
  const q = query.trim().toLowerCase();
  const base =
    category === 'all' ? CURATED_ANIMALS : CURATED_ANIMALS.filter((a) => a.category === category);
  if (!q) return base;

  return base.filter((animal) => {
    if (
      matchesWordStart(animal.commonName, q) ||
      matchesWordStart(animal.scientificName, q) ||
      matchesWordStart(animal.taxonomy.order, q) ||
      matchesWordStart(animal.taxonomy.family, q) ||
      matchesWordStart(animal.taxonomy.className, q)
    ) {
      return true;
    }
    if (
      animal.subspecies.some(
        (sub) =>
          matchesWordStart(sub.commonName, q) ||
          matchesWordStart(sub.scientificName, q)
      )
    ) {
      return true;
    }
    if (
      animal.recognizedSpecies?.some(
        (sp) =>
          matchesWordStart(sp.commonName, q) ||
          matchesWordStart(sp.scientificName, q) ||
          sp.subspecies?.some(
            (ss) =>
              matchesWordStart(ss.commonName, q) ||
              matchesWordStart(ss.scientificName, q)
          )
      )
    ) {
      return true;
    }
    return false;
  });
}
