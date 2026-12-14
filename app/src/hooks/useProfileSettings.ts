import { useCallback, useEffect, useRef, useState } from 'react';

import { texts } from '../i18n/texts';
import { validateProfileEdit } from '../lib/profileValidation';
import {
  changeMyPassword,
  getMyProfile,
  updateMyLanguage,
  updateMyUsername,
  type MyProfile,
  type ProfileLanguage,
} from '../services/profile';
import { useLanguage } from './useLanguage';
import { useSession } from './useSession';

type LoadState = 'loading' | 'error' | 'ready';
type MessageKey = 'saved' | 'nameFailed' | 'languageFailed' | 'passwordFailed';

export function useProfileSettings() {
  const { session } = useSession();
  const { language: appLanguage, setLanguage: setAppLanguage } = useLanguage();
  const userId = session?.user.id;
  const profileTexts = texts[appLanguage].profile;

  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [initial, setInitial] = useState<MyProfile>({ username: '', language: 'en' });
  const [name, setName] = useState('');
  const [language, setLanguage] = useState<ProfileLanguage>('en');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [nameError, setNameError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [messageKeys, setMessageKeys] = useState<MessageKey[]>([]);
  const [nameTaken, setNameTaken] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const request = userId ? getMyProfile(userId) : Promise.resolve({ ok: false } as const);
    void request.then((result) => {
      if (!active) return;
      if (!result.ok) {
        setLoadState('error');
        return;
      }
      setInitial(result.profile);
      setName(result.profile.username);
      setLanguage(result.profile.language);
      setLoadState('ready');
    });
    return () => {
      active = false;
    };
  }, [userId, attempt]);

  const load = useCallback(() => {
    setLoadState('loading');
    setAttempt((value) => value + 1);
  }, []);

  const dirty =
    name.trim() !== initial.username || language !== initial.language || password !== '' || repeat !== '';
  const canSave = dirty && !saving;

  async function save() {
    if (busy.current || !dirty) return;
    setMessageKeys([]);
    setNameTaken(false);
    setNameError(undefined);
    setPasswordError(undefined);

    const errors = validateProfileEdit({ name, password, repeat }, appLanguage);
    if (errors.name || errors.password) {
      setNameError(errors.name);
      setPasswordError(errors.password);
      return;
    }

    busy.current = true;
    setSaving(true);
    try {
      const trimmed = name.trim();
      const failed: MessageKey[] = [];
      let anySaved = false;
      let nameTaken = false;

      if (trimmed !== initial.username) {
        const result = await updateMyUsername(trimmed);
        if (!mounted.current) return;
        if (result.ok) {
          anySaved = true;
          setInitial((prev) => ({ ...prev, username: trimmed }));
          setName(trimmed);
        } else if (result.kind === 'username_taken') {
          nameTaken = true;
        } else {
          failed.push('nameFailed');
        }
      }

      if (language !== initial.language) {
        const result = await updateMyLanguage(language);
        if (!mounted.current) return;
        if (result.ok) {
          anySaved = true;
          setInitial((prev) => ({ ...prev, language }));
          // The whole app switches now (only after a successful save).
          setAppLanguage(language);
        } else {
          failed.push('languageFailed');
        }
      }

      if (password !== '' || repeat !== '') {
        const result = await changeMyPassword(password);
        if (!mounted.current) return;
        if (result.ok) {
          anySaved = true;
          setPassword('');
          setRepeat('');
        } else {
          failed.push('passwordFailed');
        }
      }

      // Kept as keys, so they are shown in whatever language the app has when they are rendered.
      setNameTaken(nameTaken);
      if (failed.length > 0) setMessageKeys(failed);
      else if (anySaved) setMessageKeys(['saved']);
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return {
    loadState,
    load,
    name,
    setName,
    language,
    setLanguage,
    password,
    setPassword,
    repeat,
    setRepeat,
    nameError: nameError ?? (nameTaken ? profileTexts.nameTaken : undefined),
    passwordError,
    message: messageKeys.length > 0 ? messageKeys.map((key) => profileTexts[key]).join(' ') : undefined,
    saving,
    canSave,
    save,
  };
}
