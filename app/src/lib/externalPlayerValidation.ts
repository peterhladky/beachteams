import { teamTextsByLanguage } from '../constants/teamTexts';
import type { Language } from '../i18n/types';

export type ContactKind = 'email' | 'whatsapp';
export type ExternalPlayer = { name: string; kind: ContactKind; contact: string };
export type ExternalPlayerInput = ExternalPlayer;

export type ExternalPlayerResult = { ok: true; player: ExternalPlayer } | { ok: false; error: string };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const WHATSAPP = /^\+[0-9]{8,15}$/;

/** Checks one external player before it is added to the form. Error messages never repeat the contact. */
export function validateExternalPlayer(
  input: ExternalPlayerInput,
  existingExternal: ExternalPlayer[],
  chosenMembers: { id: string; username: string }[],
  language: Language = 'en',
): ExternalPlayerResult {
  const e = teamTextsByLanguage[language].external.errors;
  const name = input.name.trim();
  if (name.length < 3 || name.length > 20) return { ok: false, error: e.nameLength };
  const lowerName = name.toLowerCase();
  if (
    existingExternal.some((p) => p.name.trim().toLowerCase() === lowerName) ||
    chosenMembers.some((m) => m.username.trim().toLowerCase() === lowerName)
  ) {
    return { ok: false, error: e.nameTaken };
  }

  if (input.kind === 'email') {
    const contact = input.contact.trim().toLowerCase();
    if (!EMAIL.test(contact) || contact.length > 254) return { ok: false, error: e.email };
    if (existingExternal.some((p) => p.kind === 'email' && p.contact.trim().toLowerCase() === contact)) {
      return { ok: false, error: e.contactTaken };
    }
    return { ok: true, player: { name, kind: 'email', contact } };
  }

  const contact = input.contact.trim().replace(/ /g, '');
  if (!WHATSAPP.test(contact)) return { ok: false, error: e.whatsapp };
  if (existingExternal.some((p) => p.kind === 'whatsapp' && p.contact.replace(/ /g, '') === contact)) {
    return { ok: false, error: e.contactTaken };
  }
  return { ok: true, player: { name, kind: 'whatsapp', contact } };
}
