import type { Language } from './types';

/** Language choices are shown in their own name, in every language. */
export const languageNames = { en: 'English', sk: 'Slovenčina' } as const;

const en = {
  tabs: {
    myTeams: 'My Teams',
    playCalendar: 'Play calendar',
    myReplacements: 'My replacements',
    myProfile: 'My profile',
  },
  auth: {
    loading: 'Loading...',
    logoutButton: 'Log out',
    logoutTitle: 'Log out?',
    cancel: 'Cancel',
  },
  profile: {
    nameLabel: 'Display name',
    languageLabel: 'Language',
    passwordLabel: 'New password',
    repeatLabel: 'Repeat new password',
    save: 'Save',
    saving: 'Saving...',
    tryAgain: 'Try again',
    loadError: 'Your profile could not be loaded. Check your connection and try again.',
    nameTaken: 'This name is already taken.',
    saved: 'Your changes are saved.',
    nameFailed: 'The name could not be saved. Please try again.',
    languageFailed: 'The language could not be saved. Please try again.',
    passwordFailed: 'The password could not be changed. Please try again.',
  },
  validation: {
    usernameEmpty: 'Please enter a username.',
    usernameLength: 'The username needs 3 to 20 characters.',
    passwordEmpty: 'Please enter a password.',
    passwordShort: 'The password needs at least 8 characters.',
    passwordCapital: 'The password needs a capital letter.',
    passwordSmall: 'The password needs a small letter.',
    passwordNumber: 'The password needs a number.',
    passwordSpecial: 'The password needs a special character.',
    repeatEmpty: 'Please repeat the password.',
    passwordsDiffer: 'The passwords do not match.',
  },
};

// `typeof en` makes the compiler reject a missing Slovak text.
const sk: typeof en = {
  tabs: {
    myTeams: 'Moje tímy',
    playCalendar: 'Kalendár hier',
    myReplacements: 'Moje náhrady',
    myProfile: 'Môj profil',
  },
  auth: {
    loading: 'Načítava sa...',
    logoutButton: 'Odhlásiť sa',
    logoutTitle: 'Odhlásiť sa?',
    cancel: 'Zrušiť',
  },
  profile: {
    nameLabel: 'Zobrazované meno',
    languageLabel: 'Jazyk',
    passwordLabel: 'Nové heslo',
    repeatLabel: 'Zopakuj nové heslo',
    save: 'Uložiť',
    saving: 'Ukladá sa...',
    tryAgain: 'Skúsiť znova',
    loadError: 'Tvoj profil sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.',
    nameTaken: 'Toto meno je už obsadené.',
    saved: 'Zmeny sú uložené.',
    nameFailed: 'Meno sa nepodarilo uložiť. Skús to znova.',
    languageFailed: 'Jazyk sa nepodarilo uložiť. Skús to znova.',
    passwordFailed: 'Heslo sa nepodarilo zmeniť. Skús to znova.',
  },
  validation: {
    usernameEmpty: 'Zadaj používateľské meno.',
    usernameLength: 'Používateľské meno musí mať 3 až 20 znakov.',
    passwordEmpty: 'Zadaj heslo.',
    passwordShort: 'Heslo musí mať aspoň 8 znakov.',
    passwordCapital: 'Heslo musí obsahovať veľké písmeno.',
    passwordSmall: 'Heslo musí obsahovať malé písmeno.',
    passwordNumber: 'Heslo musí obsahovať číslicu.',
    passwordSpecial: 'Heslo musí obsahovať špeciálny znak.',
    repeatEmpty: 'Zopakuj heslo.',
    passwordsDiffer: 'Heslá sa nezhodujú.',
  },
};

export type Texts = typeof en;

export const texts: Record<Language, Texts> = { en, sk };
