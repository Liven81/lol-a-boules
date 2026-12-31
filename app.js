// ========================================
// LOL à boules - Applicatie
// ========================================


// 1. Navigatie tussen de onderdelen
const views = {
overview: ["De competitie", "Alles voor LOL à boules 2027 op één plek."],
standings: ["Het klassement", "Volg de strijd om de eerste plaats."],
kalender: ["Wedstrijden", "Kalender en matrix op één pagina."],
matches: ["Wedstrijdbeheer", "Plan en beheer de wedstrijden."],
locaties: ["Onze speellocaties", "Ontdek onze pleinen en ontmoetingsplaatsen."],
locatie2: ["Speelpleinen van Wichelen", "Ontdek onze pleinen en ontmoetingsplaatsen."],
teams: ["De teams", "Leer de deelnemende teams kennen."],
inschrijven: ["Ploeg inschrijven", "Doe mee aan Jeu de LOL 2027."],
rules: ["Spelregels Jeu de LOL 2027", "Alle afspraken voor een eerlijke en sportieve competitie."],
mijn: ["Mijn Jeu de LOL", "Scores, meldingen en toeschouwers."]
};


function showView(view) {
if (view === "matrix") view = "kalender";
const selected = Object.hasOwn(views, view) ? view : "overview";

// Introductiekader alleen tonen op de overzichtspagina
const hero = document.querySelector(".hero.home-intro");

if (hero) {
    hero.hidden = selected !== "overview";
}

Object.keys(views).forEach(name => {
    const section = document.getElementById(name + "View");

    if (section) {
        section.classList.toggle("hidden", name !== selected);
    }
});

document.querySelectorAll("[data-ga-naar]").forEach(knop => {
    knop.addEventListener("click", () => showView(knop.dataset.gaNaar));
});

document.querySelectorAll("nav [data-view]").forEach(button => {
    button.classList.toggle(
        "active",
        button.dataset.view === selected
    );
});

const sectionTitle = document.getElementById("sectionTitle");
const sectionSubtitle = document.getElementById("sectionSubtitle");

if (sectionTitle) {
    sectionTitle.textContent = views[selected][0];
}

if (sectionSubtitle) {
    sectionSubtitle.textContent = views[selected][1];
}

}


// Navigatieknoppen laten werken
document.querySelectorAll("[data-view]").forEach(button => {
    button.addEventListener("click", () => {
        showView(button.dataset.view);
    });
});

// 2. Verbinding met Supabase
const SUPABASE_URL = "https://uldmdrhrrniynbgecsby.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_aHpSMc2mXDJRM-FBvJ1GDA_gMByWSNY";

// Account hoort in de header, niet op één pagina: de accountkaart
// verhuist naar een venster dat de headerknop opent.
(function () {
    const kaart = document.getElementById("account-kaart");
    const inhoud = document.getElementById("account-venster-inhoud");
    const venster = document.getElementById("account-venster");
    if (kaart && inhoud) inhoud.appendChild(kaart);
    const open = () => venster?.classList.remove("hidden");
    const sluit = () => venster?.classList.add("hidden");
    document.getElementById("accountButton")?.addEventListener("click", open);
    document.querySelectorAll("[data-open-account]").forEach(k =>
        k.addEventListener("click", open));
    document.getElementById("account-sluiten")?.addEventListener("click", sluit);
    venster?.addEventListener("click", e => { if (e.target === venster) sluit(); });
    window.lolSluitAccountVenster = sluit;
})();

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);

// ========================================
// 3. Beheerderslogin en toegangscontrole
// ========================================

const adminButton = document.getElementById("adminButton");
const wedstrijdbeheerNav =
    document.getElementById("wedstrijdbeheer-nav");
const wedstrijdFormulierContainer =
    document.getElementById("wedstrijd-formulier-container");
const wedstrijdBeheerInfo =
    document.getElementById("wedstrijd-beheer-info");

let beheerderIngelogd = false;

// Controleren of de huidige gebruiker beheerder is
async function controleerBeheerder() {
    beheerderIngelogd = false;

    const { data: sessieData, error: sessieFout } =
        await supabaseClient.auth.getSession();

    if (sessieFout) {
        console.error("Sessie controleren mislukt:", sessieFout);
    }

    const sessie = sessieData?.session;

    if (sessie) {
        const { data: isBeheerder, error: beheerFout } =
            await supabaseClient.rpc("is_lol_cup_admin");

        if (beheerFout) {
            console.error("Beheerdersrechten controleren mislukt:", beheerFout);
        } else {
            beheerderIngelogd = isBeheerder === true;
        }
    }

    // Het wedstrijdformulier alleen tonen aan beheerders
    document.getElementById("inschrijf-beheer-blok")?.classList.toggle(
        "hidden", !beheerderIngelogd);
    if (beheerderIngelogd) laadInschrijfBeheer();
    wedstrijdFormulierContainer?.classList.toggle(
        "hidden",
        !beheerderIngelogd
    );

    // De navigatieknop alleen tonen aan beheerders
wedstrijdbeheerNav?.classList.toggle(
    "hidden",
    !beheerderIngelogd
);

    wedstrijdBeheerInfo?.classList.toggle(
        "hidden",
        beheerderIngelogd
    );

    adminButton.textContent = beheerderIngelogd
        ? "Uitloggen ↗"
        : "Beheerder ↗";

    if (window.lolAdminBijgewerkt) window.lolAdminBijgewerkt();

    return beheerderIngelogd;
}

// Bij het openen van de website de toegang controleren
controleerBeheerder();

// De knop bovenaan de website
adminButton.addEventListener("click", async () => {
    const heeftToegang = await controleerBeheerder();

    if (heeftToegang) {
        if (confirm("Wil je uitloggen uit het beheerdersgedeelte?")) {
            const { error } = await supabaseClient.auth.signOut();

            if (error) {
                alert("Uitloggen is mislukt.");
                console.error(error);
            } else {
                await controleerBeheerder();
                alert("Je bent uitgelogd.");
            }
        }

        return;
    }

    // Een bestaande login zonder beheerdersrechten (kapitein of
    // toeschouwer) niet stilzwijgend uitloggen
    const { data: sessieData } = await supabaseClient.auth.getSession();

    if (sessieData?.session) {
        if (!confirm("Je bent ingelogd als kapitein/toeschouwer. Uitloggen om als beheerder in te loggen?")) {
            return;
        }
        await supabaseClient.auth.signOut();
    }

    document.getElementById("login-venster").classList.remove("hidden");
    document.getElementById("login-email").focus();
});

// 4. Speellocaties ophalen
async function laadLocaties() {
    const locatieLijst = document.getElementById("locatie-lijst");
    if (!locatieLijst) return;
    locatieLijst.innerHTML = "<p>Locaties laden...</p>";

    const [{ data: locaties, error: locatieFout },
           { data: pleinen },
           { data: wedstrijden }] = await Promise.all([
        supabaseClient.from("venues").select("id, name, address")
            .eq("is_active", true).order("name"),
        supabaseClient.from("courts").select("id, venue_id, name").eq("is_active", true),
        supabaseClient.from("matches").select("court_id, scheduled_at, score_status")
            .gte("scheduled_at", new Date().toISOString())
    ]);

    if (locatieFout || !locaties?.length) {
        locatieLijst.innerHTML = "<p>De locaties konden niet worden geladen.</p>";
        return;
    }

    const pleinLocatie = new Map((pleinen || []).map(p => [p.id, p.venue_id]));
    locatieLijst.innerHTML = locaties.map(locatie => {
        const eigenPleinen = (pleinen || []).filter(p => p.venue_id === locatie.id);
        const komend = (wedstrijden || []).filter(w =>
            pleinLocatie.get(w.court_id) === locatie.id
            && w.score_status !== "confirmed").length;
        const route = "https://www.google.com/maps/search/?api=1&query="
            + encodeURIComponent(`${locatie.name} ${locatie.address || ""} Wichelen`);
        return `
            <article class="locatie-kaart">
                <div class="locatie-kop">
                    <span class="locatie-icoon" aria-hidden="true">🎯</span>
                    <h3>${escapeHtml(locatie.name)}</h3>
                </div>
                ${locatie.address ? `<p class="muted">📍 ${escapeHtml(locatie.address)}</p>` : ""}
                <p><strong>${eigenPleinen.length}</strong> speelplein${eigenPleinen.length === 1 ? "" : "en"}</p>
                <p class="muted">${komend
                    ? `${komend} komende wedstrijd${komend === 1 ? "" : "en"} gepland`
                    : "Nog geen wedstrijden gepland"}</p>
            </article>`;
    }).join("");
}
async function laadWedstrijdkalender() {
const kalenderLijst = document.getElementById("kalender-lijst");

if (!kalenderLijst) return;

kalenderLijst.innerHTML = `
    <p class="kalender-melding">
        De wedstrijdkalender wordt geladen...
    </p>
`;

try {
    const { data: competitie, error: competitieFout } =
        await supabaseClient
            .from("competitions")
            .select("id")
            .eq("season_year", 2027)
            .limit(1)
            .maybeSingle();

    if (competitieFout) throw competitieFout;

    if (!competitie) {
        kalenderLijst.innerHTML = `
            <p class="kalender-melding">
                De competitie van 2027 werd niet gevonden.
            </p>
        `;
        return;
    }

    // Met scorevelden als de score-database geïnstalleerd is,
    // anders terugvallen op de basisvelden
    let wedstrijdenResultaat = await supabaseClient
        .from("matches")
        .select(`
            id, competition_id, home_team_id, away_team_id,
            scheduled_at, court_id, public_welcome, public_note,
            challenger_team_id, score_status, home_score, away_score, set_scores
        `)
        .eq("competition_id", competitie.id)
        .not("scheduled_at", "is", null)
        .not("court_id", "is", null)
        .order("scheduled_at", { ascending: true });

    if (wedstrijdenResultaat.error) {
        wedstrijdenResultaat = await supabaseClient
            .from("matches")
            .select(`
                id, competition_id, home_team_id, away_team_id,
                scheduled_at, court_id, public_welcome, public_note
            `)
            .eq("competition_id", competitie.id)
            .not("scheduled_at", "is", null)
            .not("court_id", "is", null)
            .order("scheduled_at", { ascending: true });
    }

    const wedstrijden = wedstrijdenResultaat.data;
    const wedstrijdenFout = wedstrijdenResultaat.error;

    if (wedstrijdenFout) throw wedstrijdenFout;

    if (!wedstrijden || wedstrijden.length === 0) {
        kalenderLijst.innerHTML = `
            <p class="kalender-melding">
                Er zijn momenteel nog geen wedstrijden ingepland.
                Kom later zeker eens terug!
            </p>
        `;
        return;
    }

    const [
        { data: teams, error: teamsFout },
        { data: terreinen, error: terreinenFout },
        { data: locaties, error: locatiesFout }
    ] = await Promise.all([
        supabaseClient
            .from("teams")
            .select("id, name")
            .eq("competition_id", competitie.id),

        supabaseClient
            .from("courts")
            .select("id, venue_id, name"),

        supabaseClient
            .from("venues")
            .select("id, name, address")
    ]);

    if (teamsFout) throw teamsFout;
    if (terreinenFout) throw terreinenFout;
    if (locatiesFout) throw locatiesFout;

    const teamsPerId = new Map(
        (teams || []).map(team => [team.id, team])
    );

    const terreinenPerId = new Map(
        (terreinen || []).map(terrein => [terrein.id, terrein])
    );

    const locatiesPerId = new Map(
        (locaties || []).map(locatie => [locatie.id, locatie])
    );

    function escapeKalenderHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, character => {
            const entities = {
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#039;"
            };

            return entities[character];
        });
    }

    function formatKalenderDatum(datum) {
        return new Intl.DateTimeFormat("nl-BE", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
            timeZone: "Europe/Brussels"
        }).format(new Date(datum));
    }

    function formatKalenderUur(datum) {
        return new Intl.DateTimeFormat("nl-BE", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Europe/Brussels"
        }).format(new Date(datum));
    }

    tekenAlgemeneKalender(wedstrijden, teamsPerId, terreinenPerId, locatiesPerId);
    kalenderLijst.innerHTML = wedstrijden.map(wedstrijd => {
        const thuisploeg = teamsPerId.get(wedstrijd.home_team_id);
        const uitploeg = teamsPerId.get(wedstrijd.away_team_id);
        const terrein = terreinenPerId.get(wedstrijd.court_id);

        const locatie = terrein
            ? locatiesPerId.get(terrein.venue_id)
            : null;

        const datum = escapeKalenderHtml(
            formatKalenderDatum(wedstrijd.scheduled_at)
        );

        const uur = escapeKalenderHtml(
            formatKalenderUur(wedstrijd.scheduled_at)
        );

        const thuisNaam = escapeKalenderHtml(
            thuisploeg?.name || "Onbekende thuisploeg"
        );

        const uitNaam = escapeKalenderHtml(
            uitploeg?.name || "Onbekende uitploeg"
        );

        const terreinNaam = escapeKalenderHtml(
            terrein?.name || "Speelplein"
        );

        const locatieNaam = escapeKalenderHtml(
            locatie?.name || "Locatie niet beschikbaar"
        );

        const adres = locatie?.address
            ? `<br>${escapeKalenderHtml(locatie.address)}`
            : "";

        const welkom = wedstrijd.public_welcome
            ? `<p>${escapeKalenderHtml(wedstrijd.public_welcome)}</p>`
            : "";

        const opmerking = wedstrijd.public_note
            ? `<p>${escapeKalenderHtml(wedstrijd.public_note)}</p>`
            : "";

        return `
            <article class="kalender-wedstrijd ${wedstrijd.score_status === "confirmed" ? "definitief" : ""}">
                <div class="kalender-datum">
                    ${datum} · ${uur} uur
                </div>

                <div class="kalender-ploegen-compact"><strong>${thuisNaam} – ${uitNaam}</strong>
                    <span class="muted">· ${locatieNaam} (${terreinNaam})</span></div>
                ${welkom}${opmerking}

                <div class="wedstrijd-score" data-score-voor="${wedstrijd.id}"></div>

                <div class="wedstrijd-acties">
                    <button type="button" class="btn secondary klein" data-actie="reacties" data-match="${wedstrijd.id}">💬 Reacties</button>
                </div>

                <div class="wedstrijd-detail hidden" data-detail="${wedstrijd.id}"></div>
            </article>
        `;
    }).join("");

    if (window.lolWedstrijdKaartenKlaar) {
        window.lolWedstrijdKaartenKlaar(wedstrijden.map(wedstrijd => ({
            wedstrijd,
            thuisNaam: teamsPerId.get(wedstrijd.home_team_id)?.name || "Thuisploeg",
            uitNaam: teamsPerId.get(wedstrijd.away_team_id)?.name || "Uitploeg"
        })));
    }

} catch (error) {
    console.error("Fout bij laden wedstrijdkalender:", error);

    kalenderLijst.innerHTML = `
        <p class="kalender-melding kalender-fout">
            De wedstrijdkalender kon niet worden geladen.
            Probeer het later opnieuw.
        </p>
    `;
}


}

laadLocaties();

// ========================================
// Teams ophalen en weergeven
// ========================================

// ========================================
// Teams en deelnemers ophalen en weergeven
// ========================================

async function laadTeams() {
    const teamLijst = document.getElementById("team-lijst");

    if (!teamLijst) {
        return;
    }

    try {
        teamLijst.innerHTML =
            '<p class="muted">De teams worden geladen...</p>';

        // De competitie van 2027 ophalen
        const {
            data: competities,
            error: competitieFout
        } = await supabaseClient
            .from("competitions")
            .select("id")
            .eq("season_year", 2027)
            .limit(1);

        if (competitieFout) {
            throw competitieFout;
        }

        if (!competities || competities.length === 0) {
            teamLijst.innerHTML =
                '<p class="muted">De competitie van 2027 is nog niet aangemaakt.</p>';
            return;
        }

        const competitieId = competities[0].id;

        // De teams ophalen
        const {
            data: teams,
            error: teamsFout
        } = await supabaseClient
            .from("teams")
            .select("id, name")
            .eq("competition_id", competitieId)
            .order("name");

        if (teamsFout) {
            throw teamsFout;
        }

        if (!teams || teams.length === 0) {
            teamLijst.innerHTML = `
                <div class="empty">
                    <div class="empty-icon">👥</div>
                    <strong>De ploegen worden samengesteld!</strong>
                    <p>Zodra de eerste teams geregistreerd zijn, verschijnen ze hier.</p>
                </div>
            `;
            return;
        }

        // De actieve deelnemers van alle teams ophalen
        const teamIds = teams.map(team => team.id);

        const {
            data: spelers,
            error: spelersFout
        } = await supabaseClient
            .from("players")
            .select(
                "id, team_id, first_name, last_name, is_captain"
            )
            .in("team_id", teamIds)
            .eq("is_active", true);

        if (spelersFout) {
            throw spelersFout;
        }

        // De teamkaarten opbouwen
        teamLijst.innerHTML = `
            <div class="team-grid">
                ${teams.map((team, index) => {
                    const teamSpelers = (spelers || [])
                        .filter(speler => speler.team_id === team.id)
                        .sort((a, b) => {
                            // Kapitein altijd eerst
                            if (a.is_captain && !b.is_captain) {
                                return -1;
                            }

                            if (!a.is_captain && b.is_captain) {
                                return 1;
                            }

                            return (
                                (a.last_name || "").localeCompare(
                                    b.last_name || "",
                                    "nl"
                                )
                            );
                        });

                    const kapitein = teamSpelers.find(
                        speler => speler.is_captain
                    );

                    const overigeSpelers = teamSpelers.filter(
                        speler => !speler.is_captain
                    );

                    const volledigeNaam = speler =>
                        escapeHtml(
                            `${speler.first_name || ""} ${speler.last_name || ""}`.trim()
                        );

                    return `
                        <article class="team-kaart">
                            <div class="team-nummer">
                                ${String(index + 1).padStart(2, "0")}
                            </div>

                            <div class="team-info">
                                <h3>${escapeHtml(team.name)}</h3>

                                ${
                                    kapitein
                                        ? `
                                            <div class="team-kapitein">
                                                <strong>
                                                    ${volledigeNaam(kapitein)}
                                                </strong>

                                            </div>
                                        `
                                        : `
                                            <p class="muted">
                                                Nog geen kapitein aangeduid.
                                            </p>
                                        `
                                }

                                ${
                                    overigeSpelers.length > 0
                                        ? `
                                            <ul class="team-spelers">
                                                ${overigeSpelers.map(speler => `
                                                    <li>
                                                        ${volledigeNaam(speler)}
                                                    </li>
                                                `).join("")}
                                            </ul>
                                        `
                                        : ""
                                }

                                ${
                                    teamSpelers.length === 0
                                        ? `
                                            <p class="muted">
                                                Deelnemers volgen binnenkort.
                                            </p>
                                        `
                                        : ""
                                }
                            </div>
                        </article>
                    `;
                }).join("")}
            </div>
        `;

    } catch (fout) {
        console.error("Teams laden mislukt:", fout);

        teamLijst.innerHTML =
            '<p class="muted">De teams konden momenteel niet worden geladen.</p>';
    }
}


laadTeams();



// ========================================
// Wedstrijdplanning: keuzelijsten laden
// ========================================

async function laadWedstrijdFormulier() {
    const thuisSelect = document.getElementById("thuisploeg");
    const uitSelect = document.getElementById("uitploeg");
    const locatieSelect = document.getElementById("wedstrijd-locatie");

    const datumInput = document.getElementById("wedstrijd-datum");
    const uurInput = document.getElementById("wedstrijd-uur");
    const beschikbaarheidInfo =
        document.getElementById("beschikbaarheid-info");

    if (
    !thuisSelect ||
    !uitSelect ||
    !locatieSelect ||
    !datumInput ||
    !uurInput
) {
    console.error("Wedstrijdformulier: een of meer velden ontbreken.");
    return;
}
    
    // Starturen instellen in stappen van 15 minuten
uurInput.innerHTML = '<option value="">Kies een startuur</option>';

for (let minuten = 8 * 60; minuten <= 22 * 60; minuten += 15) {
    const uren = String(Math.floor(minuten / 60)).padStart(2, "0");
    const resterendeMinuten = String(minuten % 60).padStart(2, "0");
    const tijd = `${uren}:${resterendeMinuten}`;

    const optie = document.createElement("option");
    optie.value = tijd;
    optie.textContent = tijd;

    uurInput.appendChild(optie);
}



    // Competitie ophalen
    const { data: competities, error: competitieFout } =
        await supabaseClient
            .from("competitions")
            .select("id, name")
            .eq("season_year", 2027)
            .limit(1);

    if (competitieFout || !competities || competities.length === 0) {
        console.error("Competitie laden mislukt:", competitieFout);
        toonWedstrijdMelding("De competitie kon niet worden geladen.");
        return;
    }

    const competitieId = competities[0].id;

    // Teams ophalen
    const { data: teams, error: teamsFout } =
        await supabaseClient
            .from("teams")
            .select("id, name")
            .eq("competition_id", competitieId)
            .eq("status", "approved")
            .order("name");

    if (teamsFout) {
        console.error("Teams laden mislukt:", teamsFout);
        toonWedstrijdMelding("De teams konden niet worden geladen.");
        return;
    }

    const teamOpties = (teams || [])
        .map(team =>
            `<option value="${team.id}">${escapeHtml(team.name)}</option>`
        )
        .join("");

    thuisSelect.innerHTML =
        '<option value="">Kies de thuisploeg</option>' + teamOpties;

    uitSelect.innerHTML =
        '<option value="">Kies de uitploeg</option>' + teamOpties;

    // Dezelfde ploeg mag niet twee keer gekozen worden
    function updateTeamKeuzes() {
        if (thuisSelect.value && thuisSelect.value === uitSelect.value) {
            uitSelect.value = "";
        }

        Array.from(uitSelect.options).forEach(optie => {
            optie.disabled =
                optie.value !== "" &&
                optie.value === thuisSelect.value;
        });

        Array.from(thuisSelect.options).forEach(optie => {
            optie.disabled =
                optie.value !== "" &&
                optie.value === uitSelect.value;
        });
    }

    thuisSelect.addEventListener("change", updateTeamKeuzes);
    uitSelect.addEventListener("change", updateTeamKeuzes);

    updateTeamKeuzes();

    // Actieve locaties ophalen
    const { data: locaties, error: locatiesFout } =
        await supabaseClient
            .from("venues")
            .select("id, name")
            .eq("is_active", true)
            .order("name");

    if (locatiesFout) {
        console.error("Locaties laden mislukt:", locatiesFout);
        toonWedstrijdMelding("De speellocaties konden niet worden geladen.");
        return;
    }

    locatieSelect.innerHTML =
        '<option value="">Kies een locatie</option>' +
        (locaties || [])
            .map(locatie =>
                `<option value="${locatie.id}">${escapeHtml(locatie.name)}</option>`
            )
            .join("");

    // Beschikbaarheid controleren wanneer locatie, datum of uur verandert
    async function controleerBeschikbaarheid() {
        if (!beschikbaarheidInfo) {
            return;
        }

        const locatieId = locatieSelect.value;
        const datum = datumInput.value;
        const uur = uurInput.value;

        if (!locatieId || !datum || !uur) {
            beschikbaarheidInfo.textContent =
                "Kies een locatie, datum en startuur om de beschikbaarheid te controleren.";
            return;
        }

        const startTijd = new Date(`${datum}T${uur}`);

        if (Number.isNaN(startTijd.getTime())) {
            beschikbaarheidInfo.textContent =
                "De gekozen datum of het startuur is ongeldig.";
            return;
        }

        if (startTijd <= new Date()) {
            beschikbaarheidInfo.textContent =
                "Kies een datum en startuur in de toekomst.";
            return;
        }

        beschikbaarheidInfo.textContent =
            "Beschikbaarheid controleren...";

        const { data, error } = await supabaseClient.rpc(
            "get_lol_cup_court_availability",
            {
                p_venue_id: locatieId,
                p_scheduled_at: startTijd.toISOString()
            }
        );

        if (error) {
            console.error("Beschikbaarheid controleren mislukt:", error);

            beschikbaarheidInfo.textContent =
                "De beschikbaarheid kon niet worden gecontroleerd. Probeer opnieuw.";
            return;
        }

        const totaal = Number(data?.total_courts);
        const beschikbaar = Number(data?.available_courts);

        if (!Number.isFinite(totaal) || !Number.isFinite(beschikbaar)) {
            beschikbaarheidInfo.textContent =
                "De beschikbaarheid kon niet worden bepaald.";
            return;
        }

        if (totaal === 0) {
            beschikbaarheidInfo.textContent =
                "Deze locatie heeft geen actieve speelpleinen.";
        } else if (beschikbaar === 0) {
            beschikbaarheidInfo.textContent =
                `Geen speelpleinen beschikbaar. Alle ${totaal} speelpleinen zijn bezet op dit tijdstip.`;
        } else {
            beschikbaarheidInfo.textContent =
                `Nog ${beschikbaar} van de ${totaal} speelpleinen beschikbaar op deze locatie.`;
        }
    }

    locatieSelect.addEventListener("change", controleerBeschikbaarheid);
    datumInput.addEventListener("change", controleerBeschikbaarheid);
    uurInput.addEventListener("change", controleerBeschikbaarheid);
}

// HTML-tekens veilig weergeven
function escapeHtml(waarde) {
    return String(waarde ?? "").replace(/[&<>"']/g, teken => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[teken]);
}

// Een melding tonen bij het wedstrijdformulier
function toonWedstrijdMelding(bericht) {
    const melding = document.getElementById("wedstrijd-melding");

    if (!melding) {
        console.log(bericht);
        return;
    }

    melding.textContent = bericht;
    melding.classList.remove("hidden");
}

laadWedstrijdFormulier();

// ========================================
// Wedstrijd opslaan
// ========================================

document.getElementById("wedstrijd-form")?.addEventListener(
    "submit",
    async function (event) {
        event.preventDefault();

        const formulier = document.getElementById("wedstrijd-form");
        const knop = document.getElementById("wedstrijd-opslaan");

        const thuisploeg = document.getElementById("thuisploeg").value;
        const uitploeg = document.getElementById("uitploeg").value;
        const datum = document.getElementById("wedstrijd-datum").value;
        const uur = document.getElementById("wedstrijd-uur").value;
        const locatie = document.getElementById("wedstrijd-locatie").value;

        const melding = document.getElementById("wedstrijd-melding");
        const beschikbaarheidInfo =
            document.getElementById("beschikbaarheid-info");

        melding.textContent = "";
        melding.classList.add("hidden");

        if (
            !thuisploeg ||
            !uitploeg ||
            !datum ||
            !uur ||
            !locatie
        ) {
            toonWedstrijdMelding(
                "Vul alle gegevens in voordat je de wedstrijd plant."
            );
            return;
        }

        if (thuisploeg === uitploeg) {
            toonWedstrijdMelding(
                "Een ploeg kan niet tegen zichzelf spelen. Kies twee verschillende ploegen."
            );
            return;
        }

        const startTijd = new Date(`${datum}T${uur}`);

        if (Number.isNaN(startTijd.getTime())) {
            toonWedstrijdMelding("De datum of het startuur is ongeldig.");
            return;
        }

        if (startTijd <= new Date()) {
            toonWedstrijdMelding(
                "Kies een datum en startuur in de toekomst."
            );
            return;
        }

        knop.disabled = true;
        knop.textContent = "Wedstrijd opslaan...";

        try {
            // Extra controle op de beheerdersrechten
            const heeftToegang = await controleerBeheerder();

            if (!heeftToegang) {
                throw new Error(
                    "Je moet ingelogd zijn als Jeu de LOL-beheerder om wedstrijden te plannen."
                );
            }

            // Beschikbaarheid opnieuw controleren voor een duidelijke melding
            const { data: beschikbaarheid, error: beschikbaarheidFout } =
                await supabaseClient.rpc(
                    "get_lol_cup_court_availability",
                    {
                        p_venue_id: locatie,
                        p_scheduled_at: startTijd.toISOString()
                    }
                );

            if (beschikbaarheidFout) {
                throw beschikbaarheidFout;
            }

            if (
                !beschikbaarheid ||
                Number(beschikbaarheid.available_courts) <= 0
            ) {
                throw new Error(
                    "Geen speelpleinen beschikbaar op deze locatie en dit tijdstip. Kies een ander uur of een andere locatie."
                );
            }

            // De database kiest zelf een vrij speelplein en slaat de wedstrijd op
            const { data: resultaat, error: opslaanFout } =
                await supabaseClient.rpc(
                    "plan_lol_cup_match",
                    {
                        p_home_team_id: thuisploeg,
                        p_away_team_id: uitploeg,
                        p_scheduled_at: startTijd.toISOString(),
                        p_venue_id: locatie
                    }
                );

            if (opslaanFout) {
                throw opslaanFout;
            }

            const resterend = Number(resultaat?.available_courts);

            toonWedstrijdMelding(
                "De wedstrijd is succesvol gepland! " +
                (
                    Number.isFinite(resterend)
                        ? `Er zijn na deze reservatie nog ${resterend} speelpleinen beschikbaar op deze locatie.`
                        : "Een vrij speelplein werd automatisch toegewezen."
                )
            );

            // Toeschouwers en kapiteins melden dat er een wedstrijd gepland is
            if (window.lolPokePush) window.lolPokePush();
            laadWedstrijdkalender();

            formulier.reset();

            if (beschikbaarheidInfo) {
                beschikbaarheidInfo.textContent =
                    "Kies een locatie, datum en startuur om de beschikbaarheid te controleren.";
            }

        } catch (fout) {
            console.error("Wedstrijd opslaan mislukt:", fout);

            let bericht = "De wedstrijd kon niet worden opgeslagen.";

            if (fout.message) {
                bericht = fout.message;
            }

            toonWedstrijdMelding(bericht);

        } finally {
            knop.disabled = false;
            knop.textContent = "Wedstrijd plannen";
        }
    }
);

// ========================================
// Beheerderslogin via Supabase
// ========================================

const loginVenster = document.getElementById("login-venster");
const loginFormulier = document.getElementById("login-formulier");
const loginMelding = document.getElementById("login-melding");
const loginKnop = document.getElementById("login-knop");

// Loginvenster sluiten
document.getElementById("login-sluiten").addEventListener("click", () => {
    loginVenster.classList.add("hidden");
    loginMelding.textContent = "";
    loginMelding.classList.add("hidden");
});

// Ook sluiten door buiten het venster te klikken
loginVenster.addEventListener("click", (event) => {
    if (event.target === loginVenster) {
        loginVenster.classList.add("hidden");
    }
});

// Inloggen
loginFormulier.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = document.getElementById("login-email").value.trim();
    const wachtwoord =
        document.getElementById("login-wachtwoord").value;

    loginKnop.disabled = true;
    loginKnop.textContent = "Even wachten...";

    loginMelding.classList.add("hidden");
    loginMelding.textContent = "";

    try {
        const { error: loginFout } =
            await supabaseClient.auth.signInWithPassword({
                email: email,
                password: wachtwoord
            });

        if (loginFout) {
            throw loginFout;
        }

        // Controleren of dit account ook echt beheerder is
        const heeftToegang = await controleerBeheerder();

        if (!heeftToegang) {
            await supabaseClient.auth.signOut();
            await controleerBeheerder();

            throw new Error("GEEN_BEHEERDERSRECHTEN");
        }

        loginVenster.classList.add("hidden");
        loginFormulier.reset();

        alert("Welkom! Je bent ingelogd als Jeu de LOL-beheerder.");

    } catch (error) {
        console.error("Inloggen mislukt:", error);

        if (error.message === "GEEN_BEHEERDERSRECHTEN") {
            loginMelding.textContent =
                "Je account heeft geen beheerdersrechten voor Jeu de LOL.";
        } else {
            loginMelding.textContent =
                "Inloggen mislukt. Controleer je e-mailadres en wachtwoord.";
        }

        loginMelding.classList.remove("hidden");

    } finally {
        loginKnop.disabled = false;
        loginKnop.textContent = "Inloggen";
    }
});
laadWedstrijdkalender();
showView("overview");

// ========================================
// Mijn Jeu de LOL: account, meldingen, scores, toeschouwers
// ========================================
//
// Scoreflow: de kapitein van de uitdagende ploeg (thuisploeg, of
// challenger_team_id als dat gezet is) geeft de score in, de kapitein
// van de uitgedaagde ploeg bevestigt of betwist. Pas na bevestiging
// is de score definitief.
// Pushmeldingen: wedstrijd gepland/verplaatst, score ingegeven
// (alleen uitgedaagde kapitein), score definitief, score betwist.
// De verzender is de Supabase Edge Function "send-push"; zie
// supabase/ in de repo voor SQL, functie en installatie-instructies.

// Publieke VAPID-sleutel (mag in de code staan). Vul in na het
// genereren van het sleutelpaar; de private sleutel blijft alleen
// in de Supabase-secrets. Zolang dit leeg is, toont de app dat
// meldingen nog niet geactiveerd zijn.
const VAPID_PUBLIC_KEY = "BJPZvlGpcvpiQbYqFyJqdU5kUkTEzyNEY0PS7gmJKcDW1790PD0_74AIpb0d9u5Cp_fA01CUQ3sy_TjoAl4LJGM";

let mijnGebruiker = null;
let mijnProfiel = null;
let mijnKapiteinTeams = new Set();
let mijnDeelnemerTeams = new Set();
let wedstrijdInfo = new Map();      // match_id -> {wedstrijd, thuisNaam, uitNaam}
let inschrijvingenPerWedstrijd = new Map();
let reactiesPerWedstrijd = new Map();
let toeschouwersActief = true;      // false als de tabellen nog niet bestaan

function toonMijnMelding(bericht) {
    const melding = document.getElementById("mijn-melding");
    if (!melding) return;
    melding.textContent = bericht;
    melding.classList.remove("hidden");
}

function mijnWeergavenaam() {
    if (mijnProfiel?.display_name) return mijnProfiel.display_name;
    if (mijnGebruiker?.email) return mijnGebruiker.email.split("@")[0];
    return "Toeschouwer";
}

// De Edge Function laten controleren of er meldingen klaarstaan.
// Veilig om vaak aan te roepen: ze verstuurt alleen gebeurtenissen
// die de database zelf heeft aangemaakt en nog niet verstuurd zijn.
async function pokePushVerzender() {
    try {
        await supabaseClient.functions.invoke("send-push", { body: {} });
    } catch (fout) {
        console.warn("Push-verzender niet bereikbaar:", fout);
    }
}
window.lolPokePush = pokePushVerzender;

// ---------- Account ----------

async function laadMijnStatus() {
    const { data: sessieData } = await supabaseClient.auth.getSession();
    mijnGebruiker = sessieData?.session?.user || null;
    const inschrijfEmailVeld = document.getElementById("inschrijf-speleremail-0");
    if (inschrijfEmailVeld && mijnGebruiker?.email && !inschrijfEmailVeld.value) {
        inschrijfEmailVeld.value = mijnGebruiker.email;
    }
    mijnProfiel = null;
    mijnKapiteinTeams = new Set();
    mijnDeelnemerTeams = new Set();

    if (mijnGebruiker) {
        const { data: profiel } = await supabaseClient
            .from("profiles")
            .select("id, display_name")
            .eq("id", mijnGebruiker.id)
            .maybeSingle();
        mijnProfiel = profiel || null;
        if (!mijnProfiel?.display_name && mijnGebruiker.user_metadata?.display_name) {
            await bewaarWeergavenaam(mijnGebruiker, mijnGebruiker.user_metadata.display_name);
            mijnProfiel = { id: mijnGebruiker.id, display_name: mijnGebruiker.user_metadata.display_name };
        }

        // Koppel dit account aan een spelersrij als het e-mailadres
        // overeenkomt met de inschrijving (kapitein of deelnemer).
        await supabaseClient.rpc("link_lol_cup_player");
        const { data: mijnSpelersrijen } = await supabaseClient
            .from("players")
            .select("team_id, is_captain")
            .eq("user_id", mijnGebruiker.id);
        mijnDeelnemerTeams = new Set((mijnSpelersrijen || []).map(rij => rij.team_id));
        (mijnSpelersrijen || [])
            .filter(rij => rij.is_captain)
            .forEach(rij => mijnKapiteinTeams.add(rij.team_id));
    }

    const loginBlok = document.getElementById("mijn-login-blok");
    const accountBlok = document.getElementById("mijn-account-blok");
    if (loginBlok && accountBlok) {
        loginBlok.classList.toggle("hidden", !!mijnGebruiker);
        accountBlok.classList.toggle("hidden", !mijnGebruiker);
        if (mijnGebruiker) {
            document.getElementById("mijn-account-email").textContent =
                mijnGebruiker.email || "";
            document.getElementById("mijn-account-rol").textContent =
                beheerderIngelogd
                    ? " · beheerder"
                    : mijnKapiteinTeams.size
                        ? " · kapitein van " + mijnKapiteinTeams.size + " ploeg(en)"
                        : mijnDeelnemerTeams.size
                            ? " · deelnemer"
                            : " · toeschouwer";
            const naamVeld = document.getElementById("mijn-naam");
            if (naamVeld && mijnProfiel?.display_name) {
                naamVeld.value = mijnProfiel.display_name;
            }
        }
    }

    const accountKnop = document.getElementById("accountButton");
    if (accountKnop) {
        accountKnop.textContent = mijnGebruiker
            ? "👤 " + (mijnProfiel?.display_name || mijnGebruiker.email || "Account")
            : "Inloggen";
    }
    document.getElementById("mijn-inlogprompt")
        ?.classList.toggle("hidden", !!mijnGebruiker);

    // Pagina's en kaarten per rol: kapiteins zien meer dan
    // deelnemers, deelnemers meer dan toeschouwers.
    document.querySelectorAll(".alleen-kapitein").forEach(el =>
        el.classList.toggle("hidden", !mijnKapiteinTeams.size));
    document.querySelectorAll(".alleen-deelnemer").forEach(el =>
        el.classList.toggle("hidden", !mijnDeelnemerTeams.size));
    if (mijnDeelnemerTeams.size) { await laadMijnPloeg(); await laadBeschikbaarheid(); }
    if (mijnKapiteinTeams.size) await laadMogelijkeWedstrijden();

    await laadKapiteinTaken();
    if (window.lolLaadUitdaag) await window.lolLaadUitdaag();
    await werkMeldingenStatusBij();
    if (wedstrijdInfo.size) {
        await laadWedstrijdTellers();
        tekenAlleScoreBlokken();
    }
}

// Account met e-mailadres + wachtwoord (Supabase Auth).
// Wachtwoorden worden door Supabase gehasht bewaard; de app en de
// organisatie zien ze nooit. Registreren, inloggen, wachtwoord
// vergeten (herstelmail) en nieuw wachtwoord kiezen na herstel.

function authRedirectUrl() {
    return window.location.origin + window.location.pathname + "#mijn";
}

function toonAuthTab(tab) {
    const formulieren = {
        inloggen: "mijn-login-form",
        registreren: "mijn-registreer-form",
        vergeten: "mijn-vergeten-form"
    };
    Object.entries(formulieren).forEach(([naam, id]) => {
        document.getElementById(id)?.classList.toggle("hidden", naam !== tab);
    });
}

document.querySelectorAll("[data-auth-tab]").forEach(knop => {
    knop.addEventListener("click", () => toonAuthTab(knop.dataset.authTab));
});

async function bewaarWeergavenaam(gebruiker, naam) {
    if (!gebruiker || !naam) return;
    await supabaseClient.from("profiles")
        .upsert({ id: gebruiker.id, display_name: naam });
}

document.getElementById("mijn-login-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = document.getElementById("mijn-email").value.trim();
    const wachtwoord = document.getElementById("mijn-wachtwoord").value;
    const knop = document.getElementById("mijn-login-knop");
    knop.disabled = true;
    knop.textContent = "Inloggen...";
    const { error } = await supabaseClient.auth.signInWithPassword({
        email, password: wachtwoord
    });
    knop.disabled = false;
    knop.textContent = "Inloggen";
    if (error) {
        const boodschap = String(error.message || "");
        toonMijnMelding(/confirm/i.test(boodschap)
            ? "Je account is nog niet bevestigd. Klik eerst op de bevestigingslink in je mailbox."
            : "Inloggen mislukt. Controleer je e-mailadres en wachtwoord, of maak eerst een account aan.");
        return;
    }
    toonMijnMelding("Je bent ingelogd.");
    window.lolSluitAccountVenster?.();
    await controleerBeheerder();
    await laadMijnStatus();
});

document.getElementById("mijn-registreer-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const naam = document.getElementById("registreer-naam").value.trim();
    const email = document.getElementById("registreer-email").value.trim();
    const wachtwoord = document.getElementById("registreer-wachtwoord").value;
    const herhaling = document.getElementById("registreer-wachtwoord2").value;
    if (wachtwoord.length < 8) {
        toonMijnMelding("Kies een wachtwoord van minstens 8 tekens.");
        return;
    }
    if (wachtwoord !== herhaling) {
        toonMijnMelding("De twee wachtwoorden zijn niet gelijk.");
        return;
    }
    const knop = document.getElementById("registreer-knop");
    knop.disabled = true;
    knop.textContent = "Account maken...";
    const { data, error } = await supabaseClient.auth.signUp({
        email,
        password: wachtwoord,
        options: {
            emailRedirectTo: authRedirectUrl(),
            data: { display_name: naam }
        }
    });
    knop.disabled = false;
    knop.textContent = "Account maken";
    if (error) {
        const boodschap = String(error.message || "");
        toonMijnMelding(/already|registered|exists/i.test(boodschap)
            ? "Er bestaat al een account met dit e-mailadres. Log in of gebruik 'Wachtwoord vergeten'."
            : "Account maken mislukt: " + (boodschap || "probeer het later opnieuw."));
        return;
    }
    if (data.session && data.user) {
        await bewaarWeergavenaam(data.user, naam);
        toonMijnMelding("Account aangemaakt, je bent meteen ingelogd.");
        await laadMijnStatus();
    } else {
        toonMijnMelding("Account aangemaakt. Check je mailbox en klik op de bevestigingslink, log daarna in met je wachtwoord.");
        toonAuthTab("inloggen");
    }
});

document.getElementById("mijn-vergeten-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = document.getElementById("vergeten-email").value.trim();
    const knop = document.getElementById("vergeten-knop");
    knop.disabled = true;
    knop.textContent = "Versturen...";
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
        redirectTo: authRedirectUrl()
    });
    knop.disabled = false;
    knop.textContent = "Stuur herstelmail";
    // Altijd dezelfde melding, ook als het adres onbekend is,
    // zodat niemand kan nagaan welke adressen een account hebben.
    toonMijnMelding(error
        ? "Herstelmail versturen mislukt. Controleer je e-mailadres en probeer het later opnieuw."
        : "Als er een account bestaat met dit e-mailadres, is er een herstelmail onderweg naar " + email + ". Klik op de link in die mail om een nieuw wachtwoord te kiezen.");
});

document.getElementById("mijn-nieuw-wachtwoord-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const wachtwoord = document.getElementById("nieuw-wachtwoord").value;
    const herhaling = document.getElementById("nieuw-wachtwoord2").value;
    if (wachtwoord.length < 8) {
        toonMijnMelding("Kies een wachtwoord van minstens 8 tekens.");
        return;
    }
    if (wachtwoord !== herhaling) {
        toonMijnMelding("De twee wachtwoorden zijn niet gelijk.");
        return;
    }
    const { error } = await supabaseClient.auth.updateUser({ password: wachtwoord });
    if (error) {
        toonMijnMelding("Nieuw wachtwoord bewaren mislukt: " + (error.message || "vraag een nieuwe herstelmail aan."));
        return;
    }
    document.getElementById("mijn-nieuw-wachtwoord-blok")?.classList.add("hidden");
    toonMijnMelding("Je nieuwe wachtwoord is bewaard. Je bent ingelogd.");
    await laadMijnStatus();
});

document.getElementById("mijn-naam-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!mijnGebruiker) return;
    const naam = document.getElementById("mijn-naam").value.trim();
    const { error } = await supabaseClient
        .from("profiles")
        .upsert({ id: mijnGebruiker.id, display_name: naam });
    if (error) {
        toonMijnMelding("Naam bewaren mislukt. Is de nieuwe database al geïnstalleerd?");
        return;
    }
    mijnProfiel = { id: mijnGebruiker.id, display_name: naam };
    toonMijnMelding("Naam bewaard.");
});

document.getElementById("mijn-uitloggen")?.addEventListener("click", async () => {
    await supabaseClient.auth.signOut();
    await controleerBeheerder();
    await laadMijnStatus();
    toonMijnMelding("Je bent uitgelogd.");
});

supabaseClient.auth.onAuthStateChange((gebeurtenis) => {
    if (gebeurtenis === "PASSWORD_RECOVERY") {
        showView("mijn");
        document.getElementById("mijn-nieuw-wachtwoord-blok")?.classList.remove("hidden");
        toonMijnMelding("Kies hieronder je nieuwe wachtwoord.");
    }
    laadMijnStatus();
});

// ---------- Pushmeldingen ----------

function vapidSleutelNaarBytes(base64) {
    const padding = "=".repeat((4 - base64.length % 4) % 4);
    const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, teken => teken.charCodeAt(0));
}

async function huidigePushInschrijving() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
    const registratie = await navigator.serviceWorker.ready;
    return registratie.pushManager.getSubscription();
}

async function werkMeldingenStatusBij() {
    const status = document.getElementById("meldingen-status");
    const knop = document.getElementById("meldingen-knop");
    if (!status || !knop) return;

    if (!VAPID_PUBLIC_KEY) {
        status.textContent = "Meldingen zijn nog niet geactiveerd door de organisatie (installatie in Supabase loopt nog).";
        knop.disabled = true;
        return;
    }
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        status.textContent = "Dit toestel of deze browser ondersteunt geen pushmeldingen. Op iPhone moet je de app eerst via “Zet op beginscherm” installeren en ze van daaruit openen.";
        knop.disabled = true;
        return;
    }
    if (!mijnGebruiker) {
        status.textContent = "Log eerst in hierboven, dan kan je meldingen aanzetten op dit toestel.";
        knop.disabled = true;
        knop.textContent = "Meldingen aanzetten";
        return;
    }
    const inschrijving = await huidigePushInschrijving();
    knop.disabled = false;
    if (inschrijving && Notification.permission === "granted") {
        status.textContent = "Meldingen staan aan op dit toestel.";
        knop.textContent = "Meldingen uitzetten";
    } else {
        status.textContent = "Meldingen staan uit op dit toestel.";
        knop.textContent = "Meldingen aanzetten";
    }
}

async function bewaarPushVoorkeuren(inschrijving) {
    if (!mijnGebruiker || !inschrijving) return;
    const sleutels = inschrijving.toJSON().keys || {};
    const { error } = await supabaseClient
        .from("push_subscriptions")
        .upsert({
            user_id: mijnGebruiker.id,
            endpoint: inschrijving.endpoint,
            p256dh: sleutels.p256dh,
            auth: sleutels.auth,
            notify_planned: document.getElementById("pref-planned").checked,
            notify_final: document.getElementById("pref-final").checked,
            user_agent: navigator.userAgent
        }, { onConflict: "endpoint" });
    if (error) throw error;
}

document.getElementById("meldingen-knop")?.addEventListener("click", async () => {
    try {
        const bestaande = await huidigePushInschrijving();
        if (bestaande && Notification.permission === "granted") {
            await supabaseClient
                .from("push_subscriptions")
                .delete()
                .eq("endpoint", bestaande.endpoint);
            await bestaande.unsubscribe();
            toonMijnMelding("Meldingen staan uit op dit toestel.");
        } else {
            const toestemming = await Notification.requestPermission();
            if (toestemming !== "granted") {
                toonMijnMelding("Geen toestemming voor meldingen. Je kan dit later aanzetten in de instellingen van je toestel.");
                return;
            }
            const registratie = await navigator.serviceWorker.ready;
            const inschrijving = await registratie.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: vapidSleutelNaarBytes(VAPID_PUBLIC_KEY)
            });
            await bewaarPushVoorkeuren(inschrijving);
            toonMijnMelding("Meldingen staan aan op dit toestel.");
        }
    } catch (fout) {
        console.error("Meldingen instellen mislukt:", fout);
        toonMijnMelding("Meldingen instellen mislukt. Probeer opnieuw of controleer de installatie in Supabase.");
    }
    await werkMeldingenStatusBij();
});

["pref-planned", "pref-final"].forEach(id => {
    document.getElementById(id)?.addEventListener("change", async () => {
        const inschrijving = await huidigePushInschrijving();
        if (inschrijving) {
            try { await bewaarPushVoorkeuren(inschrijving); } catch (fout) { console.warn(fout); }
        }
    });
});

// ---------- Kapiteinstaken ----------

async function laadKapiteinTaken() {
    const blok = document.getElementById("kapitein-taken");
    if (!blok) return;
    if (!mijnGebruiker) return;
    if (!mijnDeelnemerTeams.size) {
        blok.innerHTML = '<p class="muted">Dit account is (nog) niet als kapitein aan een ploeg gekoppeld. De organisatie koppelt kapiteins aan hun team; daarna verschijnen je taken hier.</p>';
        return;
    }
    const teamIds = [...mijnDeelnemerTeams];
    const { data: wedstrijden, error } = await supabaseClient
        .from("matches")
        .select("id, home_team_id, away_team_id, challenger_team_id, scheduled_at, score_status, home_score, away_score, set_scores")
        .or(`home_team_id.in.(${teamIds.join(",")}),away_team_id.in.(${teamIds.join(",")})`)
        .in("score_status", ["planned", "submitted", "disputed"])
        .order("scheduled_at", { ascending: true });
    if (error) {
        blok.innerHTML = '<p class="muted">Taken laden lukt nog niet — de score-database is waarschijnlijk nog niet geïnstalleerd in Supabase.</p>';
        return;
    }
    const taken = (wedstrijden || []).filter(w => {
        const uitdager = w.challenger_team_id || w.home_team_id;
        const uitgedaagde = uitdager === w.home_team_id ? w.away_team_id : w.home_team_id;
        return (w.score_status === "planned" || w.score_status === "disputed")
            ? mijnDeelnemerTeams.has(uitdager)
            : mijnDeelnemerTeams.has(uitgedaagde);
    });
    if (!taken.length) {
        blok.innerHTML = '<p class="muted">Geen openstaande taken.</p>';
        return;
    }
    const { ploegen } = await haalPloegenEnWedstrijden();
    const naam = id => ploegen.find(p => p.id === id)?.name || "Ploeg";
    blok.innerHTML = taken.map(w => {
        const titel = `${escapeHtml(naam(w.home_team_id))} – ${escapeHtml(naam(w.away_team_id))}`;
        const datum = w.scheduled_at ? korteDatum(w.scheduled_at) : "";
        if (w.score_status === "submitted") {
            return `<div class="wedstrijd-kaart">
                <div class="wedstrijd-kaart-kop"><span>${titel}</span>
                <span class="status-chip open">Score ${w.home_score}–${w.away_score}</span></div>
                <p class="muted">${datum} · De uitdagende kapitein gaf deze score in. Bevestig of betwist ze.</p>
                <div class="wedstrijd-acties">
                    <button type="button" class="btn primary klein" data-taak-bevestigen="${w.id}">Bevestigen</button>
                    <button type="button" class="btn secondary klein" data-taak-betwisten="${w.id}">Betwisten</button>
                </div>
                <p class="wedstrijd-melding hidden" data-taak-melding aria-live="polite"></p>
            </div>`;
        }
        return `<div class="wedstrijd-kaart">
            <div class="wedstrijd-kaart-kop"><span>${titel}</span>
            <span class="status-chip open">${w.score_status === "disputed" ? "Betwist, opnieuw ingeven" : "Score ingeven"}</span></div>
            <p class="muted">${datum} · Altijd 3 sets, elke set tot 13. Alle setstanden worden ingegeven.</p>
            <form class="plan-formulier" data-taak-score="${w.id}" novalidate>
                ${setVeldenHtml(naam(w.home_team_id), naam(w.away_team_id))}
                <button type="button" class="btn primary klein" data-taak-ingeeef>Score ingeven</button>
            </form>
            <p class="wedstrijd-melding hidden" data-taak-melding aria-live="polite"></p>
        </div>`;
    }).join("");

    const verwerk = async (knop, actie) => {
        const kaart = knop.closest(".wedstrijd-kaart");
        const melding = kaart.querySelector("[data-taak-melding]");
        knop.disabled = true;
        try {
            await actie();
            await pokePushVerzender();
            await laadKapiteinTaken();
            await laadWedstrijdkalender();
            await laadKlassement();
            await laadOverzicht();
            await laadMatrix();
        } catch (fout) {
            melding.textContent = "Mislukt: " + (fout.message || "probeer opnieuw.");
            melding.classList.remove("hidden");
            knop.disabled = false;
        }
    };

    blok.querySelectorAll("[data-taak-bevestigen]").forEach(knop =>
        knop.addEventListener("click", () => verwerk(knop, async () => {
            const { error } = await supabaseClient.rpc("confirm_lol_cup_score",
                { p_match_id: knop.dataset.taakBevestigen });
            if (error) throw error;
        })));
    blok.querySelectorAll("[data-taak-betwisten]").forEach(knop =>
        knop.addEventListener("click", () => {
            if (!confirm("Deze score betwisten? De uitdagende kapitein moet ze opnieuw ingeven.")) return;
            verwerk(knop, async () => {
                const { error } = await supabaseClient.rpc("dispute_lol_cup_score",
                    { p_match_id: knop.dataset.taakBetwisten, p_reason: null });
                if (error) throw error;
            });
        }));
    blok.querySelectorAll("[data-taak-ingeeef]").forEach(knop =>
        knop.addEventListener("click", () => {
            const formulier = knop.closest("[data-taak-score]");
            const sets = leesSets(formulier);
            if (!sets) {
                alert("Ongeldige score: best-of-3, elke set winnaar 13 en verliezer hoogstens 12, winnaar wint 2 sets.");
                return;
            }
            verwerk(knop, async () => {
                const { error } = await supabaseClient.rpc("submit_lol_cup_sets", {
                    p_match_id: formulier.dataset.taakScore,
                    p_sets: sets
                });
                if (error) throw error;
            });
        }));
}

// ---------- Wedstrijdkaarten: score, inschrijven, reacties ----------

window.lolWedstrijdKaartenKlaar = function (lijst) {
    wedstrijdInfo = new Map(lijst.map(item => [item.wedstrijd.id, item]));
    laadWedstrijdTellers().then(tekenAlleScoreBlokken);
};

async function laadWedstrijdTellers() {
    const ids = [...wedstrijdInfo.keys()];
    if (!ids.length) return;
    inschrijvingenPerWedstrijd = new Map();
    reactiesPerWedstrijd = new Map();

    const { data: inschrijvingen, error: inschrijfFout } = await supabaseClient
        .from("match_attendees")
        .select("match_id, user_id, display_name")
        .in("match_id", ids);
    const { data: reacties, error: reactieFout } = await supabaseClient
        .from("match_comments")
        .select("id, match_id, user_id, display_name, body, created_at")
        .in("match_id", ids)
        .eq("is_deleted", false)
        .order("created_at", { ascending: true });

    toeschouwersActief = !inschrijfFout && !reactieFout;
    (inschrijvingen || []).forEach(rij => {
        if (!inschrijvingenPerWedstrijd.has(rij.match_id)) inschrijvingenPerWedstrijd.set(rij.match_id, []);
        inschrijvingenPerWedstrijd.get(rij.match_id).push(rij);
    });
    (reacties || []).forEach(rij => {
        reactiesPerWedstrijd.set(rij.match_id, (reactiesPerWedstrijd.get(rij.match_id) || 0) + 1);
    });

    ids.forEach(id => {
        const detail = document.querySelector(`[data-detail="${id}"]`);
        if (detail && !detail.dataset.geopend) {
            const eigen = (reacties || []).filter(r => r.match_id === id);
            detail.innerHTML = `
                <div class="reacties">${eigen.length ? eigen.map(reactie => `
                    <div class="reactie">
                        <strong>${escapeHtml(reactie.display_name || "Toeschouwer")}</strong>
                        <span class="muted">${new Intl.DateTimeFormat("nl-BE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Brussels" }).format(new Date(reactie.created_at))}</span>
                        <p>${escapeHtml(reactie.body)}</p>
                    </div>`).join("") : '<p class="muted">Nog geen reacties op deze wedstrijd.</p>'}</div>
                ${mijnGebruiker
                    ? `<form class="reactie-formulier" data-reactie-form="${id}">
                           <input type="text" name="tekst" maxlength="500" placeholder="Geef commentaar op deze wedstrijd…" required>
                           <button type="button" class="btn secondary klein" data-reactie-knop>Plaats reactie</button>
                       </form>`
                    : `<form class="reactie-formulier" data-reactie-form="${id}">
                           <input type="text" name="naam" maxlength="60" placeholder="Je naam" required>
                           <input type="text" name="tekst" maxlength="500" placeholder="Reactie als gast, bv. plein bezet die dag…" required>
                           <button type="button" class="btn secondary klein" data-reactie-knop>Plaats reactie</button>
                       </form>`}`;
        }
        const tellers = document.querySelector(`[data-tellers="${id}"]`);
        if (tellers) {
            tellers.textContent = "";
        }
        const knop = document.querySelector(`[data-actie="inschrijven"][data-match="${id}"]`);
        if (knop && mijnGebruiker) {
            const ikKom = (inschrijvingenPerWedstrijd.get(id) || [])
                .some(rij => rij.user_id === mijnGebruiker.id);
            knop.textContent = ikKom ? "✓ Je komt kijken" : "👀 Ik kom kijken";
        }
    });
}

function scoreTekst(w) {
    return (w.home_score === null || w.home_score === undefined)
        ? "" : `${w.home_score}–${w.away_score}${Array.isArray(w.set_scores) && w.set_scores.length
            ? " (" + w.set_scores.map(([t,u]) => `${t}-${u}`).join(", ") + ")" : ""}`;
}

function tekenScoreBlok(id) {
    const blok = document.querySelector(`[data-score-voor="${id}"]`);
    const item = wedstrijdInfo.get(id);
    if (!blok || !item) return;
    const w = item.wedstrijd;
    if (!w.score_status) { blok.innerHTML = ""; return; }

    const uitdager = w.challenger_team_id || w.home_team_id;
    const uitgedaagde = uitdager === w.home_team_id ? w.away_team_id : w.home_team_id;
    const uitdagerNaam = uitdager === w.home_team_id ? item.thuisNaam : item.uitNaam;
    const uitgedaagdeNaam = uitgedaagde === w.home_team_id ? item.thuisNaam : item.uitNaam;
    const ikBenUitdager = mijnDeelnemerTeams.has(uitdager);
    const ikBenUitgedaagde = mijnDeelnemerTeams.has(uitgedaagde);

    let html = "";
    if (w.score_status === "confirmed") {
        html = `<strong>Definitief: ${escapeHtml(item.thuisNaam)} ${scoreTekst(w)} ${escapeHtml(item.uitNaam)}</strong>`;
    } else if (w.score_status === "submitted") {
        html = `<strong>Score ingegeven: ${scoreTekst(w)}</strong> <span class="muted">Wacht op bevestiging van de kapitein van ${escapeHtml(uitgedaagdeNaam)}.</span>`;
        if (ikBenUitgedaagde) {
            html += `<div class="wedstrijd-acties">
                <button type="button" class="btn primary klein" data-actie="bevestigen" data-match="${id}">Score bevestigen</button>
                <button type="button" class="btn secondary klein" data-actie="betwisten" data-match="${id}">Betwisten</button>
            </div>`;
        }
    } else if (w.score_status === "disputed") {
        html = `<strong>Score betwist: ${scoreTekst(w)}</strong> <span class="muted">De organisatie beslist, of de kapitein van ${escapeHtml(uitdagerNaam)} geeft een gecorrigeerde score in.</span>`;
        if (ikBenUitdager) html += scoreFormulier(id, item);
    } else {
        html = `<span class="muted">Nog geen score. De kapitein van ${escapeHtml(uitdagerNaam)} geeft ze in na de wedstrijd.</span>`;
        if (ikBenUitdager) html += scoreFormulier(id, item);
        const magBeheren = beheerderIngelogd
            || mijnKapiteinTeams.has(w.home_team_id)
            || mijnKapiteinTeams.has(w.away_team_id);
        if (magBeheren) {
            html += `<div class="wedstrijd-acties">
                <button type="button" class="btn secondary klein" data-actie="wedstrijd-wijzigen" data-match="${id}">Wedstrijd wijzigen</button>
                <button type="button" class="btn secondary klein" data-actie="wedstrijd-verwijderen" data-match="${id}">Wedstrijd verwijderen</button>
            </div>
            <div data-wijzig-voor="${id}"></div>`;
        }
    }
    blok.innerHTML = html;
}

function setVeldenHtml(thuisNaam, uitNaam) {
    return `<div class="set-invoer">
        <div class="set-rij set-kop"><span></span><span>${escapeHtml(thuisNaam)}</span><span></span><span>${escapeHtml(uitNaam)}</span></div>
        ${[1,2,3].map(n => `
        <div class="set-rij">
            <span class="set-label">Set ${n}</span>
            <input type="number" name="set${n}thuis" min="0" max="13" inputmode="numeric" aria-label="Set ${n} ${escapeHtml(thuisNaam)}">
            <span class="set-streep">–</span>
            <input type="number" name="set${n}uit" min="0" max="13" inputmode="numeric" aria-label="Set ${n} ${escapeHtml(uitNaam)}">
        </div>`).join("")}
    </div>`;
}

function leesSets(formulier) {
    const sets = [];
    for (let n = 1; n <= 3; n++) {
        const t = formulier.querySelector(`[name='set${n}thuis']`).value;
        const u = formulier.querySelector(`[name='set${n}uit']`).value;
        if (t === "" && u === "") continue;
        sets.push([Number(t), Number(u)]);
    }
    const geldigeSet = ([t,u]) => (t === 13 && u >= 0 && u <= 12) || (u === 13 && t >= 0 && t <= 12);
    if (sets.length !== 3 || !sets.every(geldigeSet)) return null;
    const thuisSets = sets.filter(([t]) => t === 13).length;
    const uitSets = sets.length - thuisSets;
    if (Math.max(thuisSets, uitSets) < 2) return null;
    return sets;
}

function scoreFormulier(id, item) {
    return `<form class="score-formulier" data-score-form="${id}">
        ${setVeldenHtml(item.thuisNaam, item.uitNaam)}
        <button type="submit" class="btn primary klein">Score ingeven</button>
        <span class="muted">Er worden altijd 3 sets gespeeld. Geef alle 3 de setstanden in, elke set tot 13.</span>
    </form>`;
}

function tekenAlleScoreBlokken() {
    wedstrijdInfo.forEach((item, id) => tekenScoreBlok(id));
}

async function verversWedstrijd(id) {
    const { data } = await supabaseClient
        .from("matches")
        .select("id, home_team_id, away_team_id, challenger_team_id, scheduled_at, court_id, score_status, home_score, away_score, set_scores")
        .eq("id", id)
        .maybeSingle();
    if (data && wedstrijdInfo.has(id)) {
        wedstrijdInfo.get(id).wedstrijd = data;
        tekenScoreBlok(id);
        laadKlassement();
        laadOverzicht();
        laadMatrix();
    }
    await laadKapiteinTaken();
}

async function toonWedstrijdDetail(id) {
    const detail = document.querySelector(`[data-detail="${id}"]`);
    if (!detail) return;
    if (!detail.classList.contains("hidden")) {
        detail.classList.add("hidden");
        return;
    }
    detail.classList.remove("hidden");

    const { data: reacties, error: reactieFout } = await supabaseClient
        .from("match_comments")
        .select("id, user_id, display_name, body, created_at")
        .eq("match_id", id)
        .eq("is_deleted", false)
        .order("created_at", { ascending: true });

    const reactieHtml = (reacties || []).map(reactie => `
        <div class="reactie">
            <strong>${escapeHtml(reactie.display_name || "Toeschouwer")}</strong>
            <span class="muted">${new Intl.DateTimeFormat("nl-BE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Brussels" }).format(new Date(reactie.created_at))}</span>
            <p>${escapeHtml(reactie.body)}</p>
            ${mijnGebruiker && reactie.user_id === mijnGebruiker.id
                ? `<button type="button" class="reactie-verwijder" data-actie="reactie-verwijderen" data-reactie="${reactie.id}" data-match="${id}">Verwijder mijn reactie</button>`
                : ""}
        </div>`).join("");

    detail.innerHTML = `
        <div class="reacties">${reactieFout
            ? `<p class="muted">Reacties laden mislukt: ${escapeHtml(reactieFout.message || "")}</p>`
            : reactieHtml || '<p class="muted">Nog geen reacties op deze wedstrijd.</p>'}</div>
        ${mijnGebruiker
            ? `<form class="reactie-formulier" data-reactie-form="${id}">
                   <input type="text" name="tekst" maxlength="500" placeholder="Geef commentaar op deze wedstrijd…" required>
                   <button type="button" class="btn secondary klein" data-reactie-knop>Plaats reactie</button>
               </form>`
            : `<form class="reactie-formulier" data-reactie-form="${id}">
                   <input type="text" name="naam" maxlength="60" placeholder="Je naam" required>
                   <input type="text" name="tekst" maxlength="500" placeholder="Reactie als gast, bv. plein bezet die dag…" required>
                   <button type="button" class="btn secondary klein" data-reactie-knop>Plaats reactie</button>
               </form>`}
    `;
}

// Eén klik- en submit-afhandeling voor alle wedstrijdkaarten
document.getElementById("kalender-lijst")?.addEventListener("click", async (event) => {
    if (event.target.closest("[data-reactie-knop]")) {
        const formulier = event.target.closest("[data-reactie-form]");
        if (formulier) formulier.requestSubmit();
        return;
    }
    const knop = event.target.closest("[data-actie]");
    if (!knop) return;
    const actie = knop.dataset.actie;
    const id = knop.dataset.match;

    if (actie === "login") { showView("mijn"); return; }
    if (actie === "wedstrijd-wijzigen") { await toonWijzigFormulier(id); return; }
    if (actie === "wedstrijd-verwijderen") {
        const item = wedstrijdInfo.get(id);
        if (!confirm(`Wedstrijd ${item?.thuisNaam || ""} tegen ${item?.uitNaam || ""} definitief verwijderen? Ingeschreven toeschouwers en reacties verdwijnen mee.`)) return;
        knop.disabled = true;
        const { error } = await supabaseClient.rpc("delete_lol_cup_match", { p_match_id: id });
        if (error) {
            alert("Verwijderen mislukt: " + (error.message || "probeer het later opnieuw."));
            knop.disabled = false;
            return;
        }
        await pokePushVerzender();
        await laadWedstrijdkalender();
        return;
    }
    if (actie === "reacties") { await toonWedstrijdDetail(id); return; }
    if (event.target.closest("[data-reactie-knop]")) {
        const formulier = event.target.closest("[data-reactie-form]");
        if (formulier) formulier.requestSubmit();
        return;
    }

    if (!mijnGebruiker) {
        showView("mijn");
        toonMijnMelding("Log eerst in, daarna kan je je inschrijven, commentaar geven of een score verwerken.");
        return;
    }

    knop.disabled = true;
    try {
        if (actie === "inschrijven") {
            const ikKom = (inschrijvingenPerWedstrijd.get(id) || [])
                .some(rij => rij.user_id === mijnGebruiker.id);
            const { error } = ikKom
                ? await supabaseClient.from("match_attendees").delete()
                    .eq("match_id", id).eq("user_id", mijnGebruiker.id)
                : await supabaseClient.from("match_attendees").insert({
                    match_id: id, user_id: mijnGebruiker.id, display_name: mijnWeergavenaam()
                });
            if (error) throw error;
            await laadWedstrijdTellers();
            const detail = document.querySelector(`[data-detail="${id}"]`);
            if (detail && !detail.classList.contains("hidden")) {
                detail.classList.add("hidden");
                await toonWedstrijdDetail(id);
            }
        } else if (actie === "bevestigen" || actie === "betwisten") {
            const rpc = actie === "bevestigen" ? "confirm_lol_cup_score" : "dispute_lol_cup_score";
            const { error } = await supabaseClient.rpc(rpc, { p_match_id: id });
            if (error) throw error;
            await verversWedstrijd(id);
            pokePushVerzender();
        } else if (actie === "reactie-verwijderen") {
            const { error } = await supabaseClient
                .from("match_comments")
                .update({ is_deleted: true })
                .eq("id", knop.dataset.reactie);
            if (error) throw error;
            const detail = document.querySelector(`[data-detail="${id}"]`);
            if (detail) {
                detail.classList.remove("hidden");
                const lijst = detail.querySelector(".reacties");
                if (lijst) {
                    lijst.querySelector(".muted")?.remove();
                    lijst.insertAdjacentHTML("beforeend",
                        `<div class="reactie"><strong>${escapeHtml(mijnWeergavenaam())}</strong><p>${escapeHtml(tekst)}</p></div>`);
                }
                reactieForm.querySelector("[name='tekst']").value = "";
            }
        }
    } catch (fout) {
        console.error("Actie mislukt:", fout);
        alert("Dat is niet gelukt. " + (fout.message || "Probeer het later opnieuw."));
    } finally {
        knop.disabled = false;
    }
});

document.getElementById("kalender-lijst")?.addEventListener("submit", async (event) => {
    const scoreForm = event.target.closest("[data-score-form]");
    const reactieForm = event.target.closest("[data-reactie-form]");
    if (!scoreForm && !reactieForm) return;
    event.preventDefault();

    try {
        if (scoreForm) {
            const id = scoreForm.dataset.scoreForm;
            const sets = leesSets(scoreForm);
            if (!sets) {
                alert("Ongeldige score: best-of-3, elke set winnaar 13 en verliezer hoogstens 12, winnaar wint 2 sets.");
                return;
            }
            const { error } = await supabaseClient.rpc("submit_lol_cup_sets", {
                p_match_id: id, p_sets: sets
            });
            if (error) throw error;
            await verversWedstrijd(id);
            pokePushVerzender();
        } else {
            const id = reactieForm.dataset.reactieForm;
            const tekst = reactieForm.querySelector("[name='tekst']").value.trim();
            if (!tekst) { alert("Typ eerst een reactie."); return; }
            const gastNaam = reactieForm.querySelector("[name='naam']")?.value.trim();
            if (!mijnGebruiker && (!gastNaam || gastNaam.length < 2)) {
                alert("Vul je naam in om als gast te reageren."); return;
            }
            const { error } = await supabaseClient.from("match_comments").insert({
                match_id: id, user_id: mijnGebruiker?.id || null,
                display_name: mijnGebruiker ? mijnWeergavenaam() : gastNaam + " (gast)",
                body: tekst
            });
            if (error) throw error;
            await laadWedstrijdTellers();
            const detail = document.querySelector(`[data-detail="${id}"]`);
            if (detail) { detail.classList.add("hidden"); await toonWedstrijdDetail(id); }
        }
    } catch (fout) {
        console.error("Versturen mislukt:", fout);
        alert("Versturen mislukt. " + (fout.message || "Probeer het later opnieuw."));
    }
});


// ---------- Deeplinks (#kalender, #mijn, ...) ----------

document.querySelectorAll("nav [data-view]").forEach(knop => {
    knop.addEventListener("click", () => {
        history.replaceState(null, "", "#" + knop.dataset.view);
    });
});

const startView = window.location.hash.replace("#", "");
if (startView && Object.hasOwn(views, startView)) {
    showView(startView);
}
document.getElementById("hamburger")?.addEventListener("click", () => {
    const nav = document.getElementById("hoofdnav");
    const open = nav.classList.toggle("nav-open");
    document.getElementById("hamburger").setAttribute("aria-expanded", open);
});
document.querySelectorAll("#hoofdnav [data-view]").forEach(knop =>
    knop.addEventListener("click", () => {
        document.getElementById("hoofdnav").classList.remove("nav-open");
        document.getElementById("hamburger")?.setAttribute("aria-expanded", "false");
    }));

window.addEventListener("hashchange", () => {
    const view = window.location.hash.replace("#", "");
    if (view && Object.hasOwn(views, view)) showView(view);
});

laadMijnStatus();


// ========================================
// A tot Z: inschrijven, plannen, klassement
// ========================================
//
// Echte flow (na Supabase-activatie, zie supabase/INSTALLATIE.md):
// 1. Ploeg inschrijven (Teams) -> register_lol_cup_team, status
//    "pending" tot de beheerder goedkeurt in Wedstrijdbeheer.
// 2. Kapitein plant zelf een wedstrijd (Mijn Jeu de LOL) ->
//    captain_plan_lol_cup_match, met automatische pleintoewijzing
//    en push naar toeschouwers.
// 3. Score ingeven/bevestigen zoals hierboven; alleen bevestigde
//    scores tellen mee in het klassement hieronder.

// ---------- Klassement uit definitieve uitslagen ----------

async function laadKlassement() {
    const lijst = document.getElementById("klassement-lijst");
    if (!lijst) return;
    try {
        const { data: competitie } = await supabaseClient
            .from("competitions").select("id").eq("season_year", 2027)
            .limit(1).maybeSingle();
        if (!competitie) {
            lijst.innerHTML = '<p class="muted">De competitie van 2027 is nog niet aangemaakt.</p>';
            return;
        }
        let teamsResultaat = await supabaseClient
            .from("teams").select("id, name")
            .eq("competition_id", competitie.id).eq("status", "approved")
            .order("name");
        if (teamsResultaat.error) {
            teamsResultaat = await supabaseClient
                .from("teams").select("id, name")
                .eq("competition_id", competitie.id).order("name");
        }
        const teams = teamsResultaat.data || [];
        if (!teams.length) {
            lijst.innerHTML = '<div class="empty"><div class="empty-icon">📊</div><strong>Nog geen klassement</strong><p>Zodra de eerste ploegen goedgekeurd zijn, verschijnen ze hier.</p></div>';
            return;
        }
        const { data: wedstrijden, error: wedstrijdFout } = await supabaseClient
            .from("matches")
            .select("home_team_id, away_team_id, home_score, away_score, score_status, set_scores")
            .eq("competition_id", competitie.id)
            .eq("score_status", "confirmed");
        const rijen = new Map(teams.map(team => [team.id, {
            naam: team.name, gespeeld: 0, gewonnen: 0, verloren: 0, setsVoor: 0, setsTegen: 0, voor: 0, tegen: 0
        }]));
        if (!wedstrijdFout) {
            (wedstrijden || []).forEach(w => {
                const thuis = rijen.get(w.home_team_id);
                const uit = rijen.get(w.away_team_id);
                if (!thuis || !uit || w.home_score === null || w.away_score === null) return;
                thuis.gespeeld++; uit.gespeeld++;
                thuis.setsVoor += w.home_score; thuis.setsTegen += w.away_score;
                uit.setsVoor += w.away_score; uit.setsTegen += w.home_score;
                (w.set_scores || []).forEach(([t, u]) => {
                    thuis.voor += t; thuis.tegen += u; uit.voor += u; uit.tegen += t;
                });
                if (w.home_score > w.away_score) { thuis.gewonnen++; uit.verloren++; }
                else { uit.gewonnen++; thuis.verloren++; }
            });
        }
        const gesorteerd = [...rijen.values()].sort((a, b) =>
            b.gewonnen - a.gewonnen ||
            b.setsVoor - a.setsVoor ||
            (b.voor - b.tegen) - (a.voor - a.tegen) ||
            b.voor - a.voor ||
            a.naam.localeCompare(b.naam, "nl"));
        const gespeeldTotaal = gesorteerd.reduce((som, rij) => som + rij.gespeeld, 0) / 2;
        lijst.innerHTML = `
            <div class="klassement-tabel-wrap">
            <table class="klassement-tabel">
                <thead><tr>
                    <th>#</th><th>Ploeg</th><th>Gespeeld</th><th>Gewonnen</th>
                    <th>Verloren</th><th>Sets gewonnen</th><th>Punten voor</th><th>Punten tegen</th><th>Puntensaldo</th>
                </tr></thead>
                <tbody>
                ${gesorteerd.map((rij, index) => `<tr>
                    <td>${index + 1}</td>
                    <td><strong>${escapeHtml(rij.naam)}</strong></td>
                    <td>${rij.gespeeld}</td><td>${rij.gewonnen}</td><td>${rij.verloren}</td><td>${rij.setsVoor}</td>
                    <td>${rij.voor}</td><td>${rij.tegen}</td>
                    <td>${rij.voor - rij.tegen > 0 ? "+" : ""}${rij.voor - rij.tegen}</td>
                </tr>`).join("")}
                </tbody>
            </table>
            </div>
            <p class="muted">${gespeeldTotaal === 0
                ? "Nog geen definitieve uitslagen. De eerste wedstrijd moet nog gespeeld worden!"
                : `${gespeeldTotaal} definitieve uitslag(en) verwerkt.`}</p>`;
    } catch (fout) {
        console.error("Klassement laden mislukt:", fout);
        lijst.innerHTML = '<p class="muted">Het klassement kon momenteel niet worden geladen.</p>';
    }
}

// ---------- Ploeg inschrijven (echt) ----------

function spelerRijHtml(prefix, index, verplicht) {
    const ster = verplicht ? "" : " (optioneel)";
    return `<fieldset class="speler-rij" data-speler-rij="${index}">
        <legend>Deelnemer ${index + 1}${ster}</legend>
        <div class="form-veld">
            <label for="${prefix}-voornaam-${index}">Voornaam</label>
            <input type="text" id="${prefix}-voornaam-${index}" maxlength="40" autocomplete="given-name" ${verplicht ? "required" : ""}>
        </div>
        <div class="form-veld">
            <label for="${prefix}-achternaam-${index}">Achternaam</label>
            <input type="text" id="${prefix}-achternaam-${index}" maxlength="60" autocomplete="family-name" ${verplicht ? "required" : ""}>
        </div>
        <div class="form-veld">
            <label for="${prefix}-speleremail-${index}">E-mailadres (voor de uitnodiging)</label>
            <input type="email" id="${prefix}-speleremail-${index}" maxlength="120" autocomplete="email" placeholder="naam@voorbeeld.be">
        </div>
        <div class="form-veld">
            <label for="${prefix}-gsm-${index}">Gsmnummer (optioneel, alleen kapiteins en beheer zien dit)</label>
            <input type="tel" id="${prefix}-gsm-${index}" maxlength="20" autocomplete="tel" placeholder="0477 12 34 56">
        </div>
        <label class="mijn-check speler-kapitein">
            <input type="radio" name="${prefix}-kapitein" value="${index}" ${index === 0 ? "checked" : ""}> kapitein
        </label>
    </fieldset>`;
}

function leesSpelers(prefix, container) {
    const spelers = [];
    container.querySelectorAll("[data-speler-rij]").forEach(rij => {
        const veld = (soort) => {
            const invoer = rij.querySelector(`input[id^="${prefix}-${soort}-"]`);
            return invoer ? invoer.value.trim() : "";
        };
        const voornaam = veld("voornaam");
        const achternaam = veld("achternaam");
        spelers.push({
            first_name: voornaam,
            last_name: achternaam,
            email: veld("speleremail"),
            phone: veld("gsm"),
            volledig: `${voornaam} ${achternaam}`.trim(),
            compleet: Boolean(voornaam && achternaam),
            leeg: !voornaam && !achternaam && !veld("speleremail")
        });
    });
    const kapiteinRadio = container.querySelector(`input[name="${prefix}-kapitein"]:checked`);
    return {
        spelers,
        namen: spelers.map(speler => speler.volledig),
        kapiteinIndex: kapiteinRadio ? Number(kapiteinRadio.value) : 0
    };
}

function herstelSpelers(prefix, bewaard) {
    (bewaard.spelers || []).forEach((speler, i) => {
        const zet = (soort, waarde) => {
            const invoer = document.getElementById(`${prefix}-${soort}-${i}`);
            if (invoer) invoer.value = waarde || "";
        };
        zet("voornaam", speler.first_name);
        zet("achternaam", speler.last_name);
        zet("speleremail", speler.email);
        zet("gsm", speler.phone);
    });
}


(function inschrijvenEcht() {
    const container = document.getElementById("inschrijf-spelers");
    const formulier = document.getElementById("inschrijf-form");
    if (!container || !formulier) return;
    let aantal = 3;
    const teken = () => {
        const bewaard = leesSpelers("inschrijf", container);
        container.innerHTML = Array.from({ length: aantal }, (_, i) =>
            spelerRijHtml("inschrijf", i, i < 3)).join("");
        herstelSpelers("inschrijf", bewaard);
        const radio = container.querySelector(
            `input[name="inschrijf-kapitein"][value="${Math.min(bewaard.kapiteinIndex, aantal - 1)}"]`);
        if (radio) radio.checked = true;
        document.getElementById("inschrijf-speler-erbij").disabled = aantal >= 6;
    };
    teken();
    document.getElementById("inschrijf-speler-erbij")?.addEventListener("click", () => {
        if (aantal < 6) { aantal++; teken(); }
    });

    formulier.noValidate = true;
    formulier.addEventListener("submit", async (event) => {
        event.preventDefault();
        const melding = document.getElementById("inschrijf-melding");
        const knop = document.getElementById("inschrijf-knop");
        const toon = (tekst) => {
            melding.textContent = tekst;
            melding.classList.remove("hidden");
            melding.scrollIntoView({ behavior: "smooth", block: "center" });
        };
        const naam = document.getElementById("inschrijf-naam").value.trim();
        const straat = document.getElementById("inschrijf-straat").value.trim();
        const { spelers: alleSpelers, kapiteinIndex } = leesSpelers("inschrijf", container);
        const spelers = alleSpelers.filter(speler => !speler.leeg);
        const email = alleSpelers[kapiteinIndex]?.email || "";
        if (!naam) { toon("Vul de naam van de ploeg in."); return; }
        if (!email) { toon("Vul het e-mailadres van de kapitein in, bij de deelnemer die als kapitein is aangeduid."); return; }
        if (spelers.length < 3) { toon("Een ploeg heeft minstens 3 deelnemers nodig."); return; }
        if (spelers.some(speler => !speler.compleet)) { toon("Vul bij elke deelnemer zowel de voornaam als de achternaam in."); return; }
        if (spelers.some(speler => speler.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(speler.email))) { toon("Controleer de e-mailadressen van de deelnemers."); return; }
        if (!alleSpelers[kapiteinIndex]?.compleet) { toon("De aangeduide kapitein heeft nog geen volledige naam. Vul die in of kies een andere kapitein."); return; }
        const echteKapiteinIndex = alleSpelers.slice(0, kapiteinIndex).filter(speler => !speler.leeg).length;
        knop.disabled = true;
        knop.textContent = "Inschrijven...";
        try {
            const { error } = await supabaseClient.rpc("register_lol_cup_team", {
                p_name: naam,
                p_street: straat || null,
                p_captain_email: email,
                p_players: spelers.map(speler => ({ first_name: speler.first_name, last_name: speler.last_name, email: speler.email || null })),
                p_captain_index: echteKapiteinIndex
            });
            if (error) throw error;
            if (window.lolPokePush) window.lolPokePush();
            toon(`Bedankt! Ploeg “${naam}” is ingeschreven en wacht op goedkeuring door de organisatie. De kapitein krijgt daarna toegang met ${email}.`);
            formulier.reset();
            aantal = 3;
            teken();
        } catch (fout) {
            console.error("Inschrijven mislukt:", fout);
            const boodschap = String(fout.message || "");
            toon(/function|schema cache|not exist/i.test(boodschap)
                ? "Inschrijven is nog niet geactiveerd in de database. De organisatie rondt de installatie af; probeer het daarna opnieuw."
                : "Inschrijven mislukt: " + (boodschap || "probeer het later opnieuw."));
        } finally {
            knop.disabled = false;
            knop.textContent = "Ploeg inschrijven";
        }
    });
})();

// ---------- Kapitein plant zelf een wedstrijd (echt) ----------

async function laadUitdaagFormulier() {
    const blok = document.getElementById("uitdaag-blok");
    const formulier = document.getElementById("uitdaag-form");
    if (!blok || !formulier) return;
    if (!mijnGebruiker || !mijnKapiteinTeams.size) {
        formulier.classList.add("hidden");
        return;
    }
    try {
        const [{ data: alleTeams }, { data: locaties }] = await Promise.all([
            supabaseClient.from("teams").select("id, name, status").order("name"),
            supabaseClient.from("venues").select("id, name").eq("is_active", true).order("name")
        ]);
        const goedgekeurd = (alleTeams || []).filter(team => !team.status || team.status === "approved");
        const eigen = goedgekeurd.filter(team => mijnKapiteinTeams.has(team.id));
        if (!eigen.length) {
            blok.innerHTML = '<p class="muted">Je ploeg is nog niet goedgekeurd door de organisatie. Zodra dat gebeurd is, kan je hier wedstrijden plannen.</p>';
            formulier.classList.add("hidden");
            return;
        }
        const eigenSelect = document.getElementById("uitdaag-eigen");
        const tegenSelect = document.getElementById("uitdaag-tegen");
        const locatieSelect = document.getElementById("uitdaag-locatie");
        const uurSelect = document.getElementById("uitdaag-uur");
        eigenSelect.innerHTML = eigen.map(team =>
            `<option value="${team.id}">${escapeHtml(team.name)}</option>`).join("");
        const vulTegenstanders = () => {
            tegenSelect.innerHTML = goedgekeurd
                .filter(team => team.id !== eigenSelect.value)
                .map(team => `<option value="${team.id}">${escapeHtml(team.name)}</option>`).join("");
        };
        vulTegenstanders();
        eigenSelect.onchange = vulTegenstanders;
        locatieSelect.innerHTML = (locaties || []).map(locatie =>
            `<option value="${locatie.id}">${escapeHtml(locatie.name)}</option>`).join("");
        uurSelect.innerHTML = "";
        for (let minuten = 8 * 60; minuten <= 22 * 60; minuten += 15) {
            const tijd = `${String(Math.floor(minuten / 60)).padStart(2, "0")}:${String(minuten % 60).padStart(2, "0")}`;
            uurSelect.innerHTML += `<option value="${tijd}"${tijd === "19:30" ? " selected" : ""}>${tijd}</option>`;
        }
        if (!(await planningIsOpen())) {
            blok.innerHTML = '<p class="muted">Wedstrijden plannen kan pas na de inschrijfdeadline. Je ziet hierboven al alle mogelijke wedstrijden van je ploeg.</p>';
            formulier.classList.add("hidden");
            return;
        }
        blok.innerHTML = '<p class="muted">Kies wie je uitdaagt, wanneer en waar. Een vrij speelplein wordt automatisch toegewezen; toeschouwers met meldingen aan krijgen een push.</p>';
        formulier.classList.remove("hidden");
    } catch (fout) {
        console.error("Uitdaagformulier laden mislukt:", fout);
    }
}
window.lolLaadUitdaag = laadUitdaagFormulier;

document.getElementById("uitdaag-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const melding = document.getElementById("uitdaag-melding");
    const knop = document.getElementById("uitdaag-knop");
    const toon = (tekst) => { melding.textContent = tekst; melding.classList.remove("hidden"); };
    const eigen = document.getElementById("uitdaag-eigen").value;
    const tegen = document.getElementById("uitdaag-tegen").value;
    const datum = document.getElementById("uitdaag-datum").value;
    const uur = document.getElementById("uitdaag-uur").value;
    const locatie = document.getElementById("uitdaag-locatie").value;
    if (!eigen || !tegen || !datum || !uur || !locatie) { toon("Vul alles in om de wedstrijd te plannen."); return; }
    const start = new Date(`${datum}T${uur}`);
    if (Number.isNaN(start.getTime()) || start <= new Date()) { toon("Kies een datum en uur in de toekomst."); return; }
    if (!(await bezettingWaarschuwing(locatie, start))) return;
    knop.disabled = true;
    knop.textContent = "Plannen...";
    try {
        const { error } = await supabaseClient.rpc("captain_plan_lol_cup_match", {
            p_challenger_team_id: eigen,
            p_opponent_team_id: tegen,
            p_scheduled_at: start.toISOString(),
            p_venue_id: locatie
        });
        if (error) throw error;
        toon("Wedstrijd gepland! Ze staat in de wedstrijdkalender en toeschouwers met meldingen aan krijgen een push.");
        pokePushVerzender();
        laadWedstrijdkalender();
        await laadKapiteinTaken();
    } catch (fout) {
        console.error("Wedstrijd plannen als kapitein mislukt:", fout);
        const boodschap = String(fout.message || "");
        toon(/function|schema cache|not exist/i.test(boodschap)
            ? "Wedstrijden plannen als kapitein is nog niet geactiveerd in de database. De organisatie rondt de installatie af."
            : "Plannen mislukt: " + (boodschap || "probeer een ander uur of een andere locatie."));
    } finally {
        knop.disabled = false;
        knop.textContent = "Wedstrijd plannen";
    }
});

// ---------- Beheerder: inschrijvingen goedkeuren ----------

async function laadWachtendePloegen() {
    const blok = document.getElementById("wachtende-ploegen-blok");
    const lijst = document.getElementById("wachtende-ploegen");
    if (!blok || !lijst) return;
    if (!beheerderIngelogd) { blok.classList.add("hidden"); return; }
    const { data: teams, error } = await supabaseClient
        .from("teams").select("id, name, street, contact_email, created_at")
        .eq("status", "pending").order("created_at", { ascending: true });
    if (error) { blok.classList.add("hidden"); return; }
    blok.classList.remove("hidden");
    if (!teams || !teams.length) {
        lijst.innerHTML = '<p class="muted">Geen inschrijvingen die op goedkeuring wachten.</p>';
        return;
    }
    const { data: spelers } = await supabaseClient
        .from("players").select("id, team_id, first_name, last_name, is_captain")
        .in("team_id", teams.map(team => team.id));
    const { data: contacten } = await supabaseClient
        .from("player_contacts").select("player_id, email")
        .in("player_id", (spelers || []).map(speler => speler.id));
    const emailVan = new Map((contacten || []).map(c => [c.player_id, c.email]));
    lijst.innerHTML = teams.map(team => {
        const ploegSpelers = (spelers || []).filter(speler => speler.team_id === team.id);
        const namen = ploegSpelers.map(speler =>
            `${escapeHtml(`${speler.first_name || ""} ${speler.last_name || ""}`.trim())}${speler.is_captain ? " (kapitein)" : ""}${emailVan.get(speler.id) ? " · " + escapeHtml(emailVan.get(speler.id)) : " · geen e-mail"}`
        ).join("<br>");
        return `<article class="kalender-wedstrijd">
            <div class="kalender-ploegen"><div class="kalender-ploeg">${escapeHtml(team.name)}</div></div>
            <div class="kalender-details">
                ${team.street ? `<div><strong>Straat:</strong> ${escapeHtml(team.street)}</div>` : ""}
                ${team.contact_email ? `<div><strong>Kapitein:</strong> ${escapeHtml(team.contact_email)}</div>` : ""}
                <div><strong>Deelnemers:</strong> ${namen || "—"}</div>
            </div>
            <div class="wedstrijd-acties">
                <button type="button" class="btn primary klein" data-goedkeuren="${team.id}">Goedkeuren</button>
                <button type="button" class="btn secondary klein" data-afkeuren="${team.id}">Afkeuren</button>
            </div>
        </article>`;
    }).join("");
    lijst.querySelectorAll("[data-goedkeuren], [data-afkeuren]").forEach(knop => {
        knop.addEventListener("click", async () => {
            const teamId = knop.dataset.goedkeuren || knop.dataset.afkeuren;
            const status = knop.dataset.goedkeuren ? "approved" : "rejected";
            if (status === "rejected" && !confirm("Deze inschrijving afkeuren?")) return;
            knop.disabled = true;
            const { error: fout } = await supabaseClient.rpc("admin_lol_cup_set_team_status", {
                p_team_id: teamId, p_status: status
            });
            if (fout) {
                alert("Dat is niet gelukt: " + (fout.message || "probeer opnieuw."));
                knop.disabled = false;
                return;
            }
            await laadWachtendePloegen();
            laadTeams();
            laadKlassement();
            laadWedstrijdFormulier();
        });
    });
}
window.lolAdminBijgewerkt = laadWachtendePloegen;

async function laadMijnPloeg() {
    const inhoud = document.getElementById("mijn-ploeg-inhoud");
    if (!inhoud || !mijnDeelnemerTeams.size) return;
    const { data: ploegen } = await supabaseClient
        .from("teams")
        .select("id, name, street, status")
        .in("id", [...mijnDeelnemerTeams]);
    const { data: spelers } = await supabaseClient
        .from("players")
        .select("id, team_id, first_name, last_name, is_captain")
        .in("team_id", [...mijnDeelnemerTeams])
        .order("is_captain", { ascending: false });
    const { data: contacten } = await supabaseClient
        .from("player_contacts").select("player_id, email")
        .in("player_id", (spelers || []).map(speler => speler.id));
    const emailVan = new Map((contacten || []).map(c => [c.player_id, c.email]));
    inhoud.innerHTML = (ploegen || []).map(ploeg => {
        const leden = (spelers || []).filter(speler => speler.team_id === ploeg.id);
        const status = ploeg.status === "pending"
            ? " · wacht op goedkeuring"
            : ploeg.status === "rejected" ? " · afgekeurd" : "";
        return `<p><strong>${escapeHtml(ploeg.name)}</strong>${ploeg.street ? " · " + escapeHtml(ploeg.street) : ""}${status}</p>
            <ul>${leden.map(lid => `<li>${escapeHtml(lid.first_name)} ${escapeHtml(lid.last_name)}${lid.is_captain ? " (kapitein)" : ""}${emailVan.get(lid.id) ? " · " + escapeHtml(emailVan.get(lid.id)) : ""}</li>`).join("")}</ul>`;
    }).join("") || '<p class="muted">Geen ploeg gevonden.</p>';
}


document.getElementById("ververs-knop")?.addEventListener("click", () => {
    window.location.reload();
});


async function toonWijzigFormulier(id) {
    const houder = document.querySelector(`[data-wijzig-voor="${id}"]`);
    const item = wedstrijdInfo.get(id);
    if (!houder || !item) return;
    if (houder.innerHTML) { houder.innerHTML = ""; return; }
    const { data: locaties } = await supabaseClient
        .from("venues").select("id, name").eq("is_active", true).order("name");
    const start = new Date(item.wedstrijd.scheduled_at);
    const datum = start.toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" });
    const uur = start.toLocaleTimeString("nl-BE", {
        hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Brussels"
    });
    houder.innerHTML = `
        <form class="wijzig-formulier" data-wijzig-form="${id}">
            <div class="form-veld">
                <label>Datum</label>
                <input type="date" name="datum" value="${datum}" required>
            </div>
            <div class="form-veld">
                <label>Startuur</label>
                <input type="time" name="uur" value="${uur}" required>
            </div>
            <div class="form-veld">
                <label>Speellocatie</label>
                <select name="locatie" required>
                    ${(locaties || []).map(locatie =>
                        `<option value="${locatie.id}">${escapeHtml(locatie.name)}</option>`).join("")}
                </select>
            </div>
            <p class="muted">Er wordt automatisch een vrij speelplein toegewezen. Toeschouwers en kapiteins krijgen een melding van de wijziging.</p>
            <button type="submit" class="btn primary klein">Wijziging bewaren</button>
        </form>`;
}

document.getElementById("kalender-lijst")?.addEventListener("submit", async (event) => {
    const formulier = event.target.closest("[data-wijzig-form]");
    if (!formulier) return;
    event.preventDefault();
    const id = formulier.dataset.wijzigForm;
    const gegevens = new FormData(formulier);
    const wanneer = new Date(`${gegevens.get("datum")}T${gegevens.get("uur")}:00`);
    const knop = formulier.querySelector("button[type='submit']");
    knop.disabled = true;
    knop.textContent = "Bewaren...";
    const { error } = await supabaseClient.rpc("update_lol_cup_match", {
        p_match_id: id,
        p_scheduled_at: wanneer.toISOString(),
        p_venue_id: gegevens.get("locatie")
    });
    if (error) {
        alert("Wijzigen mislukt: " + (error.message || "probeer het later opnieuw."));
        knop.disabled = false;
        knop.textContent = "Wijziging bewaren";
        return;
    }
    await pokePushVerzender();
    await laadWedstrijdkalender();
});


async function haalInstellingen() {
    const { data } = await supabaseClient
        .from("lol_cup_settings")
        .select("registration_deadline, registration_closed, planning_open, rounds")
        .eq("id", 1).maybeSingle();
    return data || null;
}

function inschrijvingenGesloten(inst) {
    if (!inst) return false;
    return inst.registration_closed
        || (inst.registration_deadline && new Date(inst.registration_deadline) < new Date());
}

async function laadInschrijfStatus() {
    const balk = document.getElementById("inschrijf-status");
    const kaart = document.getElementById("inschrijf-kaart");
    if (!balk) return;
    const inst = await haalInstellingen();
    const banner = document.getElementById("deadline-banner");
    if (!inst) { banner?.classList.add("hidden"); return; }
    const deadlineTekst = inst.registration_deadline
        ? new Intl.DateTimeFormat("nl-BE", {
            weekday: "long", day: "numeric", month: "long", year: "numeric",
            hour: "2-digit", minute: "2-digit", timeZone: "Europe/Brussels"
        }).format(new Date(inst.registration_deadline))
        : null;
    if (banner) {
        if (inst.planning_open) {
            banner.textContent = "De inschrijvingen zijn afgesloten. Kapiteins kunnen nu wedstrijden inplannen via Mijn Jeu de LOL.";
            banner.classList.remove("hidden");
        } else if (inschrijvingenGesloten(inst)) {
            banner.textContent = "De inschrijvingen voor Jeu de LOL 2027 zijn afgesloten.";
            banner.classList.remove("hidden");
        } else if (deadlineTekst) {
            const dagen = Math.ceil((new Date(inst.registration_deadline) - new Date()) / 86400000);
            banner.innerHTML = `Inschrijven kan tot <strong>${deadlineTekst}</strong>${dagen >= 0 ? ` — nog ${dagen} dag${dagen === 1 ? "" : "en"}` : ""}. <button type="button" class="tekstknop" data-ga-naar="inschrijven">Schrijf je ploeg in</button>`;
            banner.classList.remove("hidden");
            banner.querySelector("[data-ga-naar]")?.addEventListener("click", () => showView("inschrijven"));
        } else {
            banner.classList.add("hidden");
        }
    }
    document.querySelectorAll("[data-rondes-vermelding]").forEach(el => {
        el.textContent = "🔁 Of er heen- en terugrondes gespeeld worden, wanneer het seizoen eindigt en of er een beker wordt gespeeld, hangt af van het aantal ingeschreven ploegen.";
    });
    document.querySelector('nav [data-view="inschrijven"]')?.classList.toggle(
        "hidden", inschrijvingenGesloten(inst));
    if (inschrijvingenGesloten(inst)) {
        balk.textContent = inst.planning_open
            ? "De inschrijvingen zijn afgesloten. Kapiteins kunnen nu wedstrijden inplannen via Mijn Jeu de LOL."
            : "De inschrijvingen voor Jeu de LOL 2027 zijn afgesloten.";
        balk.classList.remove("hidden");
        kaart?.classList.add("hidden");
    } else if (inst.registration_deadline) {
        const datum = new Intl.DateTimeFormat("nl-BE", {
            weekday: "long", day: "numeric", month: "long", year: "numeric",
            hour: "2-digit", minute: "2-digit", timeZone: "Europe/Brussels"
        }).format(new Date(inst.registration_deadline));
        balk.textContent = `Inschrijven kan tot ${datum}.`;
        balk.classList.remove("hidden");
        kaart?.classList.remove("hidden");
    }
}

const WEEKDAGEN = ["", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];

async function haalBezetting() {
    const { data } = await supabaseClient.from("venue_blocks")
        .select("id, venue_id, weekday, start_time, end_time, note");
    return data || [];
}

async function bezettingWaarschuwing(venueId, start) {
    const blokken = await haalBezetting();
    const dag = ((start.getDay() + 6) % 7) + 1;
    const minuten = start.getHours() * 60 + start.getMinutes();
    const treffer = blokken.find(b => b.venue_id === venueId && b.weekday === dag
        && minuten < Number(b.end_time.slice(0,2)) * 60 + Number(b.end_time.slice(3,5))
        && minuten + 90 > Number(b.start_time.slice(0,2)) * 60 + Number(b.start_time.slice(3,5)));
    if (!treffer) return true;
    return confirm(`Let op: dit plein is op ${WEEKDAGEN[dag]} van ${treffer.start_time.slice(0,5)} tot ${treffer.end_time.slice(0,5)} bezet${treffer.note ? " (" + treffer.note + ")" : ""}. Toch plannen?`);
}

async function laadBezettingBeheer() {
    const blok = document.getElementById("bezetting-beheer-blok");
    if (!blok) return;
    blok.classList.toggle("hidden", !beheerderIngelogd);
    if (!beheerderIngelogd) return;
    const [{ data: locaties }, blokken] = await Promise.all([
        supabaseClient.from("venues").select("id, name").eq("is_active", true).order("name"),
        haalBezetting()
    ]);
    const keuze = document.getElementById("bezetting-locatie");
    if (keuze && locaties) keuze.innerHTML = locaties.map(l =>
        `<option value="${l.id}">${escapeHtml(l.name)}</option>`).join("");
    const naam = id => locaties?.find(l => l.id === id)?.name || "Locatie";
    const lijst = document.getElementById("bezetting-lijst");
    lijst.innerHTML = blokken.length ? `<ul class="overzicht-lijst">${blokken
        .sort((x,y) => x.weekday - y.weekday)
        .map(b => `<li><strong>${escapeHtml(naam(b.venue_id))}</strong> · ${WEEKDAGEN[b.weekday]} ${b.start_time.slice(0,5)}–${b.end_time.slice(0,5)}${b.note ? " · " + escapeHtml(b.note) : ""}
            <button type="button" class="btn secondary klein" data-bezetting-weg="${b.id}">Verwijderen</button></li>`).join("")}</ul>`
        : '<p class="muted">Nog geen vaste bezetting ingegeven.</p>';
    lijst.querySelectorAll("[data-bezetting-weg]").forEach(knop =>
        knop.addEventListener("click", async () => {
            const { error } = await supabaseClient.rpc("admin_lol_cup_delete_venue_block",
                { p_id: knop.dataset.bezettingWeg });
            if (error) alert("Verwijderen mislukt: " + error.message);
            await laadBezettingBeheer(); laadLocaties2();
        }));
}

document.getElementById("bezetting-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const melding = document.getElementById("bezetting-melding");
    const { error } = await supabaseClient.rpc("admin_lol_cup_add_venue_block", {
        p_venue_id: document.getElementById("bezetting-locatie").value,
        p_weekday: Number(document.getElementById("bezetting-dag").value),
        p_start: document.getElementById("bezetting-van").value,
        p_end: document.getElementById("bezetting-tot").value,
        p_note: document.getElementById("bezetting-nota").value
    });
    melding.textContent = error ? "Toevoegen mislukt: " + error.message : "Bezetting toegevoegd.";
    melding.classList.remove("hidden");
    if (!error) { event.target.reset(); await laadBezettingBeheer(); laadLocaties2(); }
});

async function laadBeheerWedstrijden() {
    const houder = document.getElementById("wedstrijd-lijst");
    if (!houder || !beheerderIngelogd) return;
    const [{ ploegen, wedstrijden }, { data: locaties }] = await Promise.all([
        haalPloegenEnWedstrijden(),
        supabaseClient.from("venues").select("id, name").eq("is_active", true).order("name")
    ]);
    const naam = id => ploegen.find(p => p.id === id)?.name || "Ploeg";
    const gesorteerd = [...wedstrijden].sort((x,y) =>
        new Date(x.scheduled_at || 0) - new Date(y.scheduled_at || 0));
    const wachtend = gesorteerd.filter(w => ["submitted", "disputed"].includes(w.score_status));
    const wachtBlok = `<div class="wedstrijd-kaart wachtende-scores">
        <div class="wedstrijd-kaart-kop"><span>⏳ Scores die nog bevestigd moeten worden</span>
        <span class="status-chip">${wachtend.length}</span></div>
        ${wachtend.length ? wachtend.map(w => {
            const sets = Array.isArray(w.set_scores) ? " (" + w.set_scores.map(x => x.join("-")).join(", ") + ")" : "";
            const wachtOp = w.score_status === "disputed"
                ? "betwist — uitdagende ploeg moet opnieuw ingeven"
                : "wacht op bevestiging van " + naam(w.away_team_id === w.challenger_team_id ? w.home_team_id : w.away_team_id);
            return `<p class="algemeen-detail-regel">${escapeHtml(naam(w.home_team_id))} – ${escapeHtml(naam(w.away_team_id))}:
                <strong>${w.home_score}–${w.away_score}${sets}</strong> · ${w.scheduled_at ? korteDatum(w.scheduled_at) : ""} · ${escapeHtml(wachtOp)}</p>`;
        }).join("") : '<p class="muted">Geen scores in afwachting.</p>'}
    </div>`;
    const { data: hulpvragen } = await supabaseClient.from("help_questions")
        .select("id, name, email, question, answered, created_at")
        .order("created_at", { ascending: false }).limit(20);
    const openVragen = (hulpvragen || []).filter(v => !v.answered);
    const hulpBlok = `<div class="wedstrijd-kaart">
        <div class="wedstrijd-kaart-kop"><span>❓ Hulpvragen</span>
        <span class="status-chip">${openVragen.length} open</span></div>
        ${(hulpvragen || []).length ? (hulpvragen || []).map(v =>
            `<p class="algemeen-detail-regel">${v.answered ? "✓" : "•"} <strong>${escapeHtml(v.name)}</strong>${v.email ? " (" + escapeHtml(v.email) + ")" : ""}: ${escapeHtml(v.question)}
            ${v.answered ? "" : `<button type="button" class="btn secondary klein" data-hulp-beantwoord="${v.id}">Beantwoord</button>`}</p>`).join("")
            : '<p class="muted">Nog geen hulpvragen.</p>'}
    </div>`;
    houder.innerHTML = hulpBlok + wachtBlok + (gesorteerd.length ? gesorteerd.map(w => {
        const start = w.scheduled_at ? new Date(w.scheduled_at) : null;
        const datum = start ? start.toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" }) : "";
        const uur = start ? start.toLocaleTimeString("nl-BE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Brussels" }) : "";
        const status = { planned: "Gepland", submitted: "Score ingegeven", confirmed: "Definitief", disputed: "Betwist" }[w.score_status] || w.score_status;
        return `<div class="wedstrijd-kaart">
            <div class="wedstrijd-kaart-kop"><span>${escapeHtml(naam(w.home_team_id))} – ${escapeHtml(naam(w.away_team_id))}</span>
            <span class="status-chip">${status}${w.home_score !== null && w.home_score !== undefined ? " " + w.home_score + "–" + w.away_score : ""}</span></div>
            <p class="muted">${start ? korteDatum(w.scheduled_at) : "Geen datum"}</p>
            ${w.score_status === "planned" ? `
            <form class="plan-formulier" data-beheer-wijzig="${w.id}">
                <label>Datum<input type="date" name="datum" value="${datum}" required></label>
                <label>Startuur<input type="time" name="uur" value="${uur}" required></label>
                <label>Locatie<select name="locatie" required>
                    ${(locaties || []).map(l => `<option value="${l.id}">${escapeHtml(l.name)}</option>`).join("")}
                </select></label>
                <button type="submit" class="btn primary klein">Wijziging bewaren</button>
                <button type="button" class="btn secondary klein" data-beheer-verwijder="${w.id}">Verwijderen</button>
            </form>` : '<p class="muted">Alleen geplande wedstrijden zonder score kunnen gewijzigd worden.</p>'}
        </div>`;
    }).join("") : '<p class="muted">Nog geen wedstrijden gepland.</p>');
    houder.querySelectorAll("[data-hulp-beantwoord]").forEach(knop =>
        knop.addEventListener("click", async () => {
            await supabaseClient.from("help_questions")
                .update({ answered: true }).eq("id", knop.dataset.hulpBeantwoord);
            await laadBeheerWedstrijden();
        }));
    houder.querySelectorAll("[data-beheer-wijzig]").forEach(formulier =>
        formulier.addEventListener("submit", async (event) => {
            event.preventDefault();
            const gegevens = new FormData(formulier);
            const wanneer = new Date(`${gegevens.get("datum")}T${gegevens.get("uur")}:00`);
            if (!(await bezettingWaarschuwing(gegevens.get("locatie"), wanneer))) return;
            const { error } = await supabaseClient.rpc("update_lol_cup_match", {
                p_match_id: formulier.dataset.beheerWijzig,
                p_scheduled_at: wanneer.toISOString(),
                p_venue_id: gegevens.get("locatie")
            });
            if (error) { alert("Wijzigen mislukt: " + error.message); return; }
            await pokePushVerzender();
            await laadWedstrijdkalender();
            await laadBeheerWedstrijden();
            alert("Wedstrijd gewijzigd. Kapiteins en toeschouwers krijgen een melding.");
        }));
    houder.querySelectorAll("[data-beheer-verwijder]").forEach(knop =>
        knop.addEventListener("click", async () => {
            if (!confirm("Deze wedstrijd definitief verwijderen?")) return;
            const { error } = await supabaseClient.rpc("delete_lol_cup_match",
                { p_match_id: knop.dataset.beheerVerwijder });
            if (error) { alert("Verwijderen mislukt: " + error.message); return; }
            await pokePushVerzender();
            await laadWedstrijdkalender();
            await laadBeheerWedstrijden();
        }));
}

async function laadInschrijfBeheer() {
    laadBezettingBeheer();
    laadBeheerWedstrijden();
    const status = document.getElementById("inschrijf-beheer-status");
    if (!status) return;
    const inst = await haalInstellingen();
    if (!inst) { status.textContent = "Instellingen nog niet actief: voer eerst het SQL-bestand opnieuw uit."; return; }
    const deadlineVeld = document.getElementById("inschrijf-deadline");
    if (deadlineVeld && inst.registration_deadline) {
        const d = new Date(inst.registration_deadline);
        deadlineVeld.value = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
            .toISOString().slice(0, 16);
    }
    document.getElementById("inschrijf-gesloten").checked = !!inst.registration_closed;
    const rondesKeuze = document.getElementById("rondes-keuze");
    if (rondesKeuze) rondesKeuze.value = String(inst.rounds || 1);
    status.textContent = inst.planning_open
        ? "Planning is geopend: kapiteins zijn gemeld en kunnen wedstrijden inplannen."
        : inschrijvingenGesloten(inst)
            ? "Inschrijvingen zijn afgesloten."
            : inst.registration_deadline
                ? "Inschrijvingen open tot de einddatum hieronder."
                : "Inschrijvingen open, nog geen einddatum ingesteld.";
}

document.getElementById("inschrijf-beheer-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const melding = document.getElementById("inschrijf-beheer-melding");
    const waarde = document.getElementById("inschrijf-deadline").value;
    const { error } = await supabaseClient.rpc("admin_lol_cup_set_registration", {
        p_deadline: waarde ? new Date(waarde).toISOString() : null,
        p_closed: document.getElementById("inschrijf-gesloten").checked
    });
    const rondes = Number(document.getElementById("rondes-keuze")?.value || 1);
    const { error: rondesFout } = error ? { error: null }
        : await supabaseClient.rpc("admin_lol_cup_set_rounds", { p_rounds: rondes });
    melding.textContent = error || rondesFout
        ? "Bewaren mislukt: " + ((error || rondesFout).message || "probeer opnieuw.")
        : `Bewaard. ${rondes === 2 ? "Heen en terug" : "Enkel"} per paar.`;
    melding.classList.remove("hidden");
    await laadInschrijfBeheer();
    await laadInschrijfStatus();
});

document.getElementById("planning-openen-knop")?.addEventListener("click", async (event) => {
    if (!confirm("Inschrijvingen afsluiten en alle kapiteins melden dat ze wedstrijden kunnen inplannen?")) return;
    const knop = event.currentTarget;
    const melding = document.getElementById("inschrijf-beheer-melding");
    knop.disabled = true;
    const { data, error } = await supabaseClient.rpc("admin_lol_cup_open_planning");
    knop.disabled = false;
    melding.textContent = error
        ? "Mislukt: " + (error.message || "probeer opnieuw.")
        : `Inschrijvingen afgesloten. ${data} kapitein(s) gemeld per push en e-mailwachtrij.`;
    melding.classList.remove("hidden");
    if (!error) await pokePushVerzender();
    await laadInschrijfBeheer();
    await laadInschrijfStatus();
});

async function haalPloegenEnWedstrijden() {
    const { data: competitie } = await supabaseClient
        .from("competitions").select("id").eq("season_year", 2027).limit(1).maybeSingle();
    if (!competitie) return { ploegen: [], wedstrijden: [] };
    const [{ data: ploegen }, { data: wedstrijden }] = await Promise.all([
        supabaseClient.from("teams").select("id, name")
            .eq("competition_id", competitie.id)
            .eq("status", "approved").order("name"),
        supabaseClient.from("matches")
            .select("id, home_team_id, away_team_id, scheduled_at, court_id, score_status, home_score, away_score, set_scores, plan_status, proposed_at, proposer_team_id, challenger_team_id")
            .eq("competition_id", competitie.id)
    ]);
    return { ploegen: ploegen || [], wedstrijden: wedstrijden || [] };
}

function wedstrijdTussen(wedstrijden, a, b) {
    return wedstrijden.find(w =>
        (w.home_team_id === a && w.away_team_id === b)
        || (w.home_team_id === b && w.away_team_id === a));
}

function korteDatum(iso) {
    return new Intl.DateTimeFormat("nl-BE", {
        day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
        timeZone: "Europe/Brussels"
    }).format(new Date(iso));
}

async function aantalRondes() {
    const inst = await haalInstellingen();
    return inst?.rounds === 2 ? 2 : 1;
}

async function planningIsOpen() {
    const inst = await haalInstellingen();
    if (!inst) return true;
    return inst.planning_open
        || inst.registration_closed
        || (inst.registration_deadline && new Date(inst.registration_deadline) < new Date());
}

async function laadMogelijkeWedstrijden() {
    const houder = document.getElementById("mogelijke-wedstrijden");
    if (!houder || !mijnKapiteinTeams.size) return;
    const open = await planningIsOpen();
    const [{ ploegen, wedstrijden }, { data: locaties }] = await Promise.all([
        haalPloegenEnWedstrijden(),
        supabaseClient.from("venues").select("id, name").eq("is_active", true).order("name")
    ]);
    const naam = id => ploegen.find(p => p.id === id)?.name || "Ploeg";
    const uurOpties = [];
    for (let minuten = 8 * 60; minuten <= 22 * 60; minuten += 15) {
        const tijd = `${String(Math.floor(minuten / 60)).padStart(2, "0")}:${String(minuten % 60).padStart(2, "0")}`;
        uurOpties.push(`<option value="${tijd}"${tijd === "19:30" ? " selected" : ""}>${tijd}</option>`);
    }
    const locatieOpties = (locaties || []).map(locatie =>
        `<option value="${locatie.id}">${escapeHtml(locatie.name)}</option>`).join("");
    const morgen = new Date(Date.now() + 86400000).toLocaleDateString("sv-SE");

    const rondes = await aantalRondes();
    // Beschikbaarheid-aantallen per ploeg (alleen aantallen, geen namen)
    const beschikbaarPerPloeg = new Map();
    await Promise.all(ploegen.map(async p => {
        const { data } = await supabaseClient.rpc("lol_cup_availability_counts", { p_team_id: p.id });
        beschikbaarPerPloeg.set(p.id, new Map((data || []).map(r => [r.day, r])));
    }));
    const datumSuggesties = (thuisId, uitId) => {
        const thuisMap = beschikbaarPerPloeg.get(thuisId) || new Map();
        const uitMap = beschikbaarPerPloeg.get(uitId) || new Map();
        const dagen = [...new Set([...thuisMap.keys(), ...uitMap.keys()])].sort();
        if (!dagen.length) return '<p class="muted">Nog geen beschikbaarheid aangeduid. Elke datum blijft kiesbaar, ook met een reserve van buiten de ploeg.</p>';
        const chips = dagen.filter(dag => {
            const t = thuisMap.get(dag) || { kan: 0 };
            const u = uitMap.get(dag) || { kan: 0 };
            return t.kan >= 3 || u.kan >= 3;
        }).slice(0, 14).map(dag => {
            const t = thuisMap.get(dag) || { kan: 0, misschien: 0 };
            const u = uitMap.get(dag) || { kan: 0, misschien: 0 };
            const klasse = (t.kan >= 3 && u.kan >= 3) ? "goed" : "half";
            const label = new Date(dag + "T12:00:00").toLocaleDateString("nl-BE",
                { weekday: "short", day: "numeric", month: "short" });
            return `<button type="button" class="datum-chip ${klasse}" data-datum-chip="${dag}"
                title="${label}: thuis ${t.kan} kunnen, uit ${u.kan} kunnen">${label} · ${t.kan}–${u.kan}</button>`;
        }).join("");
        if (!chips) return '<p class="muted">Nog geen datum waarop minstens één ploeg compleet is. Elke datum blijft manueel kiesbaar hieronder, bijvoorbeeld na mondeling overleg of met een reserve.</p>';
        return `<p class="muted">Datums uit de beschikbaarheidskalenders (thuis–uit spelers die kunnen). Groen = beide ploegen compleet. Een andere datum kan altijd manueel hieronder:</p>
            <div class="datum-chips">${chips}</div>`;
    };
    houder.innerHTML = [...mijnKapiteinTeams].map(eigenId => {
        const tegenstanders = ploegen.filter(p => p.id !== eigenId);
        const kop = `<div class="kapitein-ploegkop"><strong>${escapeHtml(naam(eigenId))}</strong>
            <span class="muted">${tegenstanders.length} wedstrijd${tegenstanders.length === 1 ? "" : "en"}</span></div>`;
        if (!tegenstanders.length) {
            return kop + '<p class="muted">Nog geen andere goedgekeurde ploegen.</p>';
        }
        const kaarten = tegenstanders.flatMap(tegen => {
            const richtingen = rondes === 2
                ? [{ thuis: eigenId, uit: tegen.id, label: "Heen" },
                   { thuis: tegen.id, uit: eigenId, label: "Terug" }]
                : [{ thuis: eigenId, uit: tegen.id, label: "" }];
            return richtingen.map(({ thuis, uit, label }) => {
            const w = rondes === 2
                ? wedstrijden.find(x => x.home_team_id === thuis && x.away_team_id === uit)
                : wedstrijden.find(x =>
                    (x.home_team_id === thuis && x.away_team_id === uit)
                    || (x.home_team_id === uit && x.away_team_id === thuis));
            const titel = `${escapeHtml(naam(thuis))} – ${escapeHtml(naam(uit))}${label ? ` <span class="muted">(${label.toLowerCase()})</span>` : ""}`;
            if (w && w.score_status === "confirmed") {
                return `<div class="wedstrijd-kaart klaar">
                    <div class="wedstrijd-kaart-kop"><span>${titel}</span>
                    <span class="status-chip klaar">Definitief ${w.home_score}–${w.away_score}</span></div></div>`;
            }
            if (w) {
                const voorgesteld = w.plan_status === "proposed" &&
                    !(w.proposed_at && new Date(w.proposed_at) < new Date(Date.now() - 72 * 3600000));
                const ikMoetBevestigen = voorgesteld && w.proposer_team_id !== eigenId;
                return `<div class="wedstrijd-kaart ${voorgesteld ? "voorgesteld" : "gepland"}">
                    <div class="wedstrijd-kaart-kop"><span>${titel}</span>
                    <span class="status-chip ${voorgesteld ? "open" : "gepland"}">${voorgesteld
                        ? (ikMoetBevestigen ? "Voorstel — bevestig of weiger" : "Voorgesteld · wacht op tegenploeg")
                        : "Gepland"} · ${w.scheduled_at ? korteDatum(w.scheduled_at) : ""}</span></div>
                    ${ikMoetBevestigen ? `<p class="wedstrijd-acties">
                        <button type="button" class="btn primary klein" data-plan-bevestig="${w.id}">Bevestigen</button>
                        <button type="button" class="btn secondary klein" data-plan-weiger="${w.id}">Weigeren</button></p>`
                    : `<p><button type="button" class="btn secondary klein" data-ga-naar="kalender">Wijzigen in de kalender</button></p>`}
                </div>`;
            }
            if (!open) {
                return `<div class="wedstrijd-kaart">
                    <div class="wedstrijd-kaart-kop"><span>${titel}</span>
                    <span class="status-chip">Te plannen na de deadline</span></div></div>`;
            }
            return `<div class="wedstrijd-kaart">
                <div class="wedstrijd-kaart-kop"><span>${titel}</span>
                <span class="status-chip open">Te plannen</span></div>
                ${datumSuggesties(thuis, uit)}
                <form class="plan-formulier" data-plan-form novalidate data-eigen="${thuis}" data-tegen="${uit}">
                    <label>Datum<input type="date" name="datum" value="${morgen}" required></label>
                    <label>Uur<select name="uur">${uurOpties.join("")}</select></label>
                    <label>Locatie<select name="locatie">${locatieOpties}</select></label>
                    <label>Alternatieve locatie<select name="altlocatie"><option value="">Geen</option>${locatieOpties}</select></label>
                    <button type="button" class="btn primary klein" data-plan-knop>Voorstellen</button>
                </form>
                <p class="wedstrijd-melding hidden" data-plan-melding aria-live="polite"></p>
            </div>`;
            });
        }).join("");
        return kop + kaarten;
    }).join("");

    houder.querySelectorAll("[data-plan-bevestig], [data-plan-weiger]").forEach(knop =>
        knop.addEventListener("click", async () => {
            const bevestig = knop.hasAttribute("data-plan-bevestig");
            if (!bevestig && !confirm("Voorstel weigeren? De andere kapitein krijgt een melding en kan een nieuwe datum voorstellen.")) return;
            knop.disabled = true;
            const { error } = await supabaseClient.rpc("captain_confirm_plan", {
                p_match_id: knop.dataset.planBevestig || knop.dataset.planWeiger,
                p_bevestig: bevestig
            });
            if (error) { alert("Mislukt: " + error.message); knop.disabled = false; return; }
            pokePushVerzender();
            await laadMogelijkeWedstrijden();
            await laadWedstrijdkalender();
        }));
    houder.querySelectorAll("[data-datum-chip]").forEach(chip =>
        chip.addEventListener("click", () => {
            const formulier = chip.closest(".wedstrijd-kaart")?.querySelector("[data-plan-form]");
            const veld = formulier?.querySelector("[name='datum']");
            if (veld) {
                veld.value = chip.dataset.datumChip;
                chip.closest(".datum-chips")?.querySelectorAll(".datum-chip")
                    .forEach(c => c.classList.toggle("gekozen", c === chip));
            }
        }));
    houder.querySelectorAll("[data-plan-form]").forEach(formulier => {
        const plan = async () => {
            const melding = formulier.parentElement.querySelector("[data-plan-melding]");
            const knop = formulier.querySelector("[data-plan-knop]");
            const toonMelding = (tekst) => {
                melding.textContent = tekst;
                melding.classList.remove("hidden");
                melding.scrollIntoView({ behavior: "smooth", block: "center" });
            };
            const gegevens = new FormData(formulier);
            const datum = gegevens.get("datum");
            const uur = gegevens.get("uur");
            const locatie = gegevens.get("locatie");
            if (!datum || !uur || !locatie) {
                toonMelding("Vul datum, uur en locatie in.");
                return;
            }
            const start = new Date(`${datum}T${uur}:00`);
            if (Number.isNaN(start.getTime()) || start <= new Date()) {
                toonMelding("Kies een datum en uur in de toekomst.");
                return;
            }
            if (!(await bezettingWaarschuwing(locatie, start))) return;
            knop.disabled = true;
            knop.textContent = "Bezig met plannen...";
            try {
                const { error } = await supabaseClient.rpc("captain_plan_lol_cup_match_alt", {
                    p_challenger_team_id: formulier.dataset.eigen,
                    p_opponent_team_id: formulier.dataset.tegen,
                    p_scheduled_at: start.toISOString(),
                    p_venue_id: locatie,
                    p_alt_venue_id: gegevens.get("altlocatie") || null
                });
                if (error) throw error;
            } catch (fout) {
                toonMelding("Plannen mislukt: " + (fout.message || "probeer opnieuw."));
                alert("Plannen mislukt: " + (fout.message || "probeer opnieuw."));
                knop.disabled = false;
                knop.textContent = "Plannen";
                return;
            }
            knop.textContent = "Gepland ✓";
            toonMelding("Wedstrijd gepland. Wijzigen kan alleen via de knop Wijzigen in de kalender.");
            await pokePushVerzender();
            await laadWedstrijdkalender();
            await laadMogelijkeWedstrijden();
            await laadMatrix();
        };
        formulier.querySelector("[data-plan-knop]").addEventListener("click", plan);
        formulier.addEventListener("submit", (event) => { event.preventDefault(); plan(); });
    });
}

async function laadMatrix() {
    const houder = document.getElementById("matrix-inhoud");
    if (!houder) return;
    const { ploegen, wedstrijden } = await haalPloegenEnWedstrijden();
    const rondes = await aantalRondes();
    if (ploegen.length < 2) {
        houder.innerHTML = '<p class="muted">Zodra er minstens twee ploegen goedgekeurd zijn, verschijnt hier de volledige wedstrijdmatrix.</p>';
        return;
    }
    const kop = ploegen.map(p => `<th>${escapeHtml(p.name)}</th>`).join("");
    const rijen = ploegen.map(rij => {
        const cellen = ploegen.map(kolom => {
            if (rij.id === kolom.id) return '<td class="matrix-zelf">—</td>';
            const paar = wedstrijden.filter(w =>
                (w.home_team_id === rij.id && w.away_team_id === kolom.id)
                || (w.home_team_id === kolom.id && w.away_team_id === rij.id));
            const richtingen = rondes === 2
                ? [{ thuis: rij.id, label: "H" }, { thuis: kolom.id, label: "T" }]
                : [{ thuis: null, label: "" }];
            const regels = richtingen.map(({ thuis, label }) => {
                const w = thuis
                    ? paar.find(x => x.home_team_id === thuis)
                    : paar[0];
                const voor = label ? `<span class="muted">${label}:</span> ` : "";
                if (!w) return `${voor}<span class="muted">nog te plannen</span>`;
                if (w.score_status === "confirmed") {
                    const score = w.home_team_id === rij.id
                        ? `${w.home_score}–${w.away_score}` : `${w.away_score}–${w.home_score}`;
                    return `${voor}<strong class="matrix-score-definitief">${score}</strong>`;
                }
                return `${voor}${w.scheduled_at ? korteDatum(w.scheduled_at) : "gepland"}`;
            }).join("<br>");
            return `<td>${regels}</td>`;
        }).join("");
        return `<tr><th>${escapeHtml(rij.name)}</th>${cellen}</tr>`;
    }).join("");
    houder.innerHTML = `<table class="matrix"><thead><tr><th></th>${kop}</tr></thead><tbody>${rijen}</tbody></table>
        <p class="muted">Legende: <strong>H</strong> = heenwedstrijd (rijploeg thuis), <strong>T</strong> = terugwedstrijd (rijploeg uit). Per cel de datum of score van die ploeg tegen de tegenstander.</p>`;
}

laadInschrijfStatus();
laadMatrix();


document.getElementById("inschrijvingen-reset-knop")?.addEventListener("click", async () => {
    if (!confirm("Einddatum wissen en inschrijvingen terug openzetten?")) return;
    const melding = document.getElementById("inschrijf-beheer-melding");
    const { error } = await supabaseClient.rpc("admin_lol_cup_reset_registration");
    melding.textContent = error
        ? "Terug openzetten mislukt: " + (error.message || "probeer opnieuw.")
        : "Inschrijvingen staan terug open, einddatum gewist.";
    melding.classList.remove("hidden");
    document.getElementById("inschrijf-deadline").value = "";
    await laadInschrijfBeheer();
    await laadInschrijfStatus();
});


document.querySelectorAll("[data-wedstrijd-tab]").forEach(knop => {
    knop.addEventListener("click", () => {
        const tab = knop.dataset.wedstrijdTab;
        document.getElementById("wedstrijd-kalender-blok")?.classList.toggle("hidden", tab !== "kalender");
        document.getElementById("wedstrijd-matrix-blok")?.classList.toggle("hidden", tab !== "matrix");
        document.querySelectorAll("[data-wedstrijd-tab]").forEach(k => {
            k.classList.toggle("primary", k === knop);
            k.classList.toggle("secondary", k !== knop);
        });
        if (tab === "matrix") laadMatrix();
    });
});


async function laadOverzicht() {
    const { ploegen, wedstrijden } = await haalPloegenEnWedstrijden();
    const naam = id => ploegen.find(p => p.id === id)?.name || "Ploeg";

    const klassementHouder = document.getElementById("overzicht-klassement");
    if (klassementHouder) {
        const rijen = new Map(ploegen.map(p => [p.id,
            { naam: p.name, gewonnen: 0, sets: 0, voor: 0, tegen: 0 }]));
        wedstrijden.filter(w => w.score_status === "confirmed").forEach(w => {
            const thuis = rijen.get(w.home_team_id), uit = rijen.get(w.away_team_id);
            if (!thuis || !uit) return;
            thuis.sets += w.home_score; uit.sets += w.away_score;
            (w.set_scores || []).forEach(([t, u]) => {
                thuis.voor += t; thuis.tegen += u; uit.voor += u; uit.tegen += t;
            });
            if (w.home_score > w.away_score) thuis.gewonnen++; else uit.gewonnen++;
        });
        const top = [...rijen.values()].sort((a, b) =>
            b.gewonnen - a.gewonnen || b.sets - a.sets || (b.voor - b.tegen) - (a.voor - a.tegen)).slice(0, 5);
        klassementHouder.innerHTML = top.length
            ? `<ol class="overzicht-lijst">${top.map(r =>
                `<li><strong>${escapeHtml(r.naam)}</strong> <span class="muted">${r.gewonnen} gewonnen · ${r.sets} sets · puntensaldo ${r.voor - r.tegen > 0 ? "+" : ""}${r.voor - r.tegen}</span></li>`).join("")}</ol>`
            : '<p class="muted">Nog geen ploegen goedgekeurd.</p>';
    }

    const komendHouder = document.getElementById("overzicht-komend");
    if (komendHouder) {
        const komend = wedstrijden
            .filter(w => w.score_status !== "confirmed" && w.scheduled_at
                && new Date(w.scheduled_at) >= new Date(Date.now() - 86400000))
            .sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at))
            .slice(0, 5);
        komendHouder.innerHTML = komend.length
            ? `<ul class="overzicht-lijst">${komend.map(w =>
                `<li><strong>${escapeHtml(naam(w.home_team_id))} – ${escapeHtml(naam(w.away_team_id))}</strong><br>
                 <span class="muted">${korteDatum(w.scheduled_at)}${w.score_status === "submitted" ? " · score wacht op bevestiging" : ""}</span></li>`).join("")}</ul>`
            : '<p class="muted">Nog geen wedstrijden gepland.</p>';
    }

    const uitslagenHouder = document.getElementById("overzicht-uitslagen");
    if (uitslagenHouder) {
        const uitslagen = wedstrijden
            .filter(w => w.score_status === "confirmed")
            .sort((a, b) => new Date(b.scheduled_at) - new Date(a.scheduled_at))
            .slice(0, 5);
        uitslagenHouder.innerHTML = uitslagen.length
            ? `<ul class="overzicht-lijst">${uitslagen.map(w =>
                `<li><strong><span class="${w.home_score > w.away_score ? "winnaar" : "verliezer"}">${escapeHtml(naam(w.home_team_id))}</span> ${w.home_score}–${w.away_score} <span class="${w.away_score > w.home_score ? "winnaar" : "verliezer"}">${escapeHtml(naam(w.away_team_id))}</span></strong><br>
                 <span class="muted">${w.scheduled_at ? korteDatum(w.scheduled_at) : ""}${w.set_scores?.length ? " · sets: " + w.set_scores.map(([t,u]) => t + "-" + u).join(", ") : ""}</span></li>`).join("")}</ul>`
            : '<p class="muted">Nog geen definitieve uitslagen.</p>';
    }

    const ploegenHouder = document.getElementById("overzicht-ploegen");
    if (ploegenHouder) {
        ploegenHouder.innerHTML = ploegen.length
            ? `<p><strong>${ploegen.length}</strong> ploeg${ploegen.length === 1 ? "" : "en"} doen mee:</p>
               <p>${ploegen.map(p => escapeHtml(p.name)).join(" · ")}</p>`
            : '<p class="muted">Nog geen ploegen goedgekeurd.</p>';
    }
}
laadOverzicht();
laadKlassement();


const LOCATIE_STIJL = {
    "Buurthuis": ["🏠", "linear-gradient(135deg,#14532d,#22c55e)"],
    "KSA": ["⛺", "linear-gradient(135deg,#7c2d12,#f97316)"],
    "Nederkouter": ["🌳", "linear-gradient(135deg,#164e63,#06b6d4)"],
    "Promenade": ["🚶", "linear-gradient(135deg,#581c87,#a855f7)"],
    "Scheldebrugstraat": ["🌉", "linear-gradient(135deg,#1e3a8a,#3b82f6)"],
    "Rusthuis Molenkouter": ["🌻", "linear-gradient(135deg,#713f12,#eab308)"]
};

async function laadLocaties2() {
    const houder = document.getElementById("locatie2-lijst");
    if (!houder) return;
    const [{ data: locaties }, { data: pleinen }, { ploegen, wedstrijden }] =
        await Promise.all([
            supabaseClient.from("venues").select("id, name, address")
                .eq("is_active", true).order("name"),
            supabaseClient.from("courts").select("id, venue_id").eq("is_active", true),
            haalPloegenEnWedstrijden()
        ]);
    if (!locaties?.length) {
        houder.innerHTML = '<p class="muted">De locaties konden niet worden geladen.</p>';
        return;
    }
    const naam = id => ploegen.find(p => p.id === id)?.name || "Ploeg";
    const pleinLocatie = new Map((pleinen || []).map(p => [p.id, p.venue_id]));
    const bezetting = await haalBezetting();

    houder.innerHTML = locaties.map(locatie => {
        const [icoon, achtergrond] = LOCATIE_STIJL[locatie.name] || ["🎯", "linear-gradient(135deg,#374151,#6b7280)"];
        const aantal = (pleinen || []).filter(p => p.venue_id === locatie.id).length;
        const hier = wedstrijden
            .filter(w => pleinLocatie.get(w.court_id) === locatie.id
                && w.score_status !== "confirmed" && w.scheduled_at
                && new Date(w.scheduled_at) >= new Date(Date.now() - 86400000))
            .sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at))
            .slice(0, 3);
        const route = "https://www.google.com/maps/search/?api=1&query="
            + encodeURIComponent(`${locatie.name} ${locatie.address || ""} Wichelen`);
        return `<article class="loc2-kaart">
            <div class="loc2-band" style="background:${achtergrond}">
                <span class="loc2-icoon">${icoon}</span>
                <div>
                    <h3>${escapeHtml(locatie.name)}</h3>
                    <p>${aantal} speelplein${aantal === 1 ? "" : "en"}${locatie.address ? " · " + escapeHtml(locatie.address) : ""}</p>
                </div>
            </div>
            <div class="loc2-body">
                ${bezetting.filter(b => b.venue_id === locatie.id).map(b =>
                    `<p class="muted">⛔ ${WEEKDAGEN[b.weekday]} ${b.start_time.slice(0,5)}–${b.end_time.slice(0,5)} bezet${b.note ? " · " + escapeHtml(b.note) : ""}</p>`).join("")}
                ${hier.length
                    ? `<p class="loc2-label">Komende wedstrijden hier</p>
                       <ul class="overzicht-lijst">${hier.map(w =>
                           `<li><strong>${escapeHtml(naam(w.home_team_id))} – ${escapeHtml(naam(w.away_team_id))}</strong>
                            <span class="muted">· ${korteDatum(w.scheduled_at)}</span></li>`).join("")}</ul>`
                    : '<p class="muted">Nog geen wedstrijden gepland op dit plein. Wie durft hier als eerste te spelen?</p>'}
            </div>
        </article>`;
    }).join("");
}
laadLocaties2();


// ---------- Beschikbaarheidskalender per ploeg ----------

let beschikbaarheidData = new Map();
function dagBalk(entries) {
    if (!entries.length) return "";
    const stops = ["#f4f4f4 0%"];
    [...entries].sort((x, y) => x.slot - y.slot).forEach(e => {
        const kleur = e.status === "kan" ? "#7ed491" : e.status === "misschien" ? "#f5b301" : "#e57373";
        stops.push(`#f4f4f4 ${e.slot/24*100}%`, `${kleur} ${e.slot/24*100}%`,
                   `${kleur} ${(e.slot+2)/24*100}%`, `#f4f4f4 ${(e.slot+2)/24*100}%`);
    });
    stops.push("#f4f4f4 100%");
    return `background:linear-gradient(to right, ${stops.join(", ")})`;
}
let mijnSpelerIds = new Map();
let beschikMaandOffset = 0;

async function laadBeschikbaarheid() {
    const inhoud = document.getElementById("beschikbaarheid-inhoud");
    if (!inhoud || !mijnDeelnemerTeams.size || !mijnGebruiker) return;
    const teamIds = [...mijnDeelnemerTeams];
    const vandaag = new Date(); vandaag.setHours(0,0,0,0);
    const maandStart = new Date(vandaag.getFullYear(), vandaag.getMonth() + beschikMaandOffset, 1);
    const maandEinde = new Date(maandStart.getFullYear(), maandStart.getMonth() + 1, 1);
    const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    const maandNaam = maandStart.toLocaleDateString("nl-BE", { month: "long", year: "numeric" });

    const { data: mijnRijen } = await supabaseClient.from("players")
        .select("id, team_id").eq("user_id", mijnGebruiker.id).in("team_id", teamIds);
    mijnSpelerIds = new Map((mijnRijen || []).map(r => [r.team_id, r.id]));

    const { data: ploegen } = await supabaseClient.from("teams")
        .select("id, name").in("id", teamIds);
    const { data: teamleden } = await supabaseClient.from("players")
        .select("id, team_id, first_name, last_name, is_captain")
        .in("team_id", teamIds).eq("is_active", true)
        .order("is_captain", { ascending: false });
    const { data: rijen, error } = await supabaseClient.from("player_availability")
        .select("player_id, team_id, day, slot, status")
        .in("team_id", teamIds).gte("day", iso(maandStart)).lt("day", iso(maandEinde));
    if (error) {
        inhoud.innerHTML = '<p class="muted">De kalender is nog niet geactiveerd. De beheerder moet eerst de laatste SQL uitvoeren in Supabase.</p>';
        return;
    }
    const { data: wedstrijden } = await supabaseClient.from("matches")
        .select("home_team_id, away_team_id, scheduled_at, status")
        .or(teamIds.map(id => `home_team_id.eq.${id},away_team_id.eq.${id}`).join(","))
        .gte("scheduled_at", maandStart.toISOString()).lt("scheduled_at", maandEinde.toISOString());
    const wedstrijdPerDag = new Map();
    (wedstrijden || []).forEach(w => {
        const dt = new Date(w.scheduled_at);
        const sleutel = iso(dt);
        const uur = dt.toLocaleTimeString("nl-BE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Brussels" });
        [w.home_team_id, w.away_team_id].forEach(tid => {
            if (!teamIds.includes(tid)) return;
            if (!wedstrijdPerDag.has(tid)) wedstrijdPerDag.set(tid, new Map());
            wedstrijdPerDag.get(tid).set(sleutel, { uur, definitief: w.score_status === "confirmed" });
        });
    });
    beschikbaarheidData = new Map(teamIds.map(id => [id, new Map()]));
    (rijen || []).forEach(r => {
        const perDag = beschikbaarheidData.get(r.team_id);
        if (!perDag.has(r.day)) perDag.set(r.day, []);
        perDag.get(r.day).push(r);
    });

    const nav = `<div class="beschik-nav">
        <button type="button" class="btn secondary klein" data-beschik-maand="-1" ${beschikMaandOffset <= 0 ? "disabled" : ""}>‹ Vorige</button>
        <strong class="beschik-maandnaam">${maandNaam}</strong>
        <button type="button" class="btn secondary klein" data-beschik-maand="1" ${beschikMaandOffset >= 11 ? "disabled" : ""}>Volgende ›</button>
    </div>`;
    const weekkop = ["ma","di","wo","do","vr","za","zo"]
        .map(d => `<span class="beschik-weekkop">${d}</span>`).join("");

    inhoud.innerHTML = nav + (ploegen || []).map(ploeg => {
        const perDag = beschikbaarheidData.get(ploeg.id) || new Map();
        const mijnId = mijnSpelerIds.get(ploeg.id);
        const eersteWeekdag = (maandStart.getDay() + 6) % 7;
        const dagenInMaand = new Date(maandStart.getFullYear(), maandStart.getMonth() + 1, 0).getDate();
        let cellen = '<span></span>'.repeat(eersteWeekdag);
        const beste = [];
        for (let d = 1; d <= dagenInMaand; d++) {
            const dag = new Date(maandStart.getFullYear(), maandStart.getMonth(), d);
            const sleutel = iso(dag);
            const entries = perDag.get(sleutel) || [];
            let kan = 0, misschien = 0, besteSlot = null;
            [8,9,10,11,12,13,14,15,16,17,18,19,20].forEach(slot => {
                const k = entries.filter(e => e.slot === slot && e.status === "kan").length;
                const m = entries.filter(e => e.slot === slot && e.status === "misschien").length;
                if (k > kan || (k === kan && m > misschien)) { kan = k; misschien = m; besteSlot = slot; }
            });
            const eigen = entries.find(e => e.player_id === mijnId)?.status || "";
            const verleden = dag < vandaag;
            const wedstrijdInfoDag = wedstrijdPerDag.get(ploeg.id)?.get(sleutel);
            const wedstrijdUur = wedstrijdInfoDag?.uur;
            if (kan >= 3 && !verleden) beste.push(dag);
            const groepStops = [];
            [8,9,10,11,12,13,14,15,16,17,18,19,20].forEach(slot => {
                const k = entries.filter(e => e.slot === slot && e.status === "kan").length;
                const m = entries.filter(e => e.slot === slot && e.status === "misschien").length;
                const kleur = k >= 3 ? "#7ed491" : (k + m >= 3 ? "#f5b301" : k > 0 ? "#cdeeda" : null);
                if (kleur) groepStops.push({ slot, status: k >= 3 ? "kan" : "misschien" });
            });
            cellen += `<span style="${dagBalk(groepStops)}" class="beschik-dag ${kan >= 3 ? "genoeg" : (kan + misschien >= 3 ? "bijna" : "")} ${verleden ? "verleden" : ""} ${wedstrijdUur ? "wedstrijd" : ""} ${wedstrijdInfoDag?.definitief ? "definitief" : ""}"
                title="${d} ${maandNaam}: ${kan} kunnen${misschien ? ", " + misschien + " misschien" : ""}${wedstrijdUur ? " — wedstrijd om " + wedstrijdUur : ""}">
                <span class="beschik-datum">${d}</span>
                <span class="beschik-aantal">${wedstrijdUur ? "🏆 " + wedstrijdUur : (kan ? besteSlot + "u " + kan + " ✓" : "") + (misschien ? " " + misschien + " ?" : "")}</span>
            </span>`;
        }
        const besteTekst = beste.length
            ? `<p class="muted">In ${maandNaam} minstens 3 spelers op: <strong>${beste.slice(0,8).map(d =>
                d.toLocaleDateString("nl-BE", { weekday: "short", day: "numeric", month: "short" })).join(", ")}</strong></p>`
            : `<p class="muted">Nog geen dag in ${maandNaam} waarop 3 spelers kunnen.</p>`;
        const leden = (teamleden || []).filter(l => l.team_id === ploeg.id);
        const perLid = leden.map(lid => {
            let rij = '<span></span>'.repeat((maandStart.getDay() + 6) % 7);
            for (let d = 1; d <= dagenInMaand; d++) {
                const dag = new Date(maandStart.getFullYear(), maandStart.getMonth(), d);
                const sleutel = iso(dag);
                const eigenEntries = (perDag.get(sleutel) || []).filter(e => e.player_id === lid.id);
                const status = eigenEntries.some(e => e.status === "kan") ? "kan"
                    : eigenEntries.some(e => e.status === "misschien") ? "misschien"
                    : eigenEntries.length ? "kan_niet" : "";
                const verleden = dag < vandaag;
                const eigen = lid.id === mijnId;
                const wedstrijdInfoDag = wedstrijdPerDag.get(ploeg.id)?.get(sleutel);
                const wedstrijdUur = wedstrijdInfoDag?.uur;
                const label = wedstrijdUur ? `${d}<small>🏆${wedstrijdUur}</small>` : `${d}`;
                const balk = dagBalk(eigenEntries);
                rij += eigen && !verleden
                    ? `<button type="button" style="${balk}" class="lid-dag ${wedstrijdUur ? "wedstrijd" : ""} ${wedstrijdInfoDag?.definitief ? "definitief" : ""}"
                        data-beschik-team="${ploeg.id}" data-beschik-dag="${sleutel}"
                        data-beschik-status="${status}" title="${d} ${maandNaam}${wedstrijdUur ? " — wedstrijd om " + wedstrijdUur : ""} — tik om te wisselen">${label}</button>`
                    : `<span style="${balk}" class="lid-dag ${verleden ? "verleden" : ""} ${wedstrijdUur ? "wedstrijd" : ""} ${wedstrijdInfoDag?.definitief ? "definitief" : ""}" title="${d} ${maandNaam}${wedstrijdUur ? " — wedstrijd om " + wedstrijdUur : ""}">${label}</span>`;
            }
            return `<div class="lid-rij">
                <span class="lid-naam">${escapeHtml(lid.first_name)} ${escapeHtml(lid.last_name)}${lid.is_captain ? " (kapitein)" : ""}${lid.id === mijnId ? " — jij" : ""}</span>
                <div class="lid-dagen lid-weekkop">${["ma","di","wo","do","vr","za","zo"].map(d => `<span>${d}</span>`).join("")}</div>
                <div class="lid-dagen">${rij}</div>
            </div>`;
        }).join("");
        const eigenIngevuld = [...perDag.entries()].filter(([dag, entries]) =>
            entries.some(e => e.player_id === mijnId)).length;
        const invulMelding = eigenIngevuld < 15
            ? `<p class="beschik-invullen">📅 Je agenda voor ${maandNaam} is nog maar voor ${eigenIngevuld} dag${eigenIngevuld === 1 ? "" : "en"} ingevuld. Vul hem aan zodat je kapitein wedstrijden kan inplannen.</p>` : "";
        return `<p><strong>${escapeHtml(ploeg.name)}</strong></p>${invulMelding}
            <p class="muted">Per teamlid: tik in je eigen rij op een dag en duid per 2 uur aan wanneer je kan. De groepskalender toont per dag het beste tijdslot. Je ziet meteen de agenda van je ploeggenoten.</p>
            <div id="slot-paneel-${ploeg.id}"></div>
            ${perLid}
            <p><strong>Groepskalender</strong></p>
            <div class="beschik-raster">${weekkop}${cellen}</div>${besteTekst}`;
    }).join("");
}

document.getElementById("beschikbaarheid-inhoud")?.addEventListener("click", async (event) => {
    const maandKnop = event.target.closest("[data-beschik-maand]");
    if (maandKnop) {
        beschikMaandOffset = Math.min(11, Math.max(0,
            beschikMaandOffset + Number(maandKnop.dataset.beschikMaand)));
        await laadBeschikbaarheid();
        return;
    }
    const noteKnop = event.target.closest("[data-note-bewaar]");
    if (noteKnop) {
        const veld = noteKnop.parentElement.querySelector("[data-note-veld]");
        const { error } = await supabaseClient.rpc("set_availability_note", {
            p_team_id: noteKnop.dataset.beschikTeam,
            p_day: noteKnop.dataset.beschikDag,
            p_note: veld.value
        });
        noteKnop.textContent = error ? "Mislukt: " + error.message : "Bewaard ✓";
        return;
    }
    const slotKnop = event.target.closest("[data-slot]");
    const knop = slotKnop || event.target.closest("[data-beschik-dag]");
    if (!knop) return;
    if (!slotKnop) {
        const paneel = document.getElementById("slot-paneel-" + knop.dataset.beschikTeam);
        const dag = knop.dataset.beschikDag;
        const entries = (beschikbaarheidData.get(knop.dataset.beschikTeam)?.get(dag) || [])
            .filter(e => e.player_id === mijnSpelerIds.get(knop.dataset.beschikTeam));
        paneel.innerHTML = `<p><strong>${dag}</strong> — tik per tijdslot: kan → misschien → kan niet</p>
            <div class="wedstrijd-acties">${[8,9,10,11,12,13,14,15,16,17,18,19,20].map(slot => {
                const st = entries.find(e => e.slot === slot)?.status || "";
                const kleur = st === "kan" ? "background:#d9f2e2" : st === "misschien" ? "background:#fff3cd" : st === "kan_niet" ? "background:#fbe3e3" : "";
                return `<button type="button" class="btn secondary klein" style="${kleur}" data-slot="${slot}"
                    data-beschik-team="${knop.dataset.beschikTeam}" data-beschik-dag="${dag}"
                    data-beschik-status="${st}">${slot}–${slot+2}u</button>`;
            }).join("")}</div>
            <div class="wedstrijd-acties" style="margin-top:.5rem">
                <input type="text" maxlength="120" placeholder="Opmerking"
                    data-note-veld data-beschik-team="${knop.dataset.beschikTeam}" data-beschik-dag="${dag}" style="flex:1">
                <button type="button" class="btn secondary klein" data-note-bewaar
                    data-beschik-team="${knop.dataset.beschikTeam}" data-beschik-dag="${dag}">Opmerking bewaren</button>
            </div>`;
        paneel.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
    }
    const volgorde = ["", "kan", "misschien", "kan_niet"];
    const huidig = knop.dataset.beschikStatus || "";
    const nieuw = volgorde[(volgorde.indexOf(huidig) + 1) % volgorde.length];
    knop.disabled = true;
    const { error } = await supabaseClient.rpc("set_lol_cup_availability_slot", {
        p_team_id: knop.dataset.beschikTeam,
        p_day: knop.dataset.beschikDag,
        p_slot: Number(knop.dataset.slot),
        p_status: nieuw || null
    });
    if (error) {
        alert("Opslaan mislukt: " + (error.message || "probeer opnieuw."));
        knop.disabled = false;
        return;
    }
    knop.disabled = false;
    knop.dataset.beschikStatus = nieuw;
    const perDagMap = beschikbaarheidData.get(knop.dataset.beschikTeam);
    if (perDagMap) {
        const dagEntries = (perDagMap.get(knop.dataset.beschikDag) || [])
            .filter(e => !(e.player_id === mijnSpelerIds.get(knop.dataset.beschikTeam)
                && e.slot === Number(knop.dataset.slot)));
        if (nieuw) dagEntries.push({ player_id: mijnSpelerIds.get(knop.dataset.beschikTeam),
            team_id: knop.dataset.beschikTeam, day: knop.dataset.beschikDag,
            slot: Number(knop.dataset.slot), status: nieuw });
        perDagMap.set(knop.dataset.beschikDag, dagEntries);
        const tegel = document.querySelector(
            `button.lid-dag[data-beschik-team="${knop.dataset.beschikTeam}"][data-beschik-dag="${knop.dataset.beschikDag}"]`);
        if (tegel) tegel.style.cssText = dagBalk(dagEntries.filter(
            e => e.player_id === mijnSpelerIds.get(knop.dataset.beschikTeam)));
    }
    knop.style.background = nieuw === "kan" ? "#d9f2e2"
        : nieuw === "misschien" ? "#fff3cd"
        : nieuw === "kan_niet" ? "#fbe3e3" : "";
    pokePushVerzender();
});


let algemeneKalenderOffset = 0;
let algemeneKalenderData = null;
function tekenAlgemeneKalender(wedstrijden, teamsPerId, terreinenPerId, locatiesPerId) {
    algemeneKalenderData = { wedstrijden, teamsPerId, terreinenPerId, locatiesPerId };
    const houder = document.getElementById("algemene-kalender");
    if (!houder) return;
    const vandaag = new Date(); vandaag.setHours(0,0,0,0);
    const maandStart = new Date(vandaag.getFullYear(), vandaag.getMonth() + algemeneKalenderOffset, 1);
    const maandNaam = maandStart.toLocaleDateString("nl-BE", { month: "long", year: "numeric" });
    const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    const perDag = new Map();
    wedstrijden.forEach(w => {
        const dt = new Date(w.scheduled_at);
        const sleutel = iso(dt);
        if (!perDag.has(sleutel)) perDag.set(sleutel, []);
        perDag.get(sleutel).push(w);
    });
    let cellen = '<span></span>'.repeat((maandStart.getDay() + 6) % 7);
    const dagenInMaand = new Date(maandStart.getFullYear(), maandStart.getMonth() + 1, 0).getDate();
    for (let d = 1; d <= dagenInMaand; d++) {
        const dag = new Date(maandStart.getFullYear(), maandStart.getMonth(), d);
        const lijst = perDag.get(iso(dag)) || [];
        const regels = lijst.map(w => {
            const uur = new Date(w.scheduled_at)
                .toLocaleTimeString("nl-BE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Brussels" });
            const locatie = locatiesPerId?.get(terreinenPerId?.get(w.court_id)?.venue_id)?.name || "";
            return `<span class="algemeen-wedstrijd ${w.score_status === "confirmed" ? "definitief" : ""}">🏆 ${uur} ${escapeHtml(locatie)}${w.score_status === "confirmed" ? " · " + w.home_score + "–" + w.away_score : ""}</span>`;
        }).join("");
        const titel = lijst.map(w => `${new Date(w.scheduled_at).toLocaleTimeString("nl-BE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Brussels" })} ${teamsPerId.get(w.home_team_id)?.name || "?"} – ${teamsPerId.get(w.away_team_id)?.name || "?"}`).join("\n");
        cellen += `<button type="button" class="beschik-dag algemeen-dag ${lijst.length ? "wedstrijd" : ""} ${dag < vandaag ? "verleden" : ""}"
            data-algemeen-dag="${iso(dag)}" title="${escapeHtml(titel)}">
            <span class="beschik-datum">${d}</span>
            ${regels}
        </button>`;
    }
    houder.innerHTML = `<div class="beschik-nav">
        <button type="button" class="btn secondary klein" data-algemeen-maand="-1" ${algemeneKalenderOffset <= 0 ? "disabled" : ""}>‹ Vorige</button>
        <strong class="beschik-maandnaam">${maandNaam}</strong>
        <button type="button" class="btn secondary klein" data-algemeen-maand="1" ${algemeneKalenderOffset >= 11 ? "disabled" : ""}>Volgende ›</button>
    </div>
    <div class="beschik-raster algemeen-raster">${["ma","di","wo","do","vr","za","zo"].map(d => `<span class="beschik-weekkop">${d}</span>`).join("")}${cellen}</div>
    <div id="algemene-dag-detail"></div>`;
}
document.getElementById("algemene-kalender")?.addEventListener("click", (event) => {
    const dagKnop = event.target.closest("[data-algemeen-dag]");
    if (dagKnop && algemeneKalenderData) {
        const { wedstrijden, teamsPerId, terreinenPerId, locatiesPerId } = algemeneKalenderData;
        const sleutel = dagKnop.dataset.algemeenDag;
        const lijst = wedstrijden.filter(w => {
            const dt = new Date(w.scheduled_at);
            return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,"0")}-${String(dt.getDate()).padStart(2,"0")}` === sleutel;
        });
        const detail = document.getElementById("algemene-dag-detail");
        const datumTekst = new Date(sleutel + "T12:00:00").toLocaleDateString("nl-BE",
            { weekday: "long", day: "numeric", month: "long" });
        detail.innerHTML = lijst.length
            ? `<p><strong>${datumTekst}</strong> — ${lijst.length} wedstrijd${lijst.length === 1 ? "" : "en"}</p>` +
              lijst.map(w => {
                  const uur = new Date(w.scheduled_at).toLocaleTimeString("nl-BE",
                      { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Brussels" });
                  const locatie = locatiesPerId?.get(terreinenPerId?.get(w.court_id)?.venue_id)?.name || "";
                  const score = w.score_status === "confirmed"
                      ? ` · ${w.home_score}–${w.away_score}` : "";
                  return `<p class="algemeen-detail-regel ${w.score_status === "confirmed" ? "definitief" : ""}">🏆 ${uur} · ${escapeHtml(teamsPerId.get(w.home_team_id)?.name || "?")} – ${escapeHtml(teamsPerId.get(w.away_team_id)?.name || "?")} · ${escapeHtml(locatie)}${score}</p>`;
              }).join("")
            : `<p class="muted">${datumTekst}: geen wedstrijden.</p>`;
        document.querySelectorAll(".algemeen-dag").forEach(el =>
            el.classList.toggle("gekozen", el === dagKnop));
        return;
    }
    const knop = event.target.closest("[data-algemeen-maand]");
    if (!knop || !algemeneKalenderData) return;
    algemeneKalenderOffset = Math.min(11, Math.max(0, algemeneKalenderOffset + Number(knop.dataset.algemeenMaand)));
    tekenAlgemeneKalender(algemeneKalenderData.wedstrijden, algemeneKalenderData.teamsPerId, algemeneKalenderData.terreinenPerId, algemeneKalenderData.locatiesPerId);
});


const HULP_VRAGEN = [
  ["Hoe schrijf ik mijn ploeg in?", "De kapitein maakt eerst een account aan via de Inloggen-knop bovenaan. Daarna vult hij op de pagina Inschrijven de ploeg in: 3 tot 6 deelnemers met naam, e-mailadres en optioneel gsmnummer. Na goedkeuring door de organisatie krijgen alle leden een uitnodiging om hun account te activeren. Inschrijven is gratis."],
  ["Hoe activeer ik mijn account?", "Maak een account aan met exact het e-mailadres dat je kapitein heeft opgegeven en kies zelf een wachtwoord. Je wordt automatisch aan je ploeg gekoppeld en ziet alles in Mijn Jeu de LOL."],
  ["Wachtwoord vergeten?", "Klik bovenaan op Inloggen en dan op Wachtwoord vergeten. Je krijgt een mail om een nieuw wachtwoord te kiezen."],
  ["Hoe geef ik mijn beschikbaarheid door?", "Log in en ga naar Mijn Jeu de LOL, onder Wanneer kan mijn ploeg. Tik in je eigen rij op een dag: groen is kan, geel is misschien, rood is kan niet. Vul je agenda vóór het begin van elke maand in en hou hem actueel."],
  ["Ik kan toch niet op een wedstrijddag", "Pas je beschikbaarheid aan in Mijn Jeu de LOL. Je kapitein krijgt automatisch een melding, maar verwittig hem ook zelf zo snel mogelijk zodat er een reserve geregeld kan worden."],
  ["Hoe wordt een wedstrijd gepland?", "Alleen kapiteins plannen, zodra de inschrijvingen afgesloten zijn. De app stelt datums voor waarop beide ploegen compleet zijn. Je krijgt een melding zodra een wedstrijd van je ploeg gepland is."],
  ["Hoe geef ik de score in?", "Na de wedstrijd geeft een deelnemer van de uitdagende ploeg de setstanden in via Mijn Jeu de LOL. Een deelnemer van de andere ploeg bevestigt of betwist. Er worden altijd 3 sets gespeeld, elke set tot 13, en alle setstanden worden ingegeven."],
  ["Hoe zet ik de app op mijn gsm?", "Open de site in je browser, tik op Delen en kies Zet op beginscherm. Open de app daarna via dat icoon en zet meldingen aan in Mijn Jeu de LOL."],
  ["Mag een invaller meespelen?", "Dat beslist de organisatie. Vraag het via het formulier hieronder of aan je kapitein."]
];
function tekenHulp() {
    const inhoud = document.getElementById("hulp-inhoud");
    if (!inhoud) return;
    inhoud.innerHTML = HULP_VRAGEN.map(([v, a]) =>
        `<details class="hulp-vraag"><summary>${v}</summary><p>${a}</p></details>`).join("") +
        `<form id="hulp-formulier">
            <p><strong>Staat je vraag er niet bij?</strong> Stel ze aan de organisatie.</p>
            <input type="text" name="naam" maxlength="60" placeholder="Je naam" required>
            <input type="email" name="email" maxlength="120" placeholder="Je e-mailadres (voor antwoord)">
            <textarea name="vraag" maxlength="1000" rows="3" placeholder="Je vraag" required></textarea>
            <button type="submit" class="btn primary klein">Verstuur vraag</button>
            <p class="muted" id="hulp-melding"></p>
        </form>`;
    document.getElementById("hulp-formulier")?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const gegevens = new FormData(event.target);
        const melding = document.getElementById("hulp-melding");
        const { error } = await supabaseClient.from("help_questions").insert({
            name: String(gegevens.get("naam") || "").trim(),
            email: String(gegevens.get("email") || "").trim() || null,
            question: String(gegevens.get("vraag") || "").trim()
        });
        if (error) { melding.textContent = "Versturen mislukt: " + error.message; return; }
        pokePushVerzender();
        melding.textContent = "Bedankt! De organisatie heeft je vraag ontvangen.";
        event.target.reset();
    });
}
document.addEventListener("click", (event) => {
    if (event.target.closest("#hulp-knop")) {
        tekenHulp();
        document.getElementById("hulp-paneel")?.classList.toggle("hidden");
    }
    if (event.target.closest("#hulp-sluit")) {
        document.getElementById("hulp-paneel")?.classList.add("hidden");
    }
});


document.addEventListener("submit", async (event) => {
    if (event.target.id !== "solo-form") return;
    event.preventDefault();
    const gegevens = new FormData(event.target);
    const melding = document.getElementById("solo-melding");
    const { error } = await supabaseClient.from("solo_registrations").insert({
        first_name: String(gegevens.get("voornaam") || "").trim(),
        last_name: String(gegevens.get("achternaam") || "").trim(),
        email: String(gegevens.get("email") || "").trim(),
        phone: String(gegevens.get("gsm") || "").trim() || null
    });
    melding.classList.remove("hidden");
    melding.textContent = error
        ? "Inschrijven mislukt: " + error.message
        : "Bedankt! De organisatie zoekt een ploeg voor je en neemt contact op.";
    if (!error) event.target.reset();
});


if (new URLSearchParams(location.search).has("kiosk")) {
    let kioskTimer;
    const herstart = () => {
        clearTimeout(kioskTimer);
        kioskTimer = setTimeout(() => { location.href = "kiosk.html"; }, 90000);
    };
    ["click", "keydown", "touchstart"].forEach(ev =>
        document.addEventListener(ev, herstart, { passive: true }));
    herstart();
}


document.addEventListener("click", (event) => {
    const knop = event.target.closest("[data-inschrijf-tab]");
    if (!knop) return;
    const solo = knop.dataset.inschrijfTab === "solo";
    document.getElementById("inschrijf-form").classList.toggle("hidden", solo);
    document.getElementById("solo-form").classList.toggle("hidden", !solo);
    document.querySelectorAll("[data-inschrijf-tab]").forEach(b => {
        b.classList.toggle("primary", b === knop);
        b.classList.toggle("secondary", b !== knop);
    });
});
