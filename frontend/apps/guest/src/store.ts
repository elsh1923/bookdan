import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { mergeSaved, type ShownCurrency } from '@bookdan/domain';
import type { Language } from '@bookdan/i18n';

// Only small UI state lives here. Server data lives in TanStack Query.
interface PrefsState {
  hydrated: boolean;
  onboarded: boolean;
  language: Language | null; // null until the guest has been offered a choice
  currency: ShownCurrency;
  recentSearches: string[];
  saved: string[]; // wishlist: property ids
  savedRemoved: string[]; // removed on this phone and not yet told to the server
  viewed: string[]; // property ids the guest opened, newest first
  draftGuestName: string; // typed at checkout; survives a session expiry
  ownerKey: string | null; // whose saved and viewed lists these are; null while nobody has signed in
  claimFor: (key: string) => void;
  forgetGuest: () => void;
  setLanguage: (l: Language) => void;
  setCurrency: (c: ShownCurrency) => void;
  finishOnboarding: () => void;
  addRecent: (q: string) => void;
  clearRecent: () => void;
  toggleSaved: (id: string) => void;
  /** Applies the server's list after a sync. True when the guest changed something meanwhile that still has to be sent. */
  setSaved: (ids: string[], sent: { add: string[]; remove: string[] }) => boolean;
  addViewed: (id: string) => void;
  setDraftGuestName: (name: string) => void;
}

// Everything on the phone that says something about one person. Language and currency are the phone's, so they stay.
const NOTHING_PERSONAL = { recentSearches: [], saved: [], savedRemoved: [], viewed: [], draftGuestName: '', ownerKey: null };

export const usePrefs = create<PrefsState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      onboarded: false,
      language: null,
      currency: 'ETB',
      recentSearches: [],
      saved: [],
      savedRemoved: [],
      viewed: [],
      draftGuestName: '',
      ownerKey: null,
      // At sign-in. What was saved while signed out stays; what belonged to someone else is dropped before it can be sent to the new account.
      claimFor: (ownerKey) => set((s) => (s.ownerKey && s.ownerKey !== ownerKey ? { ...NOTHING_PERSONAL, ownerKey } : { ownerKey })),
      forgetGuest: () => set(NOTHING_PERSONAL),
      setLanguage: (language) => set({ language }),
      setCurrency: (currency) => set({ currency }),
      finishOnboarding: () => set({ onboarded: true }),
      addRecent: (q) =>
        set((s) => {
          const t = q.trim();
          if (!t) return s;
          return { recentSearches: [t, ...s.recentSearches.filter((x) => x !== t)].slice(0, 6) };
        }),
      clearRecent: () => set({ recentSearches: [] }),
      setDraftGuestName: (draftGuestName) => set({ draftGuestName }),
      addViewed: (id) => set((s) => (s.viewed[0] === id ? s : { viewed: [id, ...s.viewed.filter((x) => x !== id)].slice(0, 10) })),
      toggleSaved: (id) =>
        set((st) =>
          st.saved.includes(id)
            ? { saved: st.saved.filter((x) => x !== id), savedRemoved: [id, ...st.savedRemoved.filter((x) => x !== id)] }
            : { saved: [id, ...st.saved], savedRemoved: st.savedRemoved.filter((x) => x !== id) },
        ),
      // The server's list replaces the phone's, except for what the guest changed while the sync was on its way. An unchanged list keeps the same
      // array, so nothing that watches it (the sync itself) runs again.
      setSaved: (ids, sent) => {
        const { unsent, ...next } = mergeSaved(get(), ids, sent);
        set(next);
        return unsent;
      },
    }),
    {
      name: 'guest-prefs',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        onboarded: s.onboarded,
        language: s.language,
        currency: s.currency,
        recentSearches: s.recentSearches,
        saved: s.saved,
        savedRemoved: s.savedRemoved,
        viewed: s.viewed,
        draftGuestName: s.draftGuestName,
        ownerKey: s.ownerKey,
      }),
      onRehydrateStorage: () => () => usePrefs.setState({ hydrated: true }),
    },
  ),
);
