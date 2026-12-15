import type { Language } from '../i18n/types';

type WeekdayText = { label: string; short: string };

export type TeamTexts = {
  myTeams: string;
  addTeam: string;
  empty: string;
  loadError: string;
  tryAgain: string;
  loading: string;
  save: string;
  saving: string;
  saveError: string;
  formTitle: string;
  manageTeams: string;
  inactive: string;
  showInactive: string;
  manageEmpty: string;
  manageLoadError: string;
  manageSaveError: string;
  editTitle: string;
  editEntry: string;
  editLoadError: string;
  editLoading: string;
  editSaveError: string;
  roster: {
    heading: string;
    loading: string;
    loadError: string;
    confirmTitle: (name: string) => string;
    remove: string;
    marked: string;
  };
  deactivateTitle: string;
  cancel: string;
  deactivate: string;
  activeLabel: string;
  done: string;
  notSet: string;
  members: {
    label: string;
    placeholder: string;
    none: string;
    searching: string;
    searchError: string;
    chosen: string;
    remove: string;
  };
  external: {
    title: string;
    note: string;
    nameLabel: string;
    contactLabel: string;
    email: string;
    whatsapp: string;
    add: string;
    remove: string;
    marker: string;
    errors: {
      nameLength: string;
      nameTaken: string;
      email: string;
      whatsapp: string;
      contactTaken: string;
    };
  };
  players: {
    loadError: string;
    owner: string;
    loading: string;
  };
  labels: {
    season: string;
    year: string;
    place: string;
    court: string;
    weekday: string;
    startTime: string;
    endTime: string;
    seasonStart: string;
    seasonEnd: string;
    totalCharge: string;
    chargePerPerson: string;
  };
  errors: {
    season: string;
    yearRequired: string;
    yearInvalid: string;
    placeRequired: string;
    placeInvalid: string;
    courtRequired: string;
    courtInvalid: string;
    weekday: string;
    startTime: string;
    endTime: string;
    endBeforeStart: string;
    seasonStart: string;
    seasonEnd: string;
    seasonEndBeforeStart: string;
    chargeInvalid: string;
  };
  seasons: { winter: string; summer: string };
  /** Index 0 = Monday ... 6 = Sunday. */
  weekdays: WeekdayText[];
};

const en: TeamTexts = {
  myTeams: 'My Teams',
  addTeam: 'Add Team',
  empty: 'The list is empty.',
  loadError: 'We could not load your teams. Check your connection and try again.',
  tryAgain: 'Try again',
  loading: 'Loading your teams',
  save: 'Save',
  saving: 'Saving...',
  saveError: 'We could not save the team. Check your connection and try again.',
  formTitle: 'Add Team',
  manageTeams: 'Manage Teams',
  inactive: 'Inactive',
  showInactive: 'Show inactive teams',
  manageEmpty: 'You do not own any team yet.',
  manageLoadError: 'We could not load your teams. Check your connection and try again.',
  manageSaveError: 'We could not save the change. Check your connection and try again.',
  editTitle: 'Edit team',
  editEntry: 'Edit team',
  editLoadError: 'We could not load this team. Check your connection and try again.',
  editLoading: 'Loading the team',
  editSaveError: 'We could not save the changes. Check your connection and try again.',
  roster: {
    heading: 'Current members',
    loading: 'Loading the members',
    loadError: 'We could not load the members. Check your connection and try again.',
    confirmTitle: (name: string) => `Remove ${name} from this team?`,
    remove: 'Remove',
    marked: 'Will be removed when you press Save',
  },
  deactivateTitle: 'Deactivate this team?',
  cancel: 'Cancel',
  deactivate: 'Deactivate',
  activeLabel: 'Active',
  done: 'Done',
  notSet: 'not set',
  members: {
    label: 'Members',
    placeholder: 'Search by username',
    none: 'No members found',
    searching: 'Searching...',
    searchError: 'Could not search right now. You can still save the team.',
    chosen: 'Chosen members',
    remove: 'Remove',
  },
  external: {
    title: 'External players',
    note: 'Only add people who agree.',
    nameLabel: 'Player name',
    contactLabel: 'Contact',
    email: 'E-mail',
    whatsapp: 'WhatsApp',
    add: 'Add',
    remove: 'Remove',
    marker: 'external',
    errors: {
      nameLength: 'Please enter 3 to 20 characters.',
      nameTaken: 'This name is already in the list.',
      email: 'That does not look like an e-mail address.',
      whatsapp: 'Use an international number like +421 900 000 000.',
      contactTaken: 'This contact is already in the list.',
    },
  },
  players: {
    loadError: 'We could not load the players. Try again.',
    owner: 'owner',
    loading: 'Loading players',
  },
  labels: {
    season: 'Season',
    year: 'Year',
    place: 'Place',
    court: 'Court',
    weekday: 'Day of the week',
    startTime: 'Start time',
    endTime: 'End time',
    seasonStart: 'Season start date',
    seasonEnd: 'Season end date',
    totalCharge: 'Total court charge (EUR, optional)',
    chargePerPerson: 'Charge per person (EUR, optional)',
  },
  errors: {
    season: 'Please choose Winter or Summer.',
    yearRequired: 'Please enter the year.',
    yearInvalid: 'The year must have 4 digits.',
    placeRequired: 'Please enter the place.',
    placeInvalid: 'The place can have at most 2 words and 30 characters.',
    courtRequired: 'Please enter the court.',
    courtInvalid: 'The court can have at most 2 characters.',
    weekday: 'Please choose a day of the week.',
    startTime: 'Please choose the start time.',
    endTime: 'Please choose the end time.',
    endBeforeStart: 'The end time must be after the start time.',
    seasonStart: 'Please choose the season start date.',
    seasonEnd: 'Please choose the season end date.',
    seasonEndBeforeStart: 'The season end date cannot be before the start date.',
    chargeInvalid: 'Enter an amount of 0 or more with at most 2 decimals.',
  },
  seasons: { winter: 'Winter', summer: 'Summer' },
  weekdays: [
    { label: 'Monday', short: 'Mon' },
    { label: 'Tuesday', short: 'Tue' },
    { label: 'Wednesday', short: 'Wed' },
    { label: 'Thursday', short: 'Thu' },
    { label: 'Friday', short: 'Fri' },
    { label: 'Saturday', short: 'Sat' },
    { label: 'Sunday', short: 'Sun' },
  ],
};

const sk: TeamTexts = {
  myTeams: 'Moje tímy',
  addTeam: 'Pridať tím',
  empty: 'Zoznam je prázdny.',
  loadError: 'Tvoje tímy sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.',
  tryAgain: 'Skúsiť znova',
  loading: 'Načítavajú sa tvoje tímy',
  save: 'Uložiť',
  saving: 'Ukladá sa...',
  saveError: 'Tím sa nepodarilo uložiť. Skontroluj pripojenie a skús to znova.',
  formTitle: 'Pridať tím',
  manageTeams: 'Spravovať tímy',
  inactive: 'Neaktívny',
  showInactive: 'Zobraziť neaktívne tímy',
  manageEmpty: 'Zatiaľ nevlastníš žiadny tím.',
  manageLoadError: 'Tvoje tímy sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.',
  manageSaveError: 'Zmenu sa nepodarilo uložiť. Skontroluj pripojenie a skús to znova.',
  editTitle: 'Upraviť tím',
  editEntry: 'Upraviť tím',
  editLoadError: 'Tento tím sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.',
  editLoading: 'Načítava sa tím',
  editSaveError: 'Zmeny sa nepodarilo uložiť. Skontroluj pripojenie a skús to znova.',
  roster: {
    heading: 'Súčasní členovia',
    loading: 'Načítavajú sa členovia',
    loadError: 'Členov sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.',
    confirmTitle: (name: string) => `Odstrániť ${name} z tohto tímu?`,
    remove: 'Odstrániť',
    marked: 'Odstráni sa po stlačení Uložiť',
  },
  deactivateTitle: 'Deaktivovať tento tím?',
  cancel: 'Zrušiť',
  deactivate: 'Deaktivovať',
  activeLabel: 'Aktívny',
  done: 'Hotovo',
  notSet: 'nezadané',
  members: {
    label: 'Členovia',
    placeholder: 'Hľadať podľa používateľského mena',
    none: 'Nenašli sa žiadni členovia',
    searching: 'Hľadá sa...',
    searchError: 'Teraz sa nedá hľadať. Tím môžeš aj tak uložiť.',
    chosen: 'Vybraní členovia',
    remove: 'Odstrániť',
  },
  external: {
    title: 'Externí hráči',
    note: 'Pridávaj len ľudí, ktorí s tým súhlasia.',
    nameLabel: 'Meno hráča',
    contactLabel: 'Kontakt',
    email: 'E-mail',
    whatsapp: 'WhatsApp',
    add: 'Pridať',
    remove: 'Odstrániť',
    marker: 'externý',
    errors: {
      nameLength: 'Zadaj 3 až 20 znakov.',
      nameTaken: 'Toto meno už v zozname je.',
      email: 'Toto nevyzerá ako e-mailová adresa.',
      whatsapp: 'Použi medzinárodné číslo, napr. +421 900 000 000.',
      contactTaken: 'Tento kontakt už v zozname je.',
    },
  },
  players: {
    loadError: 'Hráčov sa nepodarilo načítať. Skús to znova.',
    owner: 'vlastník',
    loading: 'Načítavajú sa hráči',
  },
  labels: {
    season: 'Sezóna',
    year: 'Rok',
    place: 'Miesto',
    court: 'Kurt',
    weekday: 'Deň v týždni',
    startTime: 'Začiatok',
    endTime: 'Koniec',
    seasonStart: 'Začiatok sezóny',
    seasonEnd: 'Koniec sezóny',
    totalCharge: 'Celková cena kurtu (EUR, nepovinné)',
    chargePerPerson: 'Cena na osobu (EUR, nepovinné)',
  },
  errors: {
    season: 'Vyber zimu alebo leto.',
    yearRequired: 'Zadaj rok.',
    yearInvalid: 'Rok musí mať 4 číslice.',
    placeRequired: 'Zadaj miesto.',
    placeInvalid: 'Miesto môže mať najviac 2 slová a 30 znakov.',
    courtRequired: 'Zadaj kurt.',
    courtInvalid: 'Kurt môže mať najviac 2 znaky.',
    weekday: 'Vyber deň v týždni.',
    startTime: 'Vyber čas začiatku.',
    endTime: 'Vyber čas konca.',
    endBeforeStart: 'Koniec musí byť po začiatku.',
    seasonStart: 'Vyber začiatok sezóny.',
    seasonEnd: 'Vyber koniec sezóny.',
    seasonEndBeforeStart: 'Koniec sezóny nemôže byť pred jej začiatkom.',
    chargeInvalid: 'Zadaj sumu 0 alebo viac s najviac 2 desatinnými miestami.',
  },
  seasons: { winter: 'Zima', summer: 'Leto' },
  weekdays: [
    { label: 'pondelok', short: 'Po' },
    { label: 'utorok', short: 'Ut' },
    { label: 'streda', short: 'St' },
    { label: 'štvrtok', short: 'Št' },
    { label: 'piatok', short: 'Pi' },
    { label: 'sobota', short: 'So' },
    { label: 'nedeľa', short: 'Ne' },
  ],
};

export const teamTextsByLanguage: Record<Language, TeamTexts> = { en, sk };

/** English texts (the default language). */
export const teamTexts = en;

/** English names, kept for code that is not translated yet (Play calendar, #111). */
export const SEASONS = [
  { value: 'winter', label: 'Winter' },
  { value: 'summer', label: 'Summer' },
] as const;

export const WEEKDAYS = [
  { value: 1, label: 'Monday', short: 'Mon' },
  { value: 2, label: 'Tuesday', short: 'Tue' },
  { value: 3, label: 'Wednesday', short: 'Wed' },
  { value: 4, label: 'Thursday', short: 'Thu' },
  { value: 5, label: 'Friday', short: 'Fri' },
  { value: 6, label: 'Saturday', short: 'Sat' },
  { value: 7, label: 'Sunday', short: 'Sun' },
] as const;
