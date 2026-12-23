// LOL CUP 2027 — pushmeldingen versturen
//
// Verwerkt onverstuurde rijen uit notification_events en stuurt ze
// via Web Push (VAPID) naar de juiste toestellen:
//   planned            -> iedereen met "nieuwe wedstrijden" aan + beide kapiteins
//   attendees_captains -> ingeschreven toeschouwers + beide kapiteins
//   target_captain     -> alleen de kapitein van target_team_id
//   final              -> iedereen met "definitieve scores" aan + beide kapiteins
//   captains           -> beide kapiteins
//   captains_all       -> alle kapiteins (planning geopend)
//   admins             -> beheerders (nieuwe inschrijving)
//   participants       -> alle deelnemers van beide ploegen (herinnering)
//
// Aanroepen mag vaak: er wordt alleen verstuurd wat de database
// zelf heeft aangemaakt en nog niet verstuurd is. De site roept
// deze functie aan na plannen/ingeven/bevestigen; optioneel kan
// een Database Webhook op notification_events hetzelfde doen.
//
// Secrets (Supabase > Edge Functions > Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...)
// SUPABASE_URL en SUPABASE_SERVICE_ROLE_KEY zet Supabase zelf.

import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "mailto:lolcup@example.com";
  if (!vapidPublic || !vapidPrivate) {
    return new Response(
      JSON.stringify({ error: "VAPID-sleutels ontbreken in de Edge Function secrets." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Herinneringen voor wedstrijden binnen 24 uur klaarzetten
  await supabase.rpc("queue_lol_cup_reminders");

  const { data: events, error: eventsError } = await supabase
    .from("notification_events")
    .select("*")
    .is("sent_at", null)
    .order("created_at", { ascending: true })
    .limit(50);
  if (eventsError) {
    return new Response(JSON.stringify({ error: eventsError.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let totalSent = 0;

  for (const event of events ?? []) {
    // Kapiteins van de betrokken ploegen
    const teamIds = [event.home_team_id, event.away_team_id].filter(Boolean);
    const { data: captains } = await supabase
      .from("players")
      .select("user_id, team_id")
      .in("team_id", teamIds)
      .eq("is_captain", true)
      .not("user_id", "is", null);
    const captainUserIds = new Set((captains ?? []).map((c) => c.user_id));
    const targetCaptainIds = new Set(
      (captains ?? [])
        .filter((c) => c.team_id === event.target_team_id)
        .map((c) => c.user_id),
    );

    // Ingeschreven toeschouwers van deze wedstrijd
    let attendeeIds = new Set<string>();
    if (event.audience === "attendees_captains" && event.match_id) {
      const { data: attendees } = await supabase
        .from("match_attendees")
        .select("user_id")
        .eq("match_id", event.match_id);
      attendeeIds = new Set((attendees ?? []).map((a) => a.user_id));
    }

    // Alle kapiteins / alle deelnemers van beide ploegen
    let extraIds = new Set<string>();
    if (event.audience === "captains_all") {
      const { data: alle } = await supabase
        .from("players").select("user_id")
        .eq("is_captain", true).not("user_id", "is", null);
      extraIds = new Set((alle ?? []).map((r) => r.user_id));
    } else if (event.audience === "participants") {
      const { data: deelnemers } = await supabase
        .from("players").select("user_id")
        .in("team_id", teamIds).not("user_id", "is", null);
      extraIds = new Set((deelnemers ?? []).map((r) => r.user_id));
    }

    // Beheerders (bv. nieuwe ploeg wacht op goedkeuring)
    let adminIds = new Set<string>();
    if (event.audience === "admins") {
      const { data: admins } = await supabase
        .from("lol_cup_admins")
        .select("user_id");
      adminIds = new Set((admins ?? []).map((a) => a.user_id));
    }

    const { data: subscriptions } = await supabase
      .from("push_subscriptions")
      .select("*");

    const recipients = (subscriptions ?? []).filter((sub) => {
      switch (event.audience) {
        case "planned":
          return sub.notify_planned || captainUserIds.has(sub.user_id);
        case "final":
          return sub.notify_final || captainUserIds.has(sub.user_id);
        case "target_captain":
          return targetCaptainIds.has(sub.user_id);
        case "captains":
          return captainUserIds.has(sub.user_id);
        case "captains_all":
        case "participants":
          return extraIds.has(sub.user_id);
        case "admins":
          return adminIds.has(sub.user_id);
        case "attendees_captains":
          return attendeeIds.has(sub.user_id) || captainUserIds.has(sub.user_id);
        default:
          return false;
      }
    });

    const payload = JSON.stringify({
      title: event.title,
      body: event.body,
      url: event.url || "./#kalender",
      tag: `${event.type}-${event.match_id ?? event.id}`,
    });

    let sent = 0;
    const seenEndpoints = new Set<string>();
    for (const sub of recipients) {
      if (seenEndpoints.has(sub.endpoint)) continue;
      seenEndpoints.add(sub.endpoint);
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
        );
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          // Toestel bestaat niet meer: abonnement opruimen
          await supabase.from("push_subscriptions").delete().eq("id", sub.id);
        } else {
          console.error("Push mislukt:", status, err);
        }
      }
    }

    await supabase
      .from("notification_events")
      .update({ sent_at: new Date().toISOString(), sent_count: sent })
      .eq("id", event.id);
    totalSent += sent;
  }

  return new Response(
    JSON.stringify({ processed: events?.length ?? 0, sent: totalSent }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
});
