import { useCallback, useEffect, useRef, useState } from 'react';

import { parseCharge } from '../lib/offerValidation';
import {
  listOfferPlayers,
  listReplacementCandidates,
  saveOffer,
  type Candidate,
  type OfferPlayer,
} from '../services/replacementOffers';
import { useOfferTexts } from './useLanguage';

export type OfferFormState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; players: OfferPlayer[]; candidates: Candidate[] };

/** Stable key of a player: registered members and external players have separate id spaces. */
export const playerKey = (player: OfferPlayer): string =>
  player.userId ? `u:${player.userId}` : `e:${player.externalId ?? ''}`;

const toggle = (set: ReadonlySet<string>, key: string): Set<string> => {
  const next = new Set(set);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
};

/** Loads the form data and holds the entries of the replacement offer form while it is open. */
export function useReplacementOffer(teamId: string, date: string, onSaved: () => void) {
  const offerTexts = useOfferTexts();
  const [state, setState] = useState<OfferFormState>({ status: 'loading' });
  const [selectedPlayers, setSelectedPlayers] = useState<ReadonlySet<string>>(new Set());
  const [selectedRecipients, setSelectedRecipients] = useState<ReadonlySet<string>>(new Set());
  const [chargeText, setChargeText] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const latest = useRef(0);
  const busy = useRef(false);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const [players, candidates] = await Promise.all([listOfferPlayers(teamId, date), listReplacementCandidates(teamId)]);
    if (request !== latest.current) return;
    setState(
      players.ok && candidates.ok
        ? { status: 'ready', players: players.players, candidates: candidates.candidates }
        : { status: 'error' },
    );
  }, [teamId, date]);

  useEffect(() => {
    void load();
    return () => {
      latest.current += 1;
    };
  }, [load]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  const togglePlayer = useCallback((player: OfferPlayer) => {
    if (player.inOffer) return;
    setSelectedPlayers((current) => toggle(current, playerKey(player)));
  }, []);

  const toggleRecipient = useCallback((id: string) => {
    setSelectedRecipients((current) => toggle(current, id));
  }, []);

  const submit = useCallback(async () => {
    if (state.status !== 'ready' || busy.current) return;
    const chosen = state.players.filter((p) => !p.inOffer && selectedPlayers.has(playerKey(p)));
    if (chosen.length === 0) {
      setMessage(offerTexts.selectPlayer);
      return;
    }
    const charge = parseCharge(chargeText);
    if (!charge.ok) {
      setMessage(offerTexts.badCharge);
      return;
    }
    busy.current = true;
    setSaving(true);
    setMessage(null);
    const result = await saveOffer({
      teamId,
      date,
      userIds: chosen.flatMap((p) => (p.userId ? [p.userId] : [])),
      externalIds: chosen.flatMap((p) => (p.externalId ? [p.externalId] : [])),
      charge: charge.charge,
      recipientIds: state.candidates.filter((c) => selectedRecipients.has(c.id)).map((c) => c.id),
    });
    busy.current = false;
    setSaving(false);
    if (result.ok) {
      onSaved();
      return;
    }
    setMessage(result.reason === 'duplicate' ? offerTexts.duplicate : offerTexts.saveError);
  }, [state, selectedPlayers, selectedRecipients, chargeText, teamId, date, onSaved, offerTexts]);

  return {
    state,
    retry,
    selectedPlayers,
    selectedRecipients,
    togglePlayer,
    toggleRecipient,
    chargeText,
    setChargeText,
    message,
    saving,
    submit,
  };
}
