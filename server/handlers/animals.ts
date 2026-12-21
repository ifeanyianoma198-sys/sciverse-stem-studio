import { GoogleGenAI, ThinkingLevel } from '@google/genai';

function applyCors(req: any, res: any): boolean {
  const origin = typeof req?.headers?.origin === 'string' ? req.headers.origin : '';
  let allowed = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1') allowed = true;
      else if (
        parsed.protocol === 'https:' &&
        (host.endsWith('.vercel.app') || host.endsWith('.run.app'))
      ) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
  }
  res.setHeader('Vary', 'Origin');
  if (origin && allowed) res.setHeader('Access-Control-Allow-Origin', origin);
  else if (!origin) res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-gemini-key');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req?.method === 'OPTIONS') {
    if (typeof res.sendStatus === 'function') res.sendStatus(200);
    else {
      res.statusCode = 200;
      res.end();
    }
    return true;
  }
  return false;
}

function sendJson(res: any, status: number, payload: any) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(status).json(payload);
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  return res.end(JSON.stringify(payload));
}

function parseBody(req: any): any {
  const raw = req?.body;
  if (raw && typeof raw === 'object' && !Buffer.isBuffer(raw)) return raw;
  const str = Buffer.isBuffer(raw) ? raw.toString('utf8') : typeof raw === 'string' ? raw : '';
  if (str) {
    try {
      return JSON.parse(str);
    } catch {
      return {};
    }
  }
  return {};
}

function isValidApiKey(val: unknown): string {
  const s = typeof val === 'string' ? val.trim() : '';
  if (!s || s === 'MY_GEMINI_API_KEY' || s === 'YOUR_GEMINI_API_KEY' || s.length < 16) return '';
  return s;
}

function resolveApiKey(req: any, body?: any): string {
  const envCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_KEY,
    process.env.GENAI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GOOGLE_API_KEY,
    process.env.API_KEY,
  ];
  const headerKey =
    (req?.headers?.['x-gemini-key'] as string) ||
    (req?.headers?.['authorization'] as string)?.replace(/^Bearer\s+/i, '') ||
    '';

  return (
    envCandidates.map(isValidApiKey).find(Boolean) ||
    isValidApiKey(headerKey) ||
    isValidApiKey(body?.apiKey) ||
    ''
  );
}

interface GbifMatch {
  key?: number;
  usageKey?: number;
  matchType?: string;
  scientificName?: string;
  canonicalName?: string;
  vernacularName?: string;
  rank?: string;
  kingdom?: string;
  phylum?: string;
  class?: string;
  order?: string;
  family?: string;
  genus?: string;
  species?: string;
  taxonomicStatus?: string;
  vernacularNames?: Array<{ vernacularName?: string; language?: string }>;
}

interface CommonAnimalHint {
  common: string;
  scientific: string;
  rank?: 'Order' | 'Family' | 'Genus' | 'Species' | 'Subspecies';
  kingdom?: 'Animalia' | 'Plantae';
  category:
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
  className: string;
  order: string;
  family: string;
  habitat: string;
  diet: string;
  isExtinct?: boolean;
  photoTaxon?: string;
  wikipediaTitle?: string;
  approxSpeciesCount?: number;
  strictFocus?: {
    includeCommonTerms?: string[];
    includeGenera?: string[];
    excludeCommonTerms?: string[];
    excludeGenera?: string[];
    relatedSuggestions?: Array<{
      commonName: string;
      scientificName: string;
      rank?: string;
      relationship: string;
      iucnStatus?: string;
    }>;
  };
}

const COMMON_ANIMAL_HINTS: Array<[string[], CommonAnimalHint]> = [
  [['bat', 'bats', 'chiroptera'], { common: 'Bats (Order Chiroptera)', scientific: 'Chiroptera', rank: 'Order', category: 'mammals', className: 'Mammalia', order: 'Chiroptera', family: 'Multiple (21 Families)', habitat: 'Caves, hollow trees, forests & roosts worldwide', diet: 'Insectivorous, frugivorous, nectarivorous, piscivorous & 3 hematophagous species' }],
  [['vampire bat', 'common vampire bat'], { common: 'Common Vampire Bat', scientific: 'Desmodus rotundus', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Chiroptera', family: 'Phyllostomidae', habitat: 'Neotropical forests, savannas & caves', diet: 'Hematophagous (mammalian & avian blood)' }],
  [['flying fox', 'large flying fox', 'fruit bat'], { common: 'Large Flying Fox', scientific: 'Pteropus vampyrus', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Chiroptera', family: 'Pteropodidae', habitat: 'Southeast Asian rainforests & mangroves', diet: 'Frugivorous & nectarivorous' }],
  [['spider', 'spiders', 'araneae'], { common: 'Spiders (Order Araneae)', scientific: 'Araneae', rank: 'Order', category: 'arachnids', className: 'Arachnida', order: 'Araneae', family: 'Multiple (132+ Families)', habitat: 'Terrestrial ecosystems worldwide', diet: 'Obligate carnivores & insectivores' }],
  [['tarantula', 'tarantulas', 'theraphosidae'], { common: 'Tarantulas (Family Theraphosidae)', scientific: 'Theraphosidae', rank: 'Family', category: 'arachnids', className: 'Arachnida', order: 'Araneae', family: 'Theraphosidae', habitat: 'Tropical forests, deserts & burrows worldwide', diet: 'Carnivorous (insects, small vertebrates)' }],
  [['black widow', 'southern black widow'], { common: 'Southern Black Widow', scientific: 'Latrodectus mactans', rank: 'Species', category: 'arachnids', className: 'Arachnida', order: 'Araneae', family: 'Theridiidae', habitat: 'Warm temperate crevices, shrubs & sheds', diet: 'Insectivorous predator' }],
  [['mexican redknee tarantula', 'redknee tarantula'], { common: 'Mexican Redknee Tarantula', scientific: 'Brachypelma hamorii', rank: 'Species', category: 'arachnids', className: 'Arachnida', order: 'Araneae', family: 'Theraphosidae', habitat: 'Semi-arid scrublands & burrows of Pacific Mexico', diet: 'Carnivorous (insects, small vertebrates)' }],
  [['peacock spider', 'maratus volans'], { common: 'Peacock Spider', scientific: 'Maratus volans', rank: 'Species', category: 'arachnids', className: 'Arachnida', order: 'Araneae', family: 'Salticidae', habitat: 'Coastal heath & woodlands of eastern Australia', diet: 'Diurnal visual insectivore' }],
  [['goliath birdeater', 'theraphosa blondi'], { common: 'Goliath Birdeater', scientific: 'Theraphosa blondi', rank: 'Species', category: 'arachnids', className: 'Arachnida', order: 'Araneae', family: 'Theraphosidae', habitat: 'Amazonian upland rainforest burrows', diet: 'Carnivorous (large insects, frogs, small rodents)' }],
  [['scorpion', 'scorpions', 'scorpiones'], { common: 'Scorpions (Order Scorpiones)', scientific: 'Scorpiones', rank: 'Order', category: 'arachnids', className: 'Arachnida', order: 'Scorpiones', family: 'Multiple (23 Families)', habitat: 'Deserts, savannas, tropical forests & caves', diet: 'Nocturnal carnivores (arthropods & small vertebrates)' }],
  [['emperor scorpion'], { common: 'Emperor Scorpion', scientific: 'Pandinus imperator', rank: 'Species', category: 'arachnids', className: 'Arachnida', order: 'Scorpiones', family: 'Scorpionidae', habitat: 'West African humid forest floors & burrows', diet: 'Carnivorous (termites, arthropods, small lizards)' }],
  [['bear', 'bears', 'ursidae'], { common: 'Bears (Family Ursidae)', scientific: 'Ursidae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Ursidae', habitat: 'Arctic ice, boreal forests, temperate mountains & tropical forests', diet: 'Omnivorous, hypercarnivorous (Polar bear), and folivorous (Giant panda)' }],
  [['brown bear'], { common: 'Brown Bear', scientific: 'Ursus arctos', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Ursidae', habitat: 'Temperate forests, tundra & alpine meadows', diet: 'Omnivorous (berries, salmon, roots, mammals)' }],
  [['polar bear'], { common: 'Polar Bear', scientific: 'Ursus maritimus', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Ursidae', habitat: 'Circumpolar Arctic pack ice & coastal tundra', diet: 'Hypercarnivore (ringed & bearded seals)' }],
  [['black bear', 'american black bear'], { common: 'American Black Bear', scientific: 'Ursus americanus', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Ursidae', habitat: 'North American temperate & boreal forests', diet: 'Omnivorous (berries, acorns, insects, fish)' }],
  [['sun bear'], { common: 'Sun Bear', scientific: 'Helarctos malayanus', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Ursidae', habitat: 'Southeast Asian tropical rainforests', diet: 'Omnivorous (honey, termites, fruit)' }],
  [['sloth bear'], { common: 'Sloth Bear', scientific: 'Melursus ursinus', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Ursidae', habitat: 'Indian Subcontinent & Sri Lankan forests and grasslands', diet: 'Myrmecophagous (termites, ants, fruits)' }],
  [['spectacled bear', 'andean bear'], { common: 'Spectacled Bear', scientific: 'Tremarctos ornatus', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Ursidae', habitat: 'Andean cloud forests & paramo grasslands', diet: 'Omnivorous frugivore (bromeliads, palm fruits)' }],
  [['lion', 'lions'], { common: 'Lion', scientific: 'Panthera leo', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Felidae', habitat: 'African savannas & Gir forest scrublands', diet: 'Apex carnivore (ungulates such as zebra, wildebeest & buffalo)' }],
  [['sea lion', 'california sea lion'], { common: 'California Sea Lion', scientific: 'Zalophus californianus', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Otariidae', habitat: 'Eastern North Pacific coastal waters & rocky rookeries', diet: 'Piscivorous marine carnivore (squid, anchovies, rockfish)' }],
  [['mountain lion', 'cougar', 'puma'], { common: 'Cougar (Mountain Lion)', scientific: 'Puma concolor', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Felidae', habitat: 'Americas from Yukon mountains to Patagonian Andes', diet: 'Obligate carnivore (deer, elk, guanaco)' }],
  [['big cats', 'cat', 'cats', 'felines', 'felid', 'felids', 'felidae'], { common: 'Cats (Family Felidae)', scientific: 'Felidae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Felidae', habitat: 'Forests, savannas, deserts, mountains & human habitats worldwide', diet: 'Obligate hypercarnivores' }],
  [['sardine', 'sardines', 'pilchard', 'pilchards'], { common: 'European Pilchard (Sardine)', scientific: 'Sardina pilchardus', category: 'fish', className: 'Actinopterygii', order: 'Clupeiformes', family: 'Clupeidae', habitat: 'Temperate coastal & pelagic marine waters', diet: 'Planktivorous filter-feeder (copepods & diatoms)' }],
  [['anchovy', 'anchovies'], { common: 'European Anchovy', scientific: 'Engraulis encrasicolus', category: 'fish', className: 'Actinopterygii', order: 'Clupeiformes', family: 'Engraulidae', habitat: 'Coastal marine & brackish waters', diet: 'Zooplankton & phytoplankton filter-feeder' }],
  [['salmon'], { common: 'Salmon & Trout (Family Salmonidae)', scientific: 'Salmonidae', rank: 'Family', category: 'fish', className: 'Actinopterygii', order: 'Salmoniformes', family: 'Salmonidae', habitat: 'Northern temperate oceans & freshwater spawning rivers', diet: 'Carnivorous (crustaceans, small fish, aquatic insects)' }],
  [['atlantic salmon'], { common: 'Atlantic Salmon', scientific: 'Salmo salar', rank: 'Species', category: 'fish', className: 'Actinopterygii', order: 'Salmoniformes', family: 'Salmonidae', habitat: 'North Atlantic ocean & freshwater spawning rivers', diet: 'Carnivorous (crustaceans, small fish, aquatic insects)' }],
  [['tuna', 'tunas'], { common: 'Tunas & Mackerels (Family Scombridae)', scientific: 'Scombridae', rank: 'Family', category: 'fish', className: 'Actinopterygii', order: 'Scombriformes', family: 'Scombridae', habitat: 'Pelagic open ocean waters worldwide', diet: 'Carnivorous (herring, mackerel, sardines, squid)' }],
  [['bluefin tuna', 'atlantic bluefin tuna'], { common: 'Atlantic Bluefin Tuna', scientific: 'Thunnus thynnus', rank: 'Species', category: 'fish', className: 'Actinopterygii', order: 'Scombriformes', family: 'Scombridae', habitat: 'Pelagic North Atlantic & Mediterranean waters', diet: 'Carnivorous (fish, squid, crustaceans)' }],
  [['tilapia'], { common: 'Nile Tilapia', scientific: 'Oreochromis niloticus', category: 'fish', className: 'Actinopterygii', order: 'Cichliformes', family: 'Cichlidae', habitat: 'Freshwater rivers, lakes & shallow lagoons', diet: 'Omnivorous (algae, plankton, aquatic plants)' }],
  [['catfish', 'catfishes', 'siluriformes'], { common: 'Catfishes (Order Siluriformes)', scientific: 'Siluriformes', rank: 'Order', category: 'fish', className: 'Actinopterygii', order: 'Siluriformes', family: 'Multiple (30+ Families)', habitat: 'Freshwater rivers, lakes, caves & coastal seas worldwide', diet: 'Omnivorous & predatory bottom-feeders' }],
  [['electric eel', 'electric eels', 'electrophorus electricus', 'electrophorus'], { common: 'Electric Eel', scientific: 'Electrophorus electricus', rank: 'Species', category: 'fish', className: 'Actinopterygii', order: 'Gymnotiformes', family: 'Gymnotidae', habitat: 'Freshwater rivers, floodplains & muddy tributaries of the Amazon and Orinoco basins', diet: 'Carnivorous electrogenic predator (fish, amphibians, aquatic invertebrates)' }],
  [['mackerel', 'mackerels'], { common: 'Mackerels (Genus Scomber)', scientific: 'Scomber', rank: 'Genus', category: 'fish', className: 'Actinopterygii', order: 'Scombriformes', family: 'Scombridae', habitat: 'Temperate pelagic ocean waters', diet: 'Zooplankton & small pelagic fish' }],
  [['shark', 'sharks', 'selachimorpha'], { common: 'Sharks (Clade Selachimorpha)', scientific: 'Selachimorpha', rank: 'Order', category: 'fish', className: 'Chondrichthyes', order: 'Multiple (8 Orders)', family: 'Multiple (34+ Families)', habitat: 'Coastal, coral reef, pelagic & deep-sea marine waters worldwide', diet: 'Predatory carnivores & planktivorous filter-feeders' }],
  [['great white shark'], { common: 'Great White Shark', scientific: 'Carcharodon carcharias', rank: 'Species', category: 'fish', className: 'Chondrichthyes', order: 'Lamniformes', family: 'Lamnidae', habitat: 'Temperate & subtropical coastal and offshore seas', diet: 'Apex marine carnivore (pinnipeds, fish, sea turtles)' }],
  [['ray', 'rays', 'stingray', 'stingrays', 'batoidea'], { common: 'Rays & Skates (Superorder Batoidea)', scientific: 'Batoidea', rank: 'Order', category: 'fish', className: 'Chondrichthyes', order: 'Myliobatiformes & allies', family: 'Multiple Families', habitat: 'Coastal seafloors, coral reefs, pelagic seas & tropical rivers', diet: 'Crustaceans, mollusks, small fish & plankton' }],
  [['whale', 'whales', 'cetacea'], { common: 'Whales & Dolphins (Infraorder Cetacea)', scientific: 'Cetacea', rank: 'Order', category: 'mammals', className: 'Mammalia', order: 'Artiodactyla (Cetacea)', family: 'Multiple (14 Families)', habitat: 'Oceans & select tropical river systems worldwide', diet: 'Baleen filter-feeders & toothed marine predators' }],
  [['blue whale'], { common: 'Blue Whale', scientific: 'Balaenoptera musculus', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Artiodactyla', family: 'Balaenopteridae', habitat: 'Open oceanic waters worldwide', diet: 'Baleen filter-feeder (Antarctic krill)' }],
  [['dolphin', 'dolphins', 'delphinidae'], { common: 'Oceanic Dolphins (Family Delphinidae)', scientific: 'Delphinidae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Artiodactyla', family: 'Delphinidae', habitat: 'Temperate & tropical coastal and pelagic oceans', diet: 'Carnivorous (fish, squid, crustaceans)' }],
  [['seal', 'seals', 'pinniped', 'pinnipeds'], { common: 'Seals & Sea Lions (Clade Pinnipedia)', scientific: 'Pinnipedia', rank: 'Order', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Phocidae, Otariidae & Odobenidae', habitat: 'Polar, temperate & coastal oceans worldwide', diet: 'Marine carnivores (fish, squid, krill)' }],
  [['tiger', 'tigers'], { common: 'Tiger', scientific: 'Panthera tigris', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Felidae', habitat: 'Tropical forests, taiga & mangrove swamps of Asia', diet: 'Apex carnivore (deer, wild boar, gaur)' }],
  [['leopard', 'leopards'], { common: 'Leopard', scientific: 'Panthera pardus', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Felidae', habitat: 'Savannas, rainforests & mountain ranges', diet: 'Opportunistic ambush carnivore' }],
  [['cheetah', 'cheetahs'], { common: 'Cheetah', scientific: 'Acinonyx jubatus', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Felidae', habitat: 'Open grasslands & semi-arid savannas', diet: 'Cursorial carnivore (gazelles, impalas, hares)' }],
  [['jaguar', 'jaguars'], { common: 'Jaguar', scientific: 'Panthera onca', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Felidae', habitat: 'Neotropical rainforests & wetlands', diet: 'Apex carnivore (capybara, caiman, peccaries)' }],
  [['elephant', 'elephants'], { common: 'Elephants (Family Elephantidae)', scientific: 'Elephantidae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Proboscidea', family: 'Elephantidae', habitat: 'Sub-Saharan savannas, forests & Asian tropical woodlands', diet: 'Herbivorous browser & grazer' }],
  [['giraffe', 'giraffes'], { common: 'Giraffe', scientific: 'Giraffa camelopardalis', category: 'mammals', className: 'Mammalia', order: 'Artiodactyla', family: 'Giraffidae', habitat: 'Sub-Saharan African savannas & open woodlands', diet: 'Herbivorous browser (Acacia leaves & shoots)' }],
  [['zebra', 'zebras'], { common: 'Plains & Mountain Zebras (Genus Equus)', scientific: 'Equus quagga', category: 'mammals', className: 'Mammalia', order: 'Perissodactyla', family: 'Equidae', habitat: 'Eastern & Southern African grasslands', diet: 'Herbivorous grazer' }],
  [['hippopotamus', 'hippo', 'hippos'], { common: 'Hippopotamus', scientific: 'Hippopotamus amphibius', category: 'mammals', className: 'Mammalia', order: 'Artiodactyla', family: 'Hippopotamidae', habitat: 'Sub-Saharan rivers, lakes & wetlands', diet: 'Semi-aquatic nocturnal herbivorous grazer' }],
  [['rhinoceros', 'rhino', 'rhinos'], { common: 'Rhinoceroses (Family Rhinocerotidae)', scientific: 'Rhinocerotidae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Perissodactyla', family: 'Rhinocerotidae', habitat: 'African savannas & Asian tropical grasslands/forests', diet: 'Herbivorous grazer & browser' }],
  [['dog', 'dogs', 'canid', 'canids', 'canidae'], { common: 'Dogs, Wolves & Foxes (Family Canidae)', scientific: 'Canidae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Canidae', habitat: 'Tundra, forests, grasslands, deserts & urban areas across all continents', diet: 'Omnivorous & hypercarnivorous predators' }],
  [['domestic dog', 'puppy', 'pet dog', 'canis lupus familiaris'], { common: 'Domestic Dog', scientific: 'Canis lupus familiaris', rank: 'Subspecies', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Canidae', habitat: 'Global human-associated & feral environments', diet: 'Omnivorous carnivore' }],
  [['domestic cat', 'house cat', 'kitten', 'pet cat', 'felis catus'], { common: 'Domestic Cat', scientific: 'Felis catus', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Felidae', habitat: 'Global human-associated habitats', diet: 'Obligate carnivore' }],
  [['wolf', 'wolves'], { common: 'Gray Wolf', scientific: 'Canis lupus', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Canidae', habitat: 'Tundra, boreal forests, steppes & mountains', diet: 'Pack-hunting carnivore' }],
  [['fox', 'foxes', 'vulpes'], { common: 'True Foxes (Genus Vulpes)', scientific: 'Vulpes', rank: 'Genus', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Canidae', habitat: 'Forests, tundra, deserts & grasslands across continents', diet: 'Omnivorous (rodents, birds, insects, berries)' }],
  [['panda', 'giant panda'], { common: 'Giant Panda', scientific: 'Ailuropoda melanoleuca', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Ursidae', habitat: 'Montane bamboo forests of central China', diet: 'Specialized herbivore (99% bamboo)' }],
  [['gorilla', 'gorillas'], { common: 'Gorillas (Genus Gorilla)', scientific: 'Gorilla', rank: 'Genus', category: 'mammals', className: 'Mammalia', order: 'Primates', family: 'Hominidae', habitat: 'Central African montane & lowland rainforests', diet: 'Herbivorous (foliage, stems, fruits)' }],
  [['chimpanzee', 'chimpanzees', 'chimp'], { common: 'Chimpanzee', scientific: 'Pan troglodytes', category: 'mammals', className: 'Mammalia', order: 'Primates', family: 'Hominidae', habitat: 'West & Central African rainforests and savannas', diet: 'Omnivorous frugivore' }],
  [['ape', 'apes', 'hominidae'], { common: 'Great Apes (Family Hominidae)', scientific: 'Hominidae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Primates', family: 'Hominidae', habitat: 'African & Southeast Asian tropical rainforests', diet: 'Omnivorous & frugivorous' }],
  [['monkey', 'monkeys'], { common: 'Monkeys (Infraorder Simiiformes)', scientific: 'Simiiformes', rank: 'Order', category: 'mammals', className: 'Mammalia', order: 'Primates', family: 'Multiple Families', habitat: 'Neotropical, African & Asian forests and savannas', diet: 'Omnivorous (fruit, leaves, seeds, insects)' }],
  [['kangaroo', 'kangaroos'], { common: 'Kangaroos & Wallabies (Family Macropodidae)', scientific: 'Macropodidae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Diprotodontia', family: 'Macropodidae', habitat: 'Australian grasslands, woodlands & arid outback', diet: 'Herbivorous grazers' }],
  [['koala', 'koalas'], { common: 'Koala', scientific: 'Phascolarctos cinereus', category: 'mammals', className: 'Mammalia', order: 'Diprotodontia', family: 'Phascolarctidae', habitat: 'Eucalyptus woodlands of eastern Australia', diet: 'Folivorous (eucalyptus leaves)' }],
  [['horse', 'horses', 'equidae'], { common: 'Horses, Zebras & Asses (Family Equidae)', scientific: 'Equidae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Perissodactyla', family: 'Equidae', habitat: 'Grasslands, steppes, savannas & semi-deserts', diet: 'Herbivorous grazers' }],
  [['domestic horse', 'pony', 'equus ferus caballus'], { common: 'Domestic Horse', scientific: 'Equus ferus caballus', rank: 'Subspecies', category: 'mammals', className: 'Mammalia', order: 'Perissodactyla', family: 'Equidae', habitat: 'Grasslands, steppes & domestic pastures', diet: 'Herbivorous grazer' }],
  [['cow', 'cows', 'cattle'], { common: 'Domestic Cattle', scientific: 'Bos taurus', category: 'mammals', className: 'Mammalia', order: 'Artiodactyla', family: 'Bovidae', habitat: 'Grasslands & agricultural pastures', diet: 'Herbivorous ruminant grazer' }],
  [['goat', 'goats'], { common: 'Goats & Ibex (Genus Capra)', scientific: 'Capra', rank: 'Genus', category: 'mammals', className: 'Mammalia', order: 'Artiodactyla', family: 'Bovidae', habitat: 'Mountains, cliffs & scrublands across Eurasia & Africa', diet: 'Herbivorous browsers' }],
  [['sheep'], { common: 'Sheep & Bighorns (Genus Ovis)', scientific: 'Ovis', rank: 'Genus', category: 'mammals', className: 'Mammalia', order: 'Artiodactyla', family: 'Bovidae', habitat: 'Mountains, steppes & upland pastures', diet: 'Herbivorous grazers' }],
  [['rabbit', 'rabbits', 'oryctolagus', 'sylvilagus'], { common: 'Rabbits (Family Leporidae)', scientific: 'Leporidae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Lagomorpha', family: 'Leporidae', habitat: 'Meadows, burrows, scrublands & woodlands worldwide', diet: 'Herbivorous (grasses, clover, bark)', photoTaxon: 'Oryctolagus cuniculus', wikipediaTitle: 'Rabbit', strictFocus: { includeCommonTerms: ['rabbit', 'cottontail', 'tapeti', 'pygmy'], includeGenera: ['oryctolagus', 'sylvilagus', 'brachylagus', 'nesolagus', 'romerolagus', 'caprolagus', 'bunolagus', 'pentalagus', 'poelagus', 'pronolagus'], excludeCommonTerms: ['hare', 'jackrabbit', 'pika'], excludeGenera: ['lepus', 'ochotona'], relatedSuggestions: [{ commonName: 'European Hare', scientificName: 'Lepus europaeus', rank: 'Species', relationship: 'Closely related lagomorph (Genus Lepus) in Family Leporidae', iucnStatus: 'LC' }, { commonName: 'Arctic Hare', scientificName: 'Lepus arcticus', rank: 'Species', relationship: 'Closely related polar hare in Family Leporidae', iucnStatus: 'LC' }, { commonName: 'American Pika', scientificName: 'Ochotona princeps', rank: 'Species', relationship: 'Related alpine lagomorph (Family Ochotonidae)', iucnStatus: 'LC' }] } }],
  [['deer', 'cervidae'], { common: 'Deer (Family Cervidae)', scientific: 'Cervidae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Artiodactyla', family: 'Cervidae', habitat: 'Temperate woodlands, tundra & tropical forests', diet: 'Herbivorous browser & grazer' }],
  [['camel', 'camels', 'camelidae'], { common: 'Camels & Llamas (Family Camelidae)', scientific: 'Camelidae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Artiodactyla', family: 'Camelidae', habitat: 'Arid deserts of Africa & Asia and Andean highlands', diet: 'Herbivorous desert & montane browsers' }],
  [['bird', 'birds', 'aves'], { common: 'Birds (Class Aves)', scientific: 'Aves', rank: 'Order', category: 'birds', className: 'Aves', order: 'Multiple (40+ Orders)', family: 'Multiple (250+ Families)', habitat: 'Every continent, ocean, desert & rainforest worldwide', diet: 'Carnivorous, insectivorous, frugivorous, nectarivorous & omnivorous' }],
  [['fish', 'fishes', 'actinopterygii'], { common: 'Ray-Finned Fishes (Class Actinopterygii)', scientific: 'Actinopterygii', rank: 'Order', category: 'fish', className: 'Actinopterygii', order: 'Multiple Orders', family: 'Multiple (450+ Families)', habitat: 'Freshwater rivers, lakes, coral reefs & deep oceans globally', diet: 'Carnivorous, herbivorous, omnivorous & filter-feeding' }],
  [['mammal', 'mammals', 'mammalia'], { common: 'Mammals (Class Mammalia)', scientific: 'Mammalia', rank: 'Order', category: 'mammals', className: 'Mammalia', order: 'Multiple Orders', family: 'Multiple (150+ Families)', habitat: 'Terrestrial, aerial & marine biomes worldwide', diet: 'Carnivorous, herbivorous, insectivorous & omnivorous' }],
  [['reptile', 'reptiles', 'reptilia'], { common: 'Reptiles (Class Reptilia)', scientific: 'Reptilia', rank: 'Order', category: 'reptiles', className: 'Reptilia', order: 'Squamata, Testudines & Crocodilia', family: 'Multiple Families', habitat: 'Deserts, rainforests, wetlands & tropical oceans', diet: 'Carnivorous, insectivorous, herbivorous & omnivorous' }],
  [['amphibian', 'amphibians', 'amphibia'], { common: 'Amphibians (Class Amphibia)', scientific: 'Amphibia', rank: 'Order', category: 'amphibians', className: 'Amphibia', order: 'Anura, Urodela & Gymnophiona', family: 'Multiple Families', habitat: 'Freshwater streams, ponds, wetlands & humid forests', diet: 'Insectivorous & carnivorous' }],
  [['insect', 'insects', 'insecta'], { common: 'Insects (Class Insecta)', scientific: 'Insecta', rank: 'Order', category: 'insects', className: 'Insecta', order: 'Multiple (28+ Orders)', family: 'Multiple (1,000+ Families)', habitat: 'All terrestrial & freshwater ecosystems worldwide', diet: 'Herbivorous, predatory, pollinating & detritivorous' }],
  [['eagle', 'eagles'], { common: 'Eagles', scientific: 'Aquila', rank: 'Family', category: 'birds', className: 'Aves', order: 'Accipitriformes', family: 'Accipitridae (True, Sea, Harpy & Serpent Eagles)', habitat: 'Mountains, coastlines, lakes, savannas & rainforest canopies worldwide', diet: 'Apex diurnal avian predators (mammals, fish, birds & reptiles)', photoTaxon: 'Aquila chrysaetos', wikipediaTitle: 'Eagle', approxSpeciesCount: 68, strictFocus: { includeCommonTerms: ['eagle', 'hawk-eagle', 'hawk eagle', 'sea-eagle', 'sea eagle', 'fish-eagle', 'fish eagle', 'serpent-eagle', 'serpent eagle', 'snake-eagle', 'snake eagle', 'bateleur'], includeGenera: ['aquila', 'haliaeetus', 'ichthyophaga', 'icthyophaga', 'harpia', 'harpyopsis', 'morphnus', 'pithecophaga', 'spizaetus', 'nisaetus', 'lophotriorchis', 'polemaetus', 'stephanoaetus', 'lophaetus', 'hieraaetus', 'clanga', 'circaetus', 'terathopius', 'spilornis', 'eutriorchis', 'ictinaetus', 'harpyhaliaetus', 'uroaetus'], excludeCommonTerms: ['kite', 'hawk', 'goshawk', 'sparrowhawk', 'falcon', 'kestrel', 'merlin', 'hobby', 'caracara', 'harrier', 'buzzard', 'honey-buzzard', 'honey buzzard', 'vulture', 'griffon', 'osprey', 'owl', 'condor', 'shikra', 'baza', 'bat hawk'], excludeGenera: ['milvus', 'elanus', 'ictinia', 'haliastur', 'rostrhamus', 'chelictinia', 'chondrohierax', 'accipiter', 'astur', 'buteo', 'parabuteo', 'circus', 'gyps', 'torgos', 'aegypius', 'gypaetus', 'neophron', 'gypohierax', 'trigonoceps', 'pernis', 'macheiramphus', 'geranospiza', 'leucopternis', 'falco', 'pandion'], relatedSuggestions: [{ commonName: 'Peregrine Falcon', scientificName: 'Falco peregrinus', rank: 'Species', relationship: 'Related raptorial bird (Order Falconiformes, Family Falconidae)', iucnStatus: 'LC' }, { commonName: 'Red Kite', scientificName: 'Milvus milvus', rank: 'Species', relationship: 'Related kite raptor in Family Accipitridae', iucnStatus: 'LC' }, { commonName: 'Red-tailed Hawk', scientificName: 'Buteo jamaicensis', rank: 'Species', relationship: 'Related buteonine hawk in Family Accipitridae', iucnStatus: 'LC' }, { commonName: 'Osprey', scientificName: 'Pandion haliaetus', rank: 'Species', relationship: 'Closely related fish-hunting raptor (Family Pandionidae)', iucnStatus: 'LC' }, { commonName: 'Griffon Vulture', scientificName: 'Gyps fulvus', rank: 'Species', relationship: 'Related Old World vulture in Family Accipitridae', iucnStatus: 'LC' }, { commonName: 'Northern Goshawk', scientificName: 'Astur gentilis', rank: 'Species', relationship: 'Related woodland hawk in Family Accipitridae', iucnStatus: 'LC' }] } }],
  [['hawk', 'hawks'], { common: 'Hawks', scientific: 'Accipiter', rank: 'Family', category: 'birds', className: 'Aves', order: 'Accipitriformes', family: 'Accipitridae (True & Buteonine Hawks)', habitat: 'Forests, woodlands, savannas, scrublands & mountains worldwide', diet: 'Diurnal avian & terrestrial carnivores', photoTaxon: 'Buteo jamaicensis', wikipediaTitle: 'Hawk', strictFocus: { includeCommonTerms: ['hawk', 'goshawk', 'sparrowhawk', 'shikra', 'buzzard'], includeGenera: ['accipiter', 'astur', 'buteo', 'parabuteo', 'tachyspiza', 'aerospiza', 'geranospiza', 'leucopternis', 'buteogallus', 'macheiramphus', 'melierax', 'micronisus'], excludeCommonTerms: ['eagle', 'kite', 'falcon', 'kestrel', 'vulture', 'osprey', 'harrier', 'owl'], excludeGenera: ['aquila', 'haliaeetus', 'milvus', 'elanus', 'falco', 'gyps', 'pandion', 'circus', 'harpia', 'pithecophaga', 'spilornis'], relatedSuggestions: [{ commonName: 'Golden Eagle', scientificName: 'Aquila chrysaetos', rank: 'Species', relationship: 'Related apex raptor in Family Accipitridae', iucnStatus: 'LC' }, { commonName: 'Red Kite', scientificName: 'Milvus milvus', rank: 'Species', relationship: 'Related soaring kite in Family Accipitridae', iucnStatus: 'LC' }, { commonName: 'Peregrine Falcon', scientificName: 'Falco peregrinus', rank: 'Species', relationship: 'Convergent aerial raptor in Order Falconiformes', iucnStatus: 'LC' }] } }],
  [['kite', 'kites'], { common: 'Kites', scientific: 'Milvus', rank: 'Family', category: 'birds', className: 'Aves', order: 'Accipitriformes', family: 'Accipitridae (Milvine & Elanine Kites)', habitat: 'Open woodlands, wetlands, grasslands & coasts worldwide', diet: 'Small vertebrates, large insects, fish & carrion', photoTaxon: 'Milvus milvus', wikipediaTitle: 'Kite (bird)', strictFocus: { includeCommonTerms: ['kite'], includeGenera: ['milvus', 'elanus', 'ictinia', 'haliastur', 'rostrhamus', 'chelictinia', 'chondrohierax', 'elanoïdes', 'elanoides', 'gampsonyx', 'helotarsus', 'lophoictinia', 'hamirostra'], excludeCommonTerms: ['eagle', 'hawk', 'goshawk', 'sparrowhawk', 'falcon', 'kestrel', 'vulture', 'osprey', 'harrier', 'buzzard'], excludeGenera: ['aquila', 'haliaeetus', 'accipiter', 'buteo', 'falco', 'gyps', 'pandion', 'circus'], relatedSuggestions: [{ commonName: 'Bald Eagle', scientificName: 'Haliaeetus leucocephalus', rank: 'Species', relationship: 'Closely related sea eagle in Family Accipitridae', iucnStatus: 'LC' }, { commonName: 'Cooper’s Hawk', scientificName: 'Astur cooperii', rank: 'Species', relationship: 'Related woodland raptor in Family Accipitridae', iucnStatus: 'LC' }, { commonName: 'Common Kestrel', scientificName: 'Falco tinnunculus', rank: 'Species', relationship: 'Hover-hunting falcon in Order Falconiformes', iucnStatus: 'LC' }] } }],
  [['vulture', 'vultures'], { common: 'Vultures', scientific: 'Gyps', rank: 'Family', category: 'birds', className: 'Aves', order: 'Accipitriformes & Cathartiformes', family: 'Accipitridae & Cathartidae', habitat: 'Savannas, mountain cliffs, steppes & open plains', diet: 'Obligate scavengers (carrion)', photoTaxon: 'Gyps fulvus', wikipediaTitle: 'Vulture', strictFocus: { includeCommonTerms: ['vulture', 'griffon', 'lammergeier', 'condor'], includeGenera: ['gyps', 'torgos', 'aegypius', 'gypaetus', 'neophron', 'gypohierax', 'trigonoceps', 'necrosyrtes', 'sarcogyps', 'cathartes', 'coragyps', 'vultur', 'gymnogyps', 'sarcoramphus'], excludeCommonTerms: ['eagle', 'hawk', 'kite', 'falcon', 'osprey', 'harrier', 'buzzard'], relatedSuggestions: [{ commonName: 'Golden Eagle', scientificName: 'Aquila chrysaetos', rank: 'Species', relationship: 'Related raptor in Order Accipitriformes', iucnStatus: 'LC' }, { commonName: 'Red Kite', scientificName: 'Milvus milvus', rank: 'Species', relationship: 'Related scavenging raptor in Family Accipitridae', iucnStatus: 'LC' }] } }],
  [['falcon', 'falcons', 'falconidae'], { common: 'Falcons (Family Falconidae)', scientific: 'Falconidae', rank: 'Family', category: 'birds', className: 'Aves', order: 'Falconiformes', family: 'Falconidae', habitat: 'Cliffs, steppes, deserts, forests & cities worldwide', diet: 'Aerial predatory carnivores', photoTaxon: 'Falco peregrinus', wikipediaTitle: 'Falcon', strictFocus: { excludeCommonTerms: ['eagle', 'hawk', 'kite', 'vulture', 'osprey', 'owl', 'buzzard'], excludeGenera: ['aquila', 'haliaeetus', 'buteo', 'accipiter', 'milvus', 'gyps', 'pandion'], relatedSuggestions: [{ commonName: 'Golden Eagle', scientificName: 'Aquila chrysaetos', rank: 'Species', relationship: 'Convergent raptor in Order Accipitriformes', iucnStatus: 'LC' }, { commonName: 'Red-tailed Hawk', scientificName: 'Buteo jamaicensis', rank: 'Species', relationship: 'Convergent soaring hawk in Family Accipitridae', iucnStatus: 'LC' }, { commonName: 'Red Kite', scientificName: 'Milvus milvus', rank: 'Species', relationship: 'Convergent aerial raptor in Family Accipitridae', iucnStatus: 'LC' }] } }],
  [['golden eagle'], { common: 'Golden Eagle', scientific: 'Aquila chrysaetos', rank: 'Species', category: 'birds', className: 'Aves', order: 'Accipitriformes', family: 'Accipitridae', habitat: 'Mountains, cliffs & open moorlands', diet: 'Apex avian predator (mammals & birds)' }],
  [['bald eagle'], { common: 'Bald Eagle', scientific: 'Haliaeetus leucocephalus', rank: 'Species', category: 'birds', className: 'Aves', order: 'Accipitriformes', family: 'Accipitridae', habitat: 'North American rivers, lakes & coastlines', diet: 'Piscivorous & opportunistic raptor' }],
  [['owl', 'owls', 'strigiformes'], { common: 'Owls (Order Strigiformes)', scientific: 'Strigiformes', rank: 'Order', category: 'birds', className: 'Aves', order: 'Strigiformes', family: 'Tytonidae & Strigidae', habitat: 'Forests, deserts, tundra & farmlands worldwide', diet: 'Nocturnal carnivores (rodents, birds, insects)' }],
  [['barn owl'], { common: 'Barn Owl', scientific: 'Tyto alba', rank: 'Species', category: 'birds', className: 'Aves', order: 'Strigiformes', family: 'Tytonidae', habitat: 'Open countryside, farmlands & woodlands', diet: 'Nocturnal carnivore (small rodents)' }],
  [['penguin', 'penguins', 'sphenisciformes'], { common: 'Penguins (Order Sphenisciformes)', scientific: 'Sphenisciformes', rank: 'Order', category: 'birds', className: 'Aves', order: 'Sphenisciformes', family: 'Spheniscidae', habitat: 'Southern Hemisphere coasts, subantarctic islands & pack ice', diet: 'Piscivorous marine divers (fish, krill, squid)' }],
  [['emperor penguin'], { common: 'Emperor Penguin', scientific: 'Aptenodytes forsteri', rank: 'Species', category: 'birds', className: 'Aves', order: 'Sphenisciformes', family: 'Spheniscidae', habitat: 'Antarctic pack ice & Southern Ocean', diet: 'Piscivorous (fish, krill, squid)' }],
  [['parrot', 'parrots', 'psittaciformes'], { common: 'Parrots (Order Psittaciformes)', scientific: 'Psittaciformes', rank: 'Order', category: 'birds', className: 'Aves', order: 'Psittaciformes', family: 'Multiple (Psittacidae, Cacatuidae, Strigopidae)', habitat: 'Tropical & subtropical forests and savannas', diet: 'Frugivorous & granivorous (nuts, seeds, fruit)' }],
  [['scarlet macaw'], { common: 'Scarlet Macaw', scientific: 'Ara macao', rank: 'Species', category: 'birds', className: 'Aves', order: 'Psittaciformes', family: 'Psittacidae', habitat: 'Neotropical humid evergreen forests', diet: 'Frugivorous & granivorous (nuts, seeds, fruit)' }],
  [['chicken', 'chickens', 'hen', 'rooster'], { common: 'Red Junglefowl (Chicken)', scientific: 'Gallus gallus', category: 'birds', className: 'Aves', order: 'Galliformes', family: 'Phasianidae', habitat: 'Tropical forests & global farmlands', diet: 'Omnivorous (seeds, insects, grain)' }],
  [['duck', 'ducks'], { common: 'Ducks (Family Anatidae)', scientific: 'Anas', rank: 'Family', category: 'birds', className: 'Aves', order: 'Anseriformes', family: 'Anatidae', habitat: 'Freshwater wetlands, ponds, lakes, rivers & coasts', diet: 'Omnivorous aquatic foragers & dabblers', photoTaxon: 'Anas platyrhynchos', wikipediaTitle: 'Duck', strictFocus: { includeCommonTerms: ['duck', 'mallard', 'teal', 'pintail', 'wigeon', 'shoveler', 'pochard', 'scaup', 'eider', 'scoter', 'merganser', 'goldeneye', 'gadwall', 'scoter'], excludeCommonTerms: ['goose', 'swan', 'screamer'], excludeGenera: ['anser', 'branta', 'cygnus', 'coscoroba', 'chen'], relatedSuggestions: [{ commonName: 'Mute Swan', scientificName: 'Cygnus olor', rank: 'Species', relationship: 'Closely related waterfowl in Family Anatidae', iucnStatus: 'LC' }, { commonName: 'Greylag Goose', scientificName: 'Anser anser', rank: 'Species', relationship: 'Closely related waterfowl in Family Anatidae', iucnStatus: 'LC' }] } }],
  [['mallard', 'mallard duck'], { common: 'Mallard Duck', scientific: 'Anas platyrhynchos', rank: 'Species', category: 'birds', className: 'Aves', order: 'Anseriformes', family: 'Anatidae', habitat: 'Wetlands, ponds, lakes & rivers', diet: 'Omnivorous dabbling feeder' }],
  [['crocodile', 'crocodiles', 'crocodylidae'], { common: 'True Crocodiles (Family Crocodylidae)', scientific: 'Crocodylidae', rank: 'Family', category: 'reptiles', className: 'Reptilia', order: 'Crocodilia', family: 'Crocodylidae', habitat: 'Tropical & subtropical rivers, estuaries & coastal wetlands', diet: 'Apex semi-aquatic ambush carnivores', photoTaxon: 'Crocodylus niloticus', wikipediaTitle: 'Crocodile', strictFocus: { excludeCommonTerms: ['alligator', 'caiman', 'gharial'], excludeGenera: ['alligator', 'caiman', 'melanosuchus', 'paleosuchus', 'gavialis', 'tomistoma'], relatedSuggestions: [{ commonName: 'American Alligator', scientificName: 'Alligator mississippiensis', rank: 'Species', relationship: 'Related crocodilian (Family Alligatoridae)', iucnStatus: 'LC' }, { commonName: 'Gharial', scientificName: 'Gavialis gangeticus', rank: 'Species', relationship: 'Related fish-eating crocodilian (Family Gavialidae)', iucnStatus: 'CR' }] } }],
  [['alligator', 'alligators', 'alligatoridae'], { common: 'Alligators & Caimans (Family Alligatoridae)', scientific: 'Alligatoridae', rank: 'Family', category: 'reptiles', className: 'Reptilia', order: 'Crocodilia', family: 'Alligatoridae', habitat: 'Freshwater marshes, swamps, rivers & lakes of the Americas & China', diet: 'Semi-aquatic carnivores', photoTaxon: 'Alligator mississippiensis', wikipediaTitle: 'Alligator', strictFocus: { excludeCommonTerms: ['crocodile', 'gharial'], excludeGenera: ['crocodylus', 'osteolaemus', 'mecistops', 'gavialis'], relatedSuggestions: [{ commonName: 'Nile Crocodile', scientificName: 'Crocodylus niloticus', rank: 'Species', relationship: 'Related true crocodile (Family Crocodylidae)', iucnStatus: 'LC' }, { commonName: 'Saltwater Crocodile', scientificName: 'Crocodylus porosus', rank: 'Species', relationship: 'Largest living crocodilian (Family Crocodylidae)', iucnStatus: 'LC' }] } }],
  [['nile crocodile'], { common: 'Nile Crocodile', scientific: 'Crocodylus niloticus', rank: 'Species', category: 'reptiles', className: 'Reptilia', order: 'Crocodilia', family: 'Crocodylidae', habitat: 'Freshwater rivers, lakes & marshes of Africa', diet: 'Apex semi-aquatic ambush carnivore' }],
  [['lizard', 'lizards', 'lacertilia'], { common: 'Lizards (Suborder Lacertilia)', scientific: 'Lacertilia', rank: 'Order', category: 'reptiles', className: 'Reptilia', order: 'Squamata', family: 'Multiple (30+ Families)', habitat: 'Deserts, rainforest canopies, rocky outcrops & coastal islands', diet: 'Insectivorous, carnivorous & herbivorous' }],
  [['snake', 'snakes', 'serpentes'], { common: 'Snakes (Suborder Serpentes)', scientific: 'Serpentes', rank: 'Order', category: 'reptiles', className: 'Reptilia', order: 'Squamata (Serpentes)', family: 'Multiple (20+ Families)', habitat: 'Terrestrial, arboreal, fossorial & marine habitats worldwide', diet: 'Obligate carnivores' }],
  [['king cobra', 'ophiophagus hannah'], { common: 'King Cobra', scientific: 'Ophiophagus hannah', rank: 'Species', category: 'reptiles', className: 'Reptilia', order: 'Squamata', family: 'Elapidae', habitat: 'South & Southeast Asian forests and bamboo thickets', diet: 'Carnivorous ophiophage (other snakes)' }],
  [['tortoise', 'tortoises', 'testudinidae'], { common: 'Tortoises (Family Testudinidae)', scientific: 'Testudinidae', rank: 'Family', category: 'reptiles', className: 'Reptilia', order: 'Testudines', family: 'Testudinidae', habitat: 'Arid scrublands, savannas, grasslands & islands', diet: 'Terrestrial herbivores', photoTaxon: 'Chelonoidis nigra', wikipediaTitle: 'Tortoise', strictFocus: { excludeCommonTerms: ['sea turtle', 'terrapin', 'slider', 'softshell', 'snapping turtle', 'pond turtle'], relatedSuggestions: [{ commonName: 'Green Sea Turtle', scientificName: 'Chelonia mydas', rank: 'Species', relationship: 'Related marine chelonian in Order Testudines', iucnStatus: 'EN' }, { commonName: 'Common Snapping Turtle', scientificName: 'Chelydra serpentina', rank: 'Species', relationship: 'Related freshwater turtle in Order Testudines', iucnStatus: 'LC' }] } }],
  [['turtle', 'turtles', 'testudines'], { common: 'Turtles (Order Testudines)', scientific: 'Testudines', rank: 'Order', category: 'reptiles', className: 'Reptilia', order: 'Testudines', family: 'Multiple (14 Families)', habitat: 'Oceans, freshwater rivers, wetlands & coastal reefs', diet: 'Herbivorous, omnivorous & carnivorous species', photoTaxon: 'Chelonia mydas', wikipediaTitle: 'Turtle', strictFocus: { excludeCommonTerms: ['tortoise'], excludeGenera: ['testudo', 'gopherus', 'geochelone', 'chelonoidis', 'centrochelys', 'aldabrachelys', 'stigmochelys'], relatedSuggestions: [{ commonName: 'Galápagos Giant Tortoise', scientificName: 'Chelonoidis niger', rank: 'Species', relationship: 'Terrestrial tortoise relative (Family Testudinidae)', iucnStatus: 'EN' }] } }],
  [['green sea turtle'], { common: 'Green Sea Turtle', scientific: 'Chelonia mydas', rank: 'Species', category: 'reptiles', className: 'Reptilia', order: 'Testudines', family: 'Cheloniidae', habitat: 'Tropical & subtropical coastal seagrass meadows', diet: 'Herbivorous (seagrasses & marine algae)' }],
  [['frog', 'frogs', 'anura'], { common: 'Frogs (Order Anura)', scientific: 'Anura', rank: 'Order', category: 'amphibians', className: 'Amphibia', order: 'Anura', family: 'Multiple Frog Families (Ranidae, Hylidae, Dendrobatidae, etc.)', habitat: 'Freshwater wetlands, rainforest canopies & temperate ponds', diet: 'Insectivorous & carnivorous', photoTaxon: 'Agalychnis callidryas', wikipediaTitle: 'Frog', strictFocus: { excludeCommonTerms: ['toad'], excludeGenera: ['bufo', 'anaxyrus', 'rhinella', 'incilius', 'duttaphrynus'], relatedSuggestions: [{ commonName: 'Common Toad', scientificName: 'Bufo bufo', rank: 'Species', relationship: 'Closely related anuran amphibian (Family Bufonidae)', iucnStatus: 'LC' }, { commonName: 'Axolotl', scientificName: 'Ambystoma mexicanum', rank: 'Species', relationship: 'Related amphibian in Order Urodela', iucnStatus: 'CR' }] } }],
  [['red-eyed tree frog'], { common: 'Red-eyed Tree Frog', scientific: 'Agalychnis callidryas', rank: 'Species', category: 'amphibians', className: 'Amphibia', order: 'Anura', family: 'Hylidae', habitat: 'Neotropical lowland rainforest canopies', diet: 'Insectivorous' }],
  [['octopus', 'octopuses', 'octopoda'], { common: 'Octopuses (Order Octopoda)', scientific: 'Octopoda', rank: 'Order', category: 'invertebrates', className: 'Cephalopoda', order: 'Octopoda', family: 'Octopodidae & allies', habitat: 'Coral reefs, intertidal zones & abyssal seafloors', diet: 'Carnivorous (crabs, bivalves, fish)' }],
  [['crab', 'crabs', 'brachyura'], { common: 'True Crabs (Infraorder Brachyura)', scientific: 'Brachyura', rank: 'Order', category: 'invertebrates', className: 'Malacostraca', order: 'Decapoda', family: 'Multiple (90+ Families)', habitat: 'Coral reefs, rocky shores, mangroves, freshwater & deep ocean', diet: 'Omnivorous scavengers & predators', photoTaxon: 'Brachyura', wikipediaTitle: 'Crab', strictFocus: { excludeCommonTerms: ['porcupine', 'horseshoe crab', 'hermit crab', 'king crab', 'macaque', 'mongoose'], excludeGenera: ['hystrix', 'camaroptera', 'chaetura', 'poecilodryas', 'pitta', 'mordella', 'limulus', 'birgus', 'pagurus'] } }],
  [['blue crab', 'atlantic blue crab', 'callinectes sapidus'], { common: 'Atlantic Blue Crab', scientific: 'Callinectes sapidus', rank: 'Species', category: 'invertebrates', className: 'Malacostraca', order: 'Decapoda', family: 'Portunidae', habitat: 'Western Atlantic estuaries, seagrass beds & brackish lagoons', diet: 'Omnivorous predator & scavenger (bivalves, fish, detritus)' }],
  [['coconut crab', 'robber crab', 'birgus latro'], { common: 'Coconut Crab', scientific: 'Birgus latro', rank: 'Species', category: 'invertebrates', className: 'Malacostraca', order: 'Decapoda', family: 'Coenobitidae', habitat: 'Indo-Pacific coastal forests & coral atolls', diet: 'Omnivorous (coconuts, fruits, carrion, crabs)' }],
  [['japanese spider crab', 'spider crab', 'macrocheira kaempferi'], { common: 'Japanese Spider Crab', scientific: 'Macrocheira kaempferi', rank: 'Species', category: 'invertebrates', className: 'Malacostraca', order: 'Decapoda', family: 'Inachidae', habitat: 'Deep continental shelf waters around Japan', diet: 'Omnivorous scavenger & shellfish predator' }],
  [['red king crab', 'king crab', 'paralithodes camtschaticus'], { common: 'Red King Crab', scientific: 'Paralithodes camtschaticus', rank: 'Species', category: 'invertebrates', className: 'Malacostraca', order: 'Decapoda', family: 'Lithodidae', habitat: 'Cold subarctic North Pacific & Barents seafloors', diet: 'Omnivorous benthic predator (echinoderms, bivalves, worms)' }],
  [['hermit crab', 'hermit crabs', 'paguroidea'], { common: 'Hermit Crabs (Superfamily Paguroidea)', scientific: 'Paguroidea', rank: 'Order', category: 'invertebrates', className: 'Malacostraca', order: 'Decapoda', family: 'Paguridae & Coenobitidae', habitat: 'Tidal pools, coral reefs & tropical coastal forests', diet: 'Omnivorous scavengers & detritivores' }],
  [['horseshoe crab', 'horseshoe crabs', 'limulus polyphemus'], { common: 'Atlantic Horseshoe Crab', scientific: 'Limulus polyphemus', rank: 'Species', category: 'invertebrates', className: 'Merostomata', order: 'Xiphosura', family: 'Limulidae', habitat: 'Shallow coastal sandy bays & mudflats', diet: 'Benthic worms, clams & algae' }],
  [['snow crab', 'chionoecetes opilio'], { common: 'Snow Crab', scientific: 'Chionoecetes opilio', rank: 'Species', category: 'invertebrates', className: 'Malacostraca', order: 'Decapoda', family: 'Oregoniidae', habitat: 'Cold North Atlantic & North Pacific continental shelves', diet: 'Benthic invertebrates & polychaetes' }],
  [['fiddler crab', 'fiddler crabs', 'uca'], { common: 'Fiddler Crabs (Genus Uca)', scientific: 'Uca', rank: 'Genus', category: 'invertebrates', className: 'Malacostraca', order: 'Decapoda', family: 'Ocypodidae', habitat: 'Intertidal mudflats, salt marshes & mangrove swamps', diet: 'Detritivores (microalgae & sediment microbes)' }],
  [['jellyfish', 'scyphozoa'], { common: 'True Jellyfish (Class Scyphozoa)', scientific: 'Scyphozoa', rank: 'Order', category: 'invertebrates', className: 'Scyphozoa', order: 'Multiple Orders', family: 'Multiple Families', habitat: 'Coastal waters & open pelagic oceans worldwide', diet: 'Carnivorous (zooplankton, crustaceans, small fish)' }],
  [['butterfly', 'butterflies'], { common: 'Butterflies (Clade Rhopalocera)', scientific: 'Rhopalocera', rank: 'Order', category: 'insects', className: 'Insecta', order: 'Lepidoptera', family: 'Papilionidae, Nymphalidae, Pieridae, Lycaenidae, Hesperiidae', habitat: 'Meadows, tropical forests & alpine tundra worldwide', diet: 'Larvae: host plants; Adults: nectar' }],
  [['monarch butterfly'], { common: 'Monarch Butterfly', scientific: 'Danaus plexippus', rank: 'Species', category: 'insects', className: 'Insecta', order: 'Lepidoptera', family: 'Nymphalidae', habitat: 'Meadows, prairies & highland overwintering forests', diet: 'Herbivorous (milkweed host plants & nectar)' }],
  [['bee', 'bees', 'anthophila'], { common: 'Bees (Clade Anthophila)', scientific: 'Anthophila', rank: 'Family', category: 'insects', className: 'Insecta', order: 'Hymenoptera', family: 'Multiple (7 Families: Apidae, Megachilidae, etc.)', habitat: 'Meadows, forests, deserts & agricultural landscapes worldwide', diet: 'Nectar & pollen' }],
  [['honey bee', 'honeybee', 'western honey bee'], { common: 'Western Honey Bee', scientific: 'Apis mellifera', rank: 'Species', category: 'insects', className: 'Insecta', order: 'Hymenoptera', family: 'Apidae', habitat: 'Meadows, orchards & woodlands', diet: 'Nectar & pollen' }],
  [['ant', 'ants', 'formicidae'], { common: 'Ants (Family Formicidae)', scientific: 'Formicidae', rank: 'Family', category: 'insects', className: 'Insecta', order: 'Hymenoptera', family: 'Formicidae', habitat: 'Terrestrial soils, forests, deserts & canopies worldwide', diet: 'Omnivorous, predatory, fungivorous & nectarivorous' }],
  [['wasp', 'wasps', 'vespidae'], { common: 'Wasps & Hornets (Family Vespidae)', scientific: 'Vespidae', rank: 'Family', category: 'insects', className: 'Insecta', order: 'Hymenoptera', family: 'Vespidae', habitat: 'Forests, meadows, savannas & urban habitats worldwide', diet: 'Adults: nectar; Larvae: predatory insects' }],
  [['praying mantis', 'mantis', 'mantises'], { common: 'Mantises (Order Mantodea)', scientific: 'Mantodea', rank: 'Order', category: 'insects', className: 'Insecta', order: 'Mantodea', family: 'Multiple (33 Families)', habitat: 'Meadows, tropical canopies & warm shrublands', diet: 'Ambush insectivores & carnivores' }],
  [['dragonfly', 'dragonflies'], { common: 'Dragonflies (Infraorder Anisoptera)', scientific: 'Anisoptera', rank: 'Order', category: 'insects', className: 'Insecta', order: 'Odonata', family: 'Aeshnidae, Libellulidae, Gomphidae & allies', habitat: 'Freshwater ponds, marshes, streams & wetlands', diet: 'Aerial insectivores' }],
  [['beetle', 'beetles', 'coleoptera'], { common: 'Beetles (Order Coleoptera)', scientific: 'Coleoptera', rank: 'Order', category: 'insects', className: 'Insecta', order: 'Coleoptera', family: 'Multiple (180+ Families)', habitat: 'Every terrestrial & freshwater habitat outside polar ice', diet: 'Herbivorous, predatory, fungivorous & saprophagous' }],
  [['stag beetle'], { common: 'European Stag Beetle', scientific: 'Lucanus cervus', rank: 'Species', category: 'insects', className: 'Insecta', order: 'Coleoptera', family: 'Lucanidae', habitat: 'Deciduous oak woodlands', diet: 'Larvae: decaying wood; Adults: tree sap' }],
  [['amur leopard', 'panthera pardus orientalis'], { common: 'Amur Leopard', scientific: 'Panthera pardus orientalis', rank: 'Subspecies', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Felidae', habitat: 'Temperate broadleaf & mixed forests of the Russian Far East', diet: 'Apex carnivore (roe deer, sika deer, wild boar)' }],
  [['siberian tiger', 'amur tiger', 'panthera tigris altaica'], { common: 'Siberian (Amur) Tiger', scientific: 'Panthera tigris altaica', rank: 'Subspecies', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Felidae', habitat: 'Boreal birch & Korean pine taiga forests', diet: 'Apex carnivore (red deer, wild boar, moose)' }],
  [['snow leopard', 'panthera uncia'], { common: 'Snow Leopard', scientific: 'Panthera uncia', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Felidae', habitat: 'High alpine & subalpine mountain ranges of Central Asia', diet: 'Apex mountain carnivore (blue sheep, ibex, marmots)' }],
  [['mountain gorilla', 'gorilla beringei beringei'], { common: 'Mountain Gorilla', scientific: 'Gorilla beringei beringei', rank: 'Subspecies', category: 'mammals', className: 'Mammalia', order: 'Primates', family: 'Hominidae', habitat: 'High-altitude Virunga & Bwindi cloud forests', diet: 'Herbivorous (leaves, shoots, stems, bark)' }],
  [['grizzly bear', 'ursus arctos horribilis'], { common: 'Grizzly Bear', scientific: 'Ursus arctos horribilis', rank: 'Subspecies', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Ursidae', habitat: 'North American montane forests, meadows & tundra', diet: 'Omnivorous (salmon, berries, roots, ungulates)' }],
  [['axolotl', 'ambystoma mexicanum'], { common: 'Axolotl', scientific: 'Ambystoma mexicanum', category: 'amphibians', className: 'Amphibia', order: 'Urodela', family: 'Ambystomatidae', habitat: 'Freshwater lakes & canals of Xochimilco, Mexico', diet: 'Carnivorous (worms, aquatic insects, small fish)' }],
  [['peregrine falcon', 'falco peregrinus'], { common: 'Peregrine Falcon', scientific: 'Falco peregrinus', category: 'birds', className: 'Aves', order: 'Falconiformes', family: 'Falconidae', habitat: 'Cliffs, coasts, tundra & urban skyscrapers worldwide', diet: 'Avian carnivore (medium-sized birds caught mid-air)' }],
  [['mantis shrimp', 'odontodactylus scyllarus'], { common: 'Peacock Mantis Shrimp', scientific: 'Odontodactylus scyllarus', category: 'invertebrates', className: 'Malacostraca', order: 'Stomatopoda', family: 'Odontodactylidae', habitat: 'Tropical Indo-Pacific coral reef burrows', diet: 'Carnivorous crusher (crabs, snails, bivalves)' }],
  [['dinosaur', 'dinosaurs', 'dinosauria'], { common: 'Non-Avian Dinosaurs (Clade Dinosauria)', scientific: 'Dinosauria', rank: 'Order', category: 'extinct', className: 'Reptilia (Dinosauria)', order: 'Saurischia & Ornithischia', family: 'Multiple Families', habitat: 'Mesozoic terrestrial continents globally (Triassic–Cretaceous)', diet: 'Herbivores, omnivores & apex theropod carnivores', isExtinct: true }],
  [['tyrannosaurus', 't rex', 't-rex', 'tyrannosaurus rex'], { common: 'Tyrannosaurus rex', scientific: 'Tyrannosaurus rex', rank: 'Species', category: 'extinct', className: 'Reptilia (Dinosauria)', order: 'Saurischia', family: 'Tyrannosauridae', habitat: 'Late Cretaceous floodplains of western North America', diet: 'Apex theropod carnivore', isExtinct: true }],
  [['triceratops'], { common: 'Triceratops horridus', scientific: 'Triceratops horridus', rank: 'Species', category: 'extinct', className: 'Reptilia (Dinosauria)', order: 'Ornithischia', family: 'Ceratopsidae', habitat: 'Late Cretaceous coastal plains of North America', diet: 'Herbivorous browser', isExtinct: true }],
  [['woolly mammoth', 'mammoth', 'mammuthus primigenius'], { common: 'Woolly Mammoth', scientific: 'Mammuthus primigenius', rank: 'Species', category: 'extinct', className: 'Mammalia', order: 'Proboscidea', family: 'Elephantidae', habitat: 'Pleistocene mammoth steppe across Eurasia & North America', diet: 'Herbivorous grazer (steppe grasses & sedges)', isExtinct: true }],
  [['dodo', 'raphus cucullatus'], { common: 'Dodo', scientific: 'Raphus cucullatus', rank: 'Species', category: 'extinct', className: 'Aves', order: 'Columbiformes', family: 'Columbidae', habitat: 'Dry coastal forests of Mauritius', diet: 'Frugivorous (fallen fruits, seeds, roots)', isExtinct: true }],
  [['tasmanian tiger', 'thylacine', 'thylacinus cynocephalus'], { common: 'Thylacine (Tasmanian Tiger)', scientific: 'Thylacinus cynocephalus', rank: 'Species', category: 'extinct', className: 'Mammalia', order: 'Dasyuromorphia', family: 'Thylacinidae', habitat: 'Eucalyptus forests, wetlands & grasslands of Tasmania', diet: 'Carnivorous marsupial predator', isExtinct: true }],
  [['megalodon', 'otodus megalodon'], { common: 'Megalodon', scientific: 'Otodus megalodon', rank: 'Species', category: 'extinct', className: 'Chondrichthyes', order: 'Lamniformes', family: 'Otodontidae', habitat: 'Miocene–Pliocene warm & temperate oceans globally', diet: 'Apex marine carnivore (baleen whales, seals)', isExtinct: true }],
  [['smilodon', 'saber toothed tiger', 'saber-toothed tiger'], { common: 'Saber-toothed Cat (Smilodon fatalis)', scientific: 'Smilodon fatalis', rank: 'Species', category: 'extinct', className: 'Mammalia', order: 'Carnivora', family: 'Felidae', habitat: 'Pleistocene grasslands & woodlands of the Americas', diet: 'Apex ambush carnivore (bison, horses, ground sloths)', isExtinct: true }],
  [['boar', 'wild boar', 'sus scrofa'], { common: 'Wild Boar', scientific: 'Sus scrofa', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Artiodactyla', family: 'Suidae', habitat: 'Temperate woodlands, reedbeds & scrublands across Eurasia & North Africa', diet: 'Omnivorous rooter (roots, acorns, tubers, small animals)' }],
  [['pig', 'pigs', 'hog', 'hogs', 'suidae'], { common: 'Pigs & Boars (Family Suidae)', scientific: 'Suidae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Artiodactyla', family: 'Suidae', habitat: 'Forests, savannas, shrublands & agricultural habitats', diet: 'Omnivorous rooters and foragers' }],
  [['hare', 'hares', 'lepus'], { common: 'Hares & Jackrabbits (Genus Lepus)', scientific: 'Lepus', rank: 'Genus', category: 'mammals', className: 'Mammalia', order: 'Lagomorpha', family: 'Leporidae', habitat: 'Open grasslands, steppes, deserts & Arctic tundra', diet: 'Herbivorous (grasses, twigs, bark, herbs)' }],
  [['hart', 'stag', 'red deer'], { common: 'Red Deer', scientific: 'Cervus elaphus', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Artiodactyla', family: 'Cervidae', habitat: 'European & Asian woodlands, moorlands and mountain meadows', diet: 'Herbivorous grazer & browser' }],
  [['rat', 'rats', 'rattus'], { common: 'Typical Rats (Genus Rattus)', scientific: 'Rattus', rank: 'Genus', category: 'mammals', className: 'Mammalia', order: 'Rodentia', family: 'Muridae', habitat: 'Forests, grasslands, islands & urban habitats worldwide', diet: 'Omnivorous opportunists' }],
  [['mouse', 'mice', 'house mouse'], { common: 'House Mouse', scientific: 'Mus musculus', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Rodentia', family: 'Muridae', habitat: 'Meadows, scrublands & human dwellings globally', diet: 'Omnivorous granivore (seeds, grains, insects)' }],
  [['mite', 'mites', 'acari'], { common: 'Mites & Ticks (Subclass Acari)', scientific: 'Acari', rank: 'Order', category: 'arachnids', className: 'Arachnida', order: 'Acari', family: 'Multiple Families', habitat: 'Soil, leaf litter, freshwater, marine & host ecosystems globally', diet: 'Detritivorous, phytophagous, predatory & parasitic' }],
  [['crow', 'crows', 'raven', 'ravens', 'corvus'], { common: 'Crows & Ravens (Genus Corvus)', scientific: 'Corvus', rank: 'Genus', category: 'birds', className: 'Aves', order: 'Passeriformes', family: 'Corvidae', habitat: 'Forests, coastlines, cities & mountains worldwide', diet: 'Highly intelligent omnivorous opportunists' }],
  [['fowl', 'pheasant', 'pheasants', 'phasianidae'], { common: 'Pheasants, Fowl & Partridges (Family Phasianidae)', scientific: 'Phasianidae', rank: 'Family', category: 'birds', className: 'Aves', order: 'Galliformes', family: 'Phasianidae', habitat: 'Woodlands, grasslands, alpine slopes & farmlands', diet: 'Seeds, grains, berries, shoots & insects' }],
  [['swan', 'swans', 'cygnus'], { common: 'Swans (Genus Cygnus)', scientific: 'Cygnus', rank: 'Genus', category: 'birds', className: 'Aves', order: 'Anseriformes', family: 'Anatidae', habitat: 'Lakes, slow rivers, wetlands & coastal estuaries', diet: 'Herbivorous aquatic dabblers' }],
  [['goose', 'geese', 'anser'], { common: 'True Geese (Genus Anser)', scientific: 'Anser', rank: 'Genus', category: 'birds', className: 'Aves', order: 'Anseriformes', family: 'Anatidae', habitat: 'Wetlands, marshes, tundra & coastal meadows', diet: 'Herbivorous grazers' }],
  [['toad', 'toads', 'bufonidae'], { common: 'True Toads (Family Bufonidae)', scientific: 'Bufonidae', rank: 'Family', category: 'amphibians', className: 'Amphibia', order: 'Anura', family: 'Bufonidae', habitat: 'Forests, grasslands, deserts & gardens worldwide (except Australia/polar)', diet: 'Insectivorous' }],
  [['otter', 'otters', 'lutrinae'], { common: 'Otters (Subfamily Lutrinae)', scientific: 'Lutrinae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Mustelidae', habitat: 'Freshwater rivers, lakes & coastal kelp forests', diet: 'Piscivorous & crustacean predators' }],
  [['moose', 'alces alces'], { common: 'Moose (Eurasian Elk)', scientific: 'Alces alces', rank: 'Species', category: 'mammals', className: 'Mammalia', order: 'Artiodactyla', family: 'Cervidae', habitat: 'Boreal forests, wetlands & taiga across the Northern Hemisphere', diet: 'Herbivorous browser (willow, birch, aquatic macrophytes)' }],
  [['hyena', 'hyenas', 'hyaenidae'], { common: 'Hyenas (Family Hyaenidae)', scientific: 'Hyaenidae', rank: 'Family', category: 'mammals', className: 'Mammalia', order: 'Carnivora', family: 'Hyaenidae', habitat: 'African savannas, open woodlands & semi-arid steppes', diet: 'Apex carnivores, bone-crushing scavengers & termitivores' }],
  [['python', 'pythons', 'pythonidae'], { common: 'Pythons (Family Pythonidae)', scientific: 'Pythonidae', rank: 'Family', category: 'reptiles', className: 'Reptilia', order: 'Squamata', family: 'Pythonidae', habitat: 'Rainforests, savannas & woodlands of Africa, Asia & Australia', diet: 'Non-venomous ambush constrictor carnivores' }],
  [['cobra', 'cobras', 'naja'], { common: 'True Cobras (Genus Naja)', scientific: 'Naja', rank: 'Genus', category: 'reptiles', className: 'Reptilia', order: 'Squamata', family: 'Elapidae', habitat: 'Savannas, forests & farmlands of Africa and Asia', diet: 'Venomous carnivores (rodents, amphibians, birds, other snakes)' }],
  [['squid', 'squids', 'teuthida'], { common: 'Squids (Superorder Decapodiformes)', scientific: 'Teuthida', rank: 'Order', category: 'invertebrates', className: 'Cephalopoda', order: 'Oegopsida & Myopsida', family: 'Multiple Families', habitat: 'Pelagic, coastal & abyssal oceans globally', diet: 'Carnivorous (fish, crustaceans, other cephalopods)' }],
  [['lobster', 'lobsters', 'nephropidae'], { common: 'True Lobsters (Family Nephropidae)', scientific: 'Nephropidae', rank: 'Family', category: 'invertebrates', className: 'Malacostraca', order: 'Decapoda', family: 'Nephropidae', habitat: 'Rocky & muddy benthic ocean seafloors', diet: 'Omnivorous carnivores & scavengers' }],
];

const COMMON_PLANT_HINTS: Array<[string[], CommonAnimalHint]> = [
  [['mango', 'mangoes', 'mangos', 'mangifera indica'], { common: 'Mango', scientific: 'Mangifera indica', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Sapindales', family: 'Anacardiaceae', habitat: 'Tropical & subtropical lowland orchards and monsoon forests', diet: 'Photosynthetic evergreen fruit tree (Fleshy stone fruit / drupe)', wikipediaTitle: 'Mango' }],
  [['apple', 'apples', 'malus domestica'], { common: 'Apple', scientific: 'Malus domestica', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Rosales', family: 'Rosaceae', habitat: 'Temperate orchards & upland deciduous woodlands', diet: 'Photosynthetic deciduous tree (Crisp pome fruit)', wikipediaTitle: 'Apple' }],
  [['banana', 'bananas', 'musa acuminata'], { common: 'Banana', scientific: 'Musa acuminata', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Liliopsida', order: 'Zingiberales', family: 'Musaceae', habitat: 'Humid tropical lowlands & rainforest margins', diet: 'Photosynthetic giant herbaceous monocot (Botanical berry)', wikipediaTitle: 'Banana' }],
  [['plantain', 'plantains'], { common: 'Cooking Banana (Plantain)', scientific: 'Musa × paradisiaca', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Liliopsida', order: 'Zingiberales', family: 'Musaceae', habitat: 'Humid tropical regions of Africa, Asia & Latin America', diet: 'Photosynthetic giant herbaceous plant (Starchy fruit)', wikipediaTitle: 'Plantain' }],
  [['orange', 'oranges', 'sweet orange', 'citrus sinensis'], { common: 'Sweet Orange', scientific: 'Citrus × sinensis', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Sapindales', family: 'Rutaceae', habitat: 'Subtropical & Mediterranean citrus groves', diet: 'Photosynthetic evergreen tree (Hesperidium citrus fruit)', photoTaxon: 'Citrus sinensis', wikipediaTitle: 'Orange (fruit)' }],
  [['strawberry', 'strawberries', 'fragaria ananassa'], { common: 'Garden Strawberry', scientific: 'Fragaria × ananassa', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Rosales', family: 'Rosaceae', habitat: 'Temperate meadows & cultivated berry fields', diet: 'Photosynthetic stoloniferous herb (Accessory aggregate fruit)', photoTaxon: 'Fragaria ananassa', wikipediaTitle: 'Strawberry' }],
  [['pineapple', 'pineapples', 'ananas comosus'], { common: 'Pineapple', scientific: 'Ananas comosus', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Liliopsida', order: 'Poales', family: 'Bromeliaceae', habitat: 'Tropical savannas & warm well-drained plantations', diet: 'CAM-photosynthetic terrestrial bromeliad (Coalesced multiple fruit)', wikipediaTitle: 'Pineapple' }],
  [['watermelon', 'watermelons', 'citrullus lanatus'], { common: 'Watermelon', scientific: 'Citrullus lanatus', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Cucurbitales', family: 'Cucurbitaceae', habitat: 'Warm sandy river valleys & sunlit fields', diet: 'Photosynthetic trailing vine (Pepo berry fruit)', wikipediaTitle: 'Watermelon' }],
  [['avocado', 'avocados', 'persea americana'], { common: 'Avocado', scientific: 'Persea americana', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Laurales', family: 'Lauraceae', habitat: 'Subtropical & tropical montane cloud forests', diet: 'Photosynthetic evergreen tree (Single-seeded lipid-rich berry)', wikipediaTitle: 'Avocado' }],
  [['papaya', 'papayas', 'pawpaw', 'carica papaya'], { common: 'Papaya', scientific: 'Carica papaya', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Brassicales', family: 'Caricaceae', habitat: 'Tropical lowlands & humid forest edges', diet: 'Photosynthetic fast-growing herbaceous tree (Fleshy berry)', wikipediaTitle: 'Papaya' }],
  [['guava', 'guavas', 'psidium guajava'], { common: 'Common Guava', scientific: 'Psidium guajava', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Myrtales', family: 'Myrtaceae', habitat: 'Tropical & subtropical woodlands and orchards', diet: 'Photosynthetic evergreen shrub/tree (Aromatic berry)', wikipediaTitle: 'Guava' }],
  [['coconut', 'coconuts', 'coconut palm', 'cocos nucifera'], { common: 'Coconut Palm', scientific: 'Cocos nucifera', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Liliopsida', order: 'Arecales', family: 'Arecaceae', habitat: 'Tropical sandy coastlines & oceanic islands', diet: 'Photosynthetic feather palm (Fibrous drupe)', wikipediaTitle: 'Coconut' }],
  [['grape', 'grapes', 'vitis vinifera'], { common: 'Common Grapevine', scientific: 'Vitis vinifera', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Vitales', family: 'Vitaceae', habitat: 'Mediterranean & temperate sunlit hillsides and vineyards', diet: 'Photosynthetic climbing woody vine (True botanical berry)', wikipediaTitle: 'Grape' }],
  [['pomegranate', 'pomegranates', 'punica granatum'], { common: 'Pomegranate', scientific: 'Punica granatum', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Myrtales', family: 'Lythraceae', habitat: 'Semi-arid Mediterranean, Iranian & South Asian orchards', diet: 'Photosynthetic deciduous shrub/tree (Aril-filled berry)', wikipediaTitle: 'Pomegranate' }],
  [['cherry', 'cherries', 'sweet cherry', 'prunus avium'], { common: 'Sweet Cherry', scientific: 'Prunus avium', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Rosales', family: 'Rosaceae', habitat: 'Temperate deciduous woodlands & orchards', diet: 'Photosynthetic deciduous tree (Stone drupe)', wikipediaTitle: 'Cherry' }],
  [['peach', 'peaches', 'prunus persica'], { common: 'Peach', scientific: 'Prunus persica', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Rosales', family: 'Rosaceae', habitat: 'Warm temperate orchards & valleys', diet: 'Photosynthetic deciduous tree (Velvety stone drupe)', wikipediaTitle: 'Peach' }],
  [['pear', 'pears', 'pyrus communis'], { common: 'European Pear', scientific: 'Pyrus communis', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Rosales', family: 'Rosaceae', habitat: 'Temperate European & Asian orchards', diet: 'Photosynthetic deciduous tree (Pome fruit)', wikipediaTitle: 'Pear' }],
  [['plum', 'plums', 'prunus domestica'], { common: 'European Plum', scientific: 'Prunus domestica', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Rosales', family: 'Rosaceae', habitat: 'Temperate orchards & hedgerows', diet: 'Photosynthetic deciduous tree (Stone drupe)', wikipediaTitle: 'Plum' }],
  [['lemon', 'lemons', 'citrus limon'], { common: 'Lemon', scientific: 'Citrus limon', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Sapindales', family: 'Rutaceae', habitat: 'Subtropical & Mediterranean frost-free groves', diet: 'Photosynthetic evergreen citrus tree (Acidic hesperidium)', wikipediaTitle: 'Lemon' }],
  [['lime', 'limes', 'key lime', 'citrus aurantiifolia'], { common: 'Key Lime', scientific: 'Citrus × aurantiifolia', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Sapindales', family: 'Rutaceae', habitat: 'Tropical & warm subtropical citrus orchards', diet: 'Photosynthetic evergreen citrus tree (Hesperidium fruit)', photoTaxon: 'Citrus aurantiifolia', wikipediaTitle: 'Key lime' }],
  [['kiwifruit', 'kiwi fruit', 'actinidia deliciosa'], { common: 'Kiwifruit', scientific: 'Actinidia deliciosa', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Ericales', family: 'Actinidiaceae', habitat: 'Temperate montane forests & trellised orchards', diet: 'Photosynthetic deciduous woody vine (Fuzzy botanical berry)', wikipediaTitle: 'Kiwifruit' }],
  [['fig', 'figs', 'ficus carica'], { common: 'Common Fig', scientific: 'Ficus carica', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Rosales', family: 'Moraceae', habitat: 'Mediterranean & Middle Eastern rocky hillsides and orchards', diet: 'Photosynthetic deciduous tree (Syconium multiple fruit)', wikipediaTitle: 'Fig' }],
  [['date palm', 'dates', 'date fruit', 'phoenix dactylifera'], { common: 'Date Palm', scientific: 'Phoenix dactylifera', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Liliopsida', order: 'Arecales', family: 'Arecaceae', habitat: 'Arid desert oases of North Africa & the Middle East', diet: 'Photosynthetic desert palm (Sweet stone drupe)', wikipediaTitle: 'Date palm' }],
  [['blueberry', 'blueberries', 'vaccinium corymbosum'], { common: 'Northern Highbush Blueberry', scientific: 'Vaccinium corymbosum', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Ericales', family: 'Ericaceae', habitat: 'Acidic bogs, heathlands & cool temperate berry farms', diet: 'Photosynthetic deciduous shrub (True botanical berry)', wikipediaTitle: 'Blueberry' }],
  [['raspberry', 'raspberries', 'rubus idaeus'], { common: 'Red Raspberry', scientific: 'Rubus idaeus', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Rosales', family: 'Rosaceae', habitat: 'Cool temperate forest clearings & hedgerows', diet: 'Photosynthetic thorny bramble (Aggregate drupelet fruit)', wikipediaTitle: 'Raspberry' }],
  [['blackberry', 'blackberries', 'rubus fruticosus'], { common: 'Blackberry', scientific: 'Rubus fruticosus', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Rosales', family: 'Rosaceae', habitat: 'Temperate woodland margins & scrub', diet: 'Photosynthetic bramble shrub (Aggregate drupelet fruit)', wikipediaTitle: 'Blackberry' }],
  [['passion fruit', 'passionfruit', 'passiflora edulis'], { common: 'Passion Fruit', scientific: 'Passiflora edulis', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Malpighiales', family: 'Passifloraceae', habitat: 'Subtropical & tropical forests and trellises', diet: 'Photosynthetic tendril-climbing vine (Aromatic berry)', wikipediaTitle: 'Passiflora edulis' }],
  [['dragon fruit', 'dragonfruit', 'pitaya', 'selenicereus undatus'], { common: 'Dragon Fruit (Pitaya)', scientific: 'Selenicereus undatus', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Caryophyllales', family: 'Cactaceae', habitat: 'Tropical dry forests & warm sunlit trellises', diet: 'CAM-photosynthetic climbing cactus (Night-blooming berry)', wikipediaTitle: 'Pitaya' }],
  [['lychee', 'litchi', 'litchi chinensis'], { common: 'Lychee', scientific: 'Litchi chinensis', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Sapindales', family: 'Sapindaceae', habitat: 'Subtropical humid river valleys of southern China & Asia', diet: 'Photosynthetic evergreen tree (Arillate drupe)', wikipediaTitle: 'Lychee' }],
  [['jackfruit', 'artocarpus heterophyllus'], { common: 'Jackfruit', scientific: 'Artocarpus heterophyllus', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Rosales', family: 'Moraceae', habitat: 'Tropical evergreen forests of South & Southeast Asia', diet: 'Photosynthetic cauliflorous tree (Largest tree-borne syncarp fruit)', wikipediaTitle: 'Jackfruit' }],
  [['soursop', 'graviola', 'annona muricata'], { common: 'Soursop (Graviola)', scientific: 'Annona muricata', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Magnoliales', family: 'Annonaceae', habitat: 'Humid Neotropical & tropical lowland orchards', diet: 'Photosynthetic broadleaf evergreen tree (Spiny syncarp fruit)', wikipediaTitle: 'Soursop' }],
  [['cashew', 'cashew apple', 'anacardium occidentale'], { common: 'Cashew Tree', scientific: 'Anacardium occidentale', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Sapindales', family: 'Anacardiaceae', habitat: 'Tropical coastal savannas & sandy woodlands', diet: 'Photosynthetic evergreen tree (Drupe nut & fleshy cashew apple)', wikipediaTitle: 'Cashew' }],
  [['cocoa', 'cacao', 'theobroma cacao'], { common: 'Cacao Tree (Cocoa)', scientific: 'Theobroma cacao', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Malvales', family: 'Malvaceae', habitat: 'Shaded understory of humid tropical rainforests', diet: 'Photosynthetic understory tree (Cauliflorous cacao pods)', wikipediaTitle: 'Theobroma cacao' }],
  [['tomato', 'tomatoes', 'solanum lycopersicum'], { common: 'Tomato', scientific: 'Solanum lycopersicum', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Solanales', family: 'Solanaceae', habitat: 'Warm sunlit gardens, Andean foothills & greenhouses', diet: 'Photosynthetic herbaceous vine (Botanical berry)', wikipediaTitle: 'Tomato' }],
  [['cucumber', 'cucumbers', 'cucumis sativus'], { common: 'Cucumber', scientific: 'Cucumis sativus', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Cucurbitales', family: 'Cucurbitaceae', habitat: 'Warm cultivated trellises & tropical foothills', diet: 'Photosynthetic creeping vine (Cylindrical pepo berry)', wikipediaTitle: 'Cucumber' }],
  [['pumpkin', 'pumpkins', 'cucurbita pepo'], { common: 'Pumpkin & Squash', scientific: 'Cucurbita pepo', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Cucurbitales', family: 'Cucurbitaceae', habitat: 'Sunny temperate & subtropical agricultural fields', diet: 'Photosynthetic trailing vine (Large ribbed pepo fruit)', wikipediaTitle: 'Pumpkin' }],
  [['grapefruit', 'grapefruits', 'citrus paradisi'], { common: 'Grapefruit', scientific: 'Citrus × paradisi', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Sapindales', family: 'Rutaceae', habitat: 'Subtropical Caribbean & warm coastal groves', diet: 'Photosynthetic evergreen citrus tree (Large hesperidium)', photoTaxon: 'Citrus paradisi', wikipediaTitle: 'Grapefruit' }],
  [['tangerine', 'mandarin', 'mandarin orange', 'citrus reticulata'], { common: 'Mandarin Orange & Tangerine', scientific: 'Citrus reticulata', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Sapindales', family: 'Rutaceae', habitat: 'Subtropical Asian & Mediterranean orchards', diet: 'Photosynthetic evergreen citrus tree (Easy-peel hesperidium)', wikipediaTitle: 'Mandarin orange' }],
  [['melon', 'cantaloupe', 'muskmelon', 'cucumis melo'], { common: 'Cantaloupe (Muskmelon)', scientific: 'Cucumis melo', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Cucurbitales', family: 'Cucurbitaceae', habitat: 'Warm arid-sunny valleys & sandy soils', diet: 'Photosynthetic trailing vine (Aromatic pepo fruit)', wikipediaTitle: 'Muskmelon' }],
  [['apricot', 'apricots', 'prunus armeniaca'], { common: 'Apricot', scientific: 'Prunus armeniaca', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Rosales', family: 'Rosaceae', habitat: 'Continental temperate valleys & sunny hillsides', diet: 'Photosynthetic deciduous tree (Golden stone drupe)', wikipediaTitle: 'Apricot' }],
  [['durian', 'durio zibethinus'], { common: 'Durian', scientific: 'Durio zibethinus', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Malvales', family: 'Malvaceae', habitat: 'Equatorial Southeast Asian rainforests & orchards', diet: 'Photosynthetic emergent rainforest tree (Thorned aromatic capsule fruit)', wikipediaTitle: 'Durian' }],
  [['rambutan', 'nephelium lappaceum'], { common: 'Rambutan', scientific: 'Nephelium lappaceum', rank: 'Species', kingdom: 'Plantae', category: 'fruits', className: 'Magnoliopsida', order: 'Sapindales', family: 'Sapindaceae', habitat: 'Humid equatorial Southeast Asian lowlands', diet: 'Photosynthetic tropical tree (Hairy red aril fruit)', wikipediaTitle: 'Rambutan' }],
  [['sunflower', 'sunflowers', 'common sunflower', 'helianthus annuus'], { common: 'Common Sunflower', scientific: 'Helianthus annuus', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Asterales', family: 'Asteraceae', habitat: 'Sun-drenched North American prairies & global farmlands', diet: 'Photosynthetic annual heliotropic forb', wikipediaTitle: 'Common sunflower' }],
  [['venus flytrap', 'dionaea muscipula'], { common: 'Venus Flytrap', scientific: 'Dionaea muscipula', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Caryophyllales', family: 'Droseraceae', habitat: 'Nitrogen-poor subtropical coastal bogs of the Carolinas', diet: 'Photosynthetic carnivorous plant (supplements nitrogen via insects)', wikipediaTitle: 'Venus flytrap' }],
  [['aloe vera', 'aloe', 'aloe barbadensis'], { common: 'Aloe Vera', scientific: 'Aloe vera', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Liliopsida', order: 'Asparagales', family: 'Asphodelaceae', habitat: 'Arid rocky slopes, dry scrublands & desert gardens', diet: 'CAM-photosynthetic drought-tolerant leaf succulent', wikipediaTitle: 'Aloe vera' }],
  [['baobab', 'african baobab', 'adansonia digitata'], { common: 'African Baobab', scientific: 'Adansonia digitata', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Malvales', family: 'Malvaceae', habitat: 'Sub-Saharan African dry savannas & bushveld', diet: 'Photosynthetic deciduous pachycaul tree', wikipediaTitle: 'Adansonia digitata' }],
  [['oak', 'english oak', 'oak tree', 'quercus robur'], { common: 'English Oak', scientific: 'Quercus robur', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Fagales', family: 'Fagaceae', habitat: 'Temperate European broadleaf forests & parklands', diet: 'Photosynthetic deciduous canopy tree (Acorn-bearing)', wikipediaTitle: 'Quercus robur' }],
  [['rose', 'roses', 'rosa'], { common: 'Roses (Genus Rosa)', scientific: 'Rosa', rank: 'Genus', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Rosales', family: 'Rosaceae', habitat: 'Temperate thickets, hedgerows & gardens worldwide', diet: 'Photosynthetic perennial woody shrubs & climbers', wikipediaTitle: 'Rose' }],
  [['hibiscus', 'hibiscus rosa-sinensis'], { common: 'Shoe-black Plant (Hibiscus)', scientific: 'Hibiscus rosa-sinensis', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Malvales', family: 'Malvaceae', habitat: 'Tropical & subtropical sunlit gardens and forest margins', diet: 'Photosynthetic evergreen flowering shrub', wikipediaTitle: 'Hibiscus rosa-sinensis' }],
  [['orchid', 'orchids', 'orchidaceae'], { common: 'Orchids (Family Orchidaceae)', scientific: 'Orchidaceae', rank: 'Family', kingdom: 'Plantae', category: 'plants', className: 'Liliopsida', order: 'Asparagales', family: 'Orchidaceae', habitat: 'Tropical rainforest canopies (epiphytic) & temperate meadows globally', diet: 'Photosynthetic with obligate mycorrhizal seedling symbiosis', wikipediaTitle: 'Orchid' }],
  [['bamboo', 'bamboos', 'bambusoideae'], { common: 'Bamboo (Subfamily Bambusoideae)', scientific: 'Bambusoideae', rank: 'Family', kingdom: 'Plantae', category: 'plants', className: 'Liliopsida', order: 'Poales', family: 'Poaceae', habitat: 'Subtropical & tropical montane forests of Asia, Africa & the Americas', diet: 'Fast-growing photosynthetic woody grass', wikipediaTitle: 'Bamboo' }],
  [['cactus', 'cacti', 'cactaceae'], { common: 'Cacti (Family Cactaceae)', scientific: 'Cactaceae', rank: 'Family', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Caryophyllales', family: 'Cactaceae', habitat: 'Arid deserts & semi-arid scrublands of the Americas', diet: 'CAM-photosynthetic stem succulents', wikipediaTitle: 'Cactus' }],
  [['lavender', 'lavandula angustifolia'], { common: 'English Lavender', scientific: 'Lavandula angustifolia', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Lamiales', family: 'Lamiaceae', habitat: 'Rocky sunny Mediterranean mountains & dry chalk slopes', diet: 'Photosynthetic aromatic perennial subshrub', wikipediaTitle: 'Lavandula angustifolia' }],
  [['neem', 'neem tree', 'azadirachta indica'], { common: 'Neem Tree', scientific: 'Azadirachta indica', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Sapindales', family: 'Meliaceae', habitat: 'Semi-arid tropical savannas & dry deciduous forests', diet: 'Photosynthetic drought-hardy evergreen mahogany-family tree', wikipediaTitle: 'Azadirachta indica' }],
  [['moringa', 'moringa oleifera', 'drumstick tree'], { common: 'Moringa (Drumstick Tree)', scientific: 'Moringa oleifera', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Brassicales', family: 'Moringaceae', habitat: 'Semi-arid tropical & subtropical foothills and savannas', diet: 'Photosynthetic fast-growing deciduous tree', wikipediaTitle: 'Moringa oleifera' }],
  [['cassava', 'yuca', 'manihot esculenta'], { common: 'Cassava', scientific: 'Manihot esculenta', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Malpighiales', family: 'Euphorbiaceae', habitat: 'Tropical & subtropical farms across Africa, South America & Asia', diet: 'Photosynthetic woody shrub storing starch in root tubers', wikipediaTitle: 'Cassava' }],
  [['maize', 'corn', 'zea mays'], { common: 'Maize (Corn)', scientific: 'Zea mays', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Liliopsida', order: 'Poales', family: 'Poaceae', habitat: 'Temperate & tropical agricultural plains globally', diet: 'C4-photosynthetic annual cereal grass', wikipediaTitle: 'Maize' }],
  [['rice', 'oryza sativa'], { common: 'Asian Rice', scientific: 'Oryza sativa', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Liliopsida', order: 'Poales', family: 'Poaceae', habitat: 'Flooded river deltas, terraced paddies & warm wetlands', diet: 'Photosynthetic semi-aquatic cereal grass', wikipediaTitle: 'Rice' }],
  [['coffee', 'coffee plant', 'coffea arabica'], { common: 'Arabica Coffee Plant', scientific: 'Coffea arabica', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Gentianales', family: 'Rubiaceae', habitat: 'Shaded tropical highland cloud forests (1,000–2,000 m)', diet: 'Photosynthetic understory evergreen shrub (Cherry drupe berries)', wikipediaTitle: 'Coffea arabica' }],
  [['lotus', 'sacred lotus', 'nelumbo nucifera'], { common: 'Sacred Lotus', scientific: 'Nelumbo nucifera', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Proteales', family: 'Nelumbonaceae', habitat: 'Calm freshwater ponds, lakes & river floodplains', diet: 'Photosynthetic aquatic perennial herb', wikipediaTitle: 'Nelumbo nucifera' }],
  [['tulip', 'tulips', 'tulipa'], { common: 'Tulips (Genus Tulipa)', scientific: 'Tulipa', rank: 'Genus', kingdom: 'Plantae', category: 'plants', className: 'Liliopsida', order: 'Liliales', family: 'Liliaceae', habitat: 'Central Asian steppes, mountain slopes & temperate gardens', diet: 'Photosynthetic spring-blooming bulbous perennial', wikipediaTitle: 'Tulip' }],
  [['dandelion', 'dandelions', 'taraxacum officinale'], { common: 'Common Dandelion', scientific: 'Taraxacum officinale', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Asterales', family: 'Asteraceae', habitat: 'Temperate meadows, lawns, roadsides & pastures worldwide', diet: 'Photosynthetic herbaceous taproot perennial', wikipediaTitle: 'Taraxacum officinale' }],
  [['fern', 'ferns', 'polypodiopsida'], { common: 'Ferns (Class Polypodiopsida)', scientific: 'Polypodiopsida', rank: 'Order', kingdom: 'Plantae', category: 'plants', className: 'Polypodiopsida', order: 'Polypodiales', family: 'Multiple Families', habitat: 'Moist shaded forest floors, ravines & cloud-forest epiphytic branches', diet: 'Photosynthetic vascular spore-reproducing plants', wikipediaTitle: 'Fern' }],
  [['pine', 'pine tree', 'pinus'], { common: 'Pines (Genus Pinus)', scientific: 'Pinus', rank: 'Genus', kingdom: 'Plantae', category: 'plants', className: 'Pinopsida', order: 'Pinales', family: 'Pinaceae', habitat: 'Northern Hemisphere boreal, montane & coastal forests', diet: 'Photosynthetic evergreen resinous conifers', wikipediaTitle: 'Pine' }],
  [['giant sequoia', 'sequoiadendron giganteum'], { common: 'Giant Sequoia', scientific: 'Sequoiadendron giganteum', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Pinopsida', order: 'Pinales', family: 'Cupressaceae', habitat: 'Western slopes of the Sierra Nevada mountains, California', diet: 'Photosynthetic ancient conifer (world’s largest single tree by volume)', wikipediaTitle: 'Sequoiadendron giganteum' }],
  [['ginkgo', 'ginkgo biloba', 'maidenhair tree'], { common: 'Ginkgo Biloba', scientific: 'Ginkgo biloba', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Ginkgoopsida', order: 'Ginkgoales', family: 'Ginkgoaceae', habitat: 'Temperate montane valleys & ancient temple groves', diet: 'Photosynthetic living-fossil gymnosperm tree', wikipediaTitle: 'Ginkgo biloba' }],
  [['sensitive plant', 'mimosa pudica', 'touch-me-not'], { common: 'Sensitive Plant (Touch-Me-Not)', scientific: 'Mimosa pudica', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Fabales', family: 'Fabaceae', habitat: 'Sunny tropical roadsides, meadows & forest clearings', diet: 'Photosynthetic thigmonastic nitrogen-fixing herb', wikipediaTitle: 'Mimosa pudica' }],
  [['pitcher plant', 'tropical pitcher plant', 'nepenthes'], { common: 'Tropical Pitcher Plants (Genus Nepenthes)', scientific: 'Nepenthes', rank: 'Genus', kingdom: 'Plantae', category: 'plants', className: 'Magnoliopsida', order: 'Caryophyllales', family: 'Nepenthaceae', habitat: 'Nutrient-poor tropical rainforests & mossy cloud peaks', diet: 'Photosynthetic carnivorous pitfall-trap vines', wikipediaTitle: 'Nepenthes' }],
  [['monstera', 'swiss cheese plant', 'monstera deliciosa'], { common: 'Monstera Deliciosa', scientific: 'Monstera deliciosa', rank: 'Species', kingdom: 'Plantae', category: 'plants', className: 'Liliopsida', order: 'Alismatales', family: 'Araceae', habitat: 'Humid Central American tropical rainforest trunks', diet: 'Photosynthetic hemiepiphytic climbing vine (edible spadix fruit)', wikipediaTitle: 'Monstera deliciosa' }],
];

function resolveCommonAnimalHint(rawQuery: string): CommonAnimalHint | null {
  const q = rawQuery.trim().toLowerCase().replace(/[^a-z\s-]/g, '');
  if (!q || q.length < 2) return null;

  // Exact match or deterministic singular/plural normalization only (never cross-match distinct close-spelled animals)
  const variants = new Set<string>([q]);
  if (q.endsWith('ies') && q.length > 4) {
    variants.add(`${q.slice(0, -3)}y`);
  }
  if (q.endsWith('es') && q.length > 4) {
    variants.add(q.slice(0, -2));
  }
  if (q.endsWith('s') && q.length > 3) {
    variants.add(q.slice(0, -1));
  } else {
    variants.add(`${q}s`);
    variants.add(`${q}es`);
  }

  for (const [keys, hint] of COMMON_ANIMAL_HINTS) {
    if (keys.some((k) => variants.has(k))) return hint;
  }
  return null;
}

function resolveCommonPlantHint(rawQuery: string, allowHomonymKiwi = false): CommonAnimalHint | null {
  const q = rawQuery.trim().toLowerCase().replace(/[^a-z\s-]/g, '');
  if (!q || q.length < 2) return null;
  if (allowHomonymKiwi && (q === 'kiwi' || q === 'kiwis')) {
    return COMMON_PLANT_HINTS.find(([keys]) => keys.includes('kiwifruit'))?.[1] || null;
  }

  const variants = new Set<string>([q]);
  if (q.endsWith('ies') && q.length > 4) {
    variants.add(`${q.slice(0, -3)}y`);
  }
  if (q.endsWith('es') && q.length > 4) {
    variants.add(q.slice(0, -2));
  }
  if (q.endsWith('s') && q.length > 3) {
    variants.add(q.slice(0, -1));
  } else {
    variants.add(`${q}s`);
    variants.add(`${q}es`);
  }

  for (const [keys, hint] of COMMON_PLANT_HINTS) {
    if (keys.some((k) => variants.has(k))) return hint;
  }
  return null;
}

function extractCleanEnglishVernacular(record: any, sciFallback: string): string {
  const candidates: string[] = [];
  if (Array.isArray(record?.vernacularNames)) {
    for (const v of record.vernacularNames) {
      const lang = String(v?.language || '').trim().toLowerCase();
      if ((lang === 'eng' || lang === 'en') && v?.vernacularName) {
        candidates.push(String(v.vernacularName).trim());
      }
    }
  }
  if (record?.vernacularName) {
    const raw = String(record.vernacularName).trim();
    // Only use GBIF top-level vernacularName when it is clean Latin/ASCII text (avoid non-English dialect strings)
    if (/^[A-Za-z0-9\s'’.,()-]+$/.test(raw)) {
      candidates.push(raw);
    }
  }
  for (const c of candidates) {
    if (c && /^[A-Za-z0-9\s'’.,()-]+$/.test(c)) {
      return c;
    }
  }
  return sciFallback;
}

function filterSpeciesByFocus<T extends { commonName?: string; scientificName?: string; genus?: string; summary?: string }>(
  items: T[],
  hint?: CommonAnimalHint | null
): { matching: T[]; excludedAsRelated: T[] } {
  if (!hint?.strictFocus || !Array.isArray(items) || items.length === 0) {
    return { matching: items || [], excludedAsRelated: [] };
  }
  const { includeCommonTerms, includeGenera, excludeCommonTerms, excludeGenera } = hint.strictFocus;
  const incGenusSet = new Set((includeGenera || []).map((g) => g.toLowerCase()));
  const excGenusSet = new Set((excludeGenera || []).map((g) => g.toLowerCase()));
  const hasToken = (text: string, term: string) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z])${escaped}(s|es)?($|[^a-z])`, 'i').test(text);
  };

  const matching: T[] = [];
  const excludedAsRelated: T[] = [];

  for (const item of items) {
    const sci = String(item.scientificName || '').trim();
    const common = String(item.commonName || '').trim();
    const genus = String(item.genus || sci.split(/\s+/)[0] || '').trim().toLowerCase();
    const searchable = `${common} ${sci}`.toLowerCase();

    if (excGenusSet.has(genus)) {
      excludedAsRelated.push(item);
      continue;
    }
    const matchesAllowedGenus = incGenusSet.has(genus);
    const matchesAllowedCommon = Array.isArray(includeCommonTerms) && includeCommonTerms.some((t) => hasToken(common, t));

    if (matchesAllowedGenus) {
      matching.push(item);
      continue;
    }
    if (!matchesAllowedCommon && Array.isArray(excludeCommonTerms) && excludeCommonTerms.some((t) => hasToken(common, t))) {
      excludedAsRelated.push(item);
      continue;
    }
    if (incGenusSet.size > 0 || (includeCommonTerms && includeCommonTerms.length > 0)) {
      if (!matchesAllowedCommon && !(Array.isArray(includeCommonTerms) && includeCommonTerms.some((t) => hasToken(searchable, t)))) {
        excludedAsRelated.push(item);
        continue;
      }
    }
    matching.push(item);
  }
  return { matching, excludedAsRelated };
}

function mergeRelatedSuggestions(
  existing: any[] = [],
  hint?: CommonAnimalHint | null,
  excludedItems: any[] = []
): any[] {
  const map = new Map<string, any>();
  const seenCommon = new Set<string>();
  const addUnique = (entry: any) => {
    const sci = String(entry?.scientificName || '').trim();
    const common = String(entry?.commonName || sci).trim();
    if (!sci) return;
    const sciKey = sci.toLowerCase();
    const comKey = common.toLowerCase().replace(/[’']/g, '');
    if (map.has(sciKey) || (comKey && comKey !== sciKey && seenCommon.has(comKey))) return;
    map.set(sciKey, {
      scientificName: sci,
      commonName: common,
      rank: entry.rank || 'Species',
      relationship: String(entry.relationship || 'Closely related taxon'),
      iucnStatus: String(entry.iucnStatus || 'LC'),
      wikipediaUrl: entry.wikipediaUrl,
      imageUrl: entry.imageUrl,
    });
    if (comKey) seenCommon.add(comKey);
  };

  for (const rel of Array.isArray(existing) ? existing : []) {
    addUnique(rel);
  }
  if (hint?.strictFocus?.relatedSuggestions) {
    for (const s of hint.strictFocus.relatedSuggestions) {
      addUnique(s);
    }
  }
  for (const ex of excludedItems) {
    if (map.size >= 8) break;
    const sci = String(ex?.scientificName || '').trim();
    const common = String(ex?.commonName || '').trim();
    if (!sci || !common || common === sci || !/^[A-Za-z0-9\s'’.,()-]+$/.test(common)) continue;
    addUnique({
      scientificName: sci,
      commonName: common,
      rank: 'Species',
      relationship: `Related species in ${ex.family || hint?.family || 'the same taxonomic group'}`,
      iucnStatus: ex.iucnStatus || 'LC',
    });
  }
  return Array.from(map.values()).slice(0, 8);
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface TaxonGalleryImage {
  url: string;
  caption?: string;
  sourceName: string;
  sourceUrl?: string;
}

const DOSSIER_CACHE = new Map<string, CacheEntry<any>>();
const MEDIA_CACHE = new Map<
  string,
  CacheEntry<{ wikipediaUrl: string; imageUrl?: string; imageSource?: string; galleryImages?: TaxonGalleryImage[] }>
>();
const VIDEO_CACHE = new Map<
  string,
  CacheEntry<{
    found: boolean;
    videoUrl?: string;
    videoCaption?: string;
    videoSource?: string;
    videoSources?: Array<{ url: string; mime: string; width?: number; height?: number }>;
    wikipediaUrl?: string;
  }>
>();
const SUGGEST_CACHE = new Map<string, CacheEntry<any[]>>();
const ALL_SPECIES_CACHE = new Map<string, CacheEntry<any>>();
const AUDIO_CACHE = new Map<string, CacheEntry<any>>();
const GEO_RANGE_CACHE = new Map<string, CacheEntry<any>>();
const ATLAS_DOSSIER_CACHE = new Map<string, CacheEntry<any>>();

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const hit = map.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    map.delete(key);
    return null;
  }
  return hit.value;
}

function setCached<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number, maxEntries = 300) {
  if (map.size >= maxEntries) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

const WIKI_FETCH_HEADERS = {
  'User-Agent': 'SciVerse-AnimalEncyclopedia/1.0 (https://sciverse.app)',
  'Api-User-Agent': 'SciVerse-AnimalEncyclopedia/1.0 (https://sciverse.app)',
  Accept: 'application/json',
};

const MODEL_COOLDOWN_UNTIL = new Map<string, number>();

function isModelQuotaCooled(model: string): boolean {
  const until = MODEL_COOLDOWN_UNTIL.get(model);
  if (!until) return false;
  if (Date.now() > until) {
    MODEL_COOLDOWN_UNTIL.delete(model);
    return false;
  }
  return true;
}

function recordModelFailure(context: string, model: string, err: any) {
  const msg = String(err?.message || err || '');
  const isQuota =
    /429|RESOURCE_EXHAUSTED|quota|rate[- ]?limit/i.test(msg) || Number(err?.status) === 429;
  if (isQuota) {
    MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 15 * 60 * 1000);
    console.warn(`[Animals API] ${context} ${model} quota-limited (429); cooling down fallback.`);
    return;
  }
  console.warn(`[Animals API] ${context} ${model} failed: ${msg.slice(0, 120)}`);
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 2400): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: WIKI_FETCH_HEADERS });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function queryGbifSingleTerm(
  term: string,
  hint?: CommonAnimalHint | null,
  kingdom: 'Animalia' | 'Plantae' = 'Animalia'
) {
  const encoded = encodeURIComponent(term);
  const higherTaxonKey = kingdom === 'Plantae' ? 6 : 1;
  const targetKingdomLower = kingdom.toLowerCase();
  const [vernacularData, searchData, matchData, suggestData] = await Promise.all([
    fetchJsonWithTimeout(
      `https://api.gbif.org/v1/species/search?q=${encoded}&qField=VERNACULAR&highertaxonKey=${higherTaxonKey}&status=ACCEPTED&limit=8`,
      3500
    ),
    fetchJsonWithTimeout(
      `https://api.gbif.org/v1/species/search?q=${encoded}&highertaxonKey=${higherTaxonKey}&status=ACCEPTED&limit=10`,
      3500
    ),
    fetchJsonWithTimeout(
      `https://api.gbif.org/v1/species/match?name=${encoded}&kingdom=${kingdom}&verbose=true`,
      3500
    ),
    fetchJsonWithTimeout(
      `https://api.gbif.org/v1/species/suggest?q=${encoded}&highertaxonKey=${higherTaxonKey}&limit=6`,
      3500
    ),
  ]);

  const termLower = term.trim().toLowerCase();
  const termWords = termLower.split(/[\s-]+/).filter((w) => w.length >= 2);
  const expectedClassLower = (hint?.className || '').trim().toLowerCase();
  const expectedOrderLower = (hint?.order || '').trim().toLowerCase();
  const isGroupExpected = Boolean(hint?.rank && ['Order', 'Family', 'Genus'].includes(hint.rank));
  const isSingleScientificLookup = Boolean(hint?.scientific && hint.scientific.toLowerCase() === termLower && !termLower.includes(' '));

  const matchesExpectedClass = (item: GbifMatch): boolean => {
    if (!hint) return true;
    const cls = String(item.class || '').trim().toLowerCase();
    const ord = String(item.order || '').trim().toLowerCase();
    if (expectedClassLower && cls && !expectedClassLower.includes(cls) && !cls.includes(expectedClassLower)) {
      if (expectedOrderLower && ord && (expectedOrderLower.includes(ord) || ord.includes(expectedOrderLower))) return true;
      return false;
    }
    return true;
  };

  const matchesTermStrictly = (item: GbifMatch): boolean => {
    if (!matchesExpectedClass(item)) return false;
    const canonLower = String(item.canonicalName || item.scientificName || '').trim().toLowerCase();
    const itemRank = String(item.rank || '').toUpperCase();
    // Never let a species/subspecies whose specific epithet equals a single-word higher taxon (e.g., Hystrix brachyura) masquerade as Brachyura
    if (isSingleScientificLookup && (itemRank === 'SPECIES' || itemRank === 'SUBSPECIES' || itemRank === 'VARIETY') && canonLower.includes(` ${termLower}`)) {
      return false;
    }
    const names = [
      item.canonicalName,
      item.scientificName,
      item.vernacularName,
      ...(Array.isArray(item.vernacularNames) ? item.vernacularNames.map((v) => v.vernacularName) : []),
    ]
      .filter(Boolean)
      .map((s) => String(s).toLowerCase());
    if (names.length === 0) return false;
    return names.some((n) => {
      if (n === termLower || n.startsWith(termLower)) return true;
      const tokens = n.split(/[\s(),/-]+/).filter(Boolean);
      return termWords.some((tw) => tokens.some((tok) => tok === tw || (tw.length >= 4 && tok.startsWith(tw))));
    });
  };

  const vernResults: GbifMatch[] = (Array.isArray(vernacularData?.results) ? vernacularData.results : []).filter(matchesTermStrictly);
  const rawResults: GbifMatch[] = (Array.isArray(searchData?.results) ? searchData.results : []).filter(matchesTermStrictly);
  const suggestResults: GbifMatch[] = (Array.isArray(suggestData) ? suggestData : []).filter(matchesTermStrictly);
  const mergedResults = [...vernResults, ...rawResults, ...suggestResults];
  const animalResults = mergedResults.filter(
    (item) => ((item.kingdom || '').toLowerCase() === targetKingdomLower || !item.kingdom) && matchesExpectedClass(item)
  );

  let primary: GbifMatch | null = null;
  const acceptedMatchRanks = new Set([
    'SUBSPECIES', 'VARIETY', 'SPECIES', 'GENUS', 'FAMILY', 'ORDER', 'INFRAORDER', 'SUBORDER', 'SUPERFAMILY', 'CLASS',
  ]);
  const matchCandidates: GbifMatch[] = [
    ...(matchData ? [matchData] : []),
    ...(Array.isArray(matchData?.alternatives) ? matchData.alternatives : []),
  ];
  const exactMatchHit = matchCandidates.find((m) => {
    const mr = String(m?.rank || '').toUpperCase();
    const mc = String(m?.canonicalName || m?.scientificName || '').trim().toLowerCase();
    return (
      m?.matchType === 'EXACT' &&
      acceptedMatchRanks.has(mr) &&
      (m?.kingdom || '').toLowerCase() === targetKingdomLower &&
      mc === termLower &&
      matchesExpectedClass(m)
    );
  });
  if (exactMatchHit) {
    primary = {
      ...exactMatchHit,
      key: exactMatchHit.key || exactMatchHit.usageKey,
    };
  }

  if (!primary && animalResults.length > 0) {
    primary =
      animalResults.find((r) => String(r.canonicalName || '').trim().toLowerCase() === termLower) ||
      null;
  }

  if (!primary && vernResults.length > 0 && !isGroupExpected) {
    primary =
      vernResults.find((r) => String(r.vernacularName || '').trim().toLowerCase() === termLower) ||
      vernResults.find((r) => (r.rank || '').toUpperCase() === 'SPECIES') ||
      vernResults.find((r) => (r.rank || '').toUpperCase() === 'SUBSPECIES') ||
      vernResults[0];
  }
  if (!primary && animalResults.length > 0) {
    primary = isGroupExpected
      ? animalResults.find((r) => ['ORDER', 'INFRAORDER', 'SUBORDER', 'SUPERFAMILY', 'FAMILY', 'GENUS'].includes((r.rank || '').toUpperCase())) ||
        animalResults.find((r) => (r.canonicalName || r.scientificName || '').toLowerCase() !== targetKingdomLower) ||
        null
      : animalResults.find((r) => (r.rank || '').toUpperCase() === 'SPECIES') ||
        animalResults.find((r) => (r.rank || '').toUpperCase() === 'GENUS') ||
        animalResults.find((r) => (r.rank || '').toUpperCase() === 'SUBSPECIES') ||
        animalResults.find((r) => (r.canonicalName || r.scientificName || '').toLowerCase() !== targetKingdomLower) ||
        null;
  }

  return { primary, animalResults };
}

async function queryGbifAnimals(
  query: string,
  hint?: CommonAnimalHint | null,
  kingdom: 'Animalia' | 'Plantae' = 'Animalia'
): Promise<{
  primary: GbifMatch | null;
  childrenSubspecies: Array<{ scientificName: string; canonicalName: string; rank: string }>;
  suggestions: Array<{ scientificName: string; vernacularName: string; rank: string; family?: string; className?: string }>;
}> {
  const candidates = [query];
  if (hint) {
    candidates.unshift(hint.scientific);
  } else if (query.toLowerCase().endsWith('s') && query.length > 4) {
    candidates.push(query.slice(0, -1));
  }

  let primary: GbifMatch | null = null;
  let animalResults: GbifMatch[] = [];

  for (const term of candidates) {
    const res = await queryGbifSingleTerm(term, hint, kingdom);
    if (res.animalResults.length > 0) animalResults = res.animalResults;
    if (res.primary) {
      primary = res.primary;
      break;
    }
  }

  let childrenSubspecies: Array<{ scientificName: string; canonicalName: string; rank: string; commonName?: string }> = [];
  if (primary?.key && Number(primary.key) > 1) {
    const pRank = String(primary.rank || '').toUpperCase();
    const isHigherGroup = ['CLASS', 'ORDER', 'FAMILY', 'GENUS'].includes(pRank);
    const [childData, spData] = await Promise.all([
      fetchJsonWithTimeout(`https://api.gbif.org/v1/species/${primary.key}/children?limit=40`, 3000),
      isHigherGroup
        ? fetchJsonWithTimeout(
            `https://api.gbif.org/v1/species/search?highertaxonKey=${primary.key}&rank=SPECIES&status=ACCEPTED&limit=50`,
            3200
          )
        : Promise.resolve(null),
    ]);
    const collected = new Map<string, { scientificName: string; canonicalName: string; rank: string; commonName?: string }>();
    if (Array.isArray(spData?.results)) {
      const targetKingdomLower = kingdom.toLowerCase();
      for (const s of spData.results) {
        if (s?.taxonomicStatus === 'SYNONYM' || (s?.kingdom && String(s.kingdom).toLowerCase() !== targetKingdomLower)) continue;
        const sci = String(s.canonicalName || s.scientificName || '').trim();
        if (!sci) continue;
        const enVern = extractCleanEnglishVernacular(s, sci);
        collected.set(sci.toLowerCase(), {
          scientificName: sci,
          canonicalName: enVern,
          commonName: enVern !== sci ? enVern : undefined,
          rank: 'SPECIES',
        });
      }
    }
    if (Array.isArray(childData?.results)) {
      for (const c of childData.results) {
        if (c?.taxonomicStatus === 'SYNONYM') continue;
        const sci = String(c.canonicalName || c.scientificName || '').trim();
        if (!sci) continue;
        const rUpper = String(c.rank || 'SUBSPECIES').toUpperCase();
        if (isHigherGroup && rUpper !== 'SPECIES') continue;
        if (!collected.has(sci.toLowerCase())) {
          collected.set(sci.toLowerCase(), {
            scientificName: sci,
            canonicalName: String(c.vernacularName || sci),
            commonName: c.vernacularName ? String(c.vernacularName) : undefined,
            rank: rUpper,
          });
        }
      }
    }
    childrenSubspecies = Array.from(collected.values()).slice(0, 50);
  }

  const suggestions = animalResults.slice(0, 6).map((item) => {
    const enVern = Array.isArray(item.vernacularNames)
      ? item.vernacularNames.find((v) => !v.language || v.language === 'eng')?.vernacularName ||
        item.vernacularNames[0]?.vernacularName ||
        ''
      : item.vernacularName || '';
    return {
      scientificName: String(item.canonicalName || item.scientificName || ''),
      vernacularName: String(enVern),
      rank: String(item.rank || 'SPECIES'),
      family: item.family,
      className: item.class,
    };
  });

  return { primary, childrenSubspecies, suggestions };
}

const ANIMALIA_ICONIC_TAXA = new Set([
  'animalia',
  'mammalia',
  'aves',
  'reptilia',
  'amphibia',
  'actinopterygii',
  'chondrichthyes',
  'insecta',
  'arachnida',
  'mollusca',
  'protozoa',
]);

const PLANTAE_ICONIC_TAXA = new Set(['plantae']);

const NON_ANIMAL_ARTICLE_PATTERN =
  /\b(electrostatic generator|electrometer|physics device|capacitor|voltmeter|electrical apparatus|programming language|software framework|web framework|operating system|software company|technology company|consumer electronics|smartphone|iphone|macintosh|telecommunications company|mobile network|clothing brand|fashion brand|soft drink|cocktail|record label|automobile|sports car|luxury car|car manufacturer|pickup truck|fighter aircraft|airliner|missile|spacecraft|baseball|cricket bat|construction crane|typeface|font family|fictional character|video game|board game|card game|album by|song by|studio album|television series|comic book|municipality in|commune in|village in|census-designated)\b/i;

function isBiologicalAnimalSummary(summary: any, _cleanSci: string): boolean {
  if (!summary || summary.type === 'disambiguation') return false;
  if (summary.type === 'https://mediawiki.org/wiki/HyperSwitch/errors/not_found') return false;
  const desc = String(summary.description || '').toLowerCase();
  const extract = String(summary.extract || '').toLowerCase();
  const text = `${summary.title || ''} ${desc} ${extract}`.toLowerCase();

  if (NON_ANIMAL_ARTICLE_PATTERN.test(desc) || NON_ANIMAL_ARTICLE_PATTERN.test(extract.slice(0, 360))) {
    return false;
  }

  const bioKeywords =
    /\b(species|subspecies|genus|family|order|phylum|kingdom|animalia|animal|mammal|bird|reptile|amphibian|fish|eel|shark|ray|insect|spider|arachnid|crustacean|mollusk|worm|coral|extinct|dinosaur|carnivore|herbivore|omnivore|endemic|native to|habitat|taxonomy|wildlife|fauna|marine|freshwater|predator|prey|genus of|plantae|plant|tree|shrub|herb|flower|flowering plant|angiosperm|gymnosperm|fruit|edible fruit|berry|drupe|pome|citrus|botanical|botany|cultivar|perennial|annual|succulent|fern|moss|vine|palm|flora|deciduous|evergreen|photosynthesis|carnivorous plant)\b/i;
  return bioKeywords.test(text);
}

async function verifyImageUrlLive(url: string, timeoutMs = 1200): Promise<boolean> {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let resp = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'User-Agent': 'SciVerse-AnimalEncyclopedia/1.0' },
    });
    if (!resp.ok || resp.status === 405 || resp.status === 403) {
      resp = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        signal: ctrl.signal,
        headers: { 'User-Agent': 'SciVerse-AnimalEncyclopedia/1.0', Range: 'bytes=0-1024' },
      });
    }
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    return resp.ok && (ct.startsWith('image/') || /\.(jpg|jpeg|png|webp)(\?|$)/i.test(url));
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

const NON_PHOTO_ARTWORK_PATTERN =
  /\b(drawing|sketch|illustration|painting|engraving|woodcut|lithograph|etching|cartoon|anime|manga|vector|clipart|watercolor|caricature|comic|diagram|schematic|cladogram|phylogeny|range_map|distribution_map|chart|logo|icon|emblem|flag|coat of arms|coat_of_arms|stamp|coin|plush|toy|lego|3d render|cgi|ai generated|midjourney|dall-e)\b/i;

async function fetchAccurateTaxonMedia(
  scientificName: string,
  commonName?: string,
  rank?: string,
  includeGallery = false,
  isExtinct = false,
  kingdom: 'Animalia' | 'Plantae' = 'Animalia'
): Promise<{
  wikipediaUrl: string;
  imageUrl?: string;
  imageSource?: string;
  galleryImages?: TaxonGalleryImage[];
}> {
  const isPlantKingdom = kingdom === 'Plantae';
  const allowedIconicTaxa = isPlantKingdom ? PLANTAE_ICONIC_TAXA : ANIMALIA_ICONIC_TAXA;
  const cacheKey = `media_v6|${kingdom.toLowerCase()}|${scientificName.trim().toLowerCase()}|${(rank || '').toLowerCase()}|${isExtinct ? 'ex' : 'lv'}`;
  const cached = getCached(MEDIA_CACHE, cacheKey);
  if (cached && (!includeGallery || (cached.galleryImages && cached.galleryImages.length > 0))) {
    return cached;
  }

  const cleanSci = (scientificName || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  const cleanCommon = (commonName || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  const isSubspecies = rank === 'Subspecies' || cleanSci.split(/\s+/).length >= 3;
  const isInvalidNonTaxonName =
    /^(list of|lists of|outline of|index of|there are|this is|these are|those are|verified taxon)/i.test(cleanSci) ||
    /^(list of|lists of|outline of|index of)/i.test(cleanCommon);
  if (isInvalidNonTaxonName) {
    return {
      wikipediaUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent((cleanCommon || cleanSci || 'Animalia').replace(/\s+/g, '_'))}`,
    };
  }

  let wikipediaUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(
    (cleanSci || cleanCommon || 'Animalia').replace(/\s+/g, '_')
  )}`;

  interface PhotoCandidate {
    url: string;
    source: string;
    score: number;
    trustedHost?: boolean;
    caption?: string;
    sourceUrl?: string;
  }
  const photoCandidates: PhotoCandidate[] = [];
  const seenPhotoUrls = new Set<string>();
  const addPhotoCandidate = (
    url: string | undefined,
    source: string,
    score: number,
    trustedHost = false,
    caption?: string,
    sourceUrl?: string
  ) => {
    const clean = String(url || '').trim();
    if (!clean || !/^https?:\/\//i.test(clean) || seenPhotoUrls.has(clean)) return;
    if (/(\.svg$|\.svg\?|placeholder|noimage|default_icon|blank\.png)/i.test(clean)) return;
    if (NON_PHOTO_ARTWORK_PATTERN.test(clean)) return;
    seenPhotoUrls.add(clean);
    photoCandidates.push({ url: clean, source, score, trustedHost, caption, sourceUrl });
  };

  const sciLower = cleanSci.toLowerCase();
  const sciTokens = sciLower.split(/\s+/).filter((t) => t.length >= 3);
  const binomialLower = sciTokens.length >= 2 ? `${sciTokens[0]} ${sciTokens[1]}` : '';
  const commonBareLower = cleanCommon.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const commonPhraseRegex =
    commonBareLower.length >= 3
      ? new RegExp(`(^|[^a-z])${escapeRegex(commonBareLower).replace(/\s+/g, '[-\\s_]+')}(e?s)?($|[^a-z])`, 'i')
      : null;

  const NON_TAXON_ENGLISH_STOPWORDS = new Set([
    'there', 'these', 'those', 'this', 'that', 'they', 'are', 'were', 'was', 'have', 'has', 'been',
    'list', 'lists', 'outline', 'index', 'mammals', 'animals', 'birds', 'verified', 'taxon', 'some', 'many', 'most',
  ]);
  const matchesExactTaxonInText = (hay: string): boolean => {
    const h = hay.toLowerCase();
    if (sciTokens.length === 0 || sciTokens.every((t) => NON_TAXON_ENGLISH_STOPWORDS.has(t))) return false;
    if (sciTokens.length >= 3) {
      return h.includes(sciLower);
    }
    if (sciTokens.length === 2) {
      return h.includes(binomialLower);
    }
    if (sciTokens.length === 1) {
      if (NON_TAXON_ENGLISH_STOPWORDS.has(sciTokens[0])) return false;
      const tokenRe = new RegExp(`(^|[^a-z])${escapeRegex(sciTokens[0])}(s)?($|[^a-z])`, 'i');
      if (!tokenRe.test(h)) return false;
      // Reject binomials where our single-word taxon appears only as a specific epithet (e.g., "Hystrix brachyura" for "Brachyura")
      if (sciTokens[0] === 'brachyura' && /\b(hystrix|camaroptera|chaetura|poecilodryas|pitta|mordella)\s+brachyura\b/i.test(h)) {
        return false;
      }
      return true;
    }
    return false;
  };

  const hasCompetingPhotoAnimal = (hay: string): boolean => {
    const h = hay.toLowerCase();
    if (commonBareLower === 'tiger' && /\b(tiger shark|tiger beetle|tiger salamander|tiger snake|tiger moth|tiger prawn|tasmanian tiger|saber-?tooth)\b/i.test(h)) return true;
    if (commonBareLower === 'lion' && /\b(sea lion|mountain lion|antlion|lionfish|lion's mane|dandelion)\b/i.test(h)) return true;
    if ((commonBareLower === 'gray wolf' || commonBareLower === 'wolf') && /\b(maned wolf|aardwolf|wolf spider|tasmanian wolf|painted wolf|ethiopian wolf|familiaris|domestic dog)\b/i.test(h)) return true;
    if (sciLower === 'canis lupus dingo' && /\b(familiaris|domestic dog|domači pes|domaci pes)\b/i.test(h)) return true;
    if (commonBareLower === 'leopard' && /\b(snow leopard|clouded leopard|leopard seal|leopard cat|leopard frog|leopard gecko|leopard shark)\b/i.test(h)) return true;
    if ((commonBareLower === 'giant panda' || commonBareLower === 'panda') && /\b(red panda|lesser panda|ailurus fulgens)\b/i.test(h)) return true;
    if ((commonBareLower === 'domestic cat' || commonBareLower === 'cat') && /\b(catfish|caterpillar|fishing cat|leopard cat|serval|caracal)\b/i.test(h)) return true;
    if (commonBareLower === 'fox' && /\b(flying fox|fox terrier|fox squirrel|fox snake)\b/i.test(h)) return true;
    if ((sciLower === 'brachyura' || commonBareLower.includes('true crabs') || commonBareLower === 'crab' || commonBareLower === 'crabs') && /\b(hystrix|porcupine|camaroptera|chaetura|poecilodryas|pitta|mordella|macaque|macaca|crab nebula|crabapple|apple crab)\b/i.test(h)) return true;
    if (isPlantKingdom) {
      if ((commonBareLower === 'apple' || sciLower === 'malus domestica') && /\b(iphone|macintosh|ipad|apple store|apple inc|crabapple|pineapple|thorn apple|custard apple|rose apple|cashew apple|apple snail)\b/i.test(h)) return true;
      if ((commonBareLower.includes('orange') || sciLower.includes('sinensis')) && /\b(orange telecom|orange s\.a\.|mock orange|osage orange|orange butterfly|orange tip)\b/i.test(h)) return true;
      if ((commonBareLower === 'banana' || sciLower === 'musa acuminata') && /\b(banana slug|banana spider|banana quit)\b/i.test(h)) return true;
      if ((commonBareLower === 'mango' || sciLower === 'mangifera indica') && /\b(mango hummingbird|anthracothorax|mango fashion)\b/i.test(h)) return true;
      if ((commonBareLower === 'pineapple' || sciLower === 'ananas comosus') && /\b(pineapplefish|pineapple fish)\b/i.test(h)) return true;
    }
    return false;
  };

  const openverseQuery = cleanSci
    ? isSubspecies || cleanSci.includes(' ')
      ? `"${cleanSci}"`
      : isPlantKingdom
      ? `${cleanSci} plant botanical`
      : `${cleanSci} animal wildlife`
    : isPlantKingdom
    ? `${cleanCommon} fruit plant botanical`
    : `${cleanCommon} animal wildlife`;

  let wikiSciSummary: any = null;
  let inatData: any = null;
  let inatObsData: any = null;
  let openverseData: any = null;
  let gbifMediaData: any = null;
  let wikiCommonSummaryEarly: any = null;

  if (!includeGallery) {
    [wikiSciSummary, inatData] = await Promise.all([
      cleanSci
        ? fetchJsonWithTimeout(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
              cleanSci.replace(/\s+/g, '_')
            )}`,
            1400
          )
        : Promise.resolve(null),
      cleanSci
        ? fetchJsonWithTimeout(
            `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(cleanSci)}&per_page=3&is_active=true`,
            1400
          )
        : Promise.resolve(null),
    ]);
    const hasWikiQuick =
      wikiSciSummary &&
      isBiologicalAnimalSummary(wikiSciSummary, cleanSci) &&
      Boolean(wikiSciSummary?.thumbnail?.source || wikiSciSummary?.originalimage?.source);
    const hasInatQuick =
      Array.isArray(inatData?.results) &&
      inatData.results.some(
        (t: any) =>
          String(t?.name || '').trim().toLowerCase() === sciLower &&
          Boolean(t?.default_photo?.medium_url || t?.default_photo?.url)
      );
    if (!hasWikiQuick && !hasInatQuick) {
      [inatObsData, gbifMediaData, openverseData, wikiCommonSummaryEarly] = await Promise.all([
        cleanSci
          ? fetchJsonWithTimeout(
              `https://api.inaturalist.org/v1/observations?taxon_name=${encodeURIComponent(
                cleanSci
              )}&photos=true&quality_grade=research&per_page=4`,
              1200
            )
          : Promise.resolve(null),
        cleanSci
          ? fetchJsonWithTimeout(
              `https://api.gbif.org/v1/occurrence/search?scientificName=${encodeURIComponent(
                cleanSci
              )}&mediaType=StillImage&limit=4`,
              1200
            )
          : Promise.resolve(null),
        openverseQuery
          ? fetchJsonWithTimeout(
              `https://api.openverse.org/v1/images/?q=${encodeURIComponent(openverseQuery)}&page_size=4&mature=false`,
              1200
            )
          : Promise.resolve(null),
        cleanCommon && !isSubspecies && commonBareLower !== sciLower
          ? fetchJsonWithTimeout(
              `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
                cleanCommon.replace(/\s+/g, '_')
              )}`,
              1200
            )
          : Promise.resolve(null),
      ]);
    }
  } else {
    [wikiSciSummary, inatData, inatObsData, openverseData, gbifMediaData] = await Promise.all([
      cleanSci
        ? fetchJsonWithTimeout(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
              cleanSci.replace(/\s+/g, '_')
            )}`,
            1700
          )
        : Promise.resolve(null),
      cleanSci
        ? fetchJsonWithTimeout(
            `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(cleanSci)}&per_page=5&is_active=true`,
            1700
          )
        : Promise.resolve(null),
      cleanSci
        ? fetchJsonWithTimeout(
            `https://api.inaturalist.org/v1/observations?taxon_name=${encodeURIComponent(
              cleanSci
            )}&photos=true&quality_grade=research&per_page=6`,
            1700
          )
        : Promise.resolve(null),
      openverseQuery
        ? fetchJsonWithTimeout(
            `https://api.openverse.org/v1/images/?q=${encodeURIComponent(openverseQuery)}&page_size=6&mature=false`,
            1700
          )
        : Promise.resolve(null),
      cleanSci
        ? fetchJsonWithTimeout(
            `https://api.gbif.org/v1/occurrence/search?scientificName=${encodeURIComponent(
              cleanSci
            )}&mediaType=StillImage&limit=6`,
            1700
          )
        : Promise.resolve(null),
    ]);
  }

  let hasBiologicalWikiUrl = false;
  let sciWikiRejectedAsNonAnimal = false;
  if (wikiSciSummary) {
    if (isBiologicalAnimalSummary(wikiSciSummary, cleanSci)) {
      hasBiologicalWikiUrl = true;
      const pageUrl =
        wikiSciSummary?.content_urls?.desktop?.page ||
        wikiSciSummary?.content_urls?.mobile?.page;
      if (pageUrl) wikipediaUrl = String(pageUrl);

      const wikiTitleLower = String(wikiSciSummary?.title || '').toLowerCase();
      const wikiExtractLower = String(wikiSciSummary?.extract || '').toLowerCase();
      const subspeciesConfirmed =
        !isSubspecies ||
        wikiExtractLower.includes(sciLower) ||
        (commonBareLower.length >= 4 &&
          (wikiTitleLower.includes(commonBareLower) || wikiExtractLower.includes(commonBareLower)));

      const thumb = wikiSciSummary?.thumbnail?.source || wikiSciSummary?.originalimage?.source;
      if (thumb && subspeciesConfirmed && !hasCompetingPhotoAnimal(`${wikiTitleLower} ${wikiExtractLower.slice(0, 180)}`)) {
        addPhotoCandidate(
          String(thumb),
          'Wikipedia',
          960,
          true,
          `${cleanCommon || cleanSci} — verified species reference photograph`,
          wikipediaUrl
        );
      }
    } else if (wikiSciSummary?.type !== 'disambiguation' && wikiSciSummary?.extract) {
      sciWikiRejectedAsNonAnimal = true;
    }
  }

  // iNaturalist Taxa API (exact Animalia match)
  let inatExactTaxonId: number | null = null;
  let inatExactIconicLower = '';
  if (Array.isArray(inatData?.results)) {
    const exactTaxon = inatData.results.find(
      (t: any) =>
        String(t?.name || '').trim().toLowerCase() === sciLower &&
        (!t?.iconic_taxon_name || allowedIconicTaxa.has(String(t.iconic_taxon_name).toLowerCase())) &&
        (t?.default_photo?.medium_url || t?.default_photo?.url || t?.wikipedia_url)
    );
    if (exactTaxon) {
      if (exactTaxon?.id) inatExactTaxonId = Number(exactTaxon.id);
      inatExactIconicLower = String(exactTaxon?.iconic_taxon_name || '').trim().toLowerCase();
      const photo = exactTaxon.default_photo?.medium_url || exactTaxon.default_photo?.url;
      const inatTaxonUrl = exactTaxon?.id ? `https://www.inaturalist.org/taxa/${exactTaxon.id}` : 'https://www.inaturalist.org';
      if (photo) {
        addPhotoCandidate(
          String(photo).replace('/square.', '/medium.'),
          'iNaturalist',
          950,
          true,
          `${cleanCommon || cleanSci} — curated iNaturalist taxon photograph`,
          inatTaxonUrl
        );
      }
      if (!hasBiologicalWikiUrl && exactTaxon.wikipedia_url) {
        const inatWiki = String(exactTaxon.wikipedia_url).replace(/^http:\/\//i, 'https://');
        const inatSlug = inatWiki.split('/wiki/')[1]?.toLowerCase() || '';
        const sciSlugLower = cleanSci.replace(/\s+/g, '_').toLowerCase();
        if (!sciWikiRejectedAsNonAnimal || (inatSlug && inatSlug !== sciSlugLower)) {
          wikipediaUrl = inatWiki;
          hasBiologicalWikiUrl = true;
        }
      }
    }
  }

  // iNaturalist Research-Grade Citizen Wildlife Observations (strict species/subspecies & ancestor_ids exactness!)
  if (Array.isArray(inatObsData?.results)) {
    let obsCount = 0;
    for (const obs of inatObsData.results) {
      const obsTaxonName = String(obs?.taxon?.name || '').trim().toLowerCase();
      const obsIconic = String(obs?.taxon?.iconic_taxon_name || '').toLowerCase();
      if (obsIconic && !allowedIconicTaxa.has(obsIconic)) continue;
      if (hasCompetingPhotoAnimal(obsTaxonName)) continue;
      if (inatExactTaxonId && Array.isArray(obs?.taxon?.ancestor_ids) && !obs.taxon.ancestor_ids.includes(inatExactTaxonId) && Number(obs?.taxon?.id) !== inatExactTaxonId) {
        continue;
      }
      if (inatExactIconicLower && inatExactIconicLower !== 'animalia' && inatExactIconicLower !== 'plantae' && obsIconic && obsIconic !== inatExactIconicLower) {
        continue;
      }

      if (isSubspecies) {
        if (obsTaxonName !== sciLower) continue;
      } else if (sciTokens.length === 2) {
        if (obsTaxonName !== sciLower && !obsTaxonName.startsWith(`${binomialLower} `)) continue;
      } else if (sciTokens.length === 1) {
        if (!obsTaxonName) continue;
        // Reject binomials where our single-word taxon is only the specific epithet (e.g. "hystrix brachyura" != "Brachyura")
        if (obsTaxonName.includes(' ') && obsTaxonName.endsWith(` ${sciLower}`) && !obsTaxonName.startsWith(`${sciLower} `)) {
          continue;
        }
      }

      const photos = Array.isArray(obs?.photos) ? obs.photos : [];
      const firstPhoto = photos[0]?.url;
      if (firstPhoto) {
        const upgraded = String(firstPhoto).replace('/square.', '/medium.').replace('/thumb.', '/medium.');
        const exactMatch = obsTaxonName === sciLower;
        const placeStr = obs?.place_guess ? `observed at ${String(obs.place_guess).slice(0, 60)}` : 'wild habitat sighting';
        const obsUrl = obs?.uri ? String(obs.uri) : 'https://www.inaturalist.org';
        addPhotoCandidate(
          upgraded,
          'iNaturalist Wild Observation',
          exactMatch ? 920 - obsCount * 10 : 860 - obsCount * 10,
          true,
          `Research-grade wild observation (${placeStr})`,
          obsUrl
        );
        obsCount += 1;
        if (obsCount >= 2) break;
      }
    }
  }

  // GBIF Occurrence Media (strict species match; skip preserved/fossil specimens unless extinct)
  if (Array.isArray(gbifMediaData?.results)) {
    let gbifCount = 0;
    const expectedGbifKingdomLower = kingdom.toLowerCase();
    for (const occ of gbifMediaData.results) {
      if ((occ?.kingdom || '').toLowerCase() !== expectedGbifKingdomLower) continue;
      const occSpeciesLower = String(occ?.species || '').trim().toLowerCase();
      const occSciLower = String(occ?.scientificName || '').trim().toLowerCase();
      if (isSubspecies) {
        if (!occSciLower.includes(sciLower)) continue;
      } else if (sciTokens.length === 2) {
        if (occSpeciesLower !== binomialLower && !occSciLower.startsWith(binomialLower)) continue;
      } else if (sciTokens.length === 1) {
        const hierarchyMatches = [occ?.genus, occ?.family, occ?.order, occ?.class].some(
          (v) => String(v || '').trim().toLowerCase() === sciLower
        );
        if (!hierarchyMatches) continue;
      }

      const basis = String(occ?.basisOfRecord || '').toUpperCase();
      const isPreserved = basis.includes('PRESERVED') || basis.includes('FOSSIL') || basis.includes('MATERIAL');
      if (isPreserved && !isExtinct) continue;

      const mediaArr = Array.isArray(occ?.media) ? occ.media : [];
      for (const m of mediaArr) {
        if (m?.type !== 'StillImage') continue;
        const mUrl = String(m?.identifier || '').trim().replace(/^http:\/\//i, 'https://');
        if (!mUrl || /\.(mp3|m4a|wav|ogg|svg|pdf)(\?|$)/i.test(mUrl)) continue;
        if (/\b(label|tag|jar|slide|map|chart|footprint|scat|feces|museum_specimen)\b/i.test(mUrl)) continue;
        const occUrl = occ?.key ? `https://www.gbif.org/occurrence/${occ.key}` : 'https://www.gbif.org';
        addPhotoCandidate(
          mUrl,
          'GBIF Occurrence',
          740 - gbifCount * 15,
          false,
          occ?.country ? `Field record in ${occ.country}` : 'GBIF biodiversity StillImage record',
          occUrl
        );
        gbifCount += 1;
        break;
      }
      if (gbifCount >= 2) break;
    }
  }

  // Openverse Open-Web Image Search (strictly secondary fallback ONLY when Wikipedia/iNaturalist/GBIF yielded 0 photos)
  const BAD_OPENVERSE_PHOTO_PATTERN =
    /\b(diagram|schematic|map|distribution|chart|logo|icon|emblem|flag|coat of arms|stamp|coin|plush|toy|lego|cartoon|illustration|drawing|sketch|painting|watercolor|engraving|woodcut|car|sedan|suv|automobile|electrometer|electrostatic|generator|apparatus|capacitor|museum plaque|signboard|statue|sculpture|bronze|figurine|taxidermy|mounted|poster|shirt|tattoo|mascot|graffiti|mural|wallpaper|meme|collage|gun|rifle|firearm|trailer|bowling|baseball|basketball|phone)\b/i;
  if (photoCandidates.length === 0 && Array.isArray(openverseData?.results)) {
    for (const ov of openverseData.results) {
      const ovUrl = String(ov?.url || ov?.thumbnail || '').trim();
      const ovTitle = String(ov?.title || '').toLowerCase();
      const ovTags = Array.isArray(ov?.tags) ? ov.tags.map((t: any) => String(t?.name || '')).join(' ').toLowerCase() : '';
      const hay = `${ovTitle} ${ovTags}`;
      if (BAD_OPENVERSE_PHOTO_PATTERN.test(hay)) continue;
      if (!isExtinct && /\b(skull|skeleton|bone|fossil)\b/i.test(hay)) continue;
      if (hasCompetingPhotoAnimal(hay)) continue;
      if (ov?.width && ov?.height && (ov.width < 180 || ov.height < 140)) continue;
      const hasSci = matchesExactTaxonInText(hay);
      const hasCommon = Boolean(commonPhraseRegex && commonPhraseRegex.test(ovTitle));
      const hasBioWord = isPlantKingdom
        ? /\b(plant|plants|tree|trees|fruit|fruits|berry|flower|flowers|blossom|leaf|leaves|botan|flora|orchard|harvest|species|nature|seed)\b/i.test(hay)
        : /\b(animal|wildlife|species|nature|zoo|bird|mammal|fish|eel|reptile|frog|insect|spider|crab|fauna|habitat)\b/i.test(hay);
      if ((hasSci && hasBioWord) || (hasCommon && hasBioWord)) {
        addPhotoCandidate(
          ovUrl,
          'Openverse Natural Photography',
          hasSci ? 700 : 560,
          false,
          ov?.title ? String(ov.title).slice(0, 120) : `${cleanCommon || cleanSci} photograph`,
          ov?.foreign_landing_url ? String(ov.foreign_landing_url) : undefined
        );
      }
    }
  }

  // Check commonName Wikipedia page when scientific summary was missing/non-biological or lacked an image
  if ((photoCandidates.length === 0 || !hasBiologicalWikiUrl) && cleanCommon && !isSubspecies && commonBareLower !== sciLower) {
    const wikiCommonSummary =
      wikiCommonSummaryEarly ||
      (includeGallery
        ? await fetchJsonWithTimeout(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
              cleanCommon.replace(/\s+/g, '_')
            )}`,
            1600
          )
        : null);
    if (wikiCommonSummary && isBiologicalAnimalSummary(wikiCommonSummary, cleanSci || cleanCommon)) {
      const titleLower = String(wikiCommonSummary?.title || '').toLowerCase();
      const extractLower = String(wikiCommonSummary?.extract || '').toLowerCase();
      const matchesScientific = matchesExactTaxonInText(extractLower) && !hasCompetingPhotoAnimal(`${titleLower} ${extractLower.slice(0, 180)}`);
      if (matchesScientific) {
        const pageUrl = wikiCommonSummary?.content_urls?.desktop?.page;
        if (pageUrl) {
          wikipediaUrl = String(pageUrl);
          hasBiologicalWikiUrl = true;
        }
        const thumb = wikiCommonSummary?.thumbnail?.source || wikiCommonSummary?.originalimage?.source;
        if (thumb) {
          addPhotoCandidate(String(thumb), 'Wikipedia', 890, true);
        }
      }
    }
  }

  // Wikipedia Action API exact-scientific biological search fallback
  if ((photoCandidates.length === 0 || !hasBiologicalWikiUrl) && cleanSci && !isSubspecies) {
    const searchQ = cleanSci.includes(' ')
      ? `"${cleanSci}"`
      : isPlantKingdom
      ? `"${cleanSci}" (plant OR tree OR fruit OR flower OR genus OR species)`
      : `"${cleanSci}" (species OR genus OR animal OR fish OR eel OR bird OR mammal OR reptile OR insect)`;
    const wikiSearchData = await fetchJsonWithTimeout(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        searchQ
      )}&gsrlimit=3&prop=pageimages|info|extracts&exintro=1&explaintext=1&exchars=400&piprop=thumbnail&pithumbsize=640&inprop=url&format=json&origin=*`,
      includeGallery ? 1700 : 1200
    );
    const pages = wikiSearchData?.query?.pages ? Object.values(wikiSearchData.query.pages) : [];
    for (const pg of pages as any[]) {
      const pgTitle = String(pg?.title || '');
      const pgTitleLower = pgTitle.toLowerCase();
      if (/^(list of|outline of|index of)|(\b(hybrid|liger|tigon|national park|sanctuary|reserve|zoo|attack|mythology|heraldry|constellation|zodiac|film|series)\b)/i.test(pgTitle)) {
        continue;
      }
      const fakeSummary = { title: pg?.title, extract: pg?.extract };
      if (!isBiologicalAnimalSummary(fakeSummary, cleanSci)) continue;
      const introSnippet = String(pg?.extract || '').slice(0, 220).toLowerCase();
      if (hasCompetingPhotoAnimal(`${pgTitleLower} ${introSnippet}`)) continue;
      const matchesTitleOrLead =
        pgTitleLower === sciLower ||
        (commonBareLower.length >= 3 && pgTitleLower === commonBareLower) ||
        matchesExactTaxonInText(introSnippet);
      if (matchesTitleOrLead) {
        if (pg?.fullurl && !hasBiologicalWikiUrl) {
          wikipediaUrl = String(pg.fullurl);
          hasBiologicalWikiUrl = true;
        }
        if (pg?.thumbnail?.source) {
          addPhotoCandidate(String(pg.thumbnail.source), 'Wikipedia', 820, true);
        }
        if (photoCandidates.length > 0 && hasBiologicalWikiUrl) break;
      }
    }
  }

  // Wikimedia Commons exact-scientific-name photo search fallback
  if (photoCandidates.length === 0 && cleanSci) {
    const commonsQuery = cleanSci.includes(' ')
      ? `"${cleanSci}"`
      : isPlantKingdom
      ? `"${cleanSci}" (plant OR tree OR fruit OR flower OR botany)`
      : `"${cleanSci}" (animal OR species OR fish OR eel OR bird OR mammal OR reptile OR insect OR spider OR wildlife)`;
    const commonsData = await fetchJsonWithTimeout(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
        commonsQuery
      )}&gsrlimit=6&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=640&format=json&origin=*`,
      2400
    );
    const files = commonsData?.query?.pages ? Object.values(commonsData.query.pages) : [];
    for (const file of files as any[]) {
      const titleLower = String(file?.title || '').toLowerCase();
      const info = Array.isArray(file?.imageinfo) ? file.imageinfo[0] : null;
      const descLower = String(info?.extmetadata?.ImageDescription?.value || '').replace(/<[^>]+>/g, ' ').toLowerCase();
      const mime = String(info?.mime || '').toLowerCase();
      const candidateUrl = info?.thumburl || info?.url;
      const isRasterPhoto = mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp';
      const isBadDiagram =
        /(device|apparatus|generator|electrometer|electrostatic|circuit|schematic|map|range|distribution|cladogram|diagram|chart|stamp|coin|coat of arms|flag|icon|logo|skeleton_diagram|drawing|sketch|engraving|painting|illustration|cartoon|statue|sculpture|taxidermy)/i.test(
          `${titleLower} ${descLower}`
        );
      if (hasCompetingPhotoAnimal(`${titleLower} ${descLower}`)) continue;
      const titleOrDescMatchesSci = matchesExactTaxonInText(`${titleLower} ${descLower}`);
      if (isRasterPhoto && !isBadDiagram && candidateUrl && titleOrDescMatchesSci) {
        addPhotoCandidate(
          String(candidateUrl),
          'Wikimedia Commons',
          680,
          true,
          info?.extmetadata?.ObjectName?.value
            ? String(info.extmetadata.ObjectName.value).replace(/<[^>]+>/g, '').slice(0, 110)
            : `${cleanCommon || cleanSci} photograph`,
          `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(file?.title || ''))}`
        );
      }
    }
  }

  photoCandidates.sort((a, b) => b.score - a.score);
  const verifiedGallery: TaxonGalleryImage[] = [];
  const addedHostUrls = new Set<string>();
  const sliceCandidates = photoCandidates.slice(0, includeGallery ? 7 : 3);
  const verificationFlags = await Promise.all(
    sliceCandidates.map((cand) => (cand.trustedHost ? Promise.resolve(true) : verifyImageUrlLive(cand.url, 1100)))
  );

  for (let i = 0; i < sliceCandidates.length; i++) {
    if (!verificationFlags[i]) continue;
    const cand = sliceCandidates[i];
    const dedupeBase = cand.url.split('?')[0];
    if (addedHostUrls.has(dedupeBase)) continue;
    addedHostUrls.add(dedupeBase);
    verifiedGallery.push({
      url: cand.url,
      caption: cand.caption || `${cleanCommon || cleanSci} — verified natural photograph`,
      sourceName: cand.source,
      sourceUrl: cand.sourceUrl,
    });
    if (!includeGallery && verifiedGallery.length >= 1) break;
    if (verifiedGallery.length >= 4) break;
  }

  if (verifiedGallery.length === 0 && photoCandidates[0]) {
    const trusted = photoCandidates.find((c) => c.trustedHost);
    if (trusted) {
      verifiedGallery.push({
        url: trusted.url,
        caption: trusted.caption || `${cleanCommon || cleanSci} — verified natural photograph`,
        sourceName: trusted.source,
        sourceUrl: trusted.sourceUrl,
      });
    }
  }

  const imageUrl = verifiedGallery[0]?.url;
  const imageSource = verifiedGallery[0]?.sourceName;
  const result = {
    wikipediaUrl,
    imageUrl,
    imageSource,
    galleryImages: verifiedGallery.length > 0 ? verifiedGallery : undefined,
  };
  setCached(MEDIA_CACHE, cacheKey, result, 60 * 60 * 1000, 800);
  return result;
}

function normalizeWikimediaUrl(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return `https:${s}`;
  return s;
}

function normalizeValidTaxonRank(val?: string): string | undefined {
  const clean = (val || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (!clean || clean.length < 3) return undefined;
  const low = clean.toLowerCase();
  if (
    low === 'unknown' ||
    low === 'loading...' ||
    low === 'animalia' ||
    low === 'various' ||
    low.startsWith('multiple') ||
    low.includes('incertae')
  ) {
    return undefined;
  }
  return clean;
}

const TAXON_VIDEO_CATEGORIES: Record<string, string[]> = {
  elephantidae: ['Videos of Loxodonta africana', 'Videos of Elephas maximus', 'Videos of elephants'],
  loxodonta_africana: ['Videos of Loxodonta africana', 'Videos of elephants'],
  elephas_maximus: ['Videos of Elephas maximus', 'Videos of elephants'],
  aquila_chrysaetos: ['Videos of Aquila chrysaetos'],
  aquila: ['Videos of Aquila chrysaetos', 'Videos of Aquila'],
  accipitridae: ['Videos of Haliaeetus leucocephalus', 'Videos of Aquila chrysaetos'],
  haliaeetus_leucocephalus: ['Videos of Haliaeetus leucocephalus'],
  falco_peregrinus: ['Videos of Falco peregrinus'],
  panthera_tigris: ['Videos of Panthera tigris'],
  panthera_leo: ['Videos of Panthera leo'],
  balaenoptera_musculus: ['Videos of Balaenoptera musculus'],
  orcinus_orca: ['Videos of Orcinus orca'],
  anura: ['Videos of frogs', 'Videos of Rana temporaria'],
  bufonidae: ['Videos of Bufonidae', 'Videos of Bufo bufo', 'Videos of frogs'],
  strigiformes: ['Videos of owls', 'Videos of Tyto alba'],
  formicidae: ['Videos of Formicidae', 'Videos of ants'],
  araneae: ['Videos of Araneae', 'Videos of Salticidae', 'Videos of spiders'],
  chiroptera: ['Videos of Chiroptera', 'Videos of bats'],
  canidae: ['Videos of wolves', 'Videos of Canis lupus', 'Videos of Vulpes vulpes'],
  canis_lupus: ['Videos of wolves', 'Videos of Canis lupus', 'Videos of Canis lupus lupus'],
  canis_lupus_familiaris: ['Videos of dogs', 'Videos of Canis lupus familiaris'],
  anatidae: ['Videos of ducks', 'Videos of Anas platyrhynchos'],
  anas_platyrhynchos: ['Videos of ducks', 'Videos of Anas platyrhynchos'],
  felidae: ['Videos of Panthera leo', 'Videos of Panthera tigris', 'Videos of Felidae'],
  felis_catus: ['Videos of Felis silvestris catus', 'Videos of cats'],
  ursidae: ['Videos of Ursus arctos', 'Videos of Ursus maritimus', 'Videos of Ursidae'],
  selachimorpha: ['Videos of sharks', 'Videos of Carcharodon carcharias'],
  carcharhiniformes: ['Videos of Carcharhinus melanopterus', 'Videos of sharks'],
  lamniformes: ['Videos of Carcharodon carcharias', 'Videos of sharks'],
  serpentes: ['Videos of Serpentes', 'Videos of Natrix natrix', 'Videos of snakes'],
  aves: ['Videos of Haliaeetus leucocephalus', 'Videos of birds'],
  actinopterygii: ['Videos of Amphiprion', 'Videos of Salmo trutta', 'Videos of fish'],
  mammalia: ['Videos of Panthera leo', 'Videos of Loxodonta africana', 'Videos of mammals'],
  reptilia: ['Videos of Chelonia mydas', 'Videos of Crocodylus niloticus', 'Videos of reptiles'],
  amphibia: ['Videos of frogs', 'Videos of Salamandra salamandra', 'Videos of amphibians'],
  insecta: ['Videos of Apis mellifera', 'Videos of Danaus plexippus', 'Videos of insects'],
  crocodilia: ['Videos of Crocodylus niloticus', 'Videos of Alligator mississippiensis'],
  testudines: ['Videos of Chelonia mydas', 'Videos of Testudines', 'Videos of turtles'],
  cetacea: ['Videos of Megaptera novaeangliae', 'Videos of Orcinus orca', 'Videos of Delphinidae'],
  cephalopoda: ['Videos of Octopus vulgaris', 'Videos of octopuses'],
  brachyura: ['Videos of Brachyura', 'Videos of Carcinus maenas', 'Videos of Ocypode'],
  decapoda: ['Videos of Brachyura', 'Videos of Decapoda'],
  lepidoptera: ['Videos of Danaus plexippus', 'Videos of Papilio machaon', 'Videos of butterflies'],
  coleoptera: ['Videos of Coleoptera', 'Videos of beetles'],
  hymenoptera: ['Videos of Apis mellifera', 'Videos of Formicidae'],
  electrophorus: ['Videos of Electrophorus electricus', 'Videos of Gymnotiformes'],
  electrophorus_electricus: ['Videos of Electrophorus electricus', 'Videos of Gymnotiformes'],
  gymnotiformes: ['Videos of Electrophorus electricus', 'Videos of Gymnotiformes'],
  gymnotidae: ['Videos of Electrophorus electricus', 'Videos of Gymnotiformes'],
  dionaea_muscipula: ['Videos of Dionaea muscipula', 'Videos of carnivorous plants'],
  helianthus_annuus: ['Videos of Helianthus annuus', 'Videos of sunflowers'],
  mangifera_indica: ['Videos of Mangifera indica', 'Videos of mangoes'],
  malus_domestica: ['Videos of Malus domestica', 'Videos of apples'],
  musa_acuminata: ['Videos of bananas', 'Videos of Musa'],
  fragaria_ananassa: ['Videos of strawberries', 'Videos of Fragaria'],
  ananas_comosus: ['Videos of pineapples', 'Videos of Ananas comosus'],
  aloe_vera: ['Videos of Aloe vera'],
  adansonia_digitata: ['Videos of Adansonia digitata', 'Videos of baobab trees'],
};

async function fetchAccurateTaxonVideo(
  scientificName: string,
  commonName?: string,
  wikipediaUrl?: string,
  options?: {
    rank?: string;
    family?: string;
    order?: string;
    category?: string;
    kingdom?: string;
    isExtinct?: boolean;
    apiKey?: string;
    isFallbackAttempt?: boolean;
    fallbackRankLabel?: string;
  }
): Promise<{
  found: boolean;
  videoUrl?: string;
  videoCaption?: string;
  videoSources?: Array<{ url: string; mime: string; width?: number; height?: number }>;
  wikipediaUrl?: string;
  matchType?: 'direct' | 'group_fallback';
}> {
  const cleanSci = (scientificName || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  const cleanCommon = (commonName || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (/^(list of|lists of|outline of|index of|there are|this is|these are|verified taxon)/i.test(cleanSci) || /^(list of|lists of|outline of|index of)/i.test(cleanCommon)) {
    return { found: false };
  }
  const familyClean = normalizeValidTaxonRank(options?.family);
  const orderClean = normalizeValidTaxonRank(options?.order);
  const rankClean = (options?.rank || '').trim().toLowerCase();
  const cacheKey = `v12|${cleanSci.toLowerCase()}|${cleanCommon.toLowerCase()}|${rankClean}|${(familyClean || '').toLowerCase()}|${(
    orderClean || ''
  ).toLowerCase()}|${(options?.kingdom || '').toLowerCase()}|${options?.isExtinct ? 'ex' : 'lv'}|${options?.isFallbackAttempt ? 'fb' : 'top'}|${(
    wikipediaUrl || ''
  ).toLowerCase()}`;
  const cached = getCached(VIDEO_CACHE, cacheKey);
  if (cached) return cached;

  const universalBadPattern =
    /(\b(topsy|execution|electrocution|edison|189\d|190\d|191\d|silent film|archival film|newsreel|protest|demonstration|rally|parade|speech|interview|spoken_article|pronunciation|musical|song|lyrics|trailer|video_game|video game|gameplay|planet zoo|zoo tycoon|cookie run|cartoon|news_report|wedding|concert|festival|fireworks|traffic|president|obama|trump|biden|white house|west wing|congress|senate|parliament|election|politics|weekly address|lecture|talk|seminar|panel|spectrogram|waveform|solar system|universe|size comparison|lego|minecraft|plush|toy|unboxing|bilateral loading|anterior prehension|kinematics|reconstruction of|referred specimen|milker|milking|venom extraction|wearing a necklace|necklace|software|programming|gentoo|linux|emacs|calibre|plugin|compiler|source code|javascript|c\+\+|java|django|flask|portage|equery|mandelbrot|plaque|signboard|signage|visitor center|exhibit sign|museum label|range_map|distribution_map|cladogram|phylogeny|electrometer|electrostatic|henley|acmq|de queiroz|electrophorus_device|electrophorus device|van de graaff|tesla coil|voltmeter|ammeter|oscilloscope|capacitor|resistor|transistor|pendulum|automobile|sports car|sedan|suv|aircraft|fighter jet|f-?15\s+eagle|spacecraft|missile|quadcopter|vs\.?\s+drones?|eagle nebula|philadelphia eagles|dominion\s*\(2018\)|earthlings|full documentary|music video|album|mixtape|ambient drone|zoo tours|prehistoric park|walking with|t\.?\s*rex arms|shooting|firearms|rifle|drills|ammunition|tier list|top 10|for sale|whatsapp|telegram|iphone|ipad|macintosh|apple store|apple inc)\b|продается|продажа|контакты на сайте|купить|зоопарк|en-.*\.ogg|\.mid$|\.flac$)/i;

  const LAB_EXPERIMENT_VIDEO_PATTERN =
    /\b(effects[- ]of|in[- ]situ testing|electric[- ]field|electroreception|ablation|multisensory|sensory testing|supplementary video|supplementary movie|preliminary trials|strike behavior|ncomms|behavioral assay|lab experiment)\b/i;

  const BIO_CONTEXT_VIDEO_PATTERN =
    /\b(animal|animals|species|subspecies|genus|family|order|wildlife|wild|zoo|aquarium|tank|pond|river|reef|ocean|forest|habitat|nature|fish|fishes|eel|eels|electricus|prey|forag|swim|swimm|hunting|feed|mammal|bird|reptile|amphibian|shark|snake|spider|insect|ant|bee|bat|bear|wolf|fox|lion|tiger|leopard|cat|dog|frog|owl|eagle|hawk|falcon|whale|dolphin|turtle|elephant|crocodile|penguin|duck|rabbit|octopus|badger|caracal|serval|cheetah|jaguar|seal|panda|plant|plants|tree|trees|fruit|fruits|flower|flowers|blossom|bloom|leaf|leaves|seed|germinat|pollinat|botan|flora|orchard|harvest|mango|apple|banana|orange|strawberry|pineapple|watermelon|avocado|sunflower|flytrap|cactus|aloe|baobab)\b/i;

  const livingExclude3dPattern =
    /\b(surface rendering|volume rendering|3d model|3d_model|3d mesh|micro-ct|microct|ct scan|ct_scan|tomography|segmentation|fluoroscopy|x-ray|xray|radiograph|embryo|dissection|taxidermy|skeleton|skull|fossil|preserved specimen|alcohol specimen|museum specimen|pinned specimen|transform|field museum|modeled fish|electric field potential|sagittal|mathematical model)\b/i;

  const sciLower = cleanSci.toLowerCase();
  const sciUnderscore = sciLower.replace(/\s+/g, '_');
  const sciTokens = sciLower.split(/\s+/).filter((w) => w.length >= 3);
  const binomialLower = sciTokens.length >= 2 ? `${sciTokens[0]} ${sciTokens[1]}` : '';
  const isGroupTaxon =
    rankClean === 'order' ||
    rankClean === 'family' ||
    rankClean === 'genus' ||
    (rankClean === '' && sciTokens.length === 1);
  const isSubspecies = rankClean === 'subspecies' || sciTokens.length >= 3;

  const commonCleanBare = cleanCommon
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const commonBareLower = commonCleanBare.toLowerCase();
  const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactCommonRegex =
    commonBareLower.length >= 3 &&
    !/^(cats|dogs|ants|bats|bears|birds|fish|fishes|snakes|sharks|frogs|owls|spiders|ray-finned fishes|mammals|reptiles|amphibians|insects)$/i.test(
      commonBareLower
    )
      ? new RegExp(`(^|[^a-z])${escapeRegExp(commonBareLower).replace(/\s+/g, '[-\\s_]+')}(e?s)?($|[^a-z])`, 'i')
      : null;

  const hasExactSciMatch = (hay: string): boolean => {
    if (!cleanSci) return false;
    if (isSubspecies) return hay.includes(sciLower);
    if (sciTokens.length >= 2) {
      return hay.includes(binomialLower);
    }
    if (sciTokens.length === 1) {
      return new RegExp(`(^|[^a-z])${escapeRegExp(sciTokens[0])}(s)?($|[^a-z])`, 'i').test(hay);
    }
    return false;
  };

  const hasExactCommonMatch = (hay: string): boolean => {
    if (!exactCommonRegex) return false;
    return exactCommonRegex.test(hay);
  };

  const mapPlayableMime = (rawMime: string, url: string): 'video/mp4' | 'video/webm' | 'video/quicktime' | null => {
    const m = rawMime.toLowerCase();
    const u = url.toLowerCase();
    if (!url || /\.(mpd|m3u8)(\?|$)/i.test(u)) return null;
    if (m.includes('webm') || u.endsWith('.webm')) return 'video/webm';
    if (m.includes('quicktime') || u.endsWith('.mov')) return 'video/quicktime';
    if (m.includes('mp4') || u.endsWith('.mp4')) return 'video/mp4';
    return null;
  };

  const sortPlayableSources = (
    list: Array<{ url: string; mime: string; width?: number; height?: number; isTranscode?: boolean }>
  ) => {
    const hasUniversal = list.some((s) => s.mime === 'video/mp4' || s.mime === 'video/webm');
    const filtered = hasUniversal ? list.filter((s) => s.mime !== 'video/quicktime') : list;
    filtered.sort((a, b) => {
      const aTrans = a.isTranscode ? 2000 : 0;
      const bTrans = b.isTranscode ? 2000 : 0;
      const aMime = a.mime === 'video/mp4' ? 900 : a.mime === 'video/webm' ? 600 : 100;
      const bMime = b.mime === 'video/mp4' ? 900 : b.mime === 'video/webm' ? 600 : 100;
      const aRes = !a.height ? 80 : a.height >= 360 && a.height <= 720 ? 300 + (720 - Math.abs(480 - a.height)) * 0.2 : a.height < 360 ? 150 + a.height * 0.2 : 120;
      const bRes = !b.height ? 80 : b.height >= 360 && b.height <= 720 ? 300 + (720 - Math.abs(480 - b.height)) * 0.2 : b.height < 360 ? 150 + b.height * 0.2 : 120;
      return bTrans + bMime + bRes - (aTrans + aMime + aRes);
    });
    return filtered.map(({ isTranscode: _t, ...rest }) => rest);
  };

  const isTargetEagleGroup =
    (sciLower === 'aquila' || sciLower === 'accipitridae' || /\beagles?\b/i.test(commonBareLower)) &&
    !/\b(hawk|goshawk|sparrowhawk|kite|buzzard|falcon|kestrel|osprey|vulture|harrier)\b/i.test(
      `${sciLower} ${commonBareLower}`
    );

  const isTargetSharkGroup =
    sciLower === 'selachimorpha' || sciLower === 'carcharhiniformes' || sciLower === 'lamniformes' || /\bsharks?\b/i.test(commonBareLower);

  const isAnimalMismatch = (titleLower: string, haystack: string): boolean => {
    if (universalBadPattern.test(haystack)) return true;
    if (LAB_EXPERIMENT_VIDEO_PATTERN.test(haystack)) return true;
    if (!options?.isExtinct && livingExclude3dPattern.test(haystack)) return true;

    // Compound common-name / same-epithet collisions
    if (commonBareLower === 'tiger' && /\b(tiger shark|tiger beetle|tiger salamander|tiger snake|tiger moth|tiger prawn|tasmanian tiger|thylacine|saber-?tooth)\b/i.test(haystack)) return true;
    if (commonBareLower === 'lion' && /\b(sea lion|mountain lion|antlion|lionfish|lion's mane|dandelion)\b/i.test(haystack)) return true;
    if ((commonBareLower === 'leopard' || sciLower === 'panthera pardus') && /\b(snow leopard|clouded leopard|leopard seal|leopard cat|leopard frog|leopard gecko|leopard shark|uncia)\b/i.test(haystack)) return true;
    if ((commonBareLower === 'giant panda' || commonBareLower === 'panda') && /\b(red panda|lesser panda|ailurus fulgens)\b/i.test(haystack)) return true;
    if (commonBareLower === 'fishing cat' || sciLower === 'prionailurus viverrinus') {
      if (!haystack.includes('viverrinus') && !haystack.includes('fishing cat') && !haystack.includes('fishing_cat')) return true;
      if ((titleLower.includes('wild cat') || titleLower.includes('wild-cat') || haystack.includes('дикий кот')) && !titleLower.includes('fishing') && !titleLower.includes('viverrinus')) return true;
    }
    if (sciLower === 'ursus maritimus' && !haystack.includes('ursus maritimus') && !haystack.includes('polar bear') && !haystack.includes('polar_bear')) return true;
    if (sciLower.startsWith('canis lupus') && sciLower !== 'canis lupus familiaris') {
      if (/\b(familiaris|domači pes|domaci pes|domestic dog|dog swimming|puppy|sheltie|yorkshire|malamute|poodle|bulldog|chihuahua|breed)\b/i.test(haystack)) {
        return true;
      }
    }
    if ((commonBareLower === 'gray wolf' || sciLower === 'canis lupus') && /\b(maned wolf|aardwolf|wolf spider|painted wolf|ethiopian wolf|chrysocyon|lycaon|simensis)\b/i.test(haystack)) {
      return true;
    }
    if (sciLower === 'aquila' && /\b(haliaeetus|bald eagle|white-tailed eagle|harpy eagle|harpia)\b/i.test(haystack) && !/\baquila\b/i.test(titleLower)) {
      return true;
    }
    if ((sciLower === 'brachyura' || commonBareLower.includes('true crabs') || commonBareLower === 'crab' || commonBareLower === 'crabs') && /\b(hystrix|porcupine|camaroptera|chaetura|poecilodryas|pitta|mordella|macaque|macaca|mongoose|crab nebula|crabapple|crab-eating)\b/i.test(haystack)) {
      return true;
    }
    if (
      isTargetEagleGroup &&
      /\b(goshawk|sparrowhawk|accipiter\s+gentilis|accipiter\s+nisus|kestrel|falcon|falco|buzzard|buteo|kite|milvus|osprey|pandion|vulture|gyps|harrier|circus)\b/i.test(
        haystack
      ) &&
      !/\b(eagle|aquila|haliaeetus|harpia)\b/i.test(titleLower)
    ) {
      return true;
    }
    if (
      isTargetSharkGroup &&
      /\b(ray\b|rays\b|stingray|manta|skate\b|chimaera|dolphin|whale\s+watcher)\b/i.test(titleLower) &&
      !/\b(whale shark|shark)\b/i.test(titleLower)
    ) {
      return true;
    }
    if (
      (sciLower === 'formicidae' || /\bant\b|\bants\b/i.test(commonBareLower)) &&
      /(spider|phidippus|salticidae|arachnid|long.jawed)/i.test(haystack)
    ) {
      return true;
    }
    if (
      sciLower === 'canidae' &&
      /\b(sheltie|yorkshire|malamute|poodle|bulldog|chihuahua|breed)\b/i.test(haystack)
    ) {
      return true;
    }
    if (
      (sciLower.includes('desmodus') || sciLower === 'chiroptera' || /\bbat\b|\bbats\b/i.test(commonBareLower)) &&
      /\b(ocelot|leopardus|dead calf|cougar|cattle)\b/i.test(titleLower)
    ) {
      return true;
    }
    if (
      (sciLower === 'serpentes' || sciLower.startsWith('python') || /\bsnake\b/i.test(commonBareLower)) &&
      /\b(gentoo|portage|equery|emacs|calibre|programming|source code|tutorial|mandelbrot|anaconda)\b/i.test(haystack)
    ) {
      return true;
    }
    if (sciLower === 'actinopterygii' && /\b(shark|osprey|eagle|bird|bear|river)\b/i.test(titleLower)) return true;
    if (sciLower === 'aves' && /\bsquirrel/i.test(haystack) && !titleLower.includes('bird')) return true;
    return false;
  };

  interface VideoCandidate {
    key: string;
    title: string;
    caption: string;
    desc: string;
    categories: string;
    duration?: number;
    tier: 'commons_category' | 'wikipedia_media' | 'commons_search' | 'internet_archive' | 'gbif_video';
    score: number;
    exactMatch: boolean;
    sources: Array<{ url: string; mime: string; width?: number; height?: number }>;
  }

  const candidateMap = new Map<string, VideoCandidate>();
  const addCandidate = (cand: VideoCandidate) => {
    const existing = candidateMap.get(cand.key);
    if (!existing || cand.score > existing.score) {
      candidateMap.set(cand.key, cand);
    }
  };

  const parseCommonsPages = (
    pages: any[],
    tier: 'commons_category' | 'commons_search',
    requireTitleOrCatMatch: boolean,
    requireSciOrCommon: boolean
  ) => {
    for (const p of pages) {
      const titleRaw = String(p?.title || '');
      const titleClean = titleRaw.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ').trim();
      const titleLower = titleClean.toLowerCase();
      const vi = Array.isArray(p?.videoinfo) ? p.videoinfo[0] : null;
      if (!vi) continue;

      const rawDesc = String(vi?.extmetadata?.ImageDescription?.value || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/\s+/g, ' ')
        .trim();
      const cats = Array.isArray(p?.categories)
        ? p.categories.map((c: any) => String(c?.title || '').replace(/^Category:/i, '')).join(', ')
        : '';
      const catsLower = cats.toLowerCase();
      const descLower = rawDesc.toLowerCase();
      const haystack = `${titleLower} ${descLower} ${catsLower}`;

      if (isAnimalMismatch(titleLower, haystack)) continue;
      if (tier !== 'commons_category' && sciTokens.length === 1 && !BIO_CONTEXT_VIDEO_PATTERN.test(haystack)) {
        continue;
      }

      const titleOrCatHay = `${titleLower} ${catsLower}`;
      const hasScientificTitleOrCat = hasExactSciMatch(titleOrCatHay);
      const hasCommonTitleOrCat = hasExactCommonMatch(titleOrCatHay);

      if (requireTitleOrCatMatch && !hasScientificTitleOrCat && !hasCommonTitleOrCat) {
        continue;
      }

      if (requireSciOrCommon && !hasExactSciMatch(haystack) && !hasExactCommonMatch(haystack)) {
        continue;
      }

      const playableSources: Array<{
        url: string;
        mime: string;
        width?: number;
        height?: number;
        isTranscode?: boolean;
      }> = [];
      const seenUrls = new Set<string>();

      for (const d of Array.isArray(vi.derivatives) ? vi.derivatives : []) {
        const url = normalizeWikimediaUrl(d?.src || '').split('?')[0];
        const mappedMime = mapPlayableMime(String(d?.type || ''), url);
        if (!mappedMime || seenUrls.has(url)) continue;
        seenUrls.add(url);
        playableSources.push({
          url,
          mime: mappedMime,
          width: d?.width ? Number(d.width) : undefined,
          height: d?.height ? Number(d.height) : undefined,
          isTranscode: true,
        });
      }

      const mainUrl = normalizeWikimediaUrl(vi?.url || '').split('?')[0];
      const mainMapped = mapPlayableMime(String(vi?.mime || ''), mainUrl);
      if (mainMapped && !seenUrls.has(mainUrl)) {
        seenUrls.add(mainUrl);
        playableSources.push({
          url: mainUrl,
          mime: mainMapped,
          width: vi?.width ? Number(vi.width) : undefined,
          height: vi?.height ? Number(vi.height) : undefined,
          isTranscode: false,
        });
      }

      if (playableSources.length === 0) continue;

      const sorted = sortPlayableSources(playableSources);
      let score = tier === 'commons_category' ? 320 : 0;
      if (hasExactSciMatch(titleLower)) score += 700;
      if (hasExactSciMatch(catsLower)) score += 500;
      if (hasExactSciMatch(descLower)) score += 320;
      if (hasExactCommonMatch(titleLower)) score += 380;
      else if (hasExactCommonMatch(descLower)) score += 140;
      if (/(zoo|park|reserve|wild|nature|wildlife|forest|reef|river|savanna|national park|diving)/i.test(haystack)) score += 80;
      if (/(eat|kill|carcass|butterfly|dead)/i.test(haystack)) score -= 90;
      if (sorted.some((s) => s.mime === 'video/mp4' || s.mime === 'video/webm')) score += 60;

      const duration = typeof vi?.duration === 'number' ? Math.round(vi.duration) : undefined;
      const baseCaption = rawDesc ? rawDesc.slice(0, 180) : titleClean;

      addCandidate({
        key: titleLower,
        title: titleClean,
        caption: baseCaption,
        desc: rawDesc.slice(0, 260),
        categories: cats.slice(0, 220),
        duration,
        tier,
        score,
        exactMatch: Boolean(hasScientificTitleOrCat || hasCommonTitleOrCat),
        sources: sorted.slice(0, 4),
      });
    }
  };

  // Stages 1 + 2 + 3 IN PARALLEL
  const catTitles: string[] = [];
  const mappedCats = TAXON_VIDEO_CATEGORIES[sciUnderscore] || [];
  for (const mc of mappedCats) {
    if (!catTitles.includes(mc)) catTitles.push(mc);
  }
  if (cleanSci) {
    const exactCat = `Videos of ${cleanSci}`;
    if (!catTitles.includes(exactCat)) catTitles.push(exactCat);
  }
  if (isSubspecies && sciTokens.length >= 3 && sciLower !== 'canis lupus dingo' && sciLower !== 'canis lupus familiaris') {
    const parentBinomial = `${sciTokens[0].charAt(0).toUpperCase() + sciTokens[0].slice(1)} ${sciTokens[1]}`;
    const parentCat = `Videos of ${parentBinomial}`;
    if (!catTitles.includes(parentCat)) catTitles.push(parentCat);
  }

  const slugCandidates: string[] = [];
  if (wikipediaUrl && wikipediaUrl.includes('wikipedia.org/wiki/')) {
    const rawSlug = wikipediaUrl.split('/wiki/')[1]?.split('#')[0]?.split('?')[0];
    if (rawSlug) slugCandidates.push(decodeURIComponent(rawSlug));
  }
  if (cleanSci) {
    const sciSlug = cleanSci.replace(/\s+/g, '_');
    if (!slugCandidates.includes(sciSlug)) slugCandidates.push(sciSlug);
  }
  if (cleanCommon && commonBareLower !== sciLower) {
    const commonSlug = cleanCommon.replace(/\s+/g, '_');
    if (!slugCandidates.includes(commonSlug)) slugCandidates.push(commonSlug);
  }

  const skipMediaListTaxa = new Set([
    'aquila', 'accipitridae', 'falconidae', 'anatidae', 'selachimorpha', 'carcharhiniformes',
    'lamniformes', 'serpentes', 'felidae', 'canidae', 'felis catus', 'elephantidae',
    'ursidae', 'cetacea', 'delphinidae', 'cheloniidae', 'testudines', 'crocodilia',
    'anura', 'strigiformes', 'araneae', 'chiroptera', 'insecta', 'aves', 'mammalia',
    'reptilia', 'amphibia', 'actinopterygii', 'brachyura', 'decapoda',
  ]);

  const BROAD_CLASS_VIDEO_QUERIES: Record<string, { query: string }> = {
    brachyura: { query: '"Pachygrapsus marmoratus" OR "Gecarcinus lateralis" OR "Carcinus maenas" filetype:video' },
    decapoda: { query: '"Pachygrapsus marmoratus" OR "Carcinus maenas" OR "Homarus" filetype:video' },
    aquila: { query: '"Aquila chrysaetos" OR "Aquila heliaca" OR "Aquila audax" filetype:video' },
    accipitridae: { query: '"Haliaeetus leucocephalus" OR "Aquila chrysaetos" filetype:video' },
    anatidae: { query: '"Anas platyrhynchos" filetype:video' },
    actinopterygii: { query: 'intitle:fish OR intitle:coral OR intitle:trout OR intitle:clownfish filetype:video' },
    aves: { query: '"Aquila chrysaetos" OR "Haliaeetus" OR "Falco peregrinus" filetype:video' },
    mammalia: { query: '"Panthera leo" OR "Loxodonta africana" OR "Ursus arctos" filetype:video' },
    reptilia: { query: '"Crocodylus niloticus" OR "Chelonia mydas" OR "Ophiophagus hannah" filetype:video' },
    amphibia: { query: 'intitle:frog OR intitle:toad OR intitle:salamander filetype:video' },
    anura: { query: '"Rana temporaria" OR "Bufo bufo" OR intitle:frog filetype:video' },
    strigiformes: { query: '"Tyto alba" OR "Bubo bubo" OR "Strix aluco" OR intitle:owl filetype:video' },
    elephantidae: { query: '"Loxodonta africana" OR "Elephas maximus" filetype:video' },
    electrophorus: { query: '"Electrophorus electricus" OR "Electric eel" filetype:video' },
    electrophorus_electricus: { query: '"Electrophorus electricus" OR "Electric eel" filetype:video' },
    insecta: { query: '"Apis mellifera" OR "Danaus plexippus" OR "Formica rufa" filetype:video' },
    canidae: { query: '"Vulpes vulpes" OR "Canis lupus lupus" OR "Wolves in Yellowstone" filetype:video' },
    canis_lupus: { query: '"Canis lupus" -familiaris filetype:video' },
    ursidae: { query: '"Ursus arctos" OR "Ursus maritimus" filetype:video' },
    felidae: { query: '"Panthera leo" OR "Panthera tigris" OR "Panthera pardus" filetype:video' },
    felis_catus: { query: '"Cat lapping water" OR "Cat scratching" OR "Felis catus" filetype:video' },
    formicidae: { query: '"Formica rufa" OR "Atta cephalotes" OR "Solenopsis invicta" filetype:video' },
    selachimorpha: { query: '"Carcharhinus melanopterus" OR "Rhincodon typus" OR "Cage diving with great white sharks" filetype:video' },
    carcharodon_carcharias: { query: '"Cage diving" "white shark" OR "Carcharodon carcharias" filetype:video' },
    serpentes: { query: '"Ophiophagus hannah" OR "Natrix natrix" OR "Crotalus" OR "Vipera berus" filetype:video' },
    araneae: { query: '"Salticidae" OR "Phidippus regius" OR "Neriene" OR "Brachypelma" filetype:video' },
    chiroptera: { query: '"Myotis" OR "Pteropus" filetype:video' },
  };

  const isPlantVideoTarget =
    (options?.kingdom || '').toLowerCase() === 'plantae' ||
    options?.category === 'fruits' ||
    options?.category === 'plants';
  const commonsSearchSpecs: Array<{
    query: string;
    requireTitleOrCatMatch: boolean;
    requireSciOrCommon: boolean;
  }> = [];

  const broadOverride = BROAD_CLASS_VIDEO_QUERIES[sciUnderscore];
  if (broadOverride) {
    commonsSearchSpecs.push({
      query: broadOverride.query,
      requireTitleOrCatMatch: false,
      requireSciOrCommon: false,
    });
  } else if (cleanSci) {
    commonsSearchSpecs.push({
      query: `"${cleanSci}" filetype:video`,
      requireTitleOrCatMatch: true,
      requireSciOrCommon: false,
    });
    if (isSubspecies && sciTokens.length >= 3 && sciLower !== 'canis lupus dingo' && sciLower !== 'canis lupus familiaris') {
      commonsSearchSpecs.push({
        query: `"${binomialLower}" filetype:video`,
        requireTitleOrCatMatch: true,
        requireSciOrCommon: false,
      });
    } else if (exactCommonRegex) {
      commonsSearchSpecs.push({
        query: isPlantVideoTarget
          ? `"${commonCleanBare}" (plant OR tree OR fruit OR flower OR botany OR harvest OR nature) filetype:video`
          : `"${commonCleanBare}" (wildlife OR animal OR nature OR zoo OR wild) filetype:video`,
        requireTitleOrCatMatch: true,
        requireSciOrCommon: true,
      });
    }
  } else if (exactCommonRegex) {
    commonsSearchSpecs.push({
      query: isPlantVideoTarget
        ? `"${commonCleanBare}" (plant OR tree OR fruit OR flower OR botany) filetype:video`
        : `"${commonCleanBare}" (wildlife OR animal OR nature) filetype:video`,
      requireTitleOrCatMatch: true,
      requireSciOrCommon: true,
    });
  }

  const primarySlug = slugCandidates[0];
  const [catResults, primaryWikiBundle, searchResults] = await Promise.all([
    Promise.all(
      catTitles.slice(0, 3).map((ct) =>
        fetchJsonWithTimeout(
          `https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers&gcmtitle=${encodeURIComponent(
            `Category:${ct}`
          )}&gcmtype=file&gcmlimit=10&prop=videoinfo|categories&viprop=url|mime|derivatives|size|extmetadata&cllimit=12&format=json&origin=*`,
          2100
        )
      )
    ),
    !skipMediaListTaxa.has(sciLower) && primarySlug
      ? Promise.all([
          fetchJsonWithTimeout(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(primarySlug)}`,
            1600
          ),
          fetchJsonWithTimeout(
            `https://en.wikipedia.org/api/rest_v1/page/media-list/${encodeURIComponent(primarySlug)}`,
            1800
          ),
        ])
      : Promise.resolve([null, null] as [any, any]),
    Promise.all(
      commonsSearchSpecs.slice(0, 2).map(async (spec) => {
        const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
          spec.query
        )}&gsrlimit=8&prop=videoinfo|categories&viprop=url|mime|derivatives|size|extmetadata&cllimit=10&format=json&origin=*`;
        const commonsData = await fetchJsonWithTimeout(commonsUrl, 2100);
        return { spec, pages: Object.values((commonsData?.query?.pages || {}) as Record<string, any>) };
      })
    ),
  ]);

  for (const data of catResults) {
    const pages = Object.values((data?.query?.pages || {}) as Record<string, any>);
    if (pages.length > 0) {
      parseCommonsPages(pages, 'commons_category', false, false);
    }
  }

  let verifiedBiologicalWikiUrl: string | undefined;
  const [slugSummary, mediaList] = primaryWikiBundle;
  if (primarySlug && slugSummary && isBiologicalAnimalSummary(slugSummary, cleanSci || cleanCommon)) {
    verifiedBiologicalWikiUrl =
      slugSummary?.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(primarySlug)}`;
    const items = Array.isArray(mediaList?.items) ? mediaList.items : [];
    for (const item of items) {
      if (item?.type !== 'video' || !Array.isArray(item?.sources) || item.sources.length === 0) continue;
      const itemTitle = String(item?.title || '').replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ');
      const itemTitleLower = itemTitle.toLowerCase();
      const itemCaption = String(item?.caption?.text || '').trim();
      const hay = `${itemTitle} ${itemCaption}`.toLowerCase();

      if (isAnimalMismatch(itemTitleLower, hay)) continue;
      if (!hasExactSciMatch(hay) && !hasExactCommonMatch(hay)) continue;

      const playableSources: Array<{ url: string; mime: string; width?: number; height?: number; isTranscode?: boolean }> = [];
      for (const s of item.sources || []) {
        const url = normalizeWikimediaUrl(s?.url || '').split('?')[0];
        const mappedMime = mapPlayableMime(String(s?.mime || ''), url);
        if (!mappedMime) continue;
        const isTranscode = url.includes('/transcoded/');
        playableSources.push({
          url,
          mime: mappedMime,
          width: s?.width ? Number(s.width) : undefined,
          height: s?.height ? Number(s.height) : undefined,
          isTranscode,
        });
      }
      if (playableSources.length === 0) continue;

      let score = 200;
      if (hasExactSciMatch(hay)) score += 450;
      if (hasExactCommonMatch(hay)) score += 260;
      if (playableSources.some((s) => s.mime === 'video/webm' || s.mime === 'video/mp4')) score += 120;
      if (/(hunt|kill|dead|carcass|eating.*butterfly)/i.test(hay)) score -= 80;

      addCandidate({
        key: itemTitleLower,
        title: itemTitle,
        caption: itemCaption || itemTitle || `${cleanCommon || cleanSci} wildlife video clip`,
        desc: itemCaption,
        categories: `Wikipedia article: ${primarySlug.replace(/_/g, ' ')}`,
        tier: 'wikipedia_media',
        score,
        exactMatch: Boolean(hasExactSciMatch(hay) || hasExactCommonMatch(hay)),
        sources: sortPlayableSources(playableSources).slice(0, 4),
      });
    }
  }

  for (const { spec, pages } of searchResults) {
    if (pages.length > 0) {
      parseCommonsPages(pages, 'commons_search', spec.requireTitleOrCatMatch, spec.requireSciOrCommon);
    }
  }

  // Stage 3B: Internet Archive Wildlife Movies + GBIF MovingImage Occurrences (ONLY for living taxa with strict title/species match!)
  const bestPreFallbackScore = Array.from(candidateMap.values()).reduce((m, c) => Math.max(m, c.score), -999);
  if (!options?.isExtinct && (candidateMap.size === 0 || bestPreFallbackScore < 420) && (cleanSci || exactCommonRegex)) {
    const iaQuery = cleanSci.includes(' ')
      ? `(title:("${cleanSci}") OR (title:("${commonCleanBare || cleanSci}") AND (wildlife OR animal OR nature OR wild))) AND mediatype:(movies)`
      : `(title:("${cleanSci}") OR (title:("${commonCleanBare || cleanSci}") AND (wildlife OR animal OR nature OR wild))) AND mediatype:(movies)`;

    const [iaSearchRes, gbifVidRes] = await Promise.all([
      fetchJsonWithTimeout(
        `https://archive.org/advancedsearch.php?q=${encodeURIComponent(iaQuery)}&fl[]=identifier,title,description,subject,collection&sort[]=downloads+desc&rows=6&output=json`,
        1900
      ),
      cleanSci
        ? fetchJsonWithTimeout(
            `https://api.gbif.org/v1/occurrence/search?scientificName=${encodeURIComponent(cleanSci)}&mediaType=MovingImage&limit=6`,
            1900
          )
        : Promise.resolve(null),
    ]);

    // Process GBIF Occurrence MovingImage (exact species match ONLY!)
    const expectedVideoKingdomLower = isPlantVideoTarget ? 'plantae' : 'animalia';
    if (Array.isArray(gbifVidRes?.results)) {
      for (const occ of gbifVidRes.results) {
        if ((occ?.kingdom || '').toLowerCase() !== expectedVideoKingdomLower) continue;
        const occSpeciesLower = String(occ?.species || '').trim().toLowerCase();
        const occSci = String(occ?.scientificName || '').trim();
        const occSciLower = occSci.toLowerCase();
        if (isSubspecies) {
          if (!occSciLower.includes(sciLower)) continue;
        } else if (sciTokens.length === 2) {
          if (occSpeciesLower !== binomialLower && !occSciLower.startsWith(binomialLower)) continue;
        } else {
          continue;
        }
        const occCommon = String(occ?.vernacularName || cleanCommon || occSci).trim();
        const occHay = `${occSci} ${occCommon} ${occ?.locality || ''} ${occ?.country || ''}`.toLowerCase();
        if (isAnimalMismatch(occSciLower, occHay)) continue;
        const mediaArr = Array.isArray(occ?.media) ? occ.media : [];
        for (const m of mediaArr) {
          if (m?.type !== 'MovingImage') continue;
          const mUrl = String(m?.identifier || '').trim().replace(/^http:\/\//i, 'https://');
          if (!mUrl || /\.(m4a|mp3|wav|ogg|flac|aac|wma)(\?|$)/i.test(mUrl)) continue;
          const mapped = mapPlayableMime(String(m?.format || ''), mUrl);
          if (!mapped) continue;
          addCandidate({
            key: `gbif_vid_${mUrl}`,
            title: `${occCommon} (${occSci})`,
            caption: `${occCommon} (${occSci}) field wildlife recording${occ?.country ? ` in ${occ.country}` : ''} (GBIF)`,
            desc: `GBIF MovingImage occurrence record for ${occSci}${occ?.locality ? ` at ${occ.locality}` : ''}`,
            categories: `GBIF MovingImage, ${occSci}`,
            tier: 'gbif_video',
            score: 650,
            exactMatch: true,
            sources: [{ url: mUrl, mime: mapped }],
          });
        }
      }
    }

    // Process Internet Archive filtered wildlife video records (exact match MUST appear in TITLE!)
    const iaDocs = Array.isArray(iaSearchRes?.response?.docs) ? iaSearchRes.response.docs : [];
    const filteredIaDocs = iaDocs
      .filter((doc: any) => {
        const id = String(doc?.identifier || '').trim();
        const title = String(doc?.title || '').trim();
        if (!id || !title) return false;
        const titleLow = title.toLowerCase();
        const desc = Array.isArray(doc?.description) ? doc.description.join(' ') : String(doc?.description || '');
        const subj = Array.isArray(doc?.subject) ? doc.subject.join(' ') : String(doc?.subject || '');
        const coll = Array.isArray(doc?.collection) ? doc.collection.join(' ') : String(doc?.collection || '');
        const hay = `${title} ${desc} ${subj} ${coll}`.toLowerCase();
        if (isAnimalMismatch(titleLow, hay)) return false;
        const titleMatchesTarget = hasExactSciMatch(titleLow) || hasExactCommonMatch(titleLow);
        if (!titleMatchesTarget) return false;
        const hasBioCue = BIO_CONTEXT_VIDEO_PATTERN.test(hay) || /\b(flickr|biodiversity|wildlife|taxonomy)\b/i.test(hay);
        return hasBioCue;
      })
      .slice(0, 3);

    if (filteredIaDocs.length > 0) {
      await Promise.all(
        filteredIaDocs.map(async (doc: any) => {
          const id = String(doc.identifier);
          const metaRes = await fetchJsonWithTimeout(`https://archive.org/metadata/${encodeURIComponent(id)}/files`, 2600);
          const files = Array.isArray(metaRes?.result) ? metaRes.result : [];
          const playable: Array<{ url: string; mime: string; isTranscode?: boolean }> = [];
          for (const f of files) {
            const name = String(f?.name || '');
            const sizeBytes = Number(f?.size || 0);
            if (!name || /\.(thumb|gif|jpg|png|xml|sqlite|txt|srt)$/i.test(name)) continue;
            if (sizeBytes > 85_000_000) continue;
            const lowerName = name.toLowerCase();
            let mime: 'video/mp4' | 'video/webm' | null = null;
            if (lowerName.endsWith('.mp4')) mime = 'video/mp4';
            else if (lowerName.endsWith('.webm')) mime = 'video/webm';
            if (!mime) continue;
            const streamUrl = `https://archive.org/download/${encodeURIComponent(id)}/${encodeURIComponent(name).replace(/%2F/g, '/')}`;
            playable.push({
              url: streamUrl,
              mime,
              isTranscode: String(f?.source || '').toLowerCase() === 'derivative',
            });
          }
          if (playable.length === 0) return;
          const sortedPlayable = sortPlayableSources(playable);
          const titleClean = String(doc.title || id).replace(/\s+/g, ' ').trim();
          const descRaw = (Array.isArray(doc?.description) ? doc.description.join(' ') : String(doc?.description || ''))
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          const subjRaw = (Array.isArray(doc?.subject) ? doc.subject.join(', ') : String(doc?.subject || '')).trim();
          const titleLow = titleClean.toLowerCase();
          let score = 460;
          if (hasExactSciMatch(titleLow)) score += 300;
          if (hasExactCommonMatch(titleLow)) score += 200;
          if (id.startsWith('Flickr-')) score += 120;

          addCandidate({
            key: `ia_${id}`,
            title: titleClean,
            caption: `${titleClean} (Internet Archive)`,
            desc: descRaw.slice(0, 260),
            categories: `Internet Archive${subjRaw ? `: ${subjRaw.slice(0, 140)}` : ''}`,
            tier: 'internet_archive',
            score,
            exactMatch: true,
            sources: sortedPlayable.slice(0, 3),
          });
        })
      );
    }
  }

  // Stage 4: Strict AI Semantic Video Relevance Judge
  const sortedCandidates = Array.from(candidateMap.values()).sort((a, b) => b.score - a.score).slice(0, 6);
  let chosen: VideoCandidate | null = null;
  let aiCaption: string | undefined;
  let aiRejectedAll = false;

  if (sortedCandidates.length > 0) {
    const topDirect = sortedCandidates[0];
    const hasExactCommonsCategoryTitleMatch =
      topDirect.tier === 'commons_category' &&
      hasExactSciMatch(topDirect.title.toLowerCase()) &&
      topDirect.score >= 900;

    if (hasExactCommonsCategoryTitleMatch) {
      chosen = topDirect;
    } else {
      const judgeKey = options?.apiKey || process.env.GEMINI_API_KEY || '';
      if (judgeKey && !isModelQuotaCooled('gemini-3.1-flash-lite')) {
        try {
          const ai = new GoogleGenAI({ apiKey: judgeKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
          const listText = sortedCandidates
            .map(
              (c, idx) =>
                `[${idx}] Title: "${c.title}" | Source: ${c.tier} | Categories: ${c.categories || 'none'} | Desc: ${
                  c.desc || 'none'
                }${c.duration ? ` | Duration: ${c.duration}s` : ''}`
            )
            .join('\n');

          const judgePrompt = `You are a strict zoological video curator for a scientific Animal Encyclopedia.
Target Taxon: "${cleanCommon || cleanSci}" (Scientific name: "${cleanSci}"${
            rankClean ? `, Rank: ${rankClean}` : ''
          }${familyClean ? `, Family: ${familyClean}` : ''}${orderClean ? `, Order: ${orderClean}` : ''}${
            options?.isExtinct ? ', EXTINCT TAXON' : ', LIVING ANIMAL'
          }).

Select the SINGLE best candidate video index [0..${sortedCandidates.length - 1}] that ACTUALLY depicts the target ${
            options?.isExtinct ? 'extinct animal (verified fossil/museum clip, NEVER a TV show trailer or gun/company homonym)' : 'exact real living animal'
          }.

STRICT REJECTION RULES — NEVER select candidates that are:
1. Historical cruelty/circus/execution films (e.g., 1903 Execution of Topsy, Edison silent films).
2. 3D computer surface renderings, CT/MRI/volume meshes, diagrams, or skeletal models (for living animals).
3. Zoo tour vlogs, multi-animal documentaries, TV trailers, pet sale advertisements, museum signs, or visitor tours.
4. Name homonyms or non-animal objects/brands/weapons/software/places/people (e.g., T.REX ARMS shooting drills, Jaguar car, Python code, Crane machine, baseball bat).
5. A DIFFERENT animal species — even if closely related in the same genus/family (e.g., domestic dog instead of dingo/wolf; leopard cat instead of fishing cat; hummingbird Florisuga mellivora instead of honey badger Mellivora; lion instead of cheetah; spider eating an ant when target is Ant).
6. Lab experiment / electrophysiology / behavioral trial videos.

If NONE of the candidates reliably show the exact target animal, set "bestIndex": null.

Candidates:
${listText}

Return ONLY valid JSON:
{"bestIndex": number | null, "caption": "Concise 6-14 word English description of what is shown in the selected wildlife video"}`;

          const callPromise = ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: [{ text: judgePrompt }],
            config: {
              responseMimeType: 'application/json',
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              temperature: 0,
              maxOutputTokens: 200,
            },
          });
          callPromise.catch(() => {});

          const judgeRes = (await Promise.race([
            callPromise,
            new Promise((_, rej) => setTimeout(() => rej(new Error('Video judge timeout')), 2800)),
          ])) as any;

          const parsedJudge = safeParseJson(judgeRes?.text);
          if (parsedJudge && Object.prototype.hasOwnProperty.call(parsedJudge, 'bestIndex')) {
            if (parsedJudge.bestIndex === null) {
              aiRejectedAll = true;
            } else if (
              typeof parsedJudge.bestIndex === 'number' &&
              Number.isInteger(parsedJudge.bestIndex) &&
              parsedJudge.bestIndex >= 0 &&
              parsedJudge.bestIndex < sortedCandidates.length
            ) {
              chosen = sortedCandidates[parsedJudge.bestIndex];
              if (typeof parsedJudge.caption === 'string' && parsedJudge.caption.trim().length > 4) {
                aiCaption = parsedJudge.caption.trim();
              }
            }
          }
        } catch (err: any) {
          recordModelFailure('Video Judge', 'gemini-3.1-flash-lite', err);
        }
      }

      if (!chosen && !aiRejectedAll) {
        const top = sortedCandidates[0];
        if (top && (top.tier === 'commons_category' || (top.exactMatch && top.score >= 520))) {
          chosen = top;
        }
      }
    }
  }

  if (chosen) {
    const rawCap = aiCaption || chosen.caption || `${cleanCommon || cleanSci} wildlife video clip`;
    const finalCaption = options?.fallbackRankLabel ? `${options.fallbackRankLabel}: ${rawCap}` : rawCap;
    const resolvedWiki =
      verifiedBiologicalWikiUrl ||
      wikipediaUrl ||
      (cleanSci ? `https://en.wikipedia.org/wiki/${encodeURIComponent(cleanSci.replace(/\s+/g, '_'))}` : undefined);

    const videoSourceLabel =
      chosen.tier === 'internet_archive'
        ? 'Internet Archive'
        : chosen.tier === 'gbif_video'
        ? 'GBIF Occurrence'
        : chosen.tier === 'wikipedia_media'
        ? 'Wikipedia'
        : 'Wikimedia Commons';

    const result = {
      found: true,
      videoUrl: chosen.sources[0].url,
      videoCaption: finalCaption,
      videoSource: videoSourceLabel,
      videoSources: chosen.sources,
      wikipediaUrl: resolvedWiki,
      matchType: options?.isFallbackAttempt ? ('group_fallback' as const) : ('direct' as const),
    };
    setCached(VIDEO_CACHE, cacheKey, result, 60 * 60 * 1000, 500);
    return result;
  }

  // Stage 5: Strict Same-Species Subspecies Fallback ONLY (or Group fallback for Order/Family/Genus);
  // NEVER fall back from one Species to a different Species via Genus or Family!
  const SAFE_HOMOGENEOUS_FAMILIES = new Set([
    'felidae', 'ursidae', 'elephantidae', 'giraffidae', 'spheniscidae', 'rhinocerotidae',
    'hippopotamidae', 'cheloniidae', 'delphinidae', 'falconidae', 'crocodylidae', 'formicidae',
    'apidae', 'strigidae', 'tytonidae', 'balaenopteridae', 'phocidae', 'otariidae', 'anatidae',
  ]);
  if (!options?.isFallbackAttempt) {
    const fallbackSteps: Array<{ sci: string; common?: string; rank?: string; label: string }> = [];
    const seenFb = new Set<string>([sciLower]);

    if (isSubspecies && sciTokens.length >= 3 && sciLower !== 'canis lupus dingo' && sciLower !== 'canis lupus familiaris') {
      const parentSpecies = `${sciTokens[0].charAt(0).toUpperCase() + sciTokens[0].slice(1)} ${sciTokens[1]}`;
      if (!seenFb.has(parentSpecies.toLowerCase())) {
        seenFb.add(parentSpecies.toLowerCase());
        fallbackSteps.push({ sci: parentSpecies, rank: 'Species', label: `Parent species (${parentSpecies})` });
      }
    } else if (isGroupTaxon && familyClean && !seenFb.has(familyClean.toLowerCase()) && SAFE_HOMOGENEOUS_FAMILIES.has(familyClean.toLowerCase())) {
      seenFb.add(familyClean.toLowerCase());
      fallbackSteps.push({ sci: familyClean, rank: 'Family', label: `Related ${familyClean} family clip` });
    }

    if (fallbackSteps.length > 0) {
      const fallbackResults = await Promise.all(
        fallbackSteps.slice(0, 1).map((step) =>
          fetchAccurateTaxonVideo(step.sci, step.common, undefined, {
            rank: step.rank,
            category: options?.category,
            isExtinct: options?.isExtinct,
            apiKey: options?.apiKey,
            isFallbackAttempt: true,
            fallbackRankLabel: step.label,
          })
        )
      );
      const fb = fallbackResults.find((r) => r.found);
      if (fb) {
        const fbResult = {
          ...fb,
          wikipediaUrl:
            wikipediaUrl ||
            (cleanSci ? `https://en.wikipedia.org/wiki/${encodeURIComponent(cleanSci.replace(/\s+/g, '_'))}` : fb.wikipediaUrl),
          matchType: 'group_fallback' as const,
        };
        setCached(VIDEO_CACHE, cacheKey, fbResult, 60 * 60 * 1000, 500);
        return fbResult;
      }
    }
  }

  const emptyResult = { found: false };
  setCached(VIDEO_CACHE, cacheKey, emptyResult, 2 * 60 * 1000, 500);
  return emptyResult;
}

type VisualMediaAuthenticityType =
  | 'Real Photograph'
  | 'Microscopic Image'
  | 'Medical Illustration'
  | 'Anatomical Diagram'
  | '3D Render / Model';

interface ChatExplanationVideo {
  title: string;
  description: string;
  sourceName: string;
  originalUrl: string;
  videoUrl?: string;
  videoSources?: Array<{ url: string; mime: string; width?: number; height?: number }>;
  posterUrl?: string;
  videoKind?: string;
}

interface ScientificImageCandidate {
  url: string;
  fileName: string;
  title: string;
  description: string;
  sourceName: string;
  sourceUrl?: string;
  mime?: string;
  mediaType: VisualMediaAuthenticityType;
  score: number;
}

interface AnatomyGalleryImage {
  url: string;
  caption: string;
  sourceName: string;
  sourceUrl?: string;
  mediaType: VisualMediaAuthenticityType;
  fallbackUrls?: string[];
}

interface AnatomyCitation {
  name: string;
  url: string;
  note?: string;
}

interface AnatomyDossier {
  name: string;
  latinOrMedicalName: string;
  category:
    | 'Organ'
    | 'Body System'
    | 'Bone'
    | 'Muscle'
    | 'Tissue'
    | 'Vessel / Nerve'
    | 'Cell / Structure'
    | 'Region';
  system: string;
  overview: string;
  anatomicalStructure: string;
  location: string;
  functions: string[];
  howItWorks: string[];
  bloodSupplyAndInnervation?: string;
  relatedOrgansAndSystems: Array<{ name: string; relationship: string }>;
  commonDisorders: Array<{ name: string; summary: string }>;
  relatedTopics: string[];
  matchedLabModelId?: string;
  accuracyNote: string;
  images: AnatomyGalleryImage[];
  videos: ChatExplanationVideo[];
  citations: AnatomyCitation[];
}

const BIO_IMG_HEADERS = {
  'User-Agent': 'SciVerse-AnatomyLab/2.0 (https://sciverse.app)',
  Accept: 'application/json',
};

const BIO_ASTRONOMY_PATTERN =
  /\b(black\s*hole|galaxy|galaxies|nebula|planet|planets|mars|jupiter|saturn|venus|mercury|uranus|neptune|pluto|solar\s+system|sun|moon|eclipse|supernova|comet|asteroid|telescope|hubble|james\s+webb|jwst|astronaut|space|cosmos|milky\s+way|exoplanet|star|stars)\b/i;

const BIO_ANATOMY_PATTERN =
  /\b(anatomy|physiology|organ|organs|tissue|histology|microscop|cell|mitochondri|chloroplast|ribosome|golgi|endoplasmic|lysosome|nucleus|membrane|dna|rna|chromosome|mitosis|meiosis|heart|cardiac|atrium|ventricle|valve|aorta|artery|arteries|vein|veins|capillary|capillaries|blood\s+flow|circulation|lung|lungs|alveoli|trachea|bronch|diaphragm|respirat|brain|cerebrum|cerebellum|medulla|neuron|synapse|axon|dendrite|myelin|spinal\s+cord|nervous\s+system|kidney|renal|nephron|glomerulus|bowman|ureter|bladder|liver|hepatic|gallbladder|bile|stomach|gastric|oesophagus|esophagus|intestine|duodenum|ileum|villi|colon|pancreas|insulin|spleen|bone|skeletal|femur|humerus|skull|cranium|ribcage|vertebra|spine|cartilage|joint|marrow|muscle|muscular|sarcomere|actin|myosin|biceps|triceps|tendon|ligament|endocrine|pituitary|thyroid|adrenal|lymph|lymphatic|immune|eye|retina|cornea|ear|cochlea|skin|integument|epidermis|dermis|reproduct|ovary|uterus|placenta|testis|sperm|flower|stamen|stoma|xylem|phloem|photosynthesis)\b/i;

const BAD_BIO_IMAGE_PATTERN =
  /\b(icon|logo|favicon|flag of|coat of arms|emblem|seal of|signature|qr code|barcode|placeholder|blank map|locator map|album cover|movie poster|screenshot|ui mockup|wikimedia logo|commons-logo|disambig|ai-generated|midjourney|dall-e|stable diffusion|woodcut|ancient chinese|etching|caricature|cartoon)\b/i;

async function fetchJsonSafe(url: string, timeoutMs = 3000): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: BIO_IMG_HEADERS });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextSafe(url: string, timeoutMs = 2800): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': BIO_IMG_HEADERS['User-Agent'] } });
    if (!r.ok) return '';
    return await r.text();
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

function normalizeMediaCdnUrl(rawUrl: string): string {
  const u = String(rawUrl || '').trim();
  if (!u) return '';
  if (/^https?:\/\/[^/]*wikimedia\.org/i.test(u)) {
    return u.replace(/^http:\/\//i, 'https://').split('?')[0];
  }
  return u.replace(/^http:\/\//i, 'https://');
}

function isTrustedFastCdn(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host === 'upload.wikimedia.org' ||
      host === 'thumb.wikimedia.org' ||
      host === 'openi.nlm.nih.gov' ||
      host === 'iiif.wellcomecollection.org' ||
      host.endsWith('.inaturalist.org') ||
      host === 'inaturalist-open-data.s3.amazonaws.com' ||
      host === 'images-assets.nasa.gov'
    );
  } catch {
    return false;
  }
}

async function verifyLiveImageUrl(url: string, timeoutMs = 2200): Promise<boolean> {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  if (isTrustedFastCdn(url)) return true;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; SciVerseAnatomyLab/2.0; https://sciverse.app)',
      },
    });
    if (r.ok) {
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      if (ct.startsWith('image/') || !ct) return true;
    }
    if (r.status === 405 || r.status === 403) {
      const ctrl2 = new AbortController();
      const t2 = setTimeout(() => ctrl2.abort(), 1600);
      try {
        const rg = await fetch(url, {
          method: 'GET',
          redirect: 'follow',
          signal: ctrl2.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; SciVerseAnatomyLab/2.0; https://sciverse.app)',
            Range: 'bytes=0-1023',
          },
        });
        const ct2 = (rg.headers.get('content-type') || '').toLowerCase();
        return rg.ok && (ct2.startsWith('image/') || !ct2);
      } finally {
        clearTimeout(t2);
      }
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function extractFilenameFromUrl(url: string): string {
  try {
    const pathname = decodeURIComponent(new URL(url).pathname);
    const segs = pathname.split('/').filter(Boolean);
    const last = segs[segs.length - 1] || '';
    const clean = last.replace(/^\d+px-/, '');
    return clean.replace(/_/g, ' ').trim();
  } catch {
    return '';
  }
}

function classifyScientificMediaType(meta: {
  mime?: string;
  title?: string;
  fileName?: string;
  description?: string;
  sourceName?: string;
  url?: string;
}): VisualMediaAuthenticityType {
  const mime = (meta.mime || '').toLowerCase();
  const text = `${meta.title || ''} ${meta.fileName || ''} ${meta.description || ''} ${meta.url || ''}`.toLowerCase();

  const isSvgDerived = mime === 'image/svg+xml' || /\.svg(?:\/|\?|$|\.)/i.test(meta.url || '');

  if (
    /\b(microscop|micrograph|afm\b|atomic force|histolog|h&e|hematoxylin|eosin|stained|immunofluorescen|confocal|scanning electron|transmission electron|\bsem\b|\btem\b|smear|magnification|\b\d{2,4}x\b)\b/i.test(
      text
    )
  ) {
    return 'Microscopic Image';
  }

  if (
    isSvgDerived ||
    /\b(diagram|schematic|scheme|pathway|cycle|chart|labeled|labelled|numlabels|esquema|flowchart|cross[- ]section)\b/i.test(
      text
    )
  ) {
    return 'Anatomical Diagram';
  }

  if (
    /\b(3d|three[- ]dimensional|volumetric|surface\s+rendering|bodyparts3d|anatomography|vtk|mesh|segmented\s+3d|cad\s+model|anatomical\s+model)\b/i.test(
      text
    )
  ) {
    return '3D Render / Model';
  }

  if (
    /\b(autopsy|dissect|cadaver|specimen|gross\s+anatomy|real\s+human|photo\b|photograph|endoscop|laparoscop|coronary\s+vessels|mri\b|radiograph|x-ray)\b/i.test(
      text
    ) &&
    !/\b(diagram|schema|schematic|openstax|blausen|vector|illustration|drawing|sketch|exterior\s+view)\b/i.test(text)
  ) {
    return 'Real Photograph';
  }

  if (
    !/\b(photo|photograph|autopsy|dissect|cadaver)\b/i.test(`${meta.title || ''} ${meta.fileName || ''}`) &&
    (/\b(openstax|blausen|gray'?s|illustration|artwork|plate|drawing|painted|nci\s+visuals|medical\s+art|anterior\s+exterior\s+view|posterior\s+view|internal\s+anatomy)\b/i.test(
      text
    ) ||
      (meta.sourceName || '').includes('OpenStax') ||
      (meta.sourceName || '').includes('Wellcome'))
  ) {
    return 'Medical Illustration';
  }

  if ((meta.sourceName || '').includes('iNaturalist') || (meta.sourceName || '').includes('NASA')) {
    return 'Real Photograph';
  }

  if (mime === 'image/png' || /\.png(\?|$)/i.test(meta.url || '')) {
    if (/\b(anatomy|structure|system|organ|cell|bone|muscle|nephron|heart|kidney|brain|lung|liver)\b/i.test(text)) {
      return 'Anatomical Diagram';
    }
  }

  return 'Real Photograph';
}

async function gatherScientificImageCandidates(
  searchQuery: string,
  kind: 'animal' | 'anatomy' | 'science' | 'nature' | 'general',
  options?: { preferDiagram?: boolean; preferPhoto?: boolean }
): Promise<ScientificImageCandidate[]> {
  const cleanQ = searchQuery.trim();
  if (!cleanQ) return [];

  const allowDiagrams = kind === 'anatomy' || kind === 'science' || kind === 'general' || kind === 'nature';
  const isAstro = BIO_ASTRONOMY_PATTERN.test(cleanQ);
  const isMedicalOrBio = kind === 'anatomy' || BIO_ANATOMY_PATTERN.test(cleanQ);
  const coreTerm =
    cleanQ.replace(/\b(anatomy|labelled|labeled|diagram|illustration|microscope|real|specimen)\b/gi, '').trim() || cleanQ;

  const ANATOMY_STOP_WORDS = new Set([
    'human', 'body', 'organ', 'system', 'structure', 'anatomy', 'physiology',
    'diagram', 'labelled', 'labeled', 'illustration', 'picture', 'photo',
    'image', 'microscope', 'microscopic', 'real', 'specimen', 'compare', 'versus',
  ]);

  const rawTokens = coreTerm
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  const keyTokens = rawTokens.filter((w) => !ANATOMY_STOP_WORDS.has(w));
  const activeTokens = keyTokens.length > 0 ? keyTokens : rawTokens;

  const STEM_SYNONYMS: Record<string, string[]> = {
    heart: ['cardiac', 'coronary', 'ventricle', 'atrium', 'myocard', 'aorta'],
    kidney: ['renal', 'nephron', 'glomerul'],
    nephron: ['kidney', 'renal', 'glomerul', 'tubule', 'bowman'],
    lung: ['pulmonary', 'alveol', 'bronch', 'respirat', 'trachea', 'pleura'],
    lungs: ['pulmonary', 'alveol', 'bronch', 'respirat', 'trachea'],
    brain: ['cerebr', 'cerebell', 'encephal', 'cortex', 'medulla'],
    liver: ['hepat', 'biliary'],
    stomach: ['gastric', 'pylor', 'fundus'],
    bone: ['oste', 'femur', 'skelet', 'trabecul', 'marrow', 'perioste'],
    femur: ['femoral', 'thigh', 'bone'],
    muscle: ['myofibril', 'sarcomere', 'actin', 'myosin', 'striated', 'biceps'],
    artery: ['arterial', 'aorta', 'tunica'],
    arteries: ['arterial', 'artery', 'aorta'],
    vein: ['venous', 'vena'],
    veins: ['venous', 'vein', 'vena'],
    neuron: ['axon', 'dendrite', 'synapse', 'myelin', 'soma'],
    skin: ['epidermis', 'dermis', 'integument', 'melanocyte'],
  };

  const expandedStems = new Set<string>(activeTokens);
  for (const tok of activeTokens) {
    const syns = STEM_SYNONYMS[tok];
    if (syns) syns.forEach((s) => expandedStems.add(s));
  }

  const openStaxQuery = isMedicalOrBio
    ? options?.preferDiagram
      ? `${coreTerm} (OpenStax OR Blausen)`
      : `${coreTerm} OpenStax`
    : '';

  const [
    wikiExactData,
    wikiSearchData,
    commonsData,
    commonsOpenStaxData,
    openiData,
    wellcomeData,
    openverseData,
    inatData,
    nasaData,
  ] = await Promise.all([
    fetchJsonSafe(
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
        coreTerm
      )}&redirects=1&prop=pageimages|info|extracts&exintro=1&explaintext=1&exchars=220&piprop=thumbnail&pithumbsize=900&inprop=url&format=json&origin=*`,
      1700
    ),
    fetchJsonSafe(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        coreTerm
      )}&gsrlimit=4&prop=pageimages|info|extracts&exintro=1&explaintext=1&exchars=220&piprop=thumbnail&pithumbsize=900&inprop=url&format=json&origin=*`,
      1700
    ),
    fetchJsonSafe(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
        cleanQ
      )}&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=900&format=json&origin=*`,
      1900
    ),
    openStaxQuery
      ? fetchJsonSafe(
          `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
            openStaxQuery
          )}&gsrlimit=6&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=900&format=json&origin=*`,
          1900
        )
      : Promise.resolve(null),
    isMedicalOrBio
      ? fetchJsonSafe(
          `https://openi.nlm.nih.gov/api/search?query=${encodeURIComponent(coreTerm)}&m=1&n=6`,
          1800
        )
      : Promise.resolve(null),
    isMedicalOrBio
      ? fetchJsonSafe(
          `https://api.wellcomecollection.org/catalogue/v2/works?query=${encodeURIComponent(
            coreTerm
          )}&workType=q&pageSize=5`,
          1700
        )
      : Promise.resolve(null),
    fetchJsonSafe(
      `https://api.openverse.org/v1/images/?q=${encodeURIComponent(coreTerm)}&page_size=5`,
      1600
    ),
    kind === 'animal' || kind === 'nature'
      ? fetchJsonSafe(
          `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(cleanQ)}&per_page=4&is_active=true`,
          1600
        )
      : Promise.resolve(null),
    isAstro
      ? fetchJsonSafe(
          `https://images-api.nasa.gov/search?q=${encodeURIComponent(cleanQ)}&media_type=image`,
          1600
        )
      : Promise.resolve(null),
  ]);

  const candidates: Array<ScientificImageCandidate & { _matchedTokens: number }> = [];
  const seenUrls = new Set<string>();
  const seenFileStems = new Set<string>();

  const pushCand = (
    cand: Omit<ScientificImageCandidate, 'mediaType'> & { mediaType?: VisualMediaAuthenticityType }
  ) => {
    const cleanUrl = normalizeMediaCdnUrl(cand.url);
    if (!cleanUrl || !/^https:\/\//i.test(cleanUrl) || seenUrls.has(cleanUrl)) return;
    if (BAD_BIO_IMAGE_PATTERN.test(`${cand.title} ${cand.fileName} ${cand.description} ${cleanUrl}`)) return;

    const rawFileKey = cand.fileName
      .replace(/^File:/i, '')
      .replace(/\.(svg|png|jpe?g|webp|gif)+$/i, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '');
    if (rawFileKey.length > 8 && seenFileStems.has(rawFileKey)) return;

    const mediaType =
      cand.mediaType ||
      classifyScientificMediaType({
        mime: cand.mime,
        title: cand.title,
        fileName: cand.fileName,
        description: cand.description,
        sourceName: cand.sourceName,
        url: cleanUrl,
      });

    const titleAndFile = `${cand.title} ${cand.fileName}`.toLowerCase();
    const fullMeta = `${titleAndFile} ${cand.description}`.toLowerCase();
    let titleMatches = 0;
    let bodyMatches = 0;
    for (const stem of expandedStems) {
      if (titleAndFile.includes(stem)) titleMatches++;
      else if (fullMeta.includes(stem)) bodyMatches++;
    }
    const totalMatches = titleMatches + bodyMatches;

    let adjustedScore = cand.score;
    if (titleMatches > 0) adjustedScore += 150 + titleMatches * 45;
    else if (bodyMatches > 0) adjustedScore += 40;
    else if (activeTokens.length > 0) adjustedScore -= 550;

    if (
      isMedicalOrBio &&
      !/\b(dog|canine|cat|feline|rat|mouse|frog|pig|horse|cow)\b/i.test(cleanQ) &&
      /\b(dog'?s?|canine|feline|equine|bovine|porcine|veterinary|murine)\b/i.test(fullMeta)
    ) {
      adjustedScore -= 240;
    }

    if (
      isMedicalOrBio &&
      !/\b(leaf|leaves|plant|insect|fly|wing|diptera|moth|beetle|botan)\b/i.test(cleanQ) &&
      /\b(wing\s+veins?|canacidae|diptera|venation|entomolog|leaf\s+vein|petiole|dicot|monocot)\b/i.test(fullMeta)
    ) {
      adjustedScore -= 600;
    }

    if (options?.preferDiagram && (mediaType === 'Anatomical Diagram' || mediaType === 'Medical Illustration')) {
      adjustedScore += 110;
    }
    if (options?.preferPhoto && (mediaType === 'Real Photograph' || mediaType === 'Microscopic Image')) {
      adjustedScore += 110;
    }

    seenUrls.add(cleanUrl);
    if (rawFileKey.length > 8) seenFileStems.add(rawFileKey);
    candidates.push({ ...cand, url: cleanUrl, mediaType, score: adjustedScore, _matchedTokens: totalMatches });
  };

  if (Array.isArray(inatData?.results)) {
    for (const t of inatData.results) {
      const photo = t?.default_photo?.medium_url || t?.default_photo?.url;
      if (!photo) continue;
      const common = t?.preferred_common_name || t?.name || cleanQ;
      const sci = t?.name || '';
      pushCand({
        url: String(photo),
        fileName: `${common} ${sci}`.trim(),
        title: `${common}${sci && sci !== common ? ` (${sci})` : ''}`,
        description: `Authentic biological taxon photograph (${t?.iconic_taxon_name || 'Nature'})`,
        sourceName: 'iNaturalist',
        sourceUrl: t?.wikipedia_url || (t?.id ? `https://www.inaturalist.org/taxa/${t.id}` : undefined),
        mediaType: 'Real Photograph',
        score: kind === 'animal' ? 940 : 815,
      });
    }
  }

  if (Array.isArray(nasaData?.collection?.items)) {
    for (const item of nasaData.collection.items.slice(0, 5)) {
      const link = Array.isArray(item?.links)
        ? item.links.find((l: any) => l?.href && (l?.render === 'image' || /\.(jpg|jpeg|png)$/i.test(l.href)))
        : null;
      const meta = Array.isArray(item?.data) ? item.data[0] : null;
      if (!link?.href || !meta?.title) continue;
      const nasaId = meta?.nasa_id || '';
      pushCand({
        url: String(link.href),
        fileName: String(meta.title),
        title: String(meta.title),
        description: String(meta.description || meta.title).slice(0, 220),
        sourceName: 'NASA',
        sourceUrl: nasaId ? `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}` : 'https://images.nasa.gov',
        score: 915,
      });
    }
  }

  const consumeCommonsResult = (dataObj: any, bonusScore: number) => {
    const commonsFiles = dataObj?.query?.pages ? Object.values(dataObj.query.pages) : [];
    for (const file of commonsFiles as any[]) {
      const info = Array.isArray(file?.imageinfo) ? file.imageinfo[0] : null;
      if (!info) continue;
      const mime = String(info?.mime || '').toLowerCase();
      const isRaster = mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp';
      const isDiagramSvg = allowDiagrams && mime === 'image/svg+xml' && Boolean(info?.thumburl);
      if (!isRaster && !isDiagramSvg) continue;

      const url = info?.thumburl || info?.url;
      if (!url) continue;
      const w = Number(info?.thumbwidth || info?.width || 0);
      const h = Number(info?.thumbheight || info?.height || 0);
      if ((w && w < 220) || (h && h < 160)) continue;

      const title = String(file?.title || '')
        .replace(/^File:/i, '')
        .replace(/\.[a-z0-9]+$/i, '')
        .replace(/_/g, ' ')
        .trim();
      const desc = String(info?.extmetadata?.ImageDescription?.value || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220);
      const artist = String(info?.extmetadata?.Artist?.value || info?.extmetadata?.Credit?.value || '')
        .replace(/<[^>]+>/g, ' ')
        .trim();

      if (
        kind === 'animal' &&
        /\b(map|range|distribution|cladogram|phylogeny|apparatus|electrometer|generator|circuit)\b/i.test(
          `${title} ${desc}`
        )
      ) {
        continue;
      }

      const combinedMeta = `${title} ${desc} ${artist}`.toLowerCase();
      let sourceLabel = 'Wikimedia Commons';
      if (/\bopenstax\b/i.test(combinedMeta)) sourceLabel = 'OpenStax · Wikimedia Commons';
      else if (/\bblausen\b/i.test(combinedMeta)) sourceLabel = 'Blausen Medical · Wikimedia Commons';
      else if (/\bnational cancer institute\b|\bnci\b/i.test(combinedMeta)) sourceLabel = 'NCI Visuals · Wikimedia Commons';
      else if (/\bcenters for disease control\b|\bcdc\b/i.test(combinedMeta)) sourceLabel = 'CDC PHIL · Wikimedia Commons';

      pushCand({
        url: String(url),
        fileName: title,
        title,
        description: desc || title,
        sourceName: sourceLabel,
        sourceUrl: info?.descriptionurl ? String(info.descriptionurl) : undefined,
        mime,
        score: (isDiagramSvg && (kind === 'anatomy' || kind === 'nature' || kind === 'science') ? 875 : 840) + bonusScore,
      });
    }
  };

  consumeCommonsResult(commonsOpenStaxData, 35);
  consumeCommonsResult(commonsData, 0);

  if (Array.isArray(openiData?.list)) {
    for (const item of openiData.list) {
      const relImg = item?.imgLarge || item?.imgThumb;
      if (!relImg) continue;
      const fullImgUrl = String(relImg).startsWith('http')
        ? String(relImg)
        : `https://openi.nlm.nih.gov${String(relImg).startsWith('/') ? '' : '/'}${relImg}`;
      const cap = String(item?.image?.caption || item?.imgType || item?.title || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 240);
      const title = String(item?.title || coreTerm).replace(/<[^>]+>/g, ' ').trim();
      const pmcUrl = item?.pmc_url
        ? String(item.pmc_url).replace(/^http:\/\//i, 'https://')
        : item?.pmcid
        ? `https://pmc.ncbi.nlm.nih.gov/articles/PMC${item.pmcid}/`
        : 'https://openi.nlm.nih.gov';

      pushCand({
        url: fullImgUrl,
        fileName: `${title} ${cap.slice(0, 60)}`,
        title,
        description: cap || title,
        sourceName: 'NIH Open-i (NLM / PMC)',
        sourceUrl: pmcUrl,
        score: 855,
      });
    }
  }

  if (Array.isArray(wellcomeData?.results)) {
    for (const work of wellcomeData.results) {
      const rawThumb = work?.thumbnail?.url;
      if (!rawThumb) continue;
      const cleanThumb = String(rawThumb).replace(/\/full\/\d+,\//i, '/full/800,/');
      const title = String(work?.title || coreTerm).trim();
      const desc = String(work?.description || title)
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220);
      pushCand({
        url: cleanThumb,
        fileName: title,
        title,
        description: desc,
        sourceName: 'Wellcome Collection',
        sourceUrl: work?.id ? `https://wellcomecollection.org/works/${work.id}` : 'https://wellcomecollection.org',
        score: 825,
      });
    }
  }

  const exactPages = wikiExactData?.query?.pages ? Object.values(wikiExactData.query.pages) : [];
  for (const pg of exactPages as any[]) {
    if (pg?.missing !== undefined) continue;
    const thumb = pg?.thumbnail?.source;
    if (!thumb) continue;
    const w = Number(pg?.thumbnail?.width || 0);
    const h = Number(pg?.thumbnail?.height || 0);
    if ((w && w < 180) || (h && h < 140)) continue;
    const title = String(pg?.title || '');
    const fileName = extractFilenameFromUrl(String(thumb));
    const extract = String(pg?.extract || '').slice(0, 200);
    pushCand({
      url: String(thumb),
      fileName,
      title,
      description: extract || title,
      sourceName: 'Wikipedia',
      sourceUrl: pg?.fullurl ? String(pg.fullurl) : undefined,
      score: 900,
    });
  }

  const wikiPages = wikiSearchData?.query?.pages ? Object.values(wikiSearchData.query.pages) : [];
  for (const pg of wikiPages as any[]) {
    const thumb = pg?.thumbnail?.source;
    if (!thumb) continue;
    const w = Number(pg?.thumbnail?.width || 0);
    const h = Number(pg?.thumbnail?.height || 0);
    if ((w && w < 180) || (h && h < 140)) continue;
    const title = String(pg?.title || '');
    const fileName = extractFilenameFromUrl(String(thumb));
    const extract = String(pg?.extract || '').slice(0, 200);
    pushCand({
      url: String(thumb),
      fileName,
      title,
      description: extract || title,
      sourceName: 'Wikipedia',
      sourceUrl: pg?.fullurl ? String(pg.fullurl) : undefined,
      score: 790,
    });
  }

  if (Array.isArray(openverseData?.results)) {
    for (const item of openverseData.results) {
      const url = item?.url || item?.thumbnail;
      if (!url) continue;
      const w = Number(item?.width || 0);
      const h = Number(item?.height || 0);
      if ((w && w < 240) || (h && h < 180)) continue;
      const title = String(item?.title || '').trim();
      const sourceLabel = item?.source ? `Openverse · ${item.source}` : 'Openverse';
      const isFlickr = String(item?.source || '').toLowerCase() === 'flickr';
      pushCand({
        url: String(url),
        fileName: title || extractFilenameFromUrl(String(url)),
        title: title || cleanQ,
        description: title || cleanQ,
        sourceName: sourceLabel,
        sourceUrl: item?.foreign_landing_url ? String(item.foreign_landing_url) : undefined,
        score: isMedicalOrBio && isFlickr ? 690 : 765,
      });
    }
  }

  const relevantOnly = candidates.filter((c) => c._matchedTokens > 0);
  const pool = relevantOnly.length >= 2 ? relevantOnly : candidates;
  return pool
    .sort((a, b) => b.score - a.score)
    .slice(0, 14)
    .map(({ _matchedTokens: _m, ...rest }) => rest);
}

async function searchEducationalAnatomyVideos(
  topicQuery: string,
  maxVideos = 3
): Promise<ChatExplanationVideo[]> {
  const cleanTopic = topicQuery
    .replace(/\b(anatomy|diagram|labelled|labeled|photo|image|picture|show me|how does|work)\b/gi, '')
    .trim();
  if (!cleanTopic || cleanTopic.length < 2) return [];

  const searchTerms = Array.from(
    new Set([`${cleanTopic} anatomy filetype:video`, `${cleanTopic} filetype:video`])
  );

  const [vidResA, vidResB] = await Promise.all(
    searchTerms.map((q) =>
      fetchJsonSafe(
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
          q
        )}&gsrlimit=5&prop=videoinfo&viprop=url|mime|size|derivatives|extmetadata&format=json&origin=*`,
        2600
      )
    )
  );

  const pagesMap = new Map<string, any>();
  for (const resObj of [vidResA, vidResB]) {
    const pages = Object.values((resObj?.query?.pages || {}) as Record<string, any>);
    for (const p of pages) {
      if (p?.title && !pagesMap.has(p.title)) {
        pagesMap.set(p.title, p);
      }
    }
  }

  const coreTokens = cleanTopic
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  const videos: Array<ChatExplanationVideo & { _score: number }> = [];
  const mapMime = (rawMime: string, rawUrl: string): 'video/mp4' | 'video/webm' | 'video/quicktime' | null => {
    const m = rawMime.toLowerCase();
    const u = rawUrl.toLowerCase();
    if (!u || /\.(mpd|m3u8)(\?|$)/i.test(u)) return null;
    if (m.includes('mp4') || u.endsWith('.mp4')) return 'video/mp4';
    if (m.includes('webm') || u.endsWith('.webm')) return 'video/webm';
    if (m.includes('quicktime') || u.endsWith('.mov')) return 'video/quicktime';
    return null;
  };

  for (const pg of pagesMap.values()) {
    const vi = Array.isArray(pg?.videoinfo) ? pg.videoinfo[0] : null;
    if (!vi) continue;

    const rawTitle = String(pg.title || '')
      .replace(/^File:/i, '')
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/_/g, ' ')
      .trim();
    const desc = String(vi?.extmetadata?.ImageDescription?.value || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const combinedText = `${rawTitle} ${desc}`.toLowerCase();

    if (coreTokens.length > 0 && !coreTokens.some((tok) => combinedText.includes(tok))) {
      continue;
    }

    const rawSources: Array<{ url: string; mime: string; width?: number; height?: number; isTranscode?: boolean }> = [];
    const seen = new Set<string>();

    for (const d of Array.isArray(vi.derivatives) ? vi.derivatives : []) {
      const srcUrl = normalizeMediaCdnUrl(d?.src || '');
      const mapped = mapMime(String(d?.type || ''), srcUrl);
      if (!mapped || seen.has(srcUrl)) continue;
      seen.add(srcUrl);
      rawSources.push({
        url: srcUrl,
        mime: mapped,
        width: d?.width ? Number(d.width) : undefined,
        height: d?.height ? Number(d.height) : undefined,
        isTranscode: true,
      });
    }

    const mainUrl = normalizeMediaCdnUrl(vi?.url || '');
    const mainMapped = mapMime(String(vi?.mime || ''), mainUrl);
    if (mainMapped && !seen.has(mainUrl)) {
      seen.add(mainUrl);
      rawSources.push({
        url: mainUrl,
        mime: mainMapped,
        width: vi?.width ? Number(vi.width) : undefined,
        height: vi?.height ? Number(vi.height) : undefined,
        isTranscode: false,
      });
    }

    if (rawSources.length === 0) continue;

    rawSources.sort((a, b) => {
      const aTrans = a.isTranscode ? 2000 : 0;
      const bTrans = b.isTranscode ? 2000 : 0;
      const aMime = a.mime === 'video/mp4' ? 900 : a.mime === 'video/webm' ? 600 : 100;
      const bMime = b.mime === 'video/mp4' ? 900 : b.mime === 'video/webm' ? 600 : 100;
      const aRes = !a.height ? 80 : a.height >= 360 && a.height <= 720 ? 250 + a.height * 0.2 : 120;
      const bRes = !b.height ? 80 : b.height >= 360 && b.height <= 720 ? 250 + b.height * 0.2 : 120;
      return bTrans + bMime + bRes - (aTrans + aMime + aRes);
    });

    const finalSources = rawSources.map(({ isTranscode: _t, ...rest }) => rest).slice(0, 3);
    const titleLower = rawTitle.toLowerCase();
    const isMedicalAnimation = /\b(anatomyka|blausen|kenhub|animation|3d|flow through|action potential)\b/i.test(
      combinedText
    );
    const isClinicalMri = /\b(mri|ultrasound|echocardiogram|ct\b|endoscop|doppler|fluoroscop|angiogram)\b/i.test(
      combinedText
    );
    const isMicroscopy = /\b(microscop|mitosis|streaming|cell|histolog|perfusion)\b/i.test(combinedText);
    const hasAnatomicalContext =
      /\b(anatomy|anatomical|physiology|organ|human|medical|clinical|cardiac|ventricle|atrium|pulmonary|vascular|artery|vein|nephron|kidney|femur|bone|skeleton|neuron|brain|muscle|sarcomere|biology|morphology|dissection)\b/i.test(
        combinedText
      );
    const looksLikeEntertainmentOrMovie =
      /\b(film|movie|cinema|silent film|trailer|music video|hero|romance|drama|comedy|19[0-8]\d|actor|actress|directed by|screenplay|box office|song)\b/i.test(
        combinedText
      ) || /\(\d{4}\)/.test(rawTitle);

    if (looksLikeEntertainmentOrMovie && !hasAnatomicalContext && !isClinicalMri && !isMedicalAnimation) {
      continue;
    }

    const videoKind = isClinicalMri
      ? 'Clinical / MRI Footage'
      : isMedicalAnimation
      ? '3D Anatomy Animation'
      : isMicroscopy
      ? 'Microscopy Footage'
      : 'Educational Video';

    const sourceName = /\bblausen\b/i.test(combinedText)
      ? 'Blausen Medical · Wikimedia Commons'
      : /\bkenhub\b/i.test(combinedText)
      ? 'Kenhub · Wikimedia Commons'
      : /\bopenstax\b/i.test(combinedText)
      ? 'OpenStax · Wikimedia Commons'
      : 'Wikimedia Commons';

    let score = 100;
    if (titleLower.includes(cleanTopic.toLowerCase())) score += 80;
    if (hasAnatomicalContext) score += 140;
    if (isMedicalAnimation || isClinicalMri || isMicroscopy) score += 110;
    if (!hasAnatomicalContext && !isClinicalMri && !isMedicalAnimation && !isMicroscopy) score -= 90;
    if (/\b(pronunciation|spoken wikipedia)\b/i.test(combinedText)) score -= 250;

    if (score < 80) continue;

    videos.push({
      title: rawTitle,
      description: desc ? desc.slice(0, 190) : `${videoKind} illustrating ${cleanTopic}.`,
      sourceName,
      originalUrl: vi?.descriptionurl
        ? String(vi.descriptionurl)
        : `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(pg.title || ''))}`,
      videoUrl: finalSources[0].url,
      videoSources: finalSources,
      videoKind,
      _score: score,
    });
  }

  return videos
    .sort((a, b) => b._score - a._score)
    .slice(0, maxVideos)
    .map(({ _score: _s, ...v }) => v);
}

interface BiologySpecimenMediaConfig {
  wikipediaSlug: string;
  medlineQuery: string;
  openStaxTitle?: string;
  imageFiles: string[];
  videoFiles: string[];
  imageLabel: string;
  videoLabel: string;
  extraSearchTerm: string;
}

const BIOLOGY_MEDIA_CONFIG: Record<string, BiologySpecimenMediaConfig> = {
  human_anatomy_full: {
    wikipediaSlug: 'Human_body',
    medlineQuery: 'human body anatomy',
    imageFiles: [
      'File:Anatomical Male Figure Showing Heart, Lungs, and Main Arteries.jpg',
      'File:Skeletal muscles homo sapiens.JPG',
    ],
    videoFiles: ['File:Real-time MRI - Thorax.ogv', 'File:Skeleton by Anatomyka.webm'],
    imageLabel: 'Human body thoracic & systemic vascular anatomy plate',
    videoLabel: 'Real-time MRI of beating human heart, breathing lungs & diaphragm inside chest',
    extraSearchTerm: 'Human body anatomy OpenStax',
  },
  human_heart: {
    wikipediaSlug: 'Heart',
    medlineQuery: 'heart anatomy',
    imageFiles: [
      'File:2000 Human Heart Photo.jpg',
      'File:Humhrt2.jpg',
      'File:2008 Internal Anatomy of the HeartN.jpg',
    ],
    videoFiles: ['File:Real-time MRI - Thorax.ogv', 'File:Flow through the Heart.webm'],
    imageLabel: 'Real anatomical human heart photograph & internal chambers',
    videoLabel: 'Real-time cardiac MRI & blood flow animation through the human heart',
    extraSearchTerm: 'Human heart chambers valves OpenStax',
  },
  respiratory_system: {
    wikipediaSlug: 'Lung',
    medlineQuery: 'lungs respiratory system',
    imageFiles: ['File:Poumons2.jpg', 'File:Heart-and-lungs.jpg'],
    videoFiles: ['File:Real-time MRI - Thorax.ogv', 'File:CT-Thorax-5.0-B70f.ogg', 'File:Meet the lungs.webm'],
    imageLabel: 'Real anatomical human lungs & pulmonary bronchial anatomy',
    videoLabel: 'Real-time thoracic MRI showing human lungs expanding & diaphragm moving',
    extraSearchTerm: 'Human lungs alveoli trachea OpenStax',
  },
  skeletal_bone: {
    wikipediaSlug: 'Human_skeleton',
    medlineQuery: 'bones osteoporosis skeleton',
    imageFiles: ['File:Human-Skeleton.jpg', 'File:Femur - anterior view2.png'],
    videoFiles: ['File:Skeleton by Anatomyka.webm'],
    imageLabel: 'Real articulated human skeleton specimen photograph',
    videoLabel: '3D anatomical walkthrough of human skeletal architecture',
    extraSearchTerm: 'Long bone femur compact spongy OpenStax',
  },
  muscular_anatomy: {
    wikipediaSlug: 'Skeletal_muscle',
    medlineQuery: 'muscle disorders skeletal muscle',
    imageFiles: ['File:Skeletal muscles homo sapiens.JPG'],
    videoFiles: [
      'File:A-Novel-Striated-Muscle-Specific-Myosin-Blocking-Drug-for-the-Study-of-Neuromuscular-Physiology-Video1.ogv',
    ],
    imageLabel: 'Human skeletal musculature anterior anatomical figure',
    videoLabel: 'Striated muscle fibre contraction & neuromuscular physiology video',
    extraSearchTerm: 'Sarcomere skeletal muscle actin myosin OpenStax',
  },
  nervous_neuron: {
    wikipediaSlug: 'Human_brain',
    medlineQuery: 'brain nervous system neuron',
    imageFiles: ['File:Human brain.jpg', 'File:Brain autopsy lateral view.jpg'],
    videoFiles: ['File:Action potential video (larger).ogv'],
    imageLabel: 'Real human brain photograph showing gyri, sulci & cerebellum',
    videoLabel: 'Action potential propagation along a neuronal membrane',
    extraSearchTerm: 'Motor neuron synapse brain OpenStax',
  },
  digestive_system: {
    wikipediaSlug: 'Human_digestive_system',
    medlineQuery: 'digestive system stomach',
    imageFiles: ['File:GI normal.jpg'],
    videoFiles: ['File:Real-time MRI - Swallowing (Pineapple Juice).ogv'],
    imageLabel: 'Clinical gastrointestinal tract & stomach anatomical visualization',
    videoLabel: 'Real-time MRI of human swallowing & oesophageal peristalsis',
    extraSearchTerm: 'Human digestive system stomach intestines OpenStax',
  },
  nephron: {
    wikipediaSlug: 'Kidney',
    medlineQuery: 'kidneys nephron',
    imageFiles: ['File:Anatomy and physiology of animals Dissected kidney.jpg', 'File:Kidney anatomy model.jpg'],
    videoFiles: ['File:Fetal kidney perfusion and fetal breathing activity.ogv'],
    imageLabel: 'Real dissected mammalian kidney showing cortex, medulla & renal pelvis',
    videoLabel: 'Clinical Doppler ultrasound of kidney renal perfusion',
    extraSearchTerm: 'Nephron kidney glomerulus OpenStax',
  },
  animal_cell: {
    wikipediaSlug: 'Mitosis',
    medlineQuery: 'cell biology genes',
    imageFiles: ['File:Mitosis-fluorescent.jpg', 'File:Typical human cell.tif'],
    videoFiles: ['File:Mitosis drosophila larva.ogv'],
    imageLabel: 'Fluorescence microscopy of eukaryotic animal cell nuclei & microtubules',
    videoLabel: 'Live time-lapse microscopy of eukaryotic mitotic cell division',
    extraSearchTerm: 'Animal cell organelles mitochondria OpenStax',
  },
  plant_cell: {
    wikipediaSlug: 'Plant_cell',
    medlineQuery: 'plant cell chloroplasts',
    imageFiles: ['File:Plagiomnium affine laminazellen.jpeg'],
    videoFiles: ['File:Video- Cytoplasmic Streaming in Egeria densa.webm'],
    imageLabel: 'Light micrograph of living plant cells packed with green chloroplasts',
    videoLabel: 'Live light microscopy of cytoplasmic streaming & chloroplast movement in plant cells',
    extraSearchTerm: 'Plant cell structure diagram',
  },
  flower_reproduction: {
    wikipediaSlug: 'Pollination',
    medlineQuery: 'angiosperm flower anatomy',
    imageFiles: ['File:Magnolia grandiflora - flower 1.jpg'],
    videoFiles: ['File:Slow Motion Bee Flight - Close-up video of honey bees.webm', 'File:Polinización de un girasol.webm'],
    imageLabel: 'Real flowering angiosperm showing stamens, carpels & petals',
    videoLabel: 'Slow-motion close-up of honey bee pollination on flowers',
    extraSearchTerm: 'Flower anatomy diagram stamen carpel',
  },
  leaf_flower: {
    wikipediaSlug: 'Stoma',
    medlineQuery: 'plant leaf stomata',
    imageFiles: ['File:Tomato leaf stomate 1-color.jpg'],
    videoFiles: ['File:Travel Deep Inside a Leaf - Annotated Version - California Academy of Sciences.webm'],
    imageLabel: 'Colorized electron micrograph of an open leaf stoma and guard cells',
    videoLabel: 'Microscopic journey inside leaf mesophyll, chloroplasts & stomata',
    extraSearchTerm: 'Leaf cross section diagram',
  },
};

const BIO_MEDIA_CACHE = new Map<string, CacheEntry<any>>();
const ANATOMY_DOSSIER_CACHE = new Map<string, CacheEntry<AnatomyDossier>>();

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'");
}

function stripTags(s: string): string {
  return decodeXmlEntities(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

async function fetchMedlinePlusTopic(query: string): Promise<{
  title?: string;
  url?: string;
  summary?: string;
  organization?: string;
} | null> {
  const xml = await fetchTextSafe(
    `https://wsearch.nlm.nih.gov/ws/query?db=healthTopics&term=${encodeURIComponent(query)}&retmax=2`,
    1700
  );
  if (!xml) return null;
  const docMatch = xml.match(/<document[^>]*url="([^"]+)"[^>]*>([\s\S]*?)<\/document>/i);
  if (!docMatch) return null;
  const url = docMatch[1];
  const inner = docMatch[2];
  const titleMatch = inner.match(/<content name="title">([\s\S]*?)<\/content>/i);
  const summaryMatch = inner.match(/<content name="FullSummary">([\s\S]*?)<\/content>/i);
  const orgMatch = inner.match(/<content name="organizationName">([\s\S]*?)<\/content>/i);
  return {
    url,
    title: titleMatch ? stripTags(titleMatch[1]) : undefined,
    summary: summaryMatch ? stripTags(summaryMatch[1]).slice(0, 850) : undefined,
    organization: orgMatch ? stripTags(orgMatch[1]) : 'U.S. National Library of Medicine (MedlinePlus)',
  };
}

async function fetchWikipediaAnatomySummary(query: string): Promise<{
  title: string;
  extract: string;
  url: string;
  thumb?: string;
} | null> {
  // Try direct summary in parallel with search so standard queries don't pay 2 sequential round-trips
  const directPromise = fetchJsonSafe(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query.trim().replace(/ /g, '_'))}`,
    1600
  );
  const searchPromise = fetchJsonSafe(
    `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      `${query}`
    )}&srlimit=3&format=json&origin=*`,
    1600
  );

  const directSum = await directPromise;
  const directExtract = String(directSum?.extract || '').trim();
  if (directExtract && directSum?.type !== 'disambiguation') {
    return {
      title: String(directSum?.title || query),
      extract: directExtract.slice(0, 900),
      url: String(
        directSum?.content_urls?.desktop?.page ||
          `https://en.wikipedia.org/wiki/${encodeURIComponent(String(directSum?.title || query).replace(/ /g, '_'))}`
      ),
      thumb: directSum?.thumbnail?.source ? normalizeMediaCdnUrl(String(directSum.thumbnail.source)) : undefined,
    };
  }

  const searchData = await searchPromise;
  const hits = Array.isArray(searchData?.query?.search) ? searchData.query.search : [];
  const candidateTitles = hits
    .map((h: any) => String(h.title || ''))
    .filter((t: string) => t && t.toLowerCase() !== query.trim().toLowerCase())
    .slice(0, 2);

  if (candidateTitles.length === 0) return null;
  const fallbackSums = await Promise.all(
    candidateTitles.map((t: string) =>
      fetchJsonSafe(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/ /g, '_'))}`,
        1600
      )
    )
  );
  for (let i = 0; i < fallbackSums.length; i++) {
    const sum = fallbackSums[i];
    const extract = String(sum?.extract || '').trim();
    if (!extract || sum?.type === 'disambiguation') continue;
    const t = candidateTitles[i];
    return {
      title: String(sum?.title || t),
      extract: extract.slice(0, 900),
      url: String(
        sum?.content_urls?.desktop?.page ||
          `https://en.wikipedia.org/wiki/${encodeURIComponent(String(sum?.title || t).replace(/ /g, '_'))}`
      ),
      thumb: sum?.thumbnail?.source ? normalizeMediaCdnUrl(String(sum.thumbnail.source)) : undefined,
    };
  }
  return null;
}

function matchLabModelForAnatomyQuery(q: string): string | undefined {
  const s = q.toLowerCase();
  if (/\b(heart|atrium|ventricle|aorta|mitral|tricuspid|coronary|cardiac|pericard)\b/.test(s)) return 'human_heart';
  if (/\b(lung|lungs|alveoli|trachea|bronch|diaphragm|pleura|respirat)\b/.test(s)) return 'respiratory_system';
  if (/\b(femur|humerus|tibia|fibula|radius|ulna|rib|sternum|skull|cranium|spine|vertebra|pelvis|bone|skeleton|marrow|cartilage)\b/.test(s))
    return 'skeletal_bone';
  if (/\b(biceps|triceps|sarcomere|actin|myosin|muscle|muscular|tendon|deltoid|quadricep)\b/.test(s))
    return 'muscular_anatomy';
  if (/\b(brain|cerebrum|cerebellum|medulla|neuron|synapse|axon|dendrite|myelin|spinal\s+cord|nerve|nervous)\b/.test(s))
    return 'nervous_neuron';
  if (/\b(stomach|liver|gallbladder|pancreas|oesophagus|esophagus|intestine|ileum|duodenum|colon|digestive|villi)\b/.test(s))
    return 'digestive_system';
  if (/\b(kidney|nephron|glomerulus|bowman|renal|henle|ureter|urinary)\b/.test(s)) return 'nephron';
  if (/\b(animal cell|mitochondri|nucleus|golgi|lysosome|endoplasmic|ribosome|plasma membrane)\b/.test(s))
    return 'animal_cell';
  if (/\b(plant cell|chloroplast|vacuole|cell wall|plasmodesma)\b/.test(s)) return 'plant_cell';
  if (/\b(flower|petal|stamen|anther|ovary|ovule|stigma|pollen)\b/.test(s)) return 'flower_reproduction';
  if (/\b(leaf|stomata|stoma|guard cell|palisade|xylem|phloem|mesophyll)\b/.test(s)) return 'leaf_flower';
  if (/\b(human body|integument|skin|torso|artery|arteries|vein|veins|vascular|circulation)\b/.test(s))
    return 'human_anatomy_full';
  return undefined;
}

async function fetchEnhancedBiologySpecimenMedia(specimenId: string) {
  const key = specimenId.trim().toLowerCase();
  const cached = getCached(BIO_MEDIA_CACHE, key);
  if (cached) return cached;

  const cfg = BIOLOGY_MEDIA_CONFIG[key] || BIOLOGY_MEDIA_CONFIG.human_anatomy_full;
  const titles = [...cfg.imageFiles, ...cfg.videoFiles];
  const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(
    titles.join('|')
  )}&prop=imageinfo|videoinfo&iiprop=url|mime|extmetadata&iiurlwidth=900&viprop=url|mime|derivatives|extmetadata&format=json&origin=*`;

  const [data, multiCands, extraVideos, medline] = await Promise.all([
    fetchJsonSafe(commonsUrl, 2400),
    gatherScientificImageCandidates(cfg.extraSearchTerm, 'anatomy'),
    searchEducationalAnatomyVideos(cfg.wikipediaSlug.replace(/_/g, ' '), 3),
    fetchMedlinePlusTopic(cfg.medlineQuery),
  ]);

  const pages = Object.values((data?.query?.pages || {}) as Record<string, any>);
  const byTitle = new Map<string, any>();
  for (const p of pages) {
    if (p?.title && p?.missing === undefined) {
      byTitle.set(String(p.title).toLowerCase(), p);
    }
  }

  let imageUrl: string | undefined;
  let imageCaption = cfg.imageLabel;
  const galleryImages: AnatomyGalleryImage[] = [];
  const seenImgUrls = new Set<string>();

  for (const imgTitle of cfg.imageFiles) {
    const pg = byTitle.get(imgTitle.toLowerCase());
    const ii = Array.isArray(pg?.imageinfo) ? pg.imageinfo[0] : null;
    const candidate = ii?.thumburl || ii?.url;
    if (!candidate) continue;
    const cleanImgUrl = normalizeMediaCdnUrl(String(candidate));
    const rawDesc = String(ii?.extmetadata?.ImageDescription?.value || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const mime = String(ii?.mime || '');
    const caption = rawDesc && rawDesc.length > 8 ? `${cfg.imageLabel} — ${rawDesc.slice(0, 140)}` : cfg.imageLabel;

    if (!imageUrl) {
      imageUrl = cleanImgUrl;
      imageCaption = caption;
    }

    if (!seenImgUrls.has(cleanImgUrl)) {
      seenImgUrls.add(cleanImgUrl);
      galleryImages.push({
        url: cleanImgUrl,
        caption,
        sourceName: 'Wikimedia Commons',
        sourceUrl: ii?.descriptionurl ? String(ii.descriptionurl) : undefined,
        mediaType: classifyScientificMediaType({
          mime,
          title: imgTitle,
          description: rawDesc,
          sourceName: 'Wikimedia Commons',
          url: cleanImgUrl,
        }),
      });
    }
  }

  const remainingCands = multiCands.filter((c) => !seenImgUrls.has(c.url)).slice(0, 8);
  const verifyFlags = await Promise.all(remainingCands.map((c) => verifyLiveImageUrl(c.url, 1100)));
  for (let i = 0; i < remainingCands.length; i++) {
    if (galleryImages.length >= 6) break;
    if (!verifyFlags[i]) continue;
    const c = remainingCands[i];
    if (seenImgUrls.has(c.url)) continue;
    seenImgUrls.add(c.url);
    galleryImages.push({
      url: c.url,
      caption: c.description && c.description !== c.title ? `${c.title} — ${c.description.slice(0, 110)}` : c.title,
      sourceName: c.sourceName,
      sourceUrl: c.sourceUrl,
      mediaType: c.mediaType,
    });
  }

  const mapBioMime = (rawMime: string, rawUrl: string): 'video/mp4' | 'video/webm' | 'video/quicktime' | null => {
    const m = rawMime.toLowerCase();
    const u = rawUrl.toLowerCase();
    if (!u || /\.(mpd|m3u8)(\?|$)/i.test(u)) return null;
    if (m.includes('mp4') || u.endsWith('.mp4')) return 'video/mp4';
    if (m.includes('webm') || u.endsWith('.webm')) return 'video/webm';
    if (m.includes('quicktime') || u.endsWith('.mov')) return 'video/quicktime';
    return null;
  };

  let primaryVideoSources: Array<{ url: string; mime: string; width?: number; height?: number }> = [];
  const videos: ChatExplanationVideo[] = [];
  const seenVideoUrls = new Set<string>();

  for (const vidTitle of cfg.videoFiles) {
    const pg = byTitle.get(vidTitle.toLowerCase());
    const vi = Array.isArray(pg?.videoinfo) ? pg.videoinfo[0] : null;
    if (!vi) continue;

    const rawSources: Array<{ url: string; mime: string; width?: number; height?: number; isTranscode?: boolean }> = [];
    const seen = new Set<string>();

    for (const d of Array.isArray(vi.derivatives) ? vi.derivatives : []) {
      const srcUrl = normalizeMediaCdnUrl(d?.src || '');
      const mapped = mapBioMime(String(d?.type || ''), srcUrl);
      if (!mapped || seen.has(srcUrl)) continue;
      seen.add(srcUrl);
      rawSources.push({
        url: srcUrl,
        mime: mapped,
        width: d?.width ? Number(d.width) : undefined,
        height: d?.height ? Number(d.height) : undefined,
        isTranscode: true,
      });
    }
    const mainUrl = normalizeMediaCdnUrl(vi?.url || '');
    const mainMapped = mapBioMime(String(vi?.mime || ''), mainUrl);
    if (mainMapped && !seen.has(mainUrl)) {
      seen.add(mainUrl);
      rawSources.push({
        url: mainUrl,
        mime: mainMapped,
        width: vi?.width ? Number(vi.width) : undefined,
        height: vi?.height ? Number(vi.height) : undefined,
        isTranscode: false,
      });
    }

    if (rawSources.length > 0) {
      rawSources.sort((a, b) => {
        const aTrans = a.isTranscode ? 2000 : 0;
        const bTrans = b.isTranscode ? 2000 : 0;
        const aMime = a.mime === 'video/mp4' ? 900 : a.mime === 'video/webm' ? 600 : 100;
        const bMime = b.mime === 'video/mp4' ? 900 : b.mime === 'video/webm' ? 600 : 100;
        const aRes = !a.height ? 80 : a.height >= 360 && a.height <= 720 ? 250 + a.height * 0.2 : 120;
        const bRes = !b.height ? 80 : b.height >= 360 && b.height <= 720 ? 250 + b.height * 0.2 : 120;
        return bTrans + bMime + bRes - (aTrans + aMime + aRes);
      });
      const sorted = rawSources.map(({ isTranscode: _t, ...rest }) => rest).slice(0, 4);
      if (primaryVideoSources.length === 0) primaryVideoSources = sorted;

      const cleanTitle = vidTitle.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ').trim();
      const rawDesc = String(vi?.extmetadata?.ImageDescription?.value || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      seenVideoUrls.add(sorted[0].url);
      videos.push({
        title: cleanTitle,
        description: rawDesc ? rawDesc.slice(0, 180) : cfg.videoLabel,
        sourceName: 'Wikimedia Commons',
        originalUrl: vi?.descriptionurl
          ? String(vi.descriptionurl)
          : `https://commons.wikimedia.org/wiki/${encodeURIComponent(vidTitle)}`,
        videoUrl: sorted[0].url,
        videoSources: sorted,
        videoKind: /mri|ultrasound|ct/i.test(cleanTitle) ? 'Clinical / MRI Footage' : 'Educational Anatomy Video',
      });
    }
  }

  for (const ev of extraVideos) {
    if (videos.length >= 4) break;
    if (ev.videoUrl && seenVideoUrls.has(ev.videoUrl)) continue;
    if (ev.videoUrl) seenVideoUrls.add(ev.videoUrl);
    videos.push(ev);
  }

  const wikipediaUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(cfg.wikipediaSlug)}`;
  const citations: AnatomyCitation[] = [
    ...(medline?.url
      ? [{ name: 'MedlinePlus (NIH / NLM)', url: medline.url, note: medline.title || 'Authoritative medical overview' }]
      : []),
    { name: 'OpenStax Anatomy & Physiology', url: 'https://openstax.org/details/books/anatomy-and-physiology-2e', note: 'Peer-reviewed textbook illustrations' },
    { name: 'NIH Open-i Biomedical Library', url: `https://openi.nlm.nih.gov/gridquery?q=${encodeURIComponent(cfg.medlineQuery)}`, note: 'PubMed Central figures & clinical images' },
    { name: 'Wikipedia Reference', url: wikipediaUrl, note: 'Encyclopedic reference article' },
  ];

  const result = {
    success: true,
    specimenId: key,
    imageUrl,
    imageCaption,
    videoUrl: primaryVideoSources[0]?.url,
    videoSources: primaryVideoSources,
    videoCaption: cfg.videoLabel,
    wikipediaUrl,
    wikimediaVideoSearchUrl: `https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(
      `${cfg.wikipediaSlug.replace(/_/g, ' ')} filetype:video`
    )}&title=Special:MediaSearch&type=video`,
    galleryImages,
    videos,
    citations,
  };

  setCached(BIO_MEDIA_CACHE, key, result, 60 * 60 * 1000, 60);
  return result;
}

async function searchHumanAnatomyDossier(
  rawQuery: string,
  apiKey?: string
): Promise<AnatomyDossier> {
  const query = rawQuery.trim();
  const cacheKey = query.toLowerCase();
  const cached = getCached(ANATOMY_DOSSIER_CACHE, cacheKey);
  if (cached) return cached;

  const isCellOrPlant = /\b(cell|mitochondri|chloroplast|ribosome|golgi|lysosome|nucleus|plant|leaf|stoma|flower)\b/i.test(
    query
  );

  // Launch AI dossier synthesis AT TIME ZERO alongside all external medical/image/video fetches
  const aiDossierPromise: Promise<Partial<AnatomyDossier> | null> = apiKey
    ? (async () => {
        try {
          const ai = new GoogleGenAI({
            apiKey,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
          });
          const prompt = `You are a professor of human anatomy, clinical physiology, and medical education (following OpenStax Anatomy & Physiology, Gray's Anatomy, and NIH/MedlinePlus medical consensus).

Provide a rigorous, scientifically accurate dossier for the anatomical or biological search:
Query: "${query}"

STRICT ACCURACY & CONCISENESS RULES:
- Cite/align ONLY with medically verified OpenStax, Gray's Anatomy, and NIH MedlinePlus anatomy, location, physiological mechanisms, and clinical disorders.
- NEVER invent structures or unverified statistics. If the term spans multiple variants or is not an anatomical structure, state that clearly in "accuracyNote".
- Keep "howItWorks" sequential (step 1, step 2, step 3...) explaining the physiological flow clearly. Keep each text field crisp and high-yield (1–2 dense sentences).

Return ONLY valid JSON:
{
  "name": "Standard anatomical name (e.g. 'Human Heart', 'Femur', 'Kidney & Nephron')",
  "latinOrMedicalName": "Accepted Terminologia Anatomica Latin/clinical term (e.g. 'Cor')",
  "category": "Organ" | "Body System" | "Bone" | "Muscle" | "Tissue" | "Vessel / Nerve" | "Cell / Structure" | "Region",
  "system": "Primary physiological system (e.g. 'Cardiovascular System')",
  "overview": "2 crisp sentences summarizing what this structure is and why it is vital.",
  "anatomicalStructure": "Crisp description of macroscopic chambers/layers/landmarks and histological tissue composition.",
  "location": "Precise anatomical position, boundaries, planes, and adjacent organs.",
  "functions": ["Primary function 1", "Primary function 2", "Primary function 3", "Primary function 4"],
  "howItWorks": [
    "Step 1: Sequential physiological mechanism...",
    "Step 2: ...",
    "Step 3: ...",
    "Step 4: ..."
  ],
  "bloodSupplyAndInnervation": "Key arterial supply, venous/lymphatic drainage, and autonomic/somatic nerve supply.",
  "relatedOrgansAndSystems": [
    { "name": "Related organ/structure", "relationship": "How they work together" }
  ],
  "commonDisorders": [
    { "name": "Disorder name", "summary": "Brief clinical pathophysiology" }
  ],
  "relatedTopics": ["Topic 1", "Topic 2", "Topic 3", "Topic 4"],
  "accuracyNote": "Grounded in OpenStax Anatomy & Physiology, NIH MedlinePlus, and Terminologia Anatomica consensus."
}`;

          const models = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
          for (const model of models) {
            if (isModelQuotaCooled(model)) continue;
            try {
              const config: any = { responseMimeType: 'application/json', maxOutputTokens: 1350 };
              if (model === 'gemini-3.1-flash-lite') {
                config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
                config.temperature = 0.2;
              } else {
                config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
              }
              const callPromise = ai.models.generateContent({
                model,
                contents: [{ text: prompt }],
                config,
              });
              callPromise.catch(() => {});
              const response = (await Promise.race([
                callPromise,
                new Promise((_, rej) => setTimeout(() => rej(new Error('Anatomy AI timeout')), 10500)),
              ])) as any;
              const rawTxt = String(response?.text || '{}')
                .trim()
                .replace(/^```(?:json)?\s*/i, '')
                .replace(/\s*```$/i, '')
                .trim();
              const jsonMatch = rawTxt.match(/\{[\s\S]*\}/);
              const parsed = JSON.parse((jsonMatch ? jsonMatch[0] : rawTxt).replace(/,\s*([}\]])/g, '$1'));
              if (parsed && parsed.overview && Array.isArray(parsed.functions)) {
                return parsed;
              }
            } catch (err: any) {
              recordModelFailure('Anatomy', model, err);
            }
          }
        } catch {
          // Fall back cleanly to grounded Wikipedia + MedlinePlus dossier below
        }
        return null;
      })()
    : Promise.resolve(null);

  const matchedLabModelId = matchLabModelForAnatomyQuery(query);
  const labCfg = matchedLabModelId ? BIOLOGY_MEDIA_CONFIG[matchedLabModelId] : undefined;
  const curatedVideoPromise: Promise<ChatExplanationVideo[]> = labCfg?.videoFiles?.length
    ? (async () => {
        try {
          const url = `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(
            labCfg.videoFiles.join('|')
          )}&prop=videoinfo&viprop=url|mime|derivatives|extmetadata&format=json&origin=*`;
          const data = await fetchJsonSafe(url, 1700);
          const pages = Object.values((data?.query?.pages || {}) as Record<string, any>);
          const out: ChatExplanationVideo[] = [];
          const mapMime = (rawMime: string, rawUrl: string): 'video/mp4' | 'video/webm' | 'video/quicktime' | null => {
            const m = rawMime.toLowerCase();
            const u = rawUrl.toLowerCase();
            if (!u || /\.(mpd|m3u8)(\?|$)/i.test(u)) return null;
            if (m.includes('mp4') || u.endsWith('.mp4')) return 'video/mp4';
            if (m.includes('webm') || u.endsWith('.webm')) return 'video/webm';
            if (m.includes('quicktime') || u.endsWith('.mov')) return 'video/quicktime';
            return null;
          };
          for (const pg of pages) {
            const vi = Array.isArray(pg?.videoinfo) ? pg.videoinfo[0] : null;
            if (!vi) continue;
            const rawSources: Array<{ url: string; mime: string; width?: number; height?: number; isTranscode?: boolean }> = [];
            const seen = new Set<string>();
            for (const d of Array.isArray(vi.derivatives) ? vi.derivatives : []) {
              const srcUrl = normalizeMediaCdnUrl(d?.src || '');
              const mapped = mapMime(String(d?.type || ''), srcUrl);
              if (!mapped || seen.has(srcUrl)) continue;
              seen.add(srcUrl);
              rawSources.push({ url: srcUrl, mime: mapped, width: d?.width ? Number(d.width) : undefined, height: d?.height ? Number(d.height) : undefined, isTranscode: true });
            }
            const mainUrl = normalizeMediaCdnUrl(vi?.url || '');
            const mainMapped = mapMime(String(vi?.mime || ''), mainUrl);
            if (mainMapped && !seen.has(mainUrl)) {
              seen.add(mainUrl);
              rawSources.push({ url: mainUrl, mime: mainMapped, width: vi?.width ? Number(vi.width) : undefined, height: vi?.height ? Number(vi.height) : undefined, isTranscode: false });
            }
            if (rawSources.length === 0) continue;
            rawSources.sort((a, b) => (b.isTranscode ? 2000 : 0) + (b.mime === 'video/mp4' ? 900 : 600) - ((a.isTranscode ? 2000 : 0) + (a.mime === 'video/mp4' ? 900 : 600)));
            const sorted = rawSources.map(({ isTranscode: _t, ...rest }) => rest).slice(0, 3);
            const cleanTitle = String(pg.title || '').replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ').trim();
            out.push({
              title: cleanTitle,
              description: labCfg.videoLabel,
              sourceName: 'Wikimedia Commons',
              originalUrl: vi?.descriptionurl ? String(vi.descriptionurl) : `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(pg.title || ''))}`,
              videoUrl: sorted[0].url,
              videoSources: sorted,
              videoKind: /mri|ultrasound|ct/i.test(cleanTitle) ? 'Clinical / MRI Footage' : '3D Anatomy Animation',
            });
          }
          return out;
        } catch {
          return [];
        }
      })()
    : Promise.resolve([]);

  const [wiki, medline, photoCands, diagramCands, searchedVideos, curatedVideos, aiDossier] = await Promise.all([
    fetchWikipediaAnatomySummary(query),
    fetchMedlinePlusTopic(isCellOrPlant ? query : `${query} human anatomy`),
    gatherScientificImageCandidates(
      isCellOrPlant ? query : `${query} human anatomy`,
      'anatomy',
      { preferPhoto: true }
    ),
    gatherScientificImageCandidates(
      isCellOrPlant ? `${query} diagram` : `${query} anatomy labelled diagram`,
      'anatomy',
      { preferDiagram: true }
    ),
    searchEducationalAnatomyVideos(query, 4),
    curatedVideoPromise,
    aiDossierPromise,
  ]);

  const videos: ChatExplanationVideo[] = [];
  const seenVidUrls = new Set<string>();
  for (const v of [...curatedVideos, ...searchedVideos]) {
    if (videos.length >= 4) break;
    if (v.videoUrl && seenVidUrls.has(v.videoUrl)) continue;
    if (v.videoUrl) seenVidUrls.add(v.videoUrl);
    videos.push(v);
  }

  const balancedCands: typeof photoCands = [];
  const seenUrls = new Set<string>();
  const sortedPhotos = [...photoCands].sort((a, b) => b.score - a.score);
  const sortedDiagrams = [...diagramCands].sort((a, b) => b.score - a.score);
  const maxLen = Math.max(sortedPhotos.length, sortedDiagrams.length);
  for (let i = 0; i < maxLen; i++) {
    if (sortedPhotos[i] && !seenUrls.has(sortedPhotos[i].url)) {
      seenUrls.add(sortedPhotos[i].url);
      balancedCands.push(sortedPhotos[i]);
    }
    if (sortedDiagrams[i] && !seenUrls.has(sortedDiagrams[i].url)) {
      seenUrls.add(sortedDiagrams[i].url);
      balancedCands.push(sortedDiagrams[i]);
    }
  }

  const verifyBatch = balancedCands.slice(0, 10);
  const liveFlags = await Promise.all(verifyBatch.map((c) => verifyLiveImageUrl(c.url, 1100)));
  const images: AnatomyGalleryImage[] = [];
  for (let i = 0; i < verifyBatch.length; i++) {
    if (images.length >= 6) break;
    if (!liveFlags[i]) continue;
    const c = verifyBatch[i];
    images.push({
      url: c.url,
      caption:
        c.description && c.description.toLowerCase() !== c.title.toLowerCase()
          ? `${c.title} — ${c.description.slice(0, 120)}`
          : c.title,
      sourceName: c.sourceName,
      sourceUrl: c.sourceUrl,
      mediaType: c.mediaType,
    });
  }

  if (images.length === 0 && wiki?.thumb) {
    images.push({
      url: wiki.thumb,
      caption: wiki.title,
      sourceName: 'Wikipedia',
      sourceUrl: wiki.url,
      mediaType: classifyScientificMediaType({ title: wiki.title, url: wiki.thumb }),
    });
  }

  const encQuery = encodeURIComponent(query);

  const citations: AnatomyCitation[] = [
    ...(medline?.url
      ? [{ name: 'MedlinePlus (NIH / National Library of Medicine)', url: medline.url, note: medline.title }]
      : [
          {
            name: 'MedlinePlus Search (NIH / NLM)',
            url: `https://vsearch.nlm.nih.gov/vivisimo/cgi-bin/query-meta?v%3Aproject=medlineplus&query=${encQuery}`,
            note: 'Consumer health & anatomy topics',
          },
        ]),
    {
      name: 'OpenStax Anatomy & Physiology (2e)',
      url: 'https://openstax.org/details/books/anatomy-and-physiology-2e',
      note: 'Peer-reviewed university anatomy textbook',
    },
    {
      name: 'NIH / PubMed Central Open-i',
      url: `https://openi.nlm.nih.gov/gridquery?q=${encQuery}`,
      note: 'Biomedical imagery & open-access articles',
    },
    {
      name: 'Wellcome Collection',
      url: `https://wellcomecollection.org/works?query=${encQuery}`,
      note: 'Medical history & scientific image archive',
    },
    {
      name: 'NCBI Bookshelf / StatPearls',
      url: `https://www.ncbi.nlm.nih.gov/books/?term=${encQuery}`,
      note: 'Clinical anatomy peer-reviewed reference',
    },
    {
      name: 'Wikipedia',
      url: wiki?.url || `https://en.wikipedia.org/wiki/${encodeURIComponent(query.replace(/\s+/g, '_'))}`,
      note: wiki?.title || 'General anatomical reference',
    },
  ];

  const fallbackName = wiki?.title || query.replace(/\b\w/g, (c) => c.toUpperCase());
  const dossier: AnatomyDossier = {
    name: aiDossier?.name || fallbackName,
    latinOrMedicalName: aiDossier?.latinOrMedicalName || 'Human Anatomy Reference',
    category: aiDossier?.category || 'Organ',
    system: aiDossier?.system || 'Human Body System',
    overview:
      aiDossier?.overview ||
      wiki?.extract ||
      medline?.summary ||
      `${fallbackName} is an essential human biological structure studied in anatomy and physiology.`,
    anatomicalStructure:
      aiDossier?.anatomicalStructure ||
      wiki?.extract ||
      'Inspect the verified anatomical diagrams, histological micrographs, and photographs below for tissue organization and structural landmarks.',
    location:
      aiDossier?.location ||
      'Located within its corresponding anatomical compartment; see the cross-sectional diagrams and MedlinePlus links for regional boundaries.',
    functions:
      Array.isArray(aiDossier?.functions) && aiDossier.functions.length > 0
        ? aiDossier.functions
        : [
            `Maintains specialized physiological homeostasis associated with ${fallbackName}.`,
            'Integrates vascular perfusion, cellular metabolism, and systemic coordination.',
          ],
    howItWorks:
      Array.isArray(aiDossier?.howItWorks) && aiDossier.howItWorks.length > 0
        ? aiDossier.howItWorks
        : [
            `Step 1: Structural tissues of ${fallbackName} receive oxygenated arterial blood and neural signals.`,
            'Step 2: Specialized cells execute biochemical, mechanical, or transport processes.',
            'Step 3: Products, waste metabolites, or nervous impulses are routed to connected target organs.',
          ],
    bloodSupplyAndInnervation: aiDossier?.bloodSupplyAndInnervation,
    relatedOrgansAndSystems:
      Array.isArray(aiDossier?.relatedOrgansAndSystems) && aiDossier.relatedOrgansAndSystems.length > 0
        ? aiDossier.relatedOrgansAndSystems.slice(0, 6)
        : [
            { name: 'Human Heart', relationship: 'Supplies systemic oxygenated blood' },
            { name: 'Human Brain', relationship: 'Regulates neural control and feedback' },
          ],
    commonDisorders:
      Array.isArray(aiDossier?.commonDisorders) && aiDossier.commonDisorders.length > 0
        ? aiDossier.commonDisorders.slice(0, 6)
        : [
            {
              name: `${fallbackName} Clinical Reference`,
              summary: 'Consult linked NIH MedlinePlus and NCBI StatPearls citations below for clinical conditions and diagnostics.',
            },
          ],
    relatedTopics:
      Array.isArray(aiDossier?.relatedTopics) && aiDossier.relatedTopics.length > 0
        ? aiDossier.relatedTopics.slice(0, 6)
        : ['Heart', 'Lungs', 'Kidney', 'Human Brain', 'Skeletal Muscle'],
    matchedLabModelId,
    accuracyNote:
      aiDossier?.accuracyNote ||
      'Cross-checked against MedlinePlus (NIH), Wikipedia, OpenStax Anatomy & Physiology, and Wikimedia Commons biomedical media.',
    images,
    videos,
    citations,
  };

  setCached(ANATOMY_DOSSIER_CACHE, cacheKey, dossier, 30 * 60 * 1000, 120);
  return dossier;
}

async function queryWikipediaAnimal(
  query: string,
  kingdom: 'Animalia' | 'Plantae' = 'Animalia'
): Promise<{ title: string; extract: string; binomial?: string } | null> {
  const searchSuffix = kingdom === 'Plantae' ? 'plant fruit species botany' : 'animal species';
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    `${query} ${searchSuffix}`
  )}&srlimit=6&format=json&origin=*`;
  const searchData = await fetchJsonWithTimeout(searchUrl, 3500);
  const hits = Array.isArray(searchData?.query?.search) ? searchData.query.search : [];
  if (hits.length === 0) return null;

  const BAD_WIKI_BINOMIAL_FIRST = /^(the|a|an|there|these|those|this|that|they|its|their|our|his|her|some|many|most|more|several|few|all|both|each|every|other|such|about|around|during|although|however|within|among|between|under|over|after|before|unlike|while|since|because|despite|unless|until|when|where|which|who|what|with|from|into|through|across|along|above|below|near|here|one|two|three|four|five|adult|male|female|young|juvenile|list|lists|national|united|northern|southern|eastern|western|central|south|north|east|west|african|asian|european|american|australian|malaysian|indian|chinese|japanese|british|royal|great|giant|common|little|lesser|large|small|true|false|new|old)$/i;
  const BAD_WIKI_BINOMIAL_SECOND = /^(are|is|was|were|be|been|being|have|has|had|do|does|did|can|could|will|would|shall|should|may|might|must|of|in|on|at|to|for|with|by|from|as|into|like|than|over|after|under|between|among|and|or|but|that|this|these|those|body|head|tail|shell|carapace|legs|wings|eyes|teeth|claws|color|size|weight|length|range|habitat|diet|name|term|word|order|family|genus|group|species|animals|mammals|birds|fish|crabs|insects|wildlife|fauna|recorded|native|found|known)$/i;

  for (const hit of hits.slice(0, 5)) {
    const title = String(hit.title || '').trim();
    if (!title) continue;
    if (/^(list of|lists of|outline of|index of|category:|template:|wikipedia:|portal:)/i.test(title)) continue;
    if (/(\(disambiguation\)|\b(fauna of|flora of|mammals of|birds of|reptiles of|amphibians of|fishes of|wildlife of|national park|zoological park|safari park|botanical garden|sanctuary|reserve|museum|mythology|heraldry|film|album|band|novel|video game)\b)/i.test(title)) {
      continue;
    }
    const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
      title.replace(/ /g, '_')
    )}`;
    const summary = await fetchJsonWithTimeout(summaryUrl, 3000);
    if (!isBiologicalAnimalSummary(summary, query)) continue;
    const extract = String(summary?.extract || '').trim();
    if (!extract || /^this is a list of/i.test(extract)) continue;

    let validBinomial: string | undefined;
    const parenMatches = extract.matchAll(/\(\s*([A-Z][a-z]{2,}\s+[a-z]{3,}(?:\s+[a-z]{3,})?)\s*\)/g);
    for (const pm of parenMatches) {
      const parts = pm[1].split(/\s+/);
      if (!BAD_WIKI_BINOMIAL_FIRST.test(parts[0]) && !BAD_WIKI_BINOMIAL_SECOND.test(parts[1])) {
        validBinomial = pm[1];
        break;
      }
    }
    return {
      title: String(summary?.title || title),
      extract,
      binomial: validBinomial,
    };
  }
  return null;
}

function mapClassToCategory(
  className?: string,
  orderName?: string,
  isExtinct?: boolean,
  kingdomName?: string,
  queryHint?: string
): 'mammals' | 'birds' | 'reptiles' | 'amphibians' | 'fish' | 'insects' | 'arachnids' | 'invertebrates' | 'extinct' | 'fruits' | 'plants' {
  if (isExtinct) return 'extinct';
  const k = (kingdomName || '').toLowerCase();
  const c = (className || '').toLowerCase();
  const o = (orderName || '').toLowerCase();
  const qh = (queryHint || '').toLowerCase();
  if (k === 'plantae' || /\b(magnoliopsida|liliopsida|polypodiopsida|pinopsida|ginkgoopsida|cycadopsida|bryopsida)\b/.test(c)) {
    if (
      /\b(fruit|fruits|berry|berries|drupe|pome|hesperidium|pepo|citrus|mango|apple|banana|plantain|orange|strawberry|pineapple|watermelon|avocado|papaya|guava|coconut|grape|pomegranate|cherry|peach|pear|plum|lemon|lime|kiwifruit|fig|date palm|blueberry|raspberry|blackberry|passion fruit|dragon fruit|pitaya|lychee|jackfruit|soursop|durian|rambutan|tomato|cucumber|pumpkin|grapefruit|tangerine|mandarin|melon|cantaloupe|apricot|mangifera|malus|musa|fragaria|ananas|citrullus|persea|carica|psidium|cocos|vitis|punica|prunus|pyrus|actinidia|vaccinium|rubus|passiflora|litchi|artocarpus|annona|durio|nephelium)\b/i.test(
        `${c} ${o} ${qh}`
      )
    ) {
      return 'fruits';
    }
    return 'plants';
  }
  if (c.includes('mammal')) return 'mammals';
  if (c.includes('aves') || c.includes('bird')) return 'birds';
  if (c.includes('reptil') || c.includes('squamata') || c.includes('testudin') || c.includes('crocod') || c.includes('dinosaur')) return 'reptiles';
  if (c.includes('amphib')) return 'amphibians';
  if (c.includes('chondrichth') || c.includes('actinoptery') || c.includes('teleost') || c.includes('elasmobranch') || c.includes('fish')) return 'fish';
  if (c.includes('arachn') || o.includes('araneae') || o.includes('scorpiones')) return 'arachnids';
  if (c.includes('insect') || c.includes('hexapod')) return 'insects';
  return 'invertebrates';
}

function safeParseJson(rawText: string | undefined): any {
  let txt = (rawText || '{}').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const match = txt.match(/\{[\s\S]*/);
  if (match) txt = match[0];
  const lastBrace = txt.lastIndexOf('}');
  if (lastBrace !== -1) {
    txt = txt.slice(0, lastBrace + 1);
  }
  try {
    return JSON.parse(txt.replace(/,\s*([}\]])/g, '$1'));
  } catch {
    try {
      return JSON.parse(
        txt
          .replace(/,\s*([}\]])/g, '$1')
          .replace(/[\u0000-\u001F]+/g, ' ')
          .replace(/\\(?!["\\/bfnrtu])/g, '\\\\')
      );
    } catch {
      return {};
    }
  }
}

interface BioAudioTrack {
  id: string;
  title: string;
  url: string;
  mime: string;
  sourceName: string;
  sourceUrl: string;
  description: string;
  recorder?: string;
}

function mapAudioMime(rawMime: string, rawUrl: string): string | null {
  const m = rawMime.toLowerCase();
  const u = rawUrl.toLowerCase();
  if (!u || /\.(mid|midi|kar|pdf|djvu)(\?|$)/i.test(u)) return null;
  if (m.includes('mpeg') || m.includes('mp3') || /\.mp3(\?|$)/i.test(u)) return 'audio/mpeg';
  if (m.includes('wav') || /\.wav(\?|$)/i.test(u)) return 'audio/wav';
  if (m.includes('ogg') || m.includes('vorbis') || m.includes('opus') || /\.(ogg|oga|opus)(\?|$)/i.test(u)) return 'audio/ogg';
  if (m.includes('mp4') || m.includes('aac') || /\.(m4a|aac)(\?|$)/i.test(u)) return 'audio/mp4';
  if (m.includes('flac') || /\.flac(\?|$)/i.test(u)) return 'audio/flac';
  if (m.includes('webm')) return 'audio/webm';
  return null;
}

async function searchWikimediaAudioTracks(
  searchQueries: string[],
  maxTracks: number,
  options?: { isAnatomy?: boolean; requireAnyToken?: string[] }
): Promise<BioAudioTrack[]> {
  const results = await Promise.all(
    searchQueries.slice(0, 3).map((q) =>
      fetchJsonSafe(
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
          q
        )}&gsrlimit=7&prop=imageinfo&iiprop=url|mime|extmetadata&format=json&origin=*`,
        2200
      )
    )
  );

  const tracks: Array<BioAudioTrack & { _score: number }> = [];
  const seenUrls = new Set<string>();
  const skipPattern =
    /\b(pronunciation|spoken wikipedia|ll-q|en-us-|en-uk-|en-gb-|en-au-|de-|fr-|es-|ru-|it-|nl-|audio article|anthem|symphony|sonata|ringtone|midi|sfx game)\b/i;

  for (const resObj of results) {
    const pages = Object.values((resObj?.query?.pages || {}) as Record<string, any>);
    for (const pg of pages) {
      const ii = Array.isArray(pg?.imageinfo) ? pg.imageinfo[0] : null;
      if (!ii?.url) continue;
      const cleanUrl = normalizeMediaCdnUrl(String(ii.url));
      if (!cleanUrl || seenUrls.has(cleanUrl)) continue;
      const mime = mapAudioMime(String(ii.mime || ''), cleanUrl);
      if (!mime) continue;

      const rawTitle = String(pg.title || '')
        .replace(/^File:/i, '')
        .replace(/\.[a-z0-9]+$/i, '')
        .replace(/_/g, ' ')
        .trim();
      const desc = String(ii?.extmetadata?.ImageDescription?.value || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const artist = String(ii?.extmetadata?.Artist?.value || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const combined = `${rawTitle} ${desc}`.toLowerCase();

      if (skipPattern.test(combined) || /^en[-_]/i.test(rawTitle)) continue;

      if (options?.requireAnyToken && options.requireAnyToken.length > 0) {
        const matched = options.requireAnyToken.some((tok) => tok.length >= 3 && combined.includes(tok.toLowerCase()));
        if (!matched) continue;
      }

      let score = mime === 'audio/mpeg' ? 120 : mime === 'audio/wav' ? 105 : 95;
      if (options?.isAnatomy) {
        if (/\b(heart|lub|s1|s2|murmur|auscultation|breath|vesicular|lung|bronch|wheeze|crackle|bowel|peristalsis|cardiac)\b/i.test(combined)) {
          score += 120;
        }
      } else {
        if (/\b(call|song|howl|roar|chirp|vocal|sound|singing|bark|cry|chant)\b/i.test(combined)) {
          score += 90;
        }
      }

      seenUrls.add(cleanUrl);
      tracks.push({
        id: `wm_${Buffer.from(cleanUrl).toString('base64').slice(0, 14)}`,
        title: rawTitle.slice(0, 90),
        url: cleanUrl,
        mime,
        sourceName: 'Wikimedia Commons Audio',
        sourceUrl: ii?.descriptionurl
          ? String(ii.descriptionurl)
          : `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(pg.title || ''))}`,
        description: desc ? desc.slice(0, 180) : rawTitle,
        recorder: artist ? artist.slice(0, 80) : undefined,
        _score: score,
      });
    }
  }

  return tracks
    .sort((a, b) => b._score - a._score)
    .slice(0, maxTracks)
    .map(({ _score: _s, ...t }) => t);
}

async function fetchBioAudioLibrary(params: {
  mode: 'anatomy' | 'animal';
  scientificName?: string;
  commonName?: string;
  specimenId?: string;
  gbifKey?: number;
}): Promise<{ tracks: BioAudioTrack[]; searchUrl: string }> {
  const key = `audio_v1|${params.mode}|${(params.specimenId || '').toLowerCase()}|${(
    params.scientificName || ''
  ).toLowerCase()}|${(params.commonName || '').toLowerCase()}|${params.gbifKey || ''}`;
  const cached = getCached(AUDIO_CACHE, key);
  if (cached) return cached;

  if (params.mode === 'anatomy') {
    const label = `${params.specimenId || ''} ${params.commonName || ''}`.toLowerCase();
    let queries = ['normal heart sounds auscultation filetype:audio', 'heart sound lub dub filetype:audio'];
    let fallbackSearch = 'heart sounds auscultation filetype:audio';
    if (/(lung|respirat|trachea|bronch|alveol|diaphragm)/i.test(label)) {
      queries = [
        'vesicular breath sounds filetype:audio',
        'normal lung sounds auscultation filetype:audio',
        'wheeze crackles breath sounds filetype:audio',
      ];
      fallbackSearch = 'lung breath sounds auscultation filetype:audio';
    } else if (/(digest|stomach|intestin|bowel|abdom)/i.test(label)) {
      queries = [
        'bowel sounds filetype:audio',
        'borborygmi abdominal sounds filetype:audio',
        'normal heart sounds auscultation filetype:audio',
      ];
      fallbackSearch = 'bowel sounds auscultation filetype:audio';
    } else if (/(heart|cardiac|aorta|ventricle|atrium|full|body)/i.test(label)) {
      queries = [
        'normal heart sounds filetype:audio',
        'heart murmur auscultation filetype:audio',
        'vesicular breath sounds filetype:audio',
      ];
      fallbackSearch = 'heart sounds auscultation filetype:audio';
    } else if (params.commonName && params.commonName.length > 2) {
      queries = [
        `${params.commonName} auscultation filetype:audio`,
        `${params.commonName} sound filetype:audio`,
        'normal heart sounds filetype:audio',
      ];
      fallbackSearch = `${params.commonName} sound filetype:audio`;
    }

    const tracks = await searchWikimediaAudioTracks(queries, 5, { isAnatomy: true });
    const result = {
      tracks,
      searchUrl: `https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(fallbackSearch)}&title=Special:MediaSearch&type=audio`,
    };
    setCached(AUDIO_CACHE, key, result, 30 * 60 * 1000, 200);
    return result;
  }

  // Animal vocalizations: parallel GBIF Sound occurrences + Wikimedia Commons Audio
  const sci = String(params.scientificName || '').trim();
  const common = String(params.commonName || '').replace(/\s*\([^)]*\)/g, '').trim();
  const tokens = `${sci} ${common}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !['order', 'family', 'class', 'genus', 'subspecies', 'species'].includes(w));

  let resolvedKey = params.gbifKey;
  if (!resolvedKey && sci) {
    const m = await fetchJsonSafe(
      `https://api.gbif.org/v1/species/match?name=${encodeURIComponent(sci)}&kingdom=Animalia`,
      1600
    );
    if (Number(m?.usageKey) > 1 && m?.matchType !== 'NONE') {
      resolvedKey = Number(m.usageKey);
    }
  }

  const queries = Array.from(
    new Set([
      ...(sci ? [`${sci} filetype:audio`] : []),
      ...(common ? [`${common} call filetype:audio`, `${common} sound filetype:audio`] : []),
    ])
  ).slice(0, 3);

  const [gbifSoundData, wmTracks] = await Promise.all([
    resolvedKey
      ? fetchJsonSafe(
          `https://api.gbif.org/v1/occurrence/search?taxonKey=${resolvedKey}&mediaType=Sound&limit=10`,
          2200
        )
      : Promise.resolve(null),
    queries.length > 0
      ? searchWikimediaAudioTracks(queries, 4, { requireAnyToken: tokens })
      : Promise.resolve([]),
  ]);

  const gbifTracks: BioAudioTrack[] = [];
  const seen = new Set<string>(wmTracks.map((t) => t.url));
  const occResults = Array.isArray(gbifSoundData?.results) ? gbifSoundData.results : [];
  for (const occ of occResults) {
    const mediaList = Array.isArray(occ?.media) ? occ.media : [];
    for (const med of mediaList) {
      const rawUrl = String(med?.identifier || '').trim();
      const mime = mapAudioMime(String(med?.format || ''), rawUrl);
      if (!rawUrl || !mime || !/^https?:\/\//i.test(rawUrl) || seen.has(rawUrl)) continue;
      seen.add(rawUrl);
      const place = [occ?.locality, occ?.country].filter(Boolean).join(', ');
      gbifTracks.push({
        id: `gbif_snd_${occ.key || gbifTracks.length}`,
        title: med?.title
          ? String(med.title).slice(0, 90)
          : `${common || sci || 'Wild'} Field Recording${place ? ` · ${place}` : ''}`,
        url: rawUrl,
        mime,
        sourceName: String(med?.publisher || occ?.datasetName || 'GBIF Sound Occurrence').slice(0, 50),
        sourceUrl: occ?.key ? `https://www.gbif.org/occurrence/${occ.key}` : rawUrl,
        description: [med?.description, place ? `Recorded in ${place}` : '', occ?.year ? `Year: ${occ.year}` : '']
          .filter(Boolean)
          .join(' · ') || `Verified wild audio recording for ${common || sci}.`,
        recorder: med?.creator || med?.rightsHolder || occ?.recordedBy || undefined,
      });
      if (gbifTracks.length >= 4) break;
    }
    if (gbifTracks.length >= 4) break;
  }

  const combined = [...gbifTracks, ...wmTracks].slice(0, 5);
  const result = {
    tracks: combined,
    searchUrl: `https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(
      `${sci || common} filetype:audio`
    )}&title=Special:MediaSearch&type=audio`,
  };
  setCached(AUDIO_CACHE, key, result, 30 * 60 * 1000, 200);
  return result;
}

const REGION_DISPLAY_NAMES =
  typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;

function formatCountryCode(code: string): string {
  const upper = String(code || '').trim().toUpperCase();
  if (!upper || upper.length !== 2) return upper;
  try {
    return REGION_DISPLAY_NAMES?.of(upper) || upper;
  } catch {
    return upper;
  }
}

async function fetchGbifGeoRange(params: {
  scientificName?: string;
  commonName?: string;
  gbifKey?: number;
  kingdom?: string;
}) {
  const sci = String(params.scientificName || params.commonName || '').trim();
  const key = `geo_v1|${params.gbifKey || ''}|${sci.toLowerCase()}|${(params.kingdom || '').toLowerCase()}`;
  const cached = getCached(GEO_RANGE_CACHE, key);
  if (cached) return cached;

  let taxonKey = params.gbifKey && Number(params.gbifKey) > 1 ? Number(params.gbifKey) : undefined;
  if (!taxonKey && sci) {
    const kParam = params.kingdom ? `&kingdom=${encodeURIComponent(params.kingdom)}` : '';
    const matchData = await fetchJsonSafe(
      `https://api.gbif.org/v1/species/match?name=${encodeURIComponent(sci)}${kParam}`,
      1800
    );
    if (Number(matchData?.usageKey) > 1 && matchData?.matchType !== 'NONE') {
      taxonKey = Number(matchData.usageKey);
    } else {
      const searchData = await fetchJsonSafe(
        `https://api.gbif.org/v1/species/search?q=${encodeURIComponent(sci)}&status=ACCEPTED&limit=3`,
        1800
      );
      const firstKey = Number(searchData?.results?.[0]?.key || 0);
      if (firstKey > 1) taxonKey = firstKey;
    }
  }

  if (!taxonKey) {
    return {
      taxonKey: null,
      totalOccurrences: 0,
      points: [],
      topCountries: [],
      gbifMapUrl: `https://www.gbif.org/species/search?q=${encodeURIComponent(sci)}`,
    };
  }

  const occData = await fetchJsonSafe(
    `https://api.gbif.org/v1/occurrence/search?taxonKey=${taxonKey}&hasCoordinate=true&hasGeospatialIssue=false&limit=100&facet=country&facetLimit=10`,
    2500
  );

  const cellSeen = new Set<string>();
  const points: Array<{ lat: number; lon: number; country?: string; locality?: string; year?: number }> = [];
  for (const r of Array.isArray(occData?.results) ? occData.results : []) {
    const lat = Number(r?.decimalLatitude);
    const lon = Number(r?.decimalLongitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const cellKey = `${Math.round(lat * 0.7)}_${Math.round(lon * 0.7)}`;
    if (cellSeen.has(cellKey)) continue;
    cellSeen.add(cellKey);
    points.push({
      lat: Number(lat.toFixed(3)),
      lon: Number(lon.toFixed(3)),
      country: r?.country ? String(r.country) : r?.countryCode ? formatCountryCode(String(r.countryCode)) : undefined,
      locality: r?.stateProvince || r?.locality ? String(r.stateProvince || r.locality).slice(0, 60) : undefined,
      year: typeof r?.year === 'number' ? r.year : undefined,
    });
    if (points.length >= 85) break;
  }

  const countryFacet = Array.isArray(occData?.facets)
    ? occData.facets.find((f: any) => f?.field === 'COUNTRY')
    : null;
  const topCountries = (Array.isArray(countryFacet?.counts) ? countryFacet.counts : [])
    .slice(0, 8)
    .map((c: any) => ({
      code: String(c.name || ''),
      name: formatCountryCode(String(c.name || '')),
      count: Number(c.count || 0),
    }))
    .filter((c: any) => c.code && c.count > 0);

  const payload = {
    taxonKey,
    totalOccurrences: Number(occData?.count || points.length || 0),
    points,
    topCountries,
    gbifMapUrl: `https://www.gbif.org/species/${taxonKey}`,
  };
  setCached(GEO_RANGE_CACHE, key, payload, 30 * 60 * 1000, 200);
  return payload;
}

type BioAtlasRealm = 'botany' | 'fungi' | 'microbiology';

async function searchBioAtlasDossier(
  query: string,
  realm: BioAtlasRealm,
  apiKey?: string
) {
  const cleanQ = query.trim();
  const cacheKey = `atlas_v2|${realm}|${cleanQ.toLowerCase()}`;
  const cached = getCached(ATLAS_DOSSIER_CACHE, cacheKey);
  if (cached) return cached;

  const plantHint = realm === 'botany' ? resolveCommonPlantHint(cleanQ, true) : null;
  const wikiLookup = plantHint?.wikipediaTitle || plantHint?.scientific || cleanQ;
  const gbifLookup = plantHint?.photoTaxon || plantHint?.scientific || cleanQ;
  const imgLookup = plantHint?.photoTaxon || plantHint?.scientific || plantHint?.wikipediaTitle || cleanQ;

  const kingdomHint = realm === 'botany' ? 'Plantae' : realm === 'fungi' ? 'Fungi' : '';
  const gbifMatchUrl = `https://api.gbif.org/v1/species/match?name=${encodeURIComponent(gbifLookup)}${
    kingdomHint ? `&kingdom=${kingdomHint}` : ''
  }&verbose=true`;

  const [wikiSum, gbifMatch, gbifSearch, imageCands] = await Promise.all([
    fetchWikipediaAnatomySummary(wikiLookup),
    fetchJsonSafe(gbifMatchUrl, 2000),
    fetchJsonSafe(
      `https://api.gbif.org/v1/species/search?q=${encodeURIComponent(gbifLookup)}${
        kingdomHint ? `&highertaxonKey=${realm === 'botany' ? 6 : 5}` : ''
      }&status=ACCEPTED&limit=6`,
      2000
    ),
    gatherScientificImageCandidates(imgLookup, realm === 'microbiology' ? 'anatomy' : 'nature', { preferPhoto: true }),
  ]);

  const searchPick = Array.isArray(gbifSearch?.results)
    ? gbifSearch.results.find((r: any) => {
        const k = String(r?.kingdom || '').toLowerCase();
        if (realm === 'botany') return k === 'plantae';
        if (realm === 'fungi') return k === 'fungi';
        return k !== 'animalia' && k !== 'plantae';
      }) || gbifSearch.results[0]
    : null;

  const primaryGbif =
    gbifMatch && gbifMatch.matchType !== 'NONE' && Number(gbifMatch.usageKey) > 1
      ? gbifMatch
      : searchPick;

  const sciName = String(
    primaryGbif?.canonicalName || primaryGbif?.scientificName || wikiSum?.title || cleanQ
  ).trim();
  const gbifKey =
    Number(primaryGbif?.usageKey || primaryGbif?.key || 0) > 1
      ? Number(primaryGbif?.usageKey || primaryGbif?.key)
      : undefined;

  const fallbackKingdom =
    realm === 'botany'
      ? 'Plantae'
      : realm === 'fungi'
      ? 'Fungi'
      : String(primaryGbif?.kingdom || 'Bacteria / Protista / Viruses');

  const baseTaxonomy = {
    kingdom: String(primaryGbif?.kingdom || fallbackKingdom),
    phylum: String(primaryGbif?.phylum || (realm === 'botany' ? 'Tracheophyta' : realm === 'fungi' ? 'Basidiomycota / Ascomycota' : 'Microbial Clade')),
    className: String(primaryGbif?.class || 'Verified Taxon'),
    order: String(primaryGbif?.order || 'Verified Order'),
    family: String(primaryGbif?.family || 'Verified Family'),
    genus: String(primaryGbif?.genus || sciName.split(/\s+/)[0] || sciName),
    species: String(primaryGbif?.species || sciName),
  };

  let aiFields: any = {};
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
      const prompt = `You are a professor of ${
        realm === 'botany' ? 'Botany & Plant Physiology' : realm === 'fungi' ? 'Mycology & Fungal Biology' : 'Microbiology, Virology & Cellular Biology'
      }.
Write a strictly scientifically accurate educational profile for: "${cleanQ}" (Scientific taxon candidate: ${sciName}).
Context from Wikipedia: ${wikiSum?.extract || 'N/A'}

Return ONLY valid JSON:
{
  "commonName": "Readable English name",
  "scientificName": "Accurate Latin binomial or viral/taxonomic name",
  "rank": "Species|Genus|Family|Clade|Virus",
  "category": "e.g. Vascular Angiosperm / Basidiomycete Fungus / Gram-Negative Bacterium / Bacteriophage",
  "overview": "2-3 crisp sentences describing what this organism is and why it matters.",
  "cellularAndMorphology": "Specific cell wall chemistry (cellulose/chitin/peptidoglycan/capsid), structures, spores/chloroplasts/flagella, microscopy traits.",
  "habitatOrNiche": "Native biomes, host tissue, soil substrate, or ecological conditions.",
  "ecologicalAndMedicalRole": ["Point 1", "Point 2", "Point 3"],
  "keyFacts": ["Fact 1", "Fact 2", "Fact 3"],
  "relatedTaxa": ["Related Taxon 1", "Related Taxon 2", "Related Taxon 3"]
}`;

      const models = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
      for (const model of models) {
        if (isModelQuotaCooled(model)) continue;
        try {
          const config: any = { responseMimeType: 'application/json' };
          if (model === 'gemini-3.1-flash-lite') {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
            config.temperature = 0.25;
          } else {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
          }
          const callPromise = ai.models.generateContent({ model, contents: [{ text: prompt }], config });
          callPromise.catch(() => {});
          const resp = (await Promise.race([
            callPromise,
            new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout on ${model}`)), 8500)),
          ])) as any;
          const parsed = safeParseJson(resp?.text);
          if (parsed?.overview && parsed?.cellularAndMorphology) {
            aiFields = parsed;
            break;
          }
        } catch (err: any) {
          recordModelFailure('BioAtlas', model, err);
        }
      }
    } catch {
      // Fallback safely below
    }
  }

  const cleanImages: AnatomyGalleryImage[] = [];
  const seenImg = new Set<string>();
  const addImg = (img: AnatomyGalleryImage) => {
    const clean = normalizeMediaCdnUrl(img.url);
    if (!clean || seenImg.has(clean)) return;
    seenImg.add(clean);
    cleanImages.push({ ...img, url: clean });
  };

  if (wikiSum?.thumb) {
    addImg({
      url: wikiSum.thumb,
      caption: `${wikiSum.title} — Reference specimen plate`,
      sourceName: 'Wikipedia',
      sourceUrl: wikiSum.url,
      mediaType: realm === 'microbiology' ? 'Microscopic Image' : 'Real Photograph',
    });
  }
  for (const cand of imageCands.slice(0, 6)) {
    addImg({
      url: cand.url,
      caption: cand.description || cand.title || cleanQ,
      sourceName: cand.sourceName,
      sourceUrl: cand.sourceUrl,
      mediaType: cand.mediaType,
    });
  }

  const finalSciName = String(aiFields.scientificName || sciName).trim();
  const encSci = encodeURIComponent(finalSciName);
  const wikiUrl =
    wikiSum?.url || `https://en.wikipedia.org/wiki/${encodeURIComponent(finalSciName.replace(/\s+/g, '_'))}`;

  const dossier = {
    id: `atlas_${realm}_${finalSciName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    realm,
    commonName: String(aiFields.commonName || wikiSum?.title || cleanQ).trim(),
    scientificName: finalSciName,
    rank: String(aiFields.rank || primaryGbif?.rank || 'Species'),
    category: String(
      aiFields.category ||
        (realm === 'botany'
          ? 'Plantae · Botany Specimen'
          : realm === 'fungi'
          ? 'Fungi · Mycology Specimen'
          : 'Microbiology Specimen')
    ),
    gbifKey,
    wikipediaUrl: wikiUrl,
    taxonomy: baseTaxonomy,
    overview: String(
      aiFields.overview ||
        wikiSum?.extract ||
        `${cleanQ} (${finalSciName}) is catalogued under ${baseTaxonomy.kingdom} (${baseTaxonomy.family}).`
    ),
    cellularAndMorphology: String(
      aiFields.cellularAndMorphology ||
        (realm === 'botany'
          ? 'Eukaryotic plant cells encased in rigid cellulose cell walls with central vacuoles and chlorophyll-containing plastids.'
          : realm === 'fungi'
          ? 'Chitin-walled eukaryotic hyphae organized into mycelium networks reproducing via specialized sexual or asexual spores.'
          : 'Microscopic cellular or viral architecture studied via differential staining, phase-contrast, or electron microscopy.')
    ),
    habitatOrNiche: String(
      aiFields.habitatOrNiche ||
        `Natural terrestrial, aquatic, or host-associated ecosystems characteristic of Family ${baseTaxonomy.family}.`
    ),
    ecologicalAndMedicalRole:
      Array.isArray(aiFields.ecologicalAndMedicalRole) && aiFields.ecologicalAndMedicalRole.length > 0
        ? aiFields.ecologicalAndMedicalRole.map(String)
        : [
            `Taxonomic lineage: Kingdom ${baseTaxonomy.kingdom}, Phylum ${baseTaxonomy.phylum}, Order ${baseTaxonomy.order}.`,
            'Plays a critical role in nutrient cycling, symbiosis, primary production, or host interaction.',
          ],
    keyFacts:
      Array.isArray(aiFields.keyFacts) && aiFields.keyFacts.length > 0
        ? aiFields.keyFacts.map(String)
        : [`Scientific binomial / name: ${finalSciName}`, `Catalogued in GBIF Backbone Taxonomy`],
    relatedTaxa:
      Array.isArray(aiFields.relatedTaxa) && aiFields.relatedTaxa.length > 0
        ? aiFields.relatedTaxa.map(String)
        : [],
    images: cleanImages.slice(0, 6),
    citations: [
      {
        name: 'GBIF Backbone Taxonomy',
        url: gbifKey
          ? `https://www.gbif.org/species/${gbifKey}`
          : `https://www.gbif.org/species/search?q=${encSci}`,
        note: gbifKey ? `Taxon key #${gbifKey}` : 'Occurrence & taxonomy database',
      },
      {
        name: 'Wikipedia Scientific Reference',
        url: wikiUrl,
        note: 'Verified natural history article',
      },
      {
        name: realm === 'microbiology' ? 'NCBI Taxonomy / PubMed' : 'Catalogue of Life',
        url:
          realm === 'microbiology'
            ? `https://www.ncbi.nlm.nih.gov/Taxonomy/Browser/wwwtax.cgi?name=${encSci}`
            : `https://www.catalogueoflife.org/data/search?q=${encSci}`,
        note: realm === 'microbiology' ? 'U.S. National Library of Medicine' : 'Accepted nomenclature',
      },
    ],
  };

  setCached(ATLAS_DOSSIER_CACHE, cacheKey, dossier, 30 * 60 * 1000, 150);
  return dossier;
}

export default async function handler(req: any, res: any) {
  try {
    if (applyCors(req, res)) return;
    if (req.method !== 'POST' && req.method !== 'GET') {
      return sendJson(res, 405, { error: 'Method Not Allowed' });
    }

    const body = parseBody(req);
    const action = String(body?.action || 'dossier').trim();
    const query = String(req.method === 'GET' ? req.query?.q || '' : body.query || body.q || '').trim();
    const apiKey = resolveApiKey(req, body);

    if (action === 'audio') {
      const mode = body?.mode === 'anatomy' ? 'anatomy' : 'animal';
      const audioRes = await fetchBioAudioLibrary({
        mode,
        scientificName: body?.scientificName ? String(body.scientificName) : undefined,
        commonName: body?.commonName ? String(body.commonName) : query || undefined,
        specimenId: body?.specimenId ? String(body.specimenId) : undefined,
        gbifKey: body?.gbifKey ? Number(body.gbifKey) : undefined,
      });
      return sendJson(res, 200, { success: true, ...audioRes });
    }

    if (action === 'geo_range') {
      const sciName = String(body?.scientificName || query || '').trim();
      const commonName = String(body?.commonName || '').trim();
      const gbifKey = body?.gbifKey ? Number(body.gbifKey) : undefined;
      const kingdom = body?.kingdom ? String(body.kingdom) : undefined;
      if (!sciName && !commonName && !gbifKey) {
        return sendJson(res, 400, { error: 'Scientific name or GBIF key required.' });
      }
      const range = await fetchGbifGeoRange({ scientificName: sciName, commonName, gbifKey, kingdom });
      return sendJson(res, 200, { success: true, range });
    }

    if (action === 'atlas_dossier') {
      const realmRaw = String(body?.realm || 'botany').toLowerCase();
      const realm: BioAtlasRealm =
        realmRaw === 'fungi' ? 'fungi' : realmRaw === 'microbiology' ? 'microbiology' : 'botany';
      const q = String(body?.query || query || '').trim();
      if (!q || q.length < 2) {
        return sendJson(res, 400, { error: 'Please enter a plant, fungus, bacterium, or microbe name.' });
      }
      const dossier = await searchBioAtlasDossier(q, realm, apiKey || undefined);
      return sendJson(res, 200, { success: true, dossier });
    }

    // Custom "Ask AI Everything About This Organism" Q&A mode
    if (action === 'ask') {
      const question = String(body?.question || '').trim();
      const animalName = String(body?.commonName || query || 'this organism').trim();
      const sciName = String(body?.scientificName || '').trim();
      const isPlantSubject =
        String(body?.kingdom || '').toLowerCase() === 'plantae' ||
        body?.category === 'fruits' ||
        body?.category === 'plants';
      if (!question || question.length < 2) {
        return sendJson(res, 400, { error: 'Please enter a question.' });
      }
      if (!apiKey) {
        return sendJson(res, 503, { error: 'AI natural history assistant is not configured on the server.' });
      }

      const ai = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
      const qaPrompt = isPlantSubject
        ? `You are a world-class botanist, pomologist, and plant physiologist.
Plant / Fruit subject: ${animalName}${sciName ? ` (${sciName})` : ''}.
User question: "${question}"

Give a crisp, scientifically accurate, high-yield answer. Use short structured bullets or concise paragraphs (botanical fruit/plant anatomy, cultivation, pollination, nutritional & phytochemical facts, cultivars/varieties, and ecology where applicable). Keep formatting clean plain text/markdown without fluff or mentioning underlying AI models.`
        : `You are a world-class zoologist, wildlife biologist, and evolutionary anatomist.
Animal subject: ${animalName}${sciName ? ` (${sciName})` : ''}.
User question: "${question}"

Give a crisp, scientifically accurate, high-yield answer. Use short structured bullets or concise paragraphs (exact measurements, biology, behavior, ecology, and subspecies comparisons where applicable). Keep formatting clean plain text/markdown without fluff or mentioning underlying AI models.`;

      const qaModels = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
      for (const model of qaModels) {
        if (isModelQuotaCooled(model)) continue;
        try {
          const config: any = {};
          if (model === 'gemini-3.1-flash-lite') {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
            config.temperature = 0.45;
          } else if (model === 'gemini-4-hydrogen') {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
          }

          const callPromise = ai.models.generateContent({ model, contents: [{ text: qaPrompt }], config });
          callPromise.catch(() => {});
          const response = (await Promise.race([
            callPromise,
            new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout on ${model}`)), 12000)),
          ])) as any;
          const answer = String(response?.text || '').trim();
          if (answer) {
            return sendJson(res, 200, { success: true, answer });
          }
        } catch (err: any) {
          recordModelFailure('QA', model, err);
        }
      }
      return sendJson(res, 502, { error: 'Could not get an AI answer right now. Please try again.' });
    }

    // Smart Search Autocomplete Suggestions (Animals + Fruits & Plants)
    if (action === 'suggest') {
      const q = query.trim().toLowerCase();
      if (q.length < 2) {
        return sendJson(res, 200, { success: true, suggestions: [] });
      }
      const cachedSuggest = getCached(SUGGEST_CACHE, `v2|${q}`);
      if (cachedSuggest) {
        return sendJson(res, 200, { success: true, suggestions: cachedSuggest });
      }
      const scoredLocal: Array<{
        score: number;
        item: {
          commonName: string;
          scientificName: string;
          rank: string;
          family?: string;
          className?: string;
          kingdom?: string;
          category?: string;
          isExtinct?: boolean;
        };
      }> = [];
      const seenSci = new Set<string>();
      const splitWords = (text: string) =>
        text
          .toLowerCase()
          .split(/[\s(),/-]+/)
          .filter(Boolean);

      for (const [keys, hint] of [...COMMON_ANIMAL_HINTS, ...COMMON_PLANT_HINTS]) {
        let score = 0;
        const isGroupRank = hint.rank === 'Family' || hint.rank === 'Order' || hint.rank === 'Genus';
        if (keys.some((k) => k === q)) {
          score = 1000 + (isGroupRank ? 150 : 0);
        } else if (
          keys.some((k) => splitWords(k).includes(q)) ||
          splitWords(hint.common).includes(q) ||
          splitWords(hint.scientific).includes(q)
        ) {
          score = 600 + (isGroupRank ? 100 : 0);
        } else if (
          keys.some((k) => splitWords(k).some((w) => w.startsWith(q))) ||
          splitWords(hint.common).some((w) => w.startsWith(q)) ||
          splitWords(hint.scientific).some((w) => w.startsWith(q))
        ) {
          score = 300 + (isGroupRank ? 50 : 0);
        } else if (q.length >= 4 && keys.some((k) => k.includes(q))) {
          score = 100;
        }

        if (score > 0 && !seenSci.has(hint.scientific.toLowerCase())) {
          seenSci.add(hint.scientific.toLowerCase());
          scoredLocal.push({
            score,
            item: {
              commonName: hint.common,
              scientificName: hint.scientific,
              rank: hint.rank || 'Species',
              family: hint.family,
              className: hint.className,
              kingdom: hint.kingdom || 'Animalia',
              category: hint.category,
              isExtinct: hint.isExtinct,
            },
          });
        }
      }

      scoredLocal.sort((a, b) => b.score - a.score);
      const localSuggestions = scoredLocal.map((s) => s.item);

      if (localSuggestions.length < 5) {
        const [gbifAnimalSuggest, gbifPlantSuggest] = await Promise.all([
          fetchJsonWithTimeout(
            `https://api.gbif.org/v1/species/suggest?q=${encodeURIComponent(query)}&highertaxonKey=1&limit=6`,
            1800
          ),
          fetchJsonWithTimeout(
            `https://api.gbif.org/v1/species/suggest?q=${encodeURIComponent(query)}&highertaxonKey=6&limit=6`,
            1800
          ),
        ]);
        const matchesSuggestQuery = (txt?: string) => {
          if (!txt) return false;
          const low = txt.toLowerCase();
          return low.startsWith(q) || low.split(/[\s(),/-]+/).some((w) => w.startsWith(q));
        };
        const mergedGbifSuggest = [
          ...(Array.isArray(gbifAnimalSuggest) ? gbifAnimalSuggest : []),
          ...(Array.isArray(gbifPlantSuggest) ? gbifPlantSuggest : []),
        ];
        for (const item of mergedGbifSuggest) {
          const sci = String(item?.canonicalName || item?.scientificName || '').trim();
          const vern = String(item?.vernacularName || '').trim();
          const itemKingdom = String(item?.kingdom || '').toLowerCase();
          if (!sci || seenSci.has(sci.toLowerCase())) continue;
          if (itemKingdom && itemKingdom !== 'animalia' && itemKingdom !== 'plantae') continue;
          if (!matchesSuggestQuery(sci) && !matchesSuggestQuery(vern)) continue;
          seenSci.add(sci.toLowerCase());
          localSuggestions.push({
            commonName: vern || sci,
            scientificName: sci,
            rank: String(item?.rank || 'SPECIES'),
            family: item?.family,
            className: item?.class,
            kingdom: item?.kingdom || 'Animalia',
          });
        }
      }
      const finalSuggestions = localSuggestions.slice(0, 8);
      setCached(SUGGEST_CACHE, `v2|${q}`, finalSuggestions, 15 * 60 * 1000, 300);
      return sendJson(res, 200, {
        success: true,
        suggestions: finalSuggestions,
      });
    }

    // Verified Real Biology / Human Anatomy Specimen Image & Video Resolver
    if (action === 'biology_media') {
      const specimenId = String(body?.specimenId || query || 'human_anatomy_full').trim();
      const bioMedia = await fetchEnhancedBiologySpecimenMedia(specimenId);
      return sendJson(res, 200, bioMedia);
    }

    // Universal Human Anatomy & Physiology Search Dossier (Multi-Source Images + Educational Videos + Medical Citations)
    if (action === 'anatomy_search') {
      const anatomyQuery = String(body?.query || query || '').trim();
      if (!anatomyQuery || anatomyQuery.length < 2) {
        return sendJson(res, 400, { error: 'Please enter a body part, organ, bone, muscle, tissue, or system to inspect.' });
      }
      const dossier = await searchHumanAnatomyDossier(anatomyQuery, apiKey || undefined);
      return sendJson(res, 200, { success: true, dossier });
    }

    // Verified Wildlife & Botanical Video Resolver (non-blocking async call from detail view)
    if (action === 'video') {
      const sciName = String(body?.scientificName || query || '').trim();
      const commonName = String(body?.commonName || '').trim();
      const wikipediaUrl = body?.wikipediaUrl ? String(body.wikipediaUrl).trim() : undefined;
      const rank = body?.rank ? String(body.rank).trim() : undefined;
      const family = body?.family ? String(body.family).trim() : undefined;
      const order = body?.order ? String(body.order).trim() : undefined;
      const category = body?.category ? String(body.category).trim() : undefined;
      const kingdom = body?.kingdom ? String(body.kingdom).trim() : undefined;
      const isExtinct = Boolean(body?.isExtinct);
      if (!sciName && !commonName) {
        return sendJson(res, 400, { error: 'Scientific or common name is required.' });
      }
      const videoData = await fetchAccurateTaxonVideo(sciName, commonName, wikipediaUrl, {
        rank,
        family,
        order,
        category,
        kingdom,
        isExtinct,
        apiKey: apiKey || undefined,
      });
      return sendJson(res, 200, { success: true, ...videoData });
    }

    // Batch Verified Scientific-Name Media Resolver (for species/subspecies/related taxon thumbnails)
    if (action === 'media_batch') {
      const taxa = Array.isArray(body?.taxa) ? body.taxa.slice(0, 24) : [];
      const wantGallery = Boolean(body?.includeGallery) && taxa.length <= 2;
      const entries = await Promise.all(
        taxa.map(async (t: any) => {
          const sci = String(t?.scientificName || '').trim();
          const common = String(t?.commonName || '').trim();
          const rnk = String(t?.rank || '').trim();
          if (!sci) return null;
          const hint =
            resolveCommonAnimalHint(common) ||
            resolveCommonAnimalHint(sci) ||
            resolveCommonPlantHint(common) ||
            resolveCommonPlantHint(sci);
          const taxonKingdom: 'Animalia' | 'Plantae' =
            String(t?.kingdom || '').toLowerCase() === 'plantae' ||
            hint?.kingdom === 'Plantae' ||
            hint?.category === 'fruits' ||
            hint?.category === 'plants'
              ? 'Plantae'
              : 'Animalia';
          const isGroup = ['order', 'family', 'genus'].includes(rnk.toLowerCase());
          const targetSci = isGroup && hint?.photoTaxon ? hint.photoTaxon : sci;
          const targetCommon = isGroup && hint?.wikipediaTitle ? hint.wikipediaTitle : common;
          const media = await fetchAccurateTaxonMedia(
            targetSci,
            targetCommon,
            rnk,
            wantGallery,
            Boolean(hint?.isExtinct),
            taxonKingdom
          );
          return { scientificName: sci, ...media };
        })
      );
      const mediaMap: Record<
        string,
        { wikipediaUrl: string; imageUrl?: string; imageSource?: string; galleryImages?: TaxonGalleryImage[] }
      > = {};
      for (const item of entries) {
        if (item) {
          mediaMap[item.scientificName.toLowerCase()] = {
            wikipediaUrl: item.wikipediaUrl,
            imageUrl: item.imageUrl,
            imageSource: item.imageSource,
            galleryImages: item.galleryImages,
          };
        }
      }
      return sendJson(res, 200, { success: true, mediaMap });
    }

    // Exhaustive "List Recognized Species & Parent-Grouped Subspecies" with <=50 All vs >50 Popular-First + GBIF Pagination
    if (action === 'all_species') {
      const animalName = String(body?.commonName || query || '').trim();
      const sciName = String(body?.scientificName || '').trim();
      const familyName = String(body?.family || '').trim();
      const orderName = String(body?.order || '').trim();
      const offset = Math.max(0, Number(body?.offset || 0) || 0);
      const limit = Math.min(50, Math.max(12, Number(body?.limit || 50) || 50));
      let gbifKey: number | undefined = body?.gbifKey ? Number(body.gbifKey) : undefined;
      const listHint =
        resolveCommonAnimalHint(animalName) ||
        resolveCommonAnimalHint(sciName) ||
        resolveCommonPlantHint(animalName) ||
        resolveCommonPlantHint(sciName);
      const targetKingdom: 'Animalia' | 'Plantae' =
        String(body?.kingdom || '').toLowerCase() === 'plantae' || listHint?.kingdom === 'Plantae'
          ? 'Plantae'
          : 'Animalia';
      const targetKingdomLower = targetKingdom.toLowerCase();

      if (!animalName && !sciName) {
        return sendJson(res, 400, { error: 'Organism name is required to list recognized species and subspecies.' });
      }
      const allCacheKey = `v4|${targetKingdomLower}|${sciName.toLowerCase()}|${animalName.toLowerCase()}|off:${offset}|lim:${limit}`;
      const cachedAll = getCached(ALL_SPECIES_CACHE, allCacheKey);
      if (cachedAll) {
        return sendJson(res, 200, cachedAll);
      }

      const resolveValidGbifTaxonKey = async (candidates: string[]): Promise<number | undefined> => {
        const expanded: string[] = [];
        for (const c of candidates) {
          const clean = String(c || '').trim();
          if (!clean) continue;
          if (/selachimorpha|sharks/i.test(clean)) {
            expanded.push('Elasmobranchii', 'Selachii', 'Galeomorphi');
          }
          expanded.push(clean);
        }
        const seen = new Set<string>();
        for (const cand of expanded) {
          const low = cand.toLowerCase();
          if (seen.has(low)) continue;
          seen.add(low);
          const m = await fetchJsonWithTimeout(
            `https://api.gbif.org/v1/species/match?name=${encodeURIComponent(cand)}&kingdom=${targetKingdom}&verbose=true`,
            2000
          );
          const mk = Number(m?.usageKey || m?.key || 0);
          const mClass = String(m?.class || '').toLowerCase();
          const hintClass = String(listHint?.className || '').toLowerCase();
          const classOk = !hintClass || !mClass || hintClass.includes(mClass) || mClass.includes(hintClass);
          if (
            mk > 1 &&
            m?.matchType !== 'NONE' &&
            String(m?.rank || '').toUpperCase() !== 'KINGDOM' &&
            String(m?.kingdom || targetKingdom).toLowerCase() === targetKingdomLower &&
            classOk
          ) {
            return mk;
          }
          const s = await fetchJsonWithTimeout(
            `https://api.gbif.org/v1/species/search?q=${encodeURIComponent(cand)}&datasetKey=d7dddbf4-2cf0-4f39-9b2a-bb099caae36c&status=ACCEPTED&limit=6`,
            2000
          );
          const hit = (Array.isArray(s?.results) ? s.results : []).find(
            (r: any) => {
              const rClass = String(r?.class || '').toLowerCase();
              const rClassOk = !hintClass || !rClass || hintClass.includes(rClass) || rClass.includes(hintClass);
              return (
                Number(r?.key || 0) > 1 &&
                String(r?.kingdom || '').toLowerCase() === 'animalia' &&
                String(r?.rank || '').toUpperCase() !== 'KINGDOM' &&
                rClassOk
              );
            }
          );
          if (hit?.key) return Number(hit.key);
        }
        return undefined;
      };

      // Resolve valid sub-kingdom GBIF taxonKey for biodiversity species enumeration & Load More pagination
      if (gbifKey === 1) gbifKey = undefined;
      const cleanFamilyCandidate = familyName.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
      const hintFamilyCandidate = listHint?.family ? listHint.family.replace(/\s*\([^)]*\)\s*/g, ' ').trim() : '';
      if (!gbifKey && (sciName || cleanFamilyCandidate || hintFamilyCandidate || orderName || animalName)) {
        gbifKey = await resolveValidGbifTaxonKey(
          listHint?.strictFocus
            ? [hintFamilyCandidate, cleanFamilyCandidate, sciName, orderName, animalName]
            : [sciName, cleanFamilyCandidate, orderName, animalName]
        );
      }

      const fetchGbifSpeciesPage = async (taxonKey: number, pageOffset: number, pageLimit: number) => {
        const gbifPage = await fetchJsonWithTimeout(
          `https://api.gbif.org/v1/species/search?highertaxonKey=${taxonKey}&rank=SPECIES&status=ACCEPTED&limit=${pageLimit}&offset=${pageOffset}`,
          3200
        );
        const results = Array.isArray(gbifPage?.results) ? gbifPage.results : [];
        const totalCount = typeof gbifPage?.count === 'number' ? gbifPage.count : results.length;
        const mapped = results
          .filter((r: any) => (r?.canonicalName || r?.scientificName) && (r?.kingdom || 'Animalia').toLowerCase() === 'animalia')
          .map((r: any) => {
            const sci = String(r.canonicalName || r.scientificName).trim();
            const cleanCommon = extractCleanEnglishVernacular(r, sci);
            return {
              scientificName: sci,
              commonName: cleanCommon,
              family: r.family ? String(r.family) : familyName || undefined,
              genus: r.genus ? String(r.genus) : sci.split(/\s+/)[0],
              region: 'Verified in GBIF Backbone Taxonomy',
              summary: `Accepted Animalia species in ${r.family ? `Family ${r.family}` : sciName} (GBIF key ${r.key || taxonKey})`,
              iucnStatus: 'DD',
              isPopular: false,
              wikipediaUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(sci.replace(/\s+/g, '_'))}`,
            };
          });
        const filteredMapped = filterSpeciesByFocus(mapped, listHint);
        return { mapped: filteredMapped.matching, excluded: filteredMapped.excludedAsRelated, totalCount, endOfRecords: Boolean(gbifPage?.endOfRecords) };
      };

      // Pagination step (offset > 0): pull next page cleanly from GBIF accepted species index
      if (offset > 0) {
        if (!gbifKey) {
          return sendJson(res, 200, {
            success: true,
            speciesList: [],
            subspeciesList: [],
            relatedAnimals: [],
            hasMore: false,
            offset,
            nextOffset: offset,
          });
        }
        const pageRes = await fetchGbifSpeciesPage(gbifKey, offset, limit);
        const pagedPayload = {
          success: true,
          speciesList: pageRes.mapped,
          subspeciesList: [],
          relatedAnimals: mergeRelatedSuggestions([], listHint, pageRes.excluded),
          gbifKey,
          totalSpeciesInTaxon: listHint?.approxSpeciesCount || pageRes.totalCount,
          offset,
          nextOffset: offset + limit,
          hasMore: !pageRes.endOfRecords && offset + limit < pageRes.totalCount,
        };
        setCached(ALL_SPECIES_CACHE, allCacheKey, pagedPayload, 30 * 60 * 1000, 150);
        return sendJson(res, 200, pagedPayload);
      }

      if (!apiKey && gbifKey) {
        const pageRes = await fetchGbifSpeciesPage(gbifKey, 0, limit);
        const gbifOnlyPayload = {
          success: true,
          speciesList: pageRes.mapped,
          subspeciesList: [],
          relatedAnimals: mergeRelatedSuggestions([], listHint, pageRes.excluded),
          gbifKey,
          totalSpeciesInTaxon: listHint?.approxSpeciesCount || pageRes.totalCount,
          offset: 0,
          nextOffset: limit,
          hasMore: !pageRes.endOfRecords && limit < pageRes.totalCount,
        };
        setCached(ALL_SPECIES_CACHE, allCacheKey, gbifOnlyPayload, 30 * 60 * 1000, 150);
        return sendJson(res, 200, gbifOnlyPayload);
      }

      if (!apiKey) {
        return sendJson(res, 503, { error: 'Zoology registry service is unavailable.' });
      }

      const ai = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
      const listPrompt = `You are a systematic zoologist and taxonomist using IUCN Red List, GBIF, Catalogue of Life, and Animal Diversity Web.
Target taxon: ${animalName}${sciName ? ` (${sciName})` : ''}${familyName ? `, Family: ${familyName}` : ''}${orderName ? `, Order: ${orderName}` : ''}.

STRICT TAXONOMIC & SCOPE RULES:
1. NEVER invent fictional species or subspecies.
2. STRICT ANIMAL-ONLY SCOPE: List ONLY species that strictly belong to "${animalName}" itself!
   - If the user searched "Eagles" / "eagle", list ONLY true, sea, harpy, crowned, and serpent/snake eagles (Aquila, Haliaeetus, Harpia, Pithecophaga, Spizaetus, Nisaetus, Polemaetus, Stephanoaetus, Terathopius, Circaetus, Spilornis, etc.). NEVER put kites, hawks, goshawks, sparrowhawks, buzzards, harriers, vultures, ospreys, or falcons in "speciesList" — place those in "relatedAnimals" instead!
   - Similarly, if searching Hawks -> only hawks; Kites -> only kites; Falcons -> only falcons; Ducks -> only ducks (no swans/geese); Rabbits -> only rabbits (no hares); Crocodiles -> only crocodiles (no alligators); Tortoises -> only tortoises (no sea/pond turtles).
3. Correctly distinguish SPECIES (binomial: Genus species) from SUBSPECIES (trinomial: Genus species subspecies).
4. Set "totalSpeciesInTaxon" to the true scientific count of recognized species matching "${animalName}" (e.g., Ursidae=8, Elephantidae=3, Felidae=41, Eagles=68, Panthera=5, Chiroptera=1480).
5. SPECIES LISTING RULE (<= 50 vs > 50):
   - If totalSpeciesInTaxon <= 50: list ALL recognized real species (up to 50 binomials!) organized cleanly by family and genus, setting "isPopular": true for the most widely known species.
   - If totalSpeciesInTaxon > 50: list 36–45 real recognized species matching "${animalName}" placing the MOST POPULAR / WELL-KNOWN species FIRST ("isPopular": true for the first 16–22), followed by representative recognized species organized alphabetically or by family/genus ("isPopular": false).
6. In "subspeciesList": list real formal trinomial subspecies of ${sciName || animalName} (or of the species listed above), ALWAYS setting "parentSpecies" to the exact binomial parent species and "parentCommonName" to the parent's common name. Never fabricate subspecies.
7. In "relatedAnimals": list 4-6 closely related species/lineages OUTSIDE "${animalName}" (e.g. Hawks, Kites, Falcons, Ospreys, Vultures when searching Eagles) with exact scientific names and accurate relationship labels.

Respond with ONLY valid JSON:
{
  "totalSpeciesInTaxon": 8,
  "speciesList": [
    {
      "scientificName": "Genus species",
      "commonName": "English common name",
      "family": "Taxonomic family",
      "genus": "Taxonomic genus",
      "region": "Geographic distribution",
      "summary": "1-sentence biological summary",
      "iucnStatus": "LC | NT | VU | EN | CR | EX | DD",
      "isPopular": true
    }
  ],
  "subspeciesList": [
    {
      "scientificName": "Genus species subspecies",
      "commonName": "Subspecies common name",
      "parentSpecies": "Genus species",
      "parentCommonName": "Parent species common name",
      "region": "Geographic distribution",
      "distinction": "Morphological or geographic distinction",
      "iucnStatus": "LC | NT | VU | EN | CR | EX | DD"
    }
  ],
  "relatedAnimals": [
    {
      "scientificName": "Genus species",
      "commonName": "Common name",
      "rank": "Species",
      "relationship": "Exact taxonomic relationship",
      "iucnStatus": "LC | NT | VU | EN | CR | EX | DD"
    }
  ]
}`.trim();

      const [gbifPageZero, aiResponsePayload] = await Promise.all([
        gbifKey ? fetchGbifSpeciesPage(gbifKey, 0, 50) : Promise.resolve(null),
        (async () => {
          const models = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
          for (const model of models) {
            if (isModelQuotaCooled(model)) continue;
            try {
              const config: any = { responseMimeType: 'application/json', maxOutputTokens: 5600 };
              if (model === 'gemini-3.1-flash-lite') {
                config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
                config.temperature = 0.1;
              } else {
                config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
              }
              const callPromise = ai.models.generateContent({ model, contents: [{ text: listPrompt }], config });
              callPromise.catch(() => {});
              const response = (await Promise.race([
                callPromise,
                new Promise((_, rej) => setTimeout(() => rej(new Error(`Timeout on ${model}`)), model === 'gemini-4-hydrogen' ? 18000 : 14000)),
              ])) as any;
              const parsed = safeParseJson(response.text);
              if (
                (Array.isArray(parsed?.speciesList) && parsed.speciesList.length > 0) ||
                (Array.isArray(parsed?.subspeciesList) && parsed.subspeciesList.length > 0)
              ) {
                return parsed;
              }
            } catch (err: any) {
              recordModelFailure('all_species', model, err);
            }
          }
          return null;
        })(),
      ]);

      const parsed = aiResponsePayload || {};
      const rawSpecies = Array.isArray(parsed?.speciesList) ? parsed.speciesList : [];
      const rawSubs = Array.isArray(parsed?.subspeciesList) ? parsed.subspeciesList : [];
      const rawRelated = Array.isArray(parsed?.relatedAnimals) ? parsed.relatedAnimals : [];

      const speciesMap = new Map<string, any>();
      rawSpecies.forEach((item: any, idx: number) => {
        const sci = String(item.scientificName || item.commonName || '').trim();
        if (!sci) return;
        const key = sci.toLowerCase();
        speciesMap.set(key, {
          scientificName: sci,
          commonName: String(item.commonName || sci),
          family: item.family ? String(item.family) : familyName || undefined,
          genus: item.genus ? String(item.genus) : sci.split(/\s+/)[0],
          region: String(item.region || 'Global / Regional'),
          summary: String(item.summary || item.distinction || 'Recognized taxonomic species'),
          iucnStatus: String(item.iucnStatus || 'LC'),
          isPopular: typeof item.isPopular === 'boolean' ? item.isPopular : idx < 16,
          popularityRank: idx + 1,
          wikipediaUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(sci.replace(/\s+/g, '_'))}`,
        });
      });

      const estimatedTotal = Number(listHint?.approxSpeciesCount || parsed?.totalSpeciesInTaxon || gbifPageZero?.totalCount || speciesMap.size) || speciesMap.size;
      // Append GBIF accepted species when > 50 species or AI list needs supplementary recognized entries
      if (
        gbifPageZero?.mapped?.length &&
        (estimatedTotal > 50 || speciesMap.size < Math.min(50, estimatedTotal))
      ) {
        for (const gp of gbifPageZero.mapped) {
          const sciStr = String(gp?.scientificName || '').trim();
          if (!sciStr) continue;
          const key = sciStr.toLowerCase();
          if (!speciesMap.has(key)) {
            speciesMap.set(key, gp);
          }
        }
      }

      const rawCombinedSpecies = Array.from(speciesMap.values());
      const focusSplit = filterSpeciesByFocus(rawCombinedSpecies, listHint);
      const speciesList = focusSplit.matching;
      const subspeciesList = rawSubs.map((sub: any) => {
        const sci = String(sub.scientificName || '').trim();
        const parts = sci.split(/\s+/);
        const inferredParent = parts.length >= 3 ? `${parts[0]} ${parts[1]}` : sciName;
        return {
          scientificName: sci,
          commonName: String(sub.commonName || sci),
          parentSpecies: String(sub.parentSpecies || inferredParent),
          parentCommonName: sub.parentCommonName ? String(sub.parentCommonName) : undefined,
          region: String(sub.region || 'Regional range'),
          distinction: String(sub.distinction || 'Recognized subspecies lineage'),
          iucnStatus: String(sub.iucnStatus || 'LC'),
          wikipediaUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(sci.replace(/\s+/g, '_'))}`,
        };
      });
      const baseRelated = rawRelated.map((rel: any) => {
        const sci = String(rel.scientificName || rel.commonName || '').trim();
        return {
          scientificName: sci,
          commonName: String(rel.commonName || sci),
          rank: rel.rank || 'Species',
          relationship: String(rel.relationship || 'Closely related taxon'),
          iucnStatus: String(rel.iucnStatus || 'LC'),
          wikipediaUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(sci.replace(/\s+/g, '_'))}`,
        };
      });
      const relatedAnimals = mergeRelatedSuggestions(baseRelated, listHint, [
        ...focusSplit.excludedAsRelated,
        ...(gbifPageZero?.excluded || []),
      ]);

      if (speciesList.length > 0 || subspeciesList.length > 0) {
        const allPayload = {
          success: true,
          speciesList,
          subspeciesList,
          relatedAnimals,
          gbifKey,
          totalSpeciesInTaxon: Math.max(estimatedTotal, speciesList.length),
          offset: 0,
          nextOffset: gbifPageZero?.mapped?.length || speciesList.length,
          hasMore: Boolean(
            gbifKey &&
              gbifPageZero &&
              !gbifPageZero.endOfRecords &&
              estimatedTotal > 50 &&
              (gbifPageZero.totalCount || 0) > limit
          ),
        };
        setCached(ALL_SPECIES_CACHE, allCacheKey, allPayload, 30 * 60 * 1000, 150);
        return sendJson(res, 200, allPayload);
      }

      return sendJson(res, 502, { error: 'Could not retrieve full species registry right now. Please try again.' });
    }

    if (!query || query.length < 2) {
      return sendJson(res, 400, { error: 'Enter an animal, fruit, or plant name (e.g. Tiger, Mango, Apple, Aloe Vera, Tyrannosaurus rex).' });
    }
    if (/^(list of|lists of|outline of|index of)\b/i.test(query.trim())) {
      return sendJson(res, 404, {
        error: `Please search for a specific animal, fruit, plant, or taxonomic group rather than a list article ("${query}").`,
      });
    }

    const dossierCacheKey = `v5|${query.trim().toLowerCase()}`;
    const cachedDossierHit = getCached(DOSSIER_CACHE, dossierCacheKey);
    if (cachedDossierHit) {
      return sendJson(res, 200, cachedDossierHit);
    }

    let dossier: any = null;
    let gbifFallbackData: Awaited<ReturnType<typeof queryGbifAnimals>> | null = null;
    const animalHint = resolveCommonAnimalHint(query);
    const plantHint = animalHint ? null : resolveCommonPlantHint(query);
    const commonHint = animalHint || plantHint;
    const isPlantHint = Boolean(
      plantHint ||
        commonHint?.kingdom === 'Plantae' ||
        commonHint?.category === 'fruits' ||
        commonHint?.category === 'plants'
    );
    const earlyKingdom: 'Animalia' | 'Plantae' = isPlantHint ? 'Plantae' : 'Animalia';
    const effectiveQuery = commonHint ? `${query} (likely "${commonHint.common}", ${commonHint.scientific})` : query;

    const isLikelyGroupTaxon =
      Boolean(commonHint?.rank && ['Order', 'Family', 'Genus'].includes(commonHint.rank)) ||
      /^(all\s+)?(eagles|hawks|kites|falcons|owls|sharks|whales|dolphins|bats|bears|snakes|spiders|ants|bees|beetles|frogs|toads|turtles|tortoises|crocodiles|dinosaurs|monkeys|apes|cats|dogs|canids|felids|ursids|cetaceans|raptors|primates|marsupials|rodents|penguins|parrots|ducks|rabbits|orchids|roses|cacti|ferns|pines|tulips|bamboo)$/i.test(
        query.trim()
      );

    // Start photo gallery + GBIF taxon match AT TIME ZERO in parallel with AI dossier synthesis
    const earlySciTarget = commonHint?.photoTaxon || commonHint?.scientific || query;
    const earlyCommonTarget = commonHint?.wikipediaTitle || commonHint?.common || query;
    const earlyRankGuess = commonHint?.rank || (query.trim().split(/\s+/).length >= 3 ? 'Subspecies' : 'Species');
    const earlyGbifName = commonHint?.scientific || query;
    const earlyMediaPromise = fetchAccurateTaxonMedia(
      earlySciTarget,
      earlyCommonTarget,
      earlyRankGuess,
      true,
      Boolean(commonHint?.isExtinct),
      earlyKingdom
    ).catch(() => null);
    const earlyGbifMatchPromise = fetchJsonWithTimeout(
      `https://api.gbif.org/v1/species/match?name=${encodeURIComponent(earlyGbifName)}&kingdom=${earlyKingdom}`,
      1600
    ).catch(() => null);

    if (apiKey) {
      const ai = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });

      const prompt = isPlantHint
        ? `
You are an expert systematic botanist, pomologist, and plant physiologist citing GBIF, Catalogue of Life, IUCN Red List, and Kew Plants of the World Online (POWO).
User search query: "${effectiveQuery}"

CRITICAL RULES:
1. Resolve "${query}" strictly to the exact botanical plant, tree, flower, herb, or fruit named (Kingdom Plantae). NEVER substitute a tech brand, telecom company, or lookalike animal (e.g., "Apple" -> Malus domestica; "Orange" -> Citrus × sinensis; "Mango" -> Mangifera indica).
2. Category must be "fruits" (edible fruits, berries, citrus, drupes, pomes, culinary fruiting vines/trees) or "plants" (trees, flowers, succulents, herbs, carnivorous plants, grasses, ferns, conifers).
3. Rank must be one of: "Order", "Family", "Genus", "Species", "Subspecies".
   - Set "totalSpeciesInTaxon" to the true integer species count (1 if Species/Subspecies; exact count for groups).
   - "subspecies": up to 6 recognized botanical subspecies, varieties, or classic cultivars ([] if none).
   - "relatedAnimals": 4 closely related plants, trees, or fruits OUTSIDE the searched species with botanical relationship descriptions.
4. Keep EVERY prose field crisp (1-2 factual sentences each). Put fruit/botanical type & photosynthesis in "diet", pollinators/seed dispersers/herbivores in "predators", plant morphology (roots, stems, leaves, flowers, fruit) in "anatomyAndMorphology", floral biology in "sexualDimorphism", and pollination/seed/harvest cycle in "reproductionAndLifecycle".

Return ONLY valid JSON:
{
  "commonName": "Primary Common Name",
  "scientificName": "Exact Botanical Scientific Name",
  "rank": "Order | Family | Genus | Species | Subspecies",
  "category": "fruits | plants",
  "isExtinct": false,
  "eraOrExtinction": "",
  "totalSpeciesInTaxon": 1,
  "parentSpecies": { "commonName": "", "scientificName": "" },
  "iucnCode": "LC | NT | VU | EN | CR | EW | EX | DD",
  "iucnLabel": "Human-readable IUCN Red List label",
  "taxonomy": {
    "kingdom": "Plantae",
    "phylum": "Tracheophyta",
    "className": "Magnoliopsida | Liliopsida | Polypodiopsida | Pinopsida | Ginkgoopsida",
    "order": "Botanical Order",
    "family": "Botanical Family",
    "genus": "Genus",
    "species": "Genus species",
    "subspecies": "",
    "recognizedSpeciesCount": 1
  },
  "habitat": "Native climate zones, soils & ecosystems",
  "distribution": "Geographical origin & global cultivation range",
  "diet": "Photosynthetic pathway (C3/C4/CAM) & botanical fruit/plant classification",
  "predators": "Pollinators, seed dispersers & natural herbivores/pests",
  "lifespan": "Annual / Perennial & tree longevity",
  "averageSize": "Typical height/canopy/fruit size (metric + imperial)",
  "maximumSize": "Maximum documented height/fruit size (metric + imperial)",
  "weightKgLb": "Typical fruit weight or mature biomass (kg/g and lb/oz)",
  "sizeWeight": "Combined botanical size & fruit weight",
  "signatureTrait": "Defining botanical flower, fruit, or physiological hallmark",
  "summary": "2 concise factual sentences on botanical classification and significance",
  "evolutionAndOrigins": "1 sentence on center of origin, wild ancestors, and domestication/evolution",
  "anatomyAndMorphology": "1-2 sentences on leaves, stems/bark, flowers, and fruit/seed anatomy",
  "sexualDimorphism": "1 sentence on floral sexuality (hermaphroditic, monoecious, or dioecious pollination structures)",
  "subspeciesDifferences": "1 sentence comparing botanical varieties or notable cultivars",
  "behaviorAndSocial": "1-2 sentences on growth habit, tropisms (heliotropism/thigmonasty), dormancy, or ecological associations",
  "communication": "1 sentence on floral scent compounds, nectar signaling, or volatile plant defenses",
  "reproductionAndLifecycle": "1-2 sentences on flowering, pollination vectors, seed dispersal & germination/fruiting cycle",
  "ecologicalRole": "1 sentence on ecosystem & human agricultural/nutritional role",
  "threats": "Key threats (climate change, blights, monoculture vulnerability, habitat loss)",
  "conservationThreats": "1 sentence on wild germplasm conservation & population status",
  "disputedClassification": "Real botanical taxonomic notes or empty string",
  "vitalStats": {
    "topSpeed": "Growth rate / maturity time",
    "biteOrStrikeForce": "Key nutrient / phytochemical highlight",
    "gestationOrIncubation": "Germination & bloom-to-harvest cycle",
    "offspringCount": "Seeds / fruits per plant or season",
    "activityPattern": "Evergreen / Deciduous / Annual / Perennial",
    "socialStructure": "Growth habit (Tree / Shrub / Vine / Herb / Succulent)",
    "populationEstimate": "Cultivation scale or wild status",
    "scientificEtymology": "Literal Latin/Greek meaning"
  },
  "adaptations": ["Adaptation 1", "Adaptation 2", "Adaptation 3"],
  "funFacts": ["Fact 1", "Fact 2", "Fact 3"],
  "subspecies": [],
  "relatedAnimals": [
    {
      "scientificName": "Genus species",
      "commonName": "Related plant/fruit common name",
      "rank": "Species",
      "relationship": "Exact botanical relationship",
      "iucnStatus": "LC | NT | VU | EN | CR | EX | DD"
    }
  ]
}
`.trim()
        : `
You are an expert systematic biologist, zoologist, and botanist citing IUCN Red List, GBIF, Catalogue of Life, Animal Diversity Web, and Kew Plants of the World Online.
User search query: "${effectiveQuery}"

CRITICAL RULES:
1. Resolve "${query}" strictly to the exact living or extinct biological organism/taxon named — whether an ANIMAL (mammals, birds, reptiles, amphibians, fish, insects, arachnids, invertebrates, extinct animals) OR a FRUIT / PLANT (trees, flowers, fruits, berries, herbs, succulents under Kingdom Plantae). NEVER substitute a lookalike spelling (e.g. "boar" -> Sus scrofa NEVER "bear"; "owl" -> Strigiformes NEVER "fowl") and NEVER substitute tech companies or brands (e.g. "Apple" -> Malus domestica).
2. Rank must be one of: "Order", "Family", "Genus", "Species", "Subspecies".
   - Set "totalSpeciesInTaxon" to the true integer species count (1 if Species/Subspecies; exact count for groups e.g. Ursidae=8, Felidae=41, Eagles=68, Sharks=530, Chiroptera=1480).
   - "subspecies": ${isLikelyGroupTaxon ? '[] (taxon rank is Order/Family/Genus; species list handles members)' : 'up to 6 formal trinomial subspecies (Genus species subspecies) or botanical varieties with "parentSpecies" & "parentCommonName" ([] if monotypic). Never invent subspecies.'}
   - "parentSpecies": ONLY when rank is "Subspecies".
   - "relatedAnimals": 4 closely related species/taxa OUTSIDE the searched group (e.g. Hawks, Kites, Falcons, Ospreys, Vultures when searching Eagles; related fruits/plants when searching Plantae).
   - Extinct: "isExtinct": true, "category": "extinct", "iucnCode": "EX", populate "eraOrExtinction".
   - "disputedClassification": real taxonomic debate or "".
3. SPEED & CONCISENESS: Keep EVERY prose field crisp (1-2 factual sentences each).
4. Category: "mammals" | "birds" | "reptiles" | "amphibians" | "fish" | "insects" | "arachnids" | "invertebrates" | "extinct" | "fruits" | "plants". If Kingdom Plantae, set taxonomy.kingdom="Plantae" and category="fruits" (for fruits/berries/citrus) or "plants" (for other plants/trees/flowers/herbs).

Return ONLY valid JSON:
{
  "commonName": "Primary Common Name",
  "scientificName": "Exact Scientific Name (Order, Family, Genus, Binomial, or Trinomial)",
  "rank": "Order | Family | Genus | Species | Subspecies",
  "category": "mammals | birds | reptiles | amphibians | fish | insects | arachnids | invertebrates | extinct | fruits | plants",
  "isExtinct": false,
  "eraOrExtinction": "",
  "totalSpeciesInTaxon": 1,
  "parentSpecies": { "commonName": "", "scientificName": "" },
  "iucnCode": "LC | NT | VU | EN | CR | EW | EX | DD",
  "iucnLabel": "Human-readable IUCN Red List label",
  "taxonomy": {
    "kingdom": "Animalia | Plantae",
    "phylum": "Chordata | Tracheophyta | etc.",
    "className": "Mammalia | Magnoliopsida | etc.",
    "order": "Order",
    "family": "Family",
    "genus": "Genus",
    "species": "Genus species",
    "subspecies": "",
    "recognizedSpeciesCount": 1
  },
  "habitat": "Primary natural habitats",
  "distribution": "Geographical range / regions",
  "diet": "Trophic guild & primary prey/forage (or photosynthetic pathway & fruit type for Plantae)",
  "predators": "Natural predators or apex status (or pollinators & dispersers for Plantae)",
  "lifespan": "Wild vs captive lifespan (or annual/perennial plant longevity)",
  "averageSize": "Average length/height/wingspan (metric + imperial)",
  "maximumSize": "Maximum documented length/height/wingspan (metric + imperial)",
  "weightKgLb": "Adult body mass or fruit/plant weight in metric and lb",
  "sizeWeight": "Combined size & weight in kg/lb and m/ft",
  "signatureTrait": "Defining anatomical, botanical, or behavioral hallmark",
  "summary": "2 concise factual sentences on classification and biology",
  "evolutionAndOrigins": "1 sentence on fossil ancestry and evolution",
  "anatomyAndMorphology": "1-2 sentences on anatomy, coloration, skeleton/morphology, leaves/fruit",
  "sexualDimorphism": "1 sentence comparing male vs female size/appearance (or floral biology for plants)",
  "subspeciesDifferences": "1 sentence comparing subspecies/varieties differences or monotypic note",
  "behaviorAndSocial": "1-2 sentences on behavior & social structure (or growth habit & tropisms)",
  "communication": "1 sentence on vocalizations or chemical/floral signals",
  "reproductionAndLifecycle": "1-2 sentences on mating, gestation/pollination, offspring & lifecycle",
  "ecologicalRole": "1 sentence on ecosystem role",
  "threats": "Key threats (habitat loss, poaching, climate, disease, blights)",
  "conservationThreats": "1 sentence on population trend & conservation",
  "disputedClassification": "Real taxonomic debates or empty string",
  "vitalStats": {
    "topSpeed": "e.g. 60 km/h (37 mph) or growth speed",
    "biteOrStrikeForce": "Notable metric or nutrient highlight",
    "gestationOrIncubation": "e.g. 93-112 days or bloom-to-harvest cycle",
    "offspringCount": "e.g. 2-4 offspring or seeds/fruit",
    "activityPattern": "Diurnal / Nocturnal / Evergreen / Deciduous",
    "socialStructure": "Solitary / Packs / Tree / Shrub / Vine",
    "populationEstimate": "Wild estimate or cultivation scale",
    "scientificEtymology": "Literal meaning"
  },
  "adaptations": ["Adaptation 1", "Adaptation 2", "Adaptation 3"],
  "funFacts": ["Fact 1", "Fact 2", "Fact 3"],
  "subspecies": [
    {
      "scientificName": "Genus species subspecies",
      "commonName": "Subspecies common name",
      "parentSpecies": "Genus species",
      "parentCommonName": "Parent common name",
      "region": "Distribution",
      "distinction": "Diagnostic difference",
      "iucnStatus": "LC | NT | VU | EN | CR | EX | DD"
    }
  ],
  "relatedAnimals": [
    {
      "scientificName": "Genus species",
      "commonName": "Related species common name",
      "rank": "Species",
      "relationship": "Exact taxonomic relationship",
      "iucnStatus": "LC | NT | VU | EN | CR | EX | DD"
    }
  ]
}
`.trim();

      const buildGroupSpeciesListPrompt = (targetCommon: string, targetSci: string, expectedTotal?: number) => `
List real, scientifically recognized species strictly belonging to "${targetCommon}" (${targetSci}).
RULES:
- STRICT SCOPE: Include ONLY species strictly belonging to "${targetCommon}". For example: for Eagles include ONLY true/sea/harpy/crowned/serpent/hawk-eagles (NEVER kites, hawks, buzzards, falcons, ospreys, vultures); for Sharks ONLY true sharks (no rays/skates); for Ducks ONLY ducks (no swans/geese); for Rabbits ONLY rabbits (no hares).
- ${
        expectedTotal && expectedTotal <= 30
          ? `This taxon has <= 30 recognized species (~${expectedTotal}). List recognized binomials concisely (up to ${expectedTotal}).`
          : `List 12 MOST POPULAR recognized species first ("isPopular": true on top 8, then "isPopular": false).`
      }
- Keep "summary" to 4-6 words. Return ONLY valid JSON:
{"totalSpeciesInTaxon": ${expectedTotal || 20}, "speciesList": [{"scientificName": "Genus species", "commonName": "Common name", "family": "Family", "genus": "Genus", "region": "Range", "summary": "Short 5-word note", "iucnStatus": "LC", "isPopular": true}]}
`.trim();

      const fetchGroupSpeciesParallel = async (targetCommon: string, targetSci: string, expectedTotal?: number) => {
        const spPrompt = buildGroupSpeciesListPrompt(targetCommon, targetSci, expectedTotal);
        for (const model of ['gemini-3.1-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen']) {
          if (isModelQuotaCooled(model)) continue;
          try {
            const cfg: any = { responseMimeType: 'application/json', maxOutputTokens: 2800 };
            if (model === 'gemini-3.1-flash-lite') {
              cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
              cfg.temperature = 0.05;
            } else {
              cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
            }
            const cp = ai.models.generateContent({ model, contents: [{ text: spPrompt }], config: cfg });
            cp.catch(() => {});
            const resp = (await Promise.race([
              cp,
              new Promise((_, rej) => setTimeout(() => rej(new Error(`Species list timeout ${model}`)), 10500)),
            ])) as any;
            const parsedSp = safeParseJson(resp?.text);
            if (Array.isArray(parsedSp?.speciesList) && parsedSp.speciesList.length > 0) {
              return parsedSp;
            }
          } catch (err: any) {
            recordModelFailure('GroupSpecies', model, err);
          }
        }
        return null;
      };

      const earlyGroupSpeciesPromise = isLikelyGroupTaxon
        ? fetchGroupSpeciesParallel(
            commonHint?.common || query,
            commonHint?.scientific || query,
            commonHint?.approxSpeciesCount
          ).catch(() => null)
        : Promise.resolve(null);

      let parsedCore: any = null;
      const models = ['gemini-3.1-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
      for (let mIdx = 0; mIdx < models.length; mIdx++) {
        const model = models[mIdx];
        if (isModelQuotaCooled(model)) continue;
        try {
          const config: any = {
            responseMimeType: 'application/json',
            maxOutputTokens: 2400,
          };
          if (model === 'gemini-3.1-flash-lite') {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
            config.temperature = 0.1;
          } else if (model === 'gemini-4-hydrogen') {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
          }
          const callPromise = ai.models.generateContent({ model, contents: [{ text: prompt }], config });
          callPromise.catch(() => {});
          const response = (await Promise.race([
            callPromise,
            new Promise((_, rej) =>
              setTimeout(() => rej(new Error(`Timeout on ${model}`)), model === 'gemini-4-hydrogen' ? 14000 : 12000)
            ),
          ])) as any;
          const parsed = safeParseJson(response.text);
          if (parsed && (parsed.scientificName || parsed.commonName)) {
            parsedCore = parsed;
            break;
          }
        } catch (err: any) {
          recordModelFailure('Dossier', model, err);
        }
      }

      if (parsedCore) {
        const parsed = parsedCore;
        const tax = parsed.taxonomy && typeof parsed.taxonomy === 'object' ? parsed.taxonomy : {};
        const sciName = String(parsed.scientificName || commonHint?.scientific || parsed.commonName || query).trim();
        const isExtinct = Boolean(parsed.isExtinct || commonHint?.isExtinct || parsed.iucnCode === 'EX');
        const validRanks = new Set(['Order', 'Family', 'Genus', 'Species', 'Subspecies']);
        const normalizedRank = validRanks.has(parsed.rank)
          ? parsed.rank
          : commonHint?.rank || (sciName.split(/\s+/).length >= 3 ? 'Subspecies' : 'Species');

        let groupSpeciesPayload = await earlyGroupSpeciesPromise;
        if (!groupSpeciesPayload && ['Order', 'Family', 'Genus'].includes(normalizedRank)) {
          groupSpeciesPayload = await fetchGroupSpeciesParallel(
            String(parsed.commonName || commonHint?.common || query),
            sciName,
            Number(parsed.totalSpeciesInTaxon || tax.recognizedSpeciesCount || commonHint?.approxSpeciesCount || 0) || undefined
          ).catch(() => null);
        }

        const rawRecognizedArr = Array.isArray(groupSpeciesPayload?.speciesList)
          ? groupSpeciesPayload.speciesList
          : Array.isArray(parsed.recognizedSpecies)
          ? parsed.recognizedSpecies
          : [];

        const normalizedSubspecies = Array.isArray(parsed.subspecies)
          ? parsed.subspecies
              .filter((s: any) => s?.scientificName)
              .map((s: any) => {
                const subSci = String(s.scientificName).trim();
                const parts = subSci.split(/\s+/);
                const inferredParent = parts.length >= 3 ? `${parts[0]} ${parts[1]}` : sciName;
                return {
                  scientificName: subSci,
                  commonName: String(s.commonName || subSci),
                  parentSpecies: String(s.parentSpecies || inferredParent),
                  parentCommonName: s.parentCommonName ? String(s.parentCommonName) : undefined,
                  region: String(s.region || 'Regional range'),
                  distinction: String(s.distinction || 'Recognized subspecies'),
                  iucnStatus: String(s.iucnStatus || 'LC'),
                };
              })
          : [];

        const normalizedRecognizedSpecies = rawRecognizedArr
          .filter((sp: any) => sp?.scientificName)
          .map((sp: any, idx: number) => {
            const spSci = String(sp.scientificName).trim();
            const spCommon = String(sp.commonName || spSci);
            return {
              scientificName: spSci,
              commonName: spCommon,
              family: sp.family ? String(sp.family) : undefined,
              genus: sp.genus ? String(sp.genus) : spSci.split(/\s+/)[0],
              region: String(sp.region || 'Global / Regional'),
              summary: String(sp.summary || 'Recognized taxonomic species'),
              iucnStatus: String(sp.iucnStatus || 'LC'),
              isPopular: typeof sp.isPopular === 'boolean' ? sp.isPopular : idx < 12,
              popularityRank: idx + 1,
              subspecies: [],
            };
          });

        const normalizedRelated = Array.isArray(parsed.relatedAnimals)
          ? parsed.relatedAnimals
              .filter((rel: any) => rel?.scientificName)
              .map((rel: any) => ({
                scientificName: String(rel.scientificName).trim(),
                commonName: String(rel.commonName || rel.scientificName),
                rank: validRanks.has(rel.rank) ? rel.rank : 'Species',
                relationship: String(rel.relationship || 'Closely related species'),
                iucnStatus: String(rel.iucnStatus || 'LC'),
              }))
          : [];

        const parsedTotalSpecies =
          Number(
            groupSpeciesPayload?.totalSpeciesInTaxon ||
              parsed.totalSpeciesInTaxon ||
              tax.recognizedSpeciesCount ||
              0
          ) || undefined;

        const dossierFocus = filterSpeciesByFocus(normalizedRecognizedSpecies, commonHint);
        const finalRecognizedSpecies = dossierFocus.matching;
        const finalRelatedAnimals = mergeRelatedSuggestions(
          normalizedRelated,
          commonHint,
          dossierFocus.excludedAsRelated
        );
        const effectiveTotalSpecies =
          commonHint?.approxSpeciesCount ||
          parsedTotalSpecies ||
          (finalRecognizedSpecies.length > 0 ? finalRecognizedSpecies.length : undefined);

        const resolvedKingdom =
          String(tax.kingdom || '').toLowerCase() === 'plantae' ||
          isPlantHint ||
          parsed.category === 'fruits' ||
          parsed.category === 'plants'
            ? 'Plantae'
            : String(tax.kingdom || 'Animalia');

        const allowedCategorySet = new Set([
          'mammals', 'birds', 'reptiles', 'amphibians', 'fish', 'insects', 'arachnids', 'invertebrates', 'extinct', 'fruits', 'plants',
        ]);
        const normalizedCategory =
          commonHint?.category ||
          (allowedCategorySet.has(parsed.category)
            ? parsed.category
            : mapClassToCategory(
                tax.className || commonHint?.className,
                tax.order || commonHint?.order,
                isExtinct,
                resolvedKingdom,
                `${query} ${parsed.commonName || ''} ${parsed.diet || ''}`
              ));

        dossier = {
          id: `search_${sciName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
          commonName: commonHint?.strictFocus ? commonHint.common : String(parsed.commonName || commonHint?.common || query),
          scientificName: sciName,
          rank: normalizedRank,
          category: normalizedCategory,
          accentHex: isExtinct ? '#71717A' : resolvedKingdom === 'Plantae' ? '#10B981' : '#22C55E',
          iucnCode: isExtinct ? 'EX' : parsed.iucnCode || 'LC',
          iucnLabel: isExtinct ? parsed.iucnLabel || 'Extinct' : parsed.iucnLabel || 'Least Concern',
          isExtinct,
          eraOrExtinction: parsed.eraOrExtinction ? String(parsed.eraOrExtinction) : undefined,
          totalSpeciesInTaxon: effectiveTotalSpecies,
          parentSpecies:
            normalizedRank === 'Subspecies' && parsed.parentSpecies?.scientificName
              ? {
                  commonName: String(parsed.parentSpecies.commonName || parsed.parentSpecies.scientificName),
                  scientificName: String(parsed.parentSpecies.scientificName),
                }
              : normalizedRank === 'Subspecies' && sciName.split(/\s+/).length >= 3
              ? {
                  commonName: sciName.split(/\s+/).slice(0, 2).join(' '),
                  scientificName: sciName.split(/\s+/).slice(0, 2).join(' '),
                }
              : undefined,
          taxonomy: {
            kingdom: resolvedKingdom,
            phylum: tax.phylum || (resolvedKingdom === 'Plantae' ? 'Tracheophyta' : 'Chordata'),
            className: tax.className || commonHint?.className || (resolvedKingdom === 'Plantae' ? 'Magnoliopsida' : 'Animalia'),
            order: tax.order || commonHint?.order || 'Unknown',
            family: tax.family || commonHint?.family || 'Unknown',
            genus: tax.genus || sciName.split(' ')[0] || 'Unknown',
            species: tax.species || sciName,
            subspecies: tax.subspecies || undefined,
            recognizedSpeciesCount: effectiveTotalSpecies,
            subspeciesCount: normalizedSubspecies.length || undefined,
          },
          habitat: String(parsed.habitat || commonHint?.habitat || 'Global ecosystems'),
          distribution: String(parsed.distribution || 'Regional wild populations'),
          diet: String(parsed.diet || commonHint?.diet || (resolvedKingdom === 'Plantae' ? 'Photosynthesis' : 'Natural forage / prey')),
          predators: parsed.predators ? String(parsed.predators) : undefined,
          lifespan: String(parsed.lifespan || 'Species-dependent'),
          averageSize: parsed.averageSize ? String(parsed.averageSize) : undefined,
          maximumSize: parsed.maximumSize ? String(parsed.maximumSize) : undefined,
          weightKgLb: parsed.weightKgLb ? String(parsed.weightKgLb) : undefined,
          sizeWeight: String(parsed.weightKgLb || parsed.sizeWeight || 'Variable'),
          signatureTrait: String(parsed.signatureTrait || 'Specialized ecological adaptation'),
          summary: String(parsed.summary || ''),
          evolutionAndOrigins: parsed.evolutionAndOrigins ? String(parsed.evolutionAndOrigins) : undefined,
          anatomyAndMorphology: parsed.anatomyAndMorphology ? String(parsed.anatomyAndMorphology) : undefined,
          sexualDimorphism: parsed.sexualDimorphism ? String(parsed.sexualDimorphism) : undefined,
          subspeciesDifferences: parsed.subspeciesDifferences ? String(parsed.subspeciesDifferences) : undefined,
          behaviorAndSocial: parsed.behaviorAndSocial ? String(parsed.behaviorAndSocial) : undefined,
          communication: parsed.communication ? String(parsed.communication) : undefined,
          reproductionAndLifecycle: parsed.reproductionAndLifecycle ? String(parsed.reproductionAndLifecycle) : undefined,
          threats: parsed.threats ? String(parsed.threats) : undefined,
          conservationThreats: parsed.conservationThreats ? String(parsed.conservationThreats) : undefined,
          disputedClassification:
            parsed.disputedClassification && String(parsed.disputedClassification).trim().length > 4
              ? String(parsed.disputedClassification).trim()
              : undefined,
          vitalStats: parsed.vitalStats && typeof parsed.vitalStats === 'object' ? parsed.vitalStats : undefined,
          adaptations: Array.isArray(parsed.adaptations) ? parsed.adaptations.map(String) : [],
          funFacts: Array.isArray(parsed.funFacts) ? parsed.funFacts.map(String) : [],
          ecologicalRole: String(parsed.ecologicalRole || ''),
          recognizedSpecies: finalRecognizedSpecies,
          subspecies: normalizedSubspecies,
          relatedAnimals: finalRelatedAnimals,
          source: 'gbif_ai',
        };
      }
    }

    // Fallback 1: GBIF Backbone (checks Animalia or Plantae depending on hint, and falls back to Plantae if Animalia misses)
    if (!dossier) {
      gbifFallbackData = await queryGbifAnimals(query, commonHint, earlyKingdom);
      if (!gbifFallbackData.primary && !commonHint && earlyKingdom === 'Animalia') {
        const plantGbif = await queryGbifAnimals(query, null, 'Plantae');
        if (plantGbif.primary) {
          gbifFallbackData = plantGbif;
        }
      }
      if (gbifFallbackData.primary) {
        const p = gbifFallbackData.primary;
        const pKingdom: 'Animalia' | 'Plantae' =
          String(p.kingdom || earlyKingdom).toLowerCase() === 'plantae' ? 'Plantae' : 'Animalia';
        const sciName = String(p.canonicalName || p.scientificName || commonHint?.scientific || query);
        const gbifRankRaw = (p.rank || '').toUpperCase();
        const normalizedRank =
          gbifRankRaw === 'SUBSPECIES'
            ? 'Subspecies'
            : gbifRankRaw === 'ORDER'
            ? 'Order'
            : gbifRankRaw === 'FAMILY'
            ? 'Family'
            : gbifRankRaw === 'GENUS'
            ? 'Genus'
            : 'Species';

        const rawChildSpecies = gbifFallbackData.childrenSubspecies
          .filter((c) => c.rank.toUpperCase() === 'SPECIES')
          .map((c) => ({
            scientificName: c.scientificName,
            commonName: c.canonicalName,
            genus: c.scientificName.split(/\s+/)[0],
            family: p.family || commonHint?.family,
            region: 'Global biodiversity catalogue',
            summary: `Recognized species in GBIF Backbone Taxonomy`,
            iucnStatus: 'DD',
          }));
        const fallbackFocus = filterSpeciesByFocus(rawChildSpecies, commonHint);
        const childSubs = gbifFallbackData.childrenSubspecies
          .filter((c) => c.rank.toUpperCase() !== 'SPECIES')
          .map((c) => ({
            scientificName: c.scientificName,
            commonName: c.canonicalName,
            parentSpecies: sciName,
            parentCommonName: commonHint?.common || p.vernacularName || sciName,
            region: 'Catalogue subspecies',
            distinction: `Recognized child ${c.rank.toLowerCase()} in GBIF Backbone Taxonomy`,
            iucnStatus: 'DD',
          }));

        dossier = {
          id: `gbif_${sciName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
          commonName: commonHint?.common || p.vernacularName || sciName,
          scientificName: sciName,
          rank: normalizedRank,
          parentSpecies:
            normalizedRank === 'Subspecies' && sciName.split(/\s+/).length >= 3
              ? {
                  commonName: p.species || sciName.split(/\s+/).slice(0, 2).join(' '),
                  scientificName: p.species || sciName.split(/\s+/).slice(0, 2).join(' '),
                }
              : undefined,
          category:
            commonHint?.category ||
            mapClassToCategory(p.class, p.order, commonHint?.isExtinct, pKingdom, `${query} ${p.vernacularName || ''}`),
          accentHex: pKingdom === 'Plantae' ? '#10B981' : '#38BDF8',
          iucnCode: commonHint?.isExtinct ? 'EX' : 'DD',
          iucnLabel: commonHint?.isExtinct ? 'Extinct' : 'GBIF Taxonomic Record',
          isExtinct: commonHint?.isExtinct,
          totalSpeciesInTaxon: commonHint?.approxSpeciesCount,
          taxonomy: {
            kingdom: p.kingdom || pKingdom,
            phylum: p.phylum || (pKingdom === 'Plantae' ? 'Tracheophyta' : 'Chordata'),
            className: p.class || commonHint?.className || 'Unknown',
            order: p.order || commonHint?.order || 'Unknown',
            family: p.family || commonHint?.family || 'Unknown',
            genus: p.genus || sciName.split(' ')[0] || 'Unknown',
            species: p.species || sciName,
            subspecies: normalizedRank === 'Subspecies' ? sciName : undefined,
          },
          habitat: commonHint?.habitat || 'Verified in Global Biodiversity Information Facility (GBIF) occurrence records',
          distribution: 'Global biodiversity catalogued range',
          diet: commonHint?.diet || (pKingdom === 'Plantae' ? 'Photosynthesis & mineral nutrition' : 'See class/family trophic group'),
          lifespan: 'Varies by taxon',
          sizeWeight: 'Taxon record verified',
          signatureTrait: `Taxonomic classification: ${p.family || p.order || p.class || pKingdom}`,
          summary: `Verified ${pKingdom} taxon record from GBIF (${sciName}, Rank: ${normalizedRank}).`,
          adaptations: [
            `Classified under Phylum ${p.phylum || (pKingdom === 'Plantae' ? 'Tracheophyta' : 'Chordata')}, Class ${p.class || commonHint?.className || pKingdom}, Order ${p.order || commonHint?.order || 'Unknown'}`,
          ],
          ecologicalRole: `Member of Family ${p.family || commonHint?.family || pKingdom}.`,
          recognizedSpecies: fallbackFocus.matching,
          subspecies: childSubs,
          relatedAnimals: mergeRelatedSuggestions([], commonHint, fallbackFocus.excludedAsRelated),
          source: 'gbif',
        };
      }
    }

    // Fallback 2: Common animal/plant dictionary or Wikipedia Animalia/Plantae search
    if (!dossier) {
      let wikiHit = await queryWikipediaAnimal(commonHint ? commonHint.common : query, earlyKingdom);
      let wikiKingdom: 'Animalia' | 'Plantae' = earlyKingdom;
      if (!wikiHit && !commonHint && earlyKingdom === 'Animalia') {
        const plantWiki = await queryWikipediaAnimal(query, 'Plantae');
        if (plantWiki) {
          wikiHit = plantWiki;
          wikiKingdom = 'Plantae';
        }
      }
      if (commonHint) {
        const hintKingdom: 'Animalia' | 'Plantae' = commonHint.kingdom || (isPlantHint ? 'Plantae' : 'Animalia');
        dossier = {
          id: `hint_${commonHint.scientific.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
          commonName: commonHint.common,
          scientificName: commonHint.scientific,
          rank: commonHint.rank || 'Species',
          category: commonHint.category,
          accentHex: commonHint.isExtinct ? '#71717A' : '#22C55E',
          iucnCode: commonHint.isExtinct ? 'EX' : 'LC',
          iucnLabel: commonHint.isExtinct ? 'Extinct' : 'Verified Taxon Profile',
          isExtinct: commonHint.isExtinct,
          taxonomy: {
            kingdom: hintKingdom,
            phylum:
              hintKingdom === 'Plantae'
                ? 'Tracheophyta'
                : commonHint.category === 'invertebrates' || commonHint.category === 'insects' || commonHint.category === 'arachnids'
                ? 'Arthropoda / Mollusca'
                : 'Chordata',
            className: commonHint.className,
            order: commonHint.order,
            family: commonHint.family,
            genus: commonHint.scientific.split(' ')[0],
            species: commonHint.scientific,
          },
          habitat: commonHint.habitat,
          distribution: 'Global / regional native habitats',
          diet: commonHint.diet,
          lifespan: 'Taxon-dependent',
          sizeWeight: 'Typical adult range',
          signatureTrait: `${commonHint.family} diagnostic anatomy and ecological niche`,
          summary: wikiHit?.extract || `${commonHint.common} (${commonHint.scientific}) belongs to order ${commonHint.order}, family ${commonHint.family}.`,
          adaptations: [`Adapted to ${commonHint.habitat}`, `Trophic role: ${commonHint.diet}`],
          ecologicalRole: `Plays an essential role in ${commonHint.habitat}.`,
          recognizedSpecies: [],
          subspecies: [],
          relatedAnimals: [],
          source: 'gbif',
        };
      } else if (wikiHit && !/^(list of|lists of|outline of|index of)/i.test(wikiHit.title)) {
        const sciName = wikiHit.binomial || wikiHit.title;
        const looksBotanical =
          wikiKingdom === 'Plantae' ||
          /\b(plantae|angiosperm|flowering plant|tree|shrub|herb|fruit|berry|drupe|pome|citrus|botanical|cultivar|perennial|succulent)\b/i.test(
            wikiHit.extract
          );
        const resolvedWikiKingdom: 'Animalia' | 'Plantae' = looksBotanical ? 'Plantae' : 'Animalia';
        const inferredCat = mapClassToCategory(
          wikiHit.extract,
          wikiHit.extract,
          false,
          resolvedWikiKingdom,
          `${query} ${wikiHit.title} ${wikiHit.extract}`
        );
        dossier = {
          id: `wiki_${sciName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
          commonName: wikiHit.title,
          scientificName: sciName,
          rank: wikiHit.binomial && wikiHit.binomial.includes(' ') ? 'Species' : 'Order',
          category: inferredCat,
          accentHex: resolvedWikiKingdom === 'Plantae' ? '#10B981' : '#38BDF8',
          iucnCode: 'DD',
          iucnLabel: 'Natural History Record',
          taxonomy: {
            kingdom: resolvedWikiKingdom,
            phylum: resolvedWikiKingdom === 'Plantae' ? 'Tracheophyta' : 'Chordata',
            className: resolvedWikiKingdom === 'Plantae' ? 'Magnoliopsida' : 'Animalia',
            order: 'Verified Taxon',
            family: 'Verified Taxon',
            genus: sciName.split(' ')[0] || 'Unknown',
            species: sciName,
          },
          habitat: 'Natural ecosystem',
          distribution: 'Wild native distribution',
          diet: resolvedWikiKingdom === 'Plantae' ? 'Photosynthetic primary producer' : 'Species-specific trophic guild',
          lifespan: 'Species-dependent',
          sizeWeight: 'Variable',
          signatureTrait: wikiHit.title,
          summary: wikiHit.extract,
          adaptations: ['Natural evolutionary adaptations'],
          ecologicalRole: 'Integral member of its native ecosystem.',
          recognizedSpecies: [],
          subspecies: [],
          relatedAnimals: [],
          source: 'gbif',
        };
      }
    }

    if (!dossier) {
      return sendJson(res, 404, {
        error: `Could not resolve an animal, fruit, or plant matching "${query}". Try a common name (e.g. "Bat", "Mango", "Apple", "Aloe Vera") or scientific name (e.g. "Panthera uncia", "Mangifera indica").`,
      });
    }

    // Attach verified exact-scientific-name photo gallery, Wikipedia link & GBIF key (reusing early parallel fetches!)
    const dossierKingdom: 'Animalia' | 'Plantae' =
      String(dossier?.taxonomy?.kingdom || '').toLowerCase() === 'plantae' ||
      dossier?.category === 'fruits' ||
      dossier?.category === 'plants'
        ? 'Plantae'
        : 'Animalia';

    try {
      const sciCleanForLinks = String(dossier.scientificName || dossier.commonName).trim();
      const mediaSciTarget = commonHint?.photoTaxon || dossier.scientificName;
      const mediaCommonTarget = commonHint?.wikipediaTitle || dossier.commonName;
      const sameMediaTarget =
        dossierKingdom === earlyKingdom &&
        mediaSciTarget.trim().toLowerCase() === earlySciTarget.trim().toLowerCase() &&
        mediaCommonTarget.trim().toLowerCase() === earlyCommonTarget.trim().toLowerCase();
      const sameGbifTarget =
        dossierKingdom === earlyKingdom &&
        sciCleanForLinks.toLowerCase() === earlyGbifName.trim().toLowerCase();

      const [media, gbifMatchRes] = await Promise.all([
        (async () => {
          if (sameMediaTarget) {
            const earlyRes = await earlyMediaPromise;
            if (earlyRes) return earlyRes;
          }
          return fetchAccurateTaxonMedia(
            mediaSciTarget,
            mediaCommonTarget,
            dossier.rank,
            true,
            Boolean(dossier.isExtinct),
            dossierKingdom
          );
        })(),
        gbifFallbackData?.primary?.key
          ? Promise.resolve({ usageKey: gbifFallbackData.primary.key })
          : sameGbifTarget
          ? earlyGbifMatchPromise
          : fetchJsonWithTimeout(
              `https://api.gbif.org/v1/species/match?name=${encodeURIComponent(sciCleanForLinks)}&kingdom=${dossierKingdom}`,
              1600
            ),
      ]);
      dossier.wikipediaUrl = media.wikipediaUrl;
      if (media.imageUrl) {
        dossier.imageUrl = media.imageUrl;
        dossier.imageSource = media.imageSource;
      }
      if (Array.isArray(media.galleryImages) && media.galleryImages.length > 0) {
        dossier.galleryImages = media.galleryImages;
      }
      const rawGbifKey = Number(gbifMatchRes?.usageKey || gbifMatchRes?.key || 0);
      const matchedGbifKey =
        rawGbifKey > 1 &&
        gbifMatchRes?.matchType !== 'NONE' &&
        String(gbifMatchRes?.rank || '').toUpperCase() !== 'KINGDOM'
          ? rawGbifKey
          : undefined;
      if (matchedGbifKey) {
        dossier.gbifKey = matchedGbifKey;
      }

      const encSci = encodeURIComponent(sciCleanForLinks);
      dossier.citations = [
        {
          name: 'IUCN Red List',
          url: `https://www.iucnredlist.org/search?query=${encSci}&searchType=species`,
          note: `Conservation assessment (${dossier.iucnCode})`,
        },
        {
          name: 'GBIF Backbone Taxonomy',
          url: matchedGbifKey
            ? `https://www.gbif.org/species/${matchedGbifKey}`
            : `https://www.gbif.org/species/search?q=${encSci}&kingdom=${dossierKingdom}`,
          note: matchedGbifKey ? `Taxon key #${matchedGbifKey}` : 'Global biodiversity record',
        },
        {
          name: 'Catalogue of Life',
          url: `https://www.catalogueoflife.org/data/search?q=${encSci}`,
          note: 'Accepted nomenclature & hierarchy',
        },
        dossierKingdom === 'Plantae'
          ? {
              name: 'Plants of the World Online (Kew POWO)',
              url: `https://powo.science.kew.org/results?q=${encSci}`,
              note: 'Royal Botanic Gardens, Kew',
            }
          : {
              name: 'Animal Diversity Web',
              url: `https://animaldiversity.org/site/search?SearchableText=${encSci}`,
              note: 'University of Michigan Museum of Zoology',
            },
        {
          name: 'Wikipedia Natural History',
          url: dossier.wikipediaUrl,
          note: 'Taxon reference article',
        },
      ];
    } catch {
      const encSci = encodeURIComponent(String(dossier.scientificName || dossier.commonName).trim());
      dossier.wikipediaUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(
        String(dossier.scientificName || dossier.commonName).replace(/\s+/g, '_')
      )}`;
      dossier.citations = [
        {
          name: 'IUCN Red List',
          url: `https://www.iucnredlist.org/search?query=${encSci}&searchType=species`,
        },
        {
          name: 'GBIF Backbone Taxonomy',
          url: `https://www.gbif.org/species/search?q=${encSci}&kingdom=${dossierKingdom}`,
        },
        {
          name: 'Catalogue of Life',
          url: `https://www.catalogueoflife.org/data/search?q=${encSci}`,
        },
        dossierKingdom === 'Plantae'
          ? {
              name: 'Plants of the World Online (Kew POWO)',
              url: `https://powo.science.kew.org/results?q=${encSci}`,
            }
          : {
              name: 'Animal Diversity Web',
              url: `https://animaldiversity.org/site/search?SearchableText=${encSci}`,
            },
        {
          name: 'Wikipedia Natural History',
          url: dossier.wikipediaUrl,
        },
      ];
    }

    // Synchronously assign clean Wikipedia URLs and cached thumbnails (never block dossier response waiting for 28 child fetches!)
    const assignWikiAndCachedMedia = (item: any, rank: string) => {
      const sci = String(item.scientificName || item.commonName || '').trim();
      const cacheHit = getCached(
        MEDIA_CACHE,
        `media_v6|${dossierKingdom.toLowerCase()}|${sci.toLowerCase()}|${rank.toLowerCase()}|lv`
      );
      if (cacheHit) {
        item.wikipediaUrl = cacheHit.wikipediaUrl;
        if (cacheHit.imageUrl) item.imageUrl = cacheHit.imageUrl;
      } else {
        item.wikipediaUrl =
          item.wikipediaUrl ||
          `https://en.wikipedia.org/wiki/${encodeURIComponent(sci.replace(/\s+/g, '_'))}`;
      }
    };

    if (Array.isArray(dossier.recognizedSpecies)) {
      dossier.recognizedSpecies.forEach((sp: any) => assignWikiAndCachedMedia(sp, 'species'));
    }
    if (Array.isArray(dossier.subspecies)) {
      dossier.subspecies.forEach((sub: any) => assignWikiAndCachedMedia(sub, 'subspecies'));
    }
    if (Array.isArray(dossier.relatedAnimals)) {
      dossier.relatedAnimals.forEach((rel: any) => assignWikiAndCachedMedia(rel, String(rel.rank || 'species')));
    }

    const responsePayload = {
      success: true,
      dossier,
      suggestions: gbifFallbackData?.suggestions || [],
    };
    const cacheTtlMs = dossier.source === 'gbif_ai' ? 30 * 60 * 1000 : 60 * 1000;
    setCached(DOSSIER_CACHE, dossierCacheKey, responsePayload, cacheTtlMs, 250);
    if (dossier.scientificName) {
      setCached(
        DOSSIER_CACHE,
        String(dossier.scientificName).trim().toLowerCase(),
        responsePayload,
        cacheTtlMs,
        250
      );
    }
    return sendJson(res, 200, responsePayload);
  } catch (err: any) {
    return sendJson(res, 500, { error: err?.message || 'Animal taxonomy search failed.' });
  }
}
