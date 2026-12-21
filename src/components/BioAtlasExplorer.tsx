import React, { useEffect, useState } from 'react';
import {
  Search,
  Loader2,
  ExternalLink,
  BookOpen,
  Microscope,
  Sprout,
  Bookmark,
  Check,
  AlertTriangle,
  ArrowRight,
  ZoomIn,
  X,
} from 'lucide-react';
import { buildApiUrl, buildAiHeaders, parseJsonResponse } from '../lib/apiClient';
import { isStudyPackSaved, toggleStudyPackItem } from '../lib/studyCollections';
import { RangeMapCard } from './RangeMapCard';

export type BioAtlasRealm = 'botany' | 'fungi' | 'microbiology';

export interface AtlasDossier {
  id: string;
  realm: BioAtlasRealm;
  commonName: string;
  scientificName: string;
  rank: string;
  category: string;
  gbifKey?: number;
  wikipediaUrl: string;
  taxonomy: {
    kingdom: string;
    phylum: string;
    className: string;
    order: string;
    family: string;
    genus: string;
    species: string;
  };
  overview: string;
  cellularAndMorphology: string;
  habitatOrNiche: string;
  ecologicalAndMedicalRole: string[];
  keyFacts: string[];
  relatedTaxa: string[];
  images: Array<{
    url: string;
    caption: string;
    sourceName: string;
    sourceUrl?: string;
    mediaType: string;
  }>;
  citations: Array<{ name: string; url: string; note?: string }>;
}

const BOTANY_FILTER_TABS = [
  { id: 'all', label: 'All Plants & Fruits' },
  { id: 'fruits', label: 'Fruits & Berries' },
  { id: 'trees', label: 'Trees & Palms' },
  { id: 'flowers', label: 'Flowers & Aquatic' },
  { id: 'medicinal', label: 'Carnivorous & Medicinal' },
] as const;

type BotanyGroup = 'fruits' | 'trees' | 'flowers' | 'medicinal';

const STARTER_SPECIMENS: Record<
  BioAtlasRealm,
  Array<{ query: string; label: string; scientific: string; tag: string; blurb: string; group?: BotanyGroup }>
> = {
  botany: [
    {
      query: 'Mango',
      label: 'Mango',
      scientific: 'Mangifera indica',
      tag: 'Tropical Stone Fruit (Drupe)',
      group: 'fruits',
      blurb: 'Aromatic South Asian drupe rich in carotenoids and vitamin C borne on evergreen panicles.',
    },
    {
      query: 'Apple',
      label: 'Apple',
      scientific: 'Malus domestica',
      tag: 'Rosaceae Pome Fruit',
      group: 'fruits',
      blurb: 'Crisp temperate pome derived from the swollen floral receptacle of Malus domestica.',
    },
    {
      query: 'Banana',
      label: 'Banana',
      scientific: 'Musa acuminata',
      tag: 'Giant Herbaceous Berry',
      group: 'fruits',
      blurb: 'Botanical berry growing in pendant hands from an overlapping leaf-sheath pseudostem.',
    },
    {
      query: 'Orange',
      label: 'Sweet Orange',
      scientific: 'Citrus × sinensis',
      tag: 'Rutaceae Hesperidium Fruit',
      group: 'fruits',
      blurb: 'Aromatic citrus hesperidium with oil-gland rind and juice vesicles high in vitamin C.',
    },
    {
      query: 'Strawberry',
      label: 'Garden Strawberry',
      scientific: 'Fragaria × ananassa',
      tag: 'Aggregate Accessory Fruit',
      group: 'fruits',
      blurb: 'Juicy swollen receptacle studded externally with tiny seed-like achenes.',
    },
    {
      query: 'Pineapple',
      label: 'Pineapple',
      scientific: 'Ananas comosus',
      tag: 'Bromeliad Multiple Fruit',
      group: 'fruits',
      blurb: 'Coalesced spike of over 100 individual berries thriving in warm climates via CAM photosynthesis.',
    },
    {
      query: 'Watermelon',
      label: 'Watermelon',
      scientific: 'Citrullus lanatus',
      tag: 'Cucurbitaceae Pepo Fruit',
      group: 'fruits',
      blurb: 'Trailing desert-adapted vine producing ~92% water-rich lycopene-red pepo fruits.',
    },
    {
      query: 'Avocado',
      label: 'Avocado',
      scientific: 'Persea americana',
      tag: 'Lauraceae Lipid-Rich Berry',
      group: 'fruits',
      blurb: 'Creamy single-seeded berry packed with monounsaturated oleic acid and synchronous flowers.',
    },
    {
      query: 'Helianthus annuus',
      label: 'Common Sunflower',
      scientific: 'Helianthus annuus',
      tag: 'Asteraceae Flower',
      group: 'flowers',
      blurb: 'Solar-tracking young capitulum composed of fertile disc florets and sterile ray florets.',
    },
    {
      query: 'Dionaea muscipula',
      label: 'Venus Flytrap',
      scientific: 'Dionaea muscipula',
      tag: 'Carnivorous Angiosperm',
      group: 'medicinal',
      blurb: 'Trigger-hair mechanosensory bilobed trap capturing insect nitrogen in nutrient-poor bogs.',
    },
    {
      query: 'Aloe vera',
      label: 'Aloe Vera',
      scientific: 'Aloe vera',
      tag: 'Medicinal Succulent',
      group: 'medicinal',
      blurb: 'Stemless succulent storing soothing polysaccharide mucilage inside thick CAM-photosynthetic leaves.',
    },
    {
      query: 'Adansonia digitata',
      label: 'African Baobab',
      scientific: 'Adansonia digitata',
      tag: 'Savanna Bottle Tree',
      group: 'trees',
      blurb: 'Iconic long-lived tree storing up to 120,000 liters of water and bat-pollinated night blooms.',
    },
    {
      query: 'Sequoiadendron giganteum',
      label: 'Giant Sequoia',
      scientific: 'Sequoiadendron giganteum',
      tag: 'Gymnosperm Conifer',
      group: 'trees',
      blurb: 'Massive Sierra Nevada redwood with tannin-rich fire-resistant bark and serotinous cones.',
    },
    {
      query: 'Ginkgo biloba',
      label: 'Maidenhair Tree (Ginkgo)',
      scientific: 'Ginkgo biloba',
      tag: 'Living Fossil Gymnosperm',
      group: 'trees',
      blurb: 'Last surviving member of Division Ginkgophyta bearing fan-shaped dichotomous veins.',
    },
    {
      query: 'Nymphaea alba',
      label: 'White Water Lily',
      scientific: 'Nymphaea alba',
      tag: 'Aquatic Basal Angiosperm',
      group: 'flowers',
      blurb: 'Floating-leaf hydrophyte with extensive aerenchyma gas channels supplying submerged rhizomes.',
    },
  ],
  fungi: [
    {
      query: 'Amanita muscaria',
      label: 'Fly Agaric',
      scientific: 'Amanita muscaria',
      tag: 'Ectomycorrhizal Basidiomycete',
      blurb: 'Classic gilled mushroom with white veil warts forming birch & pine root mycorrhizae.',
    },
    {
      query: 'Saccharomyces cerevisiae',
      label: 'Baker’s / Brewer’s Yeast',
      scientific: 'Saccharomyces cerevisiae',
      tag: 'Unicellular Ascomycete',
      blurb: 'Model eukaryotic bud-dividing yeast driving alcoholic fermentation & genetics research.',
    },
    {
      query: 'Penicillium chrysogenum',
      label: 'Penicillium Mold',
      scientific: 'Penicillium chrysogenum',
      tag: 'Conidial Ascomycete',
      blurb: 'Brush-like conidiophore fungus producing the beta-lactam antibiotic penicillin.',
    },
    {
      query: 'Ophiocordyceps unilateralis',
      label: 'Zombie-Ant Fungus',
      scientific: 'Ophiocordyceps unilateralis',
      tag: 'Entomopathogenic Fungus',
      blurb: 'Specialized parasite altering carpenter ant foraging behavior to optimize spore dispersal.',
    },
    {
      query: 'Xanthoria parietina',
      label: 'Maritime Sunburst Lichen',
      scientific: 'Xanthoria parietina',
      tag: 'Fungal–Algal Symbiosis',
      blurb: 'Foliose mutualism uniting mycobiont hyphae with green Trebouxia photobionts.',
    },
    {
      query: 'Rhizopus stolonifer',
      label: 'Black Bread Mold',
      scientific: 'Rhizopus stolonifer',
      tag: 'Zygomycete',
      blurb: 'Coenocytic zygote-forming fungus with stolons, rhizoids & tall black sporangiophores.',
    },
  ],
  microbiology: [
    {
      query: 'Escherichia coli',
      label: 'Escherichia coli',
      scientific: 'Escherichia coli',
      tag: 'Gram-Negative Rod Bacterium',
      blurb: 'Facultative anaerobic coliform model organism of mammalian gut microbiota and molecular cloning.',
    },
    {
      query: 'Bacteriophage T4',
      label: 'T4 Bacteriophage',
      scientific: 'Escherichia virus T4',
      tag: 'Double-Stranded DNA Virus',
      blurb: 'Icosahedral head and contractile tail sheath nanomachine infecting bacterial hosts.',
    },
    {
      query: 'Paramecium caudatum',
      label: 'Paramecium',
      scientific: 'Paramecium caudatum',
      tag: 'Ciliated Protozoan',
      blurb: 'Slipper-shaped freshwater ciliate featuring contractile vacuoles and a macronucleus.',
    },
    {
      query: 'Amoeba proteus',
      label: 'Amoeba proteus',
      scientific: 'Amoeba proteus',
      tag: 'Amoeboid Protist',
      blurb: 'Dynamic unicellular eukaryote moving and phagocytosing prey with actin pseudopodia.',
    },
    {
      query: 'Plasmodium falciparum',
      label: 'Malaria Parasite',
      scientific: 'Plasmodium falciparum',
      tag: 'Apicomplexan Protozoan',
      blurb: 'Vector-borne apicomplexan protist cycling between Anopheles mosquitoes & human erythrocytes.',
    },
    {
      query: 'Staphylococcus aureus',
      label: 'Staphylococcus aureus',
      scientific: 'Staphylococcus aureus',
      tag: 'Gram-Positive Coccus',
      blurb: 'Grape-like golden coccal clusters studied intensively in clinical bacteriology & peptidoglycan biology.',
    },
  ],
};

const REALM_META: Record<BioAtlasRealm, { heading: string; placeholder: string }> = {
  botany: {
    heading: 'Fruits, Plants & Flora · Kingdom Plantae Atlas',
    placeholder: 'Search any fruit, plant, flower, tree, or herb (e.g. Mango, Apple, Banana, Sunflower, Aloe vera)...',
  },
  fungi: {
    heading: 'Kingdom Fungi · Mycology & Lichens Atlas',
    placeholder: 'Search any mushroom, yeast, mold, mycorrhiza, or lichen (e.g. Agaricus bisporus, Candida albicans, Truffle)...',
  },
  microbiology: {
    heading: 'Bacteria, Protozoa & Viruses · Microbiology Atlas',
    placeholder: 'Search any bacterium, virus, archaeon, amoeba, or parasite (e.g. Vibrio cholerae, SARS-CoV-2, Euglena)...',
  },
};

interface BioAtlasExplorerProps {
  realm: BioAtlasRealm;
  initialDossier?: AtlasDossier | null;
  onStudyPackChanged?: () => void;
}

export const BioAtlasExplorer: React.FC<BioAtlasExplorerProps> = ({
  realm,
  initialDossier = null,
  onStudyPackChanged,
}) => {
  const [searchText, setSearchText] = useState('');
  const [dossier, setDossier] = useState<AtlasDossier | null>(initialDossier);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [brokenImgs, setBrokenImgs] = useState<Record<string, boolean>>({});
  const [lightboxImg, setLightboxImg] = useState<{ url: string; caption: string } | null>(null);
  const [savedTick, setSavedTick] = useState(0);

  const [botanyFilter, setBotanyFilter] = useState<'all' | BotanyGroup>('all');

  useEffect(() => {
    setBotanyFilter('all');
    if (initialDossier && initialDossier.realm === realm) {
      setDossier(initialDossier);
    } else if (!initialDossier) {
      setDossier(null);
    }
  }, [initialDossier, realm]);

  const starters =
    realm === 'botany' && botanyFilter !== 'all'
      ? STARTER_SPECIMENS.botany.filter((st) => st.group === botanyFilter)
      : STARTER_SPECIMENS[realm];
  const meta = REALM_META[realm];

  const handleLoadSpecimen = async (q: string) => {
    const clean = q.trim();
    if (!clean) return;
    setSearchText(clean);
    setLoading(true);
    setError('');
    try {
      const res = await fetch(buildApiUrl('/api/animals'), {
        method: 'POST',
        headers: buildAiHeaders(),
        body: JSON.stringify({ action: 'atlas_dossier', realm, query: clean }),
      });
      const data = await parseJsonResponse<any>(res, 'Unable to load specimen dossier.');
      if (!data?.dossier) throw new Error(data?.error || 'Specimen profile not found.');
      setDossier(data.dossier as AtlasDossier);
    } catch (err: any) {
      setError(err?.message || 'Unable to fetch biological specimen details.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleOfflineSave = (item: AtlasDossier) => {
    toggleStudyPackItem({
      id: item.id,
      kind: 'atlas',
      title: item.commonName,
      subtitle: item.scientificName,
      category: item.category,
      imageUrl: item.images?.[0]?.url,
      summary: item.overview,
      savedAt: Date.now(),
      payload: item,
    });
    setSavedTick((t) => t + 1);
    onStudyPackChanged?.();
  };

  const validImages = (dossier?.images || []).filter((img) => !brokenImgs[img.url]);
  const isSaved = dossier ? isStudyPackSaved(dossier.id) : false;
  void savedTick;

  return (
    <div className="space-y-6">
      {/* Atlas Search Bar */}
      <section className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            {realm === 'microbiology' ? (
              <Microscope className="w-4 h-4 text-[#22C55E]" />
            ) : (
              <Sprout className="w-4 h-4 text-[#22C55E]" />
            )}
            <span>{meta.heading}</span>
          </div>
          <span className="text-xs text-slate-500 dark:text-zinc-400">
            Real photos, micrographs &amp; verified GBIF taxonomy
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleLoadSpecimen(searchText);
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#22C55E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={meta.placeholder}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#22C55E]"
            />
          </div>
          <button
            type="submit"
            disabled={loading || searchText.trim().length < 2}
            className="px-4 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>Inspect Specimen</span>
          </button>
        </form>
      </section>

      {/* Botany Group Filter Tabs */}
      {realm === 'botany' && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {BOTANY_FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setBotanyFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
                botanyFilter === tab.id
                  ? 'bg-[#22C55E] text-white border-[#22C55E]'
                  : 'bg-white dark:bg-[#0A0A0A] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-[#27272A] hover:border-[#22C55E]/50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Curated Quick Specimens Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {starters.map((st) => (
          <button
            key={st.query}
            type="button"
            onClick={() => handleLoadSpecimen(st.query)}
            className={`text-left rounded-xl border p-4 transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
              dossier?.scientificName.toLowerCase().includes(st.scientific.toLowerCase())
                ? 'border-[#22C55E] bg-[#22C55E]/10'
                : 'border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] hover:border-[#22C55E]/60'
            }`}
          >
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-[#22C55E]">{st.tag}</div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">{st.label}</div>
              <div className="text-xs italic font-serif text-slate-500 dark:text-zinc-400">
                {st.scientific}
              </div>
              <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed pt-1">
                {st.blurb}
              </p>
            </div>
            <div className="text-xs font-bold text-[#22C55E] inline-flex items-center gap-1 pt-1">
              <span>Load Dossier &amp; Images</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </button>
        ))}
      </section>

      {loading && (
        <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-6 flex items-center justify-center gap-2.5 text-xs sm:text-sm text-slate-600 dark:text-zinc-300">
          <Loader2 className="w-4 h-4 animate-spin text-[#22C55E]" />
          <span>Retrieving authentic specimens, micrographs, and GBIF taxonomy...</span>
        </div>
      )}

      {error && !loading && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 flex items-center gap-2 text-xs text-rose-500">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {dossier && !loading && (
        <article className="space-y-5">
          <section className="bio-card-contain rounded-xl border border-[#22C55E]/40 bg-white dark:bg-[#0A0A0A] p-5 sm:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-slate-200 dark:border-[#27272A] pb-4">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#22C55E]">{dossier.category}</div>
                <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                  {dossier.commonName}
                </h3>
                <p className="text-sm italic font-serif text-slate-600 dark:text-zinc-300">
                  {dossier.scientificName} · Rank: {dossier.rank}
                </p>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-zinc-300 leading-relaxed pt-2 max-w-4xl">
                  {dossier.overview}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleOfflineSave(dossier)}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    isSaved
                      ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]'
                      : 'border-slate-200 dark:border-[#27272A] text-slate-700 dark:text-zinc-200 hover:border-[#22C55E]'
                  }`}
                >
                  {isSaved ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                  <span>{isSaved ? 'Saved Offline' : 'Save Offline'}</span>
                </button>
              </div>
            </div>

            {/* Verified Photos & Micrographs */}
            {validImages.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {validImages.map((img, i) => (
                  <div
                    key={`${img.url}-${i}`}
                    className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#0D1017] overflow-hidden flex flex-col justify-between"
                  >
                    <div className="px-3 py-1.5 border-b border-slate-200 dark:border-[#27272A] flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-[#22C55E] truncate">{img.mediaType}</span>
                      <button
                        type="button"
                        onClick={() => setLightboxImg({ url: img.url, caption: img.caption })}
                        className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        <ZoomIn className="w-3 h-3" />
                        <span>Zoom</span>
                      </button>
                    </div>
                    <div
                      onClick={() => setLightboxImg({ url: img.url, caption: img.caption })}
                      className="h-44 bg-[#080B10] flex items-center justify-center overflow-hidden cursor-zoom-in"
                    >
                      <img
                        src={img.url}
                        alt={img.caption || dossier.commonName}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImgs((prev) => ({ ...prev, [img.url]: true }))
                        }
                        className="max-w-full max-h-full w-auto h-auto object-contain"
                      />
                    </div>
                    <div className="p-2.5 border-t border-slate-200 dark:border-[#27272A] text-[11px] space-y-1">
                      <p className="text-slate-700 dark:text-zinc-200 line-clamp-2">{img.caption}</p>
                      <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400">
                        <span className="truncate">{img.sourceName}</span>
                        <a
                          href={img.sourceUrl || img.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline shrink-0"
                        >
                          <span>Source</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Morphology, Habitat & Taxonomy Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-4 space-y-1.5">
                <div className="text-xs font-bold text-[#22C55E]">
                  Cellular Structure &amp; Morphology
                </div>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
                  {dossier.cellularAndMorphology}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-4 space-y-1.5">
                <div className="text-xs font-bold text-[#22C55E]">Habitat, Host &amp; Niche</div>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
                  {dossier.habitatOrNiche}
                </p>
                <div className="pt-2 text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                  {dossier.taxonomy.kingdom} &rarr; {dossier.taxonomy.phylum} &rarr;{' '}
                  {dossier.taxonomy.order} &rarr; {dossier.taxonomy.family}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-4 space-y-2">
                <div className="text-xs font-bold text-[#22C55E]">
                  Ecological &amp; Medical Significance
                </div>
                <ul className="space-y-1 text-xs sm:text-sm text-slate-700 dark:text-zinc-300">
                  {dossier.ecologicalAndMedicalRole.map((pt, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="font-mono font-bold text-[#22C55E]">{i + 1}.</span>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-4 space-y-2.5">
                <div className="text-xs font-bold text-[#22C55E]">Key Scientific Facts</div>
                <ul className="space-y-1 text-xs text-slate-700 dark:text-zinc-300">
                  {dossier.keyFacts.map((fact, i) => (
                    <li key={i}>• {fact}</li>
                  ))}
                </ul>
                {dossier.relatedTaxa.length > 0 && (
                  <div className="pt-1 flex flex-wrap gap-1.5">
                    {dossier.relatedTaxa.map((rel) => (
                      <button
                        key={rel}
                        type="button"
                        onClick={() => handleLoadSpecimen(rel)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#18181B] hover:border-[#22C55E] text-[11px] font-semibold text-slate-700 dark:text-zinc-200 cursor-pointer"
                      >
                        {rel}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Verified References */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-[#27272A] text-xs">
              <BookOpen className="w-4 h-4 text-[#22C55E]" />
              <span className="font-bold text-slate-900 dark:text-white">Sources:</span>
              {dossier.citations.map((c, idx) => (
                <a
                  key={idx}
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                >
                  <span>{c.name}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              ))}
            </div>
          </section>

          {realm !== 'microbiology' && (
            <RangeMapCard
              scientificName={dossier.scientificName}
              commonName={dossier.commonName}
              gbifKey={dossier.gbifKey}
              kingdom={realm === 'botany' ? 'Plantae' : 'Fungi'}
            />
          )}
        </article>
      )}

      {lightboxImg && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex flex-col"
          onClick={() => setLightboxImg(null)}
        >
          <div className="px-4 py-3 flex items-center justify-between text-white border-b border-white/15">
            <span className="text-xs font-semibold truncate">{lightboxImg.caption}</span>
            <button
              type="button"
              onClick={() => setLightboxImg(null)}
              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 flex items-center justify-center p-4">
            <img
              src={lightboxImg.url}
              alt={lightboxImg.caption}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[85vh] object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
