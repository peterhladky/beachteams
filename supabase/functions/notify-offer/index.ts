// Edge Function notify-offer (REQ-149): sends the "new replacement request" push to the players who see the offer.
// Deployed by a human. The service key is injected by Supabase into the function runtime; it is never stored anywhere else.
// deno-lint-ignore-file no-explicit-any
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { buildOfferPushText } from '../_shared/offerPushText.ts';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response>): void };

const PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const BATCH = 100;

type Target = { token: string; language: string; play_date: string; start_time: string; place: string; court: string };

const reply = (status: number) => new Response(null, { status });

Deno.serve(async (req: Request) => {
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) return reply(401);

  const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  });
  const auth = await admin.auth.getUser(jwt);
  const userId = auth.error ? null : auth.data.user?.id;
  if (!userId) return reply(401);

  try {
    const body = await req.json().catch(() => null);
    const offerId = body && typeof body.offerId === 'string' ? body.offerId : null;
    if (!offerId) return reply(200);

    const targets = await admin.rpc('offer_push_targets', { p_offer: offerId, p_caller: userId });
    const rows = (targets.error ? [] : targets.data ?? []) as Target[];

    const invalid: string[] = [];
    for (let i = 0; i < rows.length; i += BATCH) {
      const batch = rows.slice(i, i + BATCH);
      const messages = batch.map((r) => ({
        to: r.token,
        body: buildOfferPushText(r.language, r.play_date, r.start_time, r.place, r.court),
        sound: 'default',
      }));
      try {
        const res = await fetch(PUSH_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(messages),
        });
        const json = await res.json();
        const tickets = [...(json.data ?? [])] as any[];
        tickets.forEach((ticket, index) => {
          if (ticket?.status === 'error' && ticket?.details?.error === 'DeviceNotRegistered') invalid.push(batch[index].token);
        });
      } catch (_err) {
        // The push service is not reachable: no retry is required.
      }
    }
    if (invalid.length > 0) await admin.rpc('delete_push_tokens', { p_tokens: invalid });
  } catch (_err) {
    // Never fail loudly and never log tokens or texts.
  }
  return reply(200);
});
