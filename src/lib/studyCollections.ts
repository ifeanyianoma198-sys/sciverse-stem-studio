export interface SavedStudyPackItem {
  id: string;
  kind: 'animal' | 'anatomy' | 'atlas';
  title: string;
  subtitle: string;
  category: string;
  imageUrl?: string;
  summary: string;
  savedAt: number;
  payload: any;
}

export interface CustomFlashcardItem {
  id: string;
  category: 'Calculus' | 'Trigonometry' | 'Mechanics' | 'Electricity' | 'Chemistry' | 'Algebra' | 'Biology & Zoology';
  title: string;
  frontFormula: string;
  explanation: string;
  examTip: string;
  variables: string[];
  savedAt: number;
}

const STUDY_PACK_STORAGE_KEY = 'sciverse_offline_study_pack_v1';
const CUSTOM_FLASHCARDS_KEY = 'sciverse_custom_flashcards_v1';

export function getSavedStudyPack(): SavedStudyPackItem[] {
  try {
    const raw = localStorage.getItem(STUDY_PACK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function isStudyPackSaved(id: string): boolean {
  return getSavedStudyPack().some((item) => item.id === id);
}

export function toggleStudyPackItem(item: SavedStudyPackItem): { saved: boolean; items: SavedStudyPackItem[] } {
  const current = getSavedStudyPack();
  const exists = current.some((x) => x.id === item.id);
  const next = exists
    ? current.filter((x) => x.id !== item.id)
    : [{ ...item, savedAt: Date.now() }, ...current].slice(0, 60);
  try {
    localStorage.setItem(STUDY_PACK_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Trim oldest entries if mobile browser storage is constrained
    try {
      localStorage.setItem(STUDY_PACK_STORAGE_KEY, JSON.stringify(next.slice(0, 20)));
    } catch {
      // Ignore unrecoverable storage quota errors
    }
  }
  return { saved: !exists, items: next };
}

export function removeStudyPackItem(id: string): SavedStudyPackItem[] {
  const next = getSavedStudyPack().filter((x) => x.id !== id);
  try {
    localStorage.setItem(STUDY_PACK_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write error
  }
  return next;
}

export function getCustomFlashcards(): CustomFlashcardItem[] {
  try {
    const raw = localStorage.getItem(CUSTOM_FLASHCARDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomFlashcard(card: Omit<CustomFlashcardItem, 'savedAt'>): {
  added: boolean;
  cards: CustomFlashcardItem[];
} {
  const current = getCustomFlashcards();
  const exists = current.some((c) => c.id === card.id || c.title.toLowerCase() === card.title.toLowerCase());
  if (exists) return { added: false, cards: current };
  const next: CustomFlashcardItem[] = [{ ...card, savedAt: Date.now() }, ...current].slice(0, 80);
  try {
    localStorage.setItem(CUSTOM_FLASHCARDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota limits cleanly
  }
  return { added: true, cards: next };
}

export function removeCustomFlashcard(id: string): CustomFlashcardItem[] {
  const next = getCustomFlashcards().filter((c) => c.id !== id);
  try {
    localStorage.setItem(CUSTOM_FLASHCARDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
  return next;
}
