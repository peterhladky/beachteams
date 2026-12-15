import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { offerTextsByLanguage, type OfferTexts } from '../constants/offerTexts';
import { playTextsByLanguage, type PlayTexts } from '../constants/playTexts';
import { teamTextsByLanguage, type TeamTexts } from '../constants/teamTexts';
import { texts, type Texts } from '../i18n/texts';
import { DEFAULT_LANGUAGE, toLanguage, type Language } from '../i18n/types';
import { getMyLanguage } from '../services/profile';
import { useSession } from './useSession';

type LanguageState = {
  language: Language;
  /** True while a logged-in member's saved language is being read. */
  loading: boolean;
  /** Switches the language of the logged-in member (call only after the save worked). */
  setLanguage: (language: Language) => void;
};

// Without the provider (for example in small component tests) everything is English.
const LanguageContext = createContext<LanguageState>({
  language: DEFAULT_LANGUAGE,
  loading: false,
  setLanguage: () => undefined,
});

async function readLanguage(userId: string): Promise<Language> {
  try {
    const result = await getMyLanguage(userId);
    return result.ok ? toLanguage(result.language) : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const userId = session?.user.id;
  // The language belongs to one member id: nothing is kept when the member changes or logs out.
  const [known, setKnown] = useState<{ userId: string; language: Language } | null>(null);
  const chosenFor = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void readLanguage(userId).then((language) => {
      // A language chosen on My profile while the read was running wins.
      if (active && chosenFor.current !== userId) setKnown({ userId, language });
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const current = userId && known?.userId === userId ? known.language : DEFAULT_LANGUAGE;
  const value: LanguageState = {
    language: current,
    loading: !!userId && known?.userId !== userId,
    setLanguage: (language) => {
      if (!userId) return;
      chosenFor.current = userId;
      setKnown({ userId, language });
    },
  };

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageState {
  return useContext(LanguageContext);
}

export function useTexts(): Texts {
  return texts[useLanguage().language];
}

/** The texts of the Teams screens in the member's language. */
export function useTeamTexts(): TeamTexts {
  return teamTextsByLanguage[useLanguage().language];
}

/** The texts of the Play calendar and its pop-up in the member's language. */
export function usePlayTexts(): PlayTexts {
  return playTextsByLanguage[useLanguage().language];
}

/** The texts of the replacement offer form and My replacements in the member's language. */
export function useOfferTexts(): OfferTexts {
  return offerTextsByLanguage[useLanguage().language];
}
