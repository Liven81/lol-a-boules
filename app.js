// ========================================
// LOL à boules - Applicatie
// ========================================


// 1. Navigatie tussen de onderdelen
const views = {
overview: ["De competitie", "Alles voor LOL à boules 2027 op één plek."],
standings: ["Het klassement", "Volg de strijd om de eerste plaats."],
kalender: ["Wedstrijdkalender", "Ontdek wanneer en waar de ploegen spelen."],
matches: ["Wedstrijdbeheer", "Plan en beheer de wedstrijden."],
locaties: ["Onze speellocaties", "Ontdek onze pleinen en ontmoetingsplaatsen."],
teams: ["De teams", "Leer de deelnemende teams kennen."],
inschrijven: ["Ploeg inschrijven", "Doe mee aan LOL CUP 2027."],
rules: ["Spelregels LOL CUP 2027", "Alle afspraken voor een eerlijke en sportieve competitie."],
mijn: ["Mijn LOL CUP", "Scores, meldingen en toeschouwers."]
};


function showView(view) {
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

    if (!locatieLijst) {
        return;
    }

    locatieLijst.innerHTML = "<p>Locaties laden...</p>";

    const { data: locaties, error: locatieFout } = await supabaseClient
        .from("venues")
        .select("id, name")
        .eq("is_active", true)
        .order("name");

    if (locatieFout) {
        locatieLijst.innerHTML =
            "<p>De locaties konden niet worden geladen.</p>";

        console.error("Fout bij ophalen locaties:", locatieFout.message);
        return;
    }

    if (!locaties || locaties.length === 0) {
        locatieLijst.innerHTML =
            "<p>Er zijn nog geen locaties beschikbaar.</p>";
        return;
    }

    const { data: pleinen, error: pleinFout } = await supabaseClient
        .from("courts")
        .select("id, venue_id")
        .eq("is_active", true);

    if (pleinFout) {
        locatieLijst.innerHTML =
            "<p>De speelpleinen konden niet worden geladen.</p>";

        console.error("Fout bij ophalen speelpleinen:", pleinFout.message);
        return;
    }

    locatieLijst.innerHTML = locaties.map(locatie => {
        const aantal = (pleinen || []).filter(
            plein => plein.venue_id === locatie.id
        ).length;

        const tekst = aantal === 1 ? "speelplein" : "speelpleinen";

        return `
            <div class="locatie-kaart">
                <h3>${locatie.name}</h3>
                <p class="locatie-aantal">
                    <strong>${aantal}</strong> ${tekst}
                </p>
            </div>
        `;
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
            challenger_team_id, score_status, home_score, away_score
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
            <article class="kalender-wedstrijd">
                <div class="kalender-datum">
                    ${datum} · ${uur} uur
                </div>

                <div class="kalender-ploegen">
                    <div class="kalender-ploeg">${thuisNaam}</div>
                    <div class="kalender-tegen">VS</div>
                    <div class="kalender-ploeg">${uitNaam}</div>
                </div>

                <div class="kalender-details">
                    <div>
                        <strong>Locatie:</strong>
                        ${locatieNaam}${adres}
                    </div>

                    <div>
                        <strong>Speelplein:</strong>
                        ${terreinNaam}
                    </div>

                    ${welkom}
                    ${opmerking}
                </div>

                <div class="wedstrijd-score" data-score-voor="${wedstrijd.id}"></div>

                <div class="wedstrijd-acties">
                    <button type="button" class="btn secondary klein" data-actie="inschrijven" data-match="${wedstrijd.id}">👀 Ik kom kijken</button>
                    <button type="button" class="btn secondary klein" data-actie="reacties" data-match="${wedstrijd.id}">💬 Reacties</button>
                    <span class="muted" data-tellers="${wedstrijd.id}"></span>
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
                    "Je moet ingelogd zijn als LOL CUP-beheerder om wedstrijden te plannen."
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

        alert("Welkom! Je bent ingelogd als LOL CUP-beheerder.");

    } catch (error) {
        console.error("Inloggen mislukt:", error);

        if (error.message === "GEEN_BEHEERDERSRECHTEN") {
            loginMelding.textContent =
                "Je account heeft geen beheerdersrechten voor LOL CUP.";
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
// Mijn LOL CUP: account, meldingen, scores, toeschouwers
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
    const inschrijfEmailVeld = document.getElementById("inschrijf-email");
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

    // Pagina's en kaarten per rol: kapiteins zien meer dan
    // deelnemers, deelnemers meer dan toeschouwers.
    document.querySelectorAll(".alleen-kapitein").forEach(el =>
        el.classList.toggle("hidden", !mijnKapiteinTeams.size));
    document.querySelectorAll(".alleen-deelnemer").forEach(el =>
        el.classList.toggle("hidden", !mijnDeelnemerTeams.size));
    if (mijnDeelnemerTeams.size) await laadMijnPloeg();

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
    if (!mijnKapiteinTeams.size) {
        blok.innerHTML = '<p class="muted">Dit account is (nog) niet als kapitein aan een ploeg gekoppeld. De organisatie koppelt kapiteins aan hun team; daarna verschijnen je taken hier.</p>';
        return;
    }
    const teamIds = [...mijnKapiteinTeams];
    const { data: wedstrijden, error } = await supabaseClient
        .from("matches")
        .select("id, home_team_id, away_team_id, challenger_team_id, scheduled_at, score_status, home_score, away_score")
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
            ? mijnKapiteinTeams.has(uitdager)
            : mijnKapiteinTeams.has(uitgedaagde);
    });
    if (!taken.length) {
        blok.innerHTML = '<p class="muted">Geen openstaande taken. Scores ingeven en bevestigen doe je in de wedstrijdkalender bij de wedstrijd zelf.</p>';
        return;
    }
    blok.innerHTML = "<ul class=\"mijn-taken\">" + taken.map(w => {
        const uitdager = w.challenger_team_id || w.home_team_id;
        const tekst = w.score_status === "submitted"
            ? `Score ${w.home_score}–${w.away_score} bevestigen of betwisten`
            : (w.score_status === "disputed" ? "Betwiste score opnieuw ingeven" : "Score ingeven");
        return `<li>${escapeHtml(tekst)} <button type="button" class="btn secondary klein" data-ga-kalender="1">Naar de kalender</button></li>`;
    }).join("") + "</ul>";
    blok.querySelectorAll("[data-ga-kalender]").forEach(knop =>
        knop.addEventListener("click", () => showView("kalender")));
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
        .select("match_id")
        .in("match_id", ids)
        .eq("is_deleted", false);

    toeschouwersActief = !inschrijfFout && !reactieFout;
    (inschrijvingen || []).forEach(rij => {
        if (!inschrijvingenPerWedstrijd.has(rij.match_id)) inschrijvingenPerWedstrijd.set(rij.match_id, []);
        inschrijvingenPerWedstrijd.get(rij.match_id).push(rij);
    });
    (reacties || []).forEach(rij => {
        reactiesPerWedstrijd.set(rij.match_id, (reactiesPerWedstrijd.get(rij.match_id) || 0) + 1);
    });

    ids.forEach(id => {
        const tellers = document.querySelector(`[data-tellers="${id}"]`);
        if (tellers) {
            tellers.textContent = toeschouwersActief
                ? `👀 ${(inschrijvingenPerWedstrijd.get(id) || []).length} ingeschreven · 💬 ${reactiesPerWedstrijd.get(id) || 0} reacties`
                : "Toeschouwerssectie nog niet geactiveerd";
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
        ? "" : `${w.home_score}–${w.away_score}`;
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
    const ikBenUitdager = mijnKapiteinTeams.has(uitdager);
    const ikBenUitgedaagde = mijnKapiteinTeams.has(uitgedaagde);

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
    }
    blok.innerHTML = html;
}

function scoreFormulier(id, item) {
    return `<form class="score-formulier" data-score-form="${id}">
        <label>${escapeHtml(item.thuisNaam)} <input type="number" name="thuis" min="0" max="13" required></label>
        <span>–</span>
        <label><input type="number" name="uit" min="0" max="13" required> ${escapeHtml(item.uitNaam)}</label>
        <button type="submit" class="btn primary klein">Score ingeven</button>
        <span class="muted">Winnaar haalt 13.</span>
    </form>`;
}

function tekenAlleScoreBlokken() {
    wedstrijdInfo.forEach((item, id) => tekenScoreBlok(id));
}

async function verversWedstrijd(id) {
    const { data } = await supabaseClient
        .from("matches")
        .select("id, home_team_id, away_team_id, challenger_team_id, scheduled_at, court_id, score_status, home_score, away_score")
        .eq("id", id)
        .maybeSingle();
    if (data && wedstrijdInfo.has(id)) {
        wedstrijdInfo.get(id).wedstrijd = data;
        tekenScoreBlok(id);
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

    if (!toeschouwersActief) {
        detail.innerHTML = '<p class="muted">De toeschouwerssectie is nog niet geactiveerd in Supabase. Na installatie kan je je hier inschrijven en commentaar geven.</p>';
        return;
    }

    const inschrijvingen = inschrijvingenPerWedstrijd.get(id) || [];
    const namen = inschrijvingen.map(rij => escapeHtml(rij.display_name || "Toeschouwer")).join(", ");

    const { data: reacties } = await supabaseClient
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
        <p><strong>Toeschouwers (${inschrijvingen.length})</strong>${namen ? ": " + namen : " — nog niemand ingeschreven. Wees de eerste!"}</p>
        <div class="reacties">${reactieHtml || '<p class="muted">Nog geen reacties op deze wedstrijd.</p>'}</div>
        ${mijnGebruiker
            ? `<form class="reactie-formulier" data-reactie-form="${id}">
                   <input type="text" name="tekst" maxlength="500" placeholder="Geef commentaar op deze wedstrijd…" required>
                   <button type="submit" class="btn secondary klein">Plaats reactie</button>
               </form>`
            : `<p class="muted">Log in via <button type="button" class="tekstknop" data-actie="login">Mijn LOL CUP</button> om je in te schrijven of commentaar te geven.</p>`}
    `;
}

// Eén klik- en submit-afhandeling voor alle wedstrijdkaarten
document.getElementById("kalender-lijst")?.addEventListener("click", async (event) => {
    const knop = event.target.closest("[data-actie]");
    if (!knop) return;
    const actie = knop.dataset.actie;
    const id = knop.dataset.match;

    if (actie === "login") { showView("mijn"); return; }
    if (actie === "reacties") { await toonWedstrijdDetail(id); return; }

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
            await laadWedstrijdTellers();
            const detail = document.querySelector(`[data-detail="${id}"]`);
            if (detail) { detail.classList.add("hidden"); await toonWedstrijdDetail(id); }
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
            const thuis = Number(scoreForm.thuis.value);
            const uit = Number(scoreForm.uit.value);
            const geldig = (thuis === 13 && uit >= 0 && uit <= 12) || (uit === 13 && thuis >= 0 && thuis <= 12);
            if (!geldig) {
                alert("Ongeldige score: de winnaar haalt 13 punten, de verliezer hoogstens 12.");
                return;
            }
            const { error } = await supabaseClient.rpc("submit_lol_cup_score", {
                p_match_id: id, p_home_score: thuis, p_away_score: uit
            });
            if (error) throw error;
            await verversWedstrijd(id);
            pokePushVerzender();
        } else {
            const id = reactieForm.dataset.reactieForm;
            const tekst = reactieForm.tekst.value.trim();
            if (!tekst) return;
            const { error } = await supabaseClient.from("match_comments").insert({
                match_id: id, user_id: mijnGebruiker.id,
                display_name: mijnWeergavenaam(), body: tekst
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

// ---------- Voorbeeldflow voor de vergadering ----------

(function demoFlow() {
    const ingeven = document.getElementById("demo-ingeven");
    const bevestigen = document.getElementById("demo-bevestigen");
    const reset = document.getElementById("demo-reset");
    const status = document.getElementById("demo-status");
    const melding = document.getElementById("demo-melding");
    const score = document.getElementById("demo-score");
    if (!ingeven) return;

    ingeven.addEventListener("click", () => {
        score.textContent = "13–7";
        status.textContent = "Status: score ingegeven, wacht op bevestiging van de kapitein van Team LOL.";
        melding.textContent = "🔔 Push naar kapitein Team LOL: “De Bollekes gaf 13–7 in tegen Team LOL. Bevestig of betwist de score.”";
        melding.classList.remove("hidden");
        ingeven.disabled = true;
        bevestigen.disabled = false;
    });
    bevestigen.addEventListener("click", () => {
        status.textContent = "Status: definitief. De score telt mee voor het klassement.";
        melding.textContent = "🔔 Push naar iedereen met meldingen aan: “Definitief: De Bollekes 13–7 Team LOL.”";
        bevestigen.disabled = true;
    });
    reset.addEventListener("click", () => {
        score.textContent = "VS";
        status.textContent = "Status: wedstrijd gepland. Toeschouwers met meldingen aan hebben een push gekregen.";
        melding.classList.add("hidden");
        ingeven.disabled = false;
        bevestigen.disabled = true;
    });
})();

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

laadMijnStatus();


// ========================================
// A tot Z: inschrijven, plannen, klassement, demo
// ========================================
//
// Echte flow (na Supabase-activatie, zie supabase/INSTALLATIE.md):
// 1. Ploeg inschrijven (Teams) -> register_lol_cup_team, status
//    "pending" tot de beheerder goedkeurt in Wedstrijdbeheer.
// 2. Kapitein plant zelf een wedstrijd (Mijn LOL CUP) ->
//    captain_plan_lol_cup_match, met automatische pleintoewijzing
//    en push naar toeschouwers.
// 3. Score ingeven/bevestigen zoals hierboven; alleen bevestigde
//    scores tellen mee in het klassement hieronder.
// Daarnaast een volledige demo op dit toestel (localStorage), zodat
// de hele flow nu al gespeeld kan worden zonder server.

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
            .select("home_team_id, away_team_id, home_score, away_score, score_status")
            .eq("competition_id", competitie.id)
            .eq("score_status", "confirmed");
        const rijen = new Map(teams.map(team => [team.id, {
            naam: team.name, gespeeld: 0, gewonnen: 0, verloren: 0, voor: 0, tegen: 0
        }]));
        if (!wedstrijdFout) {
            (wedstrijden || []).forEach(w => {
                const thuis = rijen.get(w.home_team_id);
                const uit = rijen.get(w.away_team_id);
                if (!thuis || !uit || w.home_score === null || w.away_score === null) return;
                thuis.gespeeld++; uit.gespeeld++;
                thuis.voor += w.home_score; thuis.tegen += w.away_score;
                uit.voor += w.away_score; uit.tegen += w.home_score;
                if (w.home_score > w.away_score) { thuis.gewonnen++; uit.verloren++; }
                else { uit.gewonnen++; thuis.verloren++; }
            });
        }
        const gesorteerd = [...rijen.values()].sort((a, b) =>
            b.gewonnen - a.gewonnen ||
            (b.voor - b.tegen) - (a.voor - a.tegen) ||
            b.voor - a.voor ||
            a.naam.localeCompare(b.naam, "nl"));
        const gespeeldTotaal = gesorteerd.reduce((som, rij) => som + rij.gespeeld, 0) / 2;
        lijst.innerHTML = `
            <div class="klassement-tabel-wrap">
            <table class="klassement-tabel">
                <thead><tr>
                    <th>#</th><th>Ploeg</th><th>Gespeeld</th><th>Gewonnen</th>
                    <th>Verloren</th><th>Punten voor</th><th>Punten tegen</th><th>Saldo</th>
                </tr></thead>
                <tbody>
                ${gesorteerd.map((rij, index) => `<tr>
                    <td>${index + 1}</td>
                    <td><strong>${escapeHtml(rij.naam)}</strong></td>
                    <td>${rij.gespeeld}</td><td>${rij.gewonnen}</td><td>${rij.verloren}</td>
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
            <label for="${prefix}-speleremail-${index}">E-mailadres (voor uitnodiging met QR-code)</label>
            <input type="email" id="${prefix}-speleremail-${index}" maxlength="120" autocomplete="email" placeholder="naam@voorbeeld.be">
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

    formulier.addEventListener("submit", async (event) => {
        event.preventDefault();
        const melding = document.getElementById("inschrijf-melding");
        const knop = document.getElementById("inschrijf-knop");
        const toon = (tekst) => {
            melding.textContent = tekst;
            melding.classList.remove("hidden");
        };
        const naam = document.getElementById("inschrijf-naam").value.trim();
        const straat = document.getElementById("inschrijf-straat").value.trim();
        const email = document.getElementById("inschrijf-email").value.trim();
        const { spelers: alleSpelers, kapiteinIndex } = leesSpelers("inschrijf", container);
        const spelers = alleSpelers.filter(speler => !speler.leeg);
        if (!naam || !email) { toon("Vul de ploegnaam en het e-mailadres van de kapitein in."); return; }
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
                ? "Inschrijven is nog niet geactiveerd in de database. De organisatie rondt de installatie af; probeer het daarna opnieuw. Intussen kan je de volledige flow spelen in de demo onder Mijn LOL CUP."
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
        .from("players").select("team_id, first_name, last_name, is_captain")
        .in("team_id", teams.map(team => team.id));
    lijst.innerHTML = teams.map(team => {
        const ploegSpelers = (spelers || []).filter(speler => speler.team_id === team.id);
        const namen = ploegSpelers.map(speler =>
            `${escapeHtml(`${speler.first_name || ""} ${speler.last_name || ""}`.trim())}${speler.is_captain ? " (kapitein)" : ""}`
        ).join(", ");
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

// ---------- Volledige demo op dit toestel (A tot Z) ----------
// DEMO-CORE-START (zuivere logica, apart testbaar)
const LolDemoCore = (() => {
    const LOCATIES = ["Buurthuis", "KSA", "Nederkouter", "Promenade", "Scheldebrugstraat"];

    function nieuweDemo() {
        return {
            seq: 100,
            teams: [
                { id: "t1", name: "De Bollekes", street: "Scheldebrugstraat", email: "jan@voorbeeld.be",
                  players: [{ name: "Jan Janssens", captain: true }, { name: "Mieke Maes", captain: false }, { name: "Karel Kerckhove", captain: false }] },
                { id: "t2", name: "Team LOL", street: "Nederkouter", email: "piet@voorbeeld.be",
                  players: [{ name: "Piet Peeters", captain: true }, { name: "An Anthonis", captain: false }, { name: "Wim Willems", captain: false }, { name: "Sara Smet", captain: false }] },
                { id: "t3", name: "KSA Kanjers", street: "Kerkstraat", email: "els@voorbeeld.be",
                  players: [{ name: "Els Eeckhout", captain: true }, { name: "Tom Temmerman", captain: false }, { name: "Lien Lievens", captain: false }] }
            ],
            matches: [],
            log: []
        };
    }

    function kapitein(team) {
        const speler = (team.players || []).find(p => p.captain);
        return speler ? speler.name : "de kapitein";
    }

    function schrijfPloegIn(state, { name, street, email, players, captainIndex }) {
        const schoon = (players || [])
            .map(p => typeof p === "string"
                ? { first_name: p.trim().split(/\s+/)[0] || "", last_name: p.trim().split(/\s+/).slice(1).join(" "), email: "" }
                : { first_name: String(p.first_name || "").trim(), last_name: String(p.last_name || "").trim(), email: String(p.email || "").trim() })
            .filter(p => p.first_name || p.last_name);
        if (!String(name || "").trim()) throw new Error("Geef de ploeg een naam.");
        if (state.teams.some(t => t.name.toLowerCase() === name.trim().toLowerCase()))
            throw new Error("Er bestaat al een ploeg met die naam.");
        if (schoon.length < 3) throw new Error("Een ploeg heeft minstens 3 deelnemers nodig.");
        if (schoon.some(p => !p.first_name || !p.last_name)) throw new Error("Vul bij elke deelnemer zowel de voornaam als de achternaam in.");
        if (schoon.length > 6) throw new Error("Hoogstens 6 deelnemers per ploeg.");
        const team = {
            id: "t" + (++state.seq), name: name.trim(), street: (street || "").trim(),
            email: (email || "").trim(),
            players: schoon.map((p, i) => ({ name: `${p.first_name} ${p.last_name}`.trim(), email: p.email, captain: i === captainIndex }))
        };
        if (!team.players.some(p => p.captain)) team.players[0].captain = true;
        state.teams.push(team);
        state.log.unshift(`✅ Ploeg ingeschreven: ${team.name} (${schoon.length} deelnemers, kapitein ${kapitein(team)}).`);
        return team;
    }

    function planWedstrijd(state, { challengerId, opponentId, date, time, venue }) {
        const uitdager = state.teams.find(t => t.id === challengerId);
        const uitgedaagde = state.teams.find(t => t.id === opponentId);
        if (!uitdager || !uitgedaagde) throw new Error("Kies twee ploegen.");
        if (challengerId === opponentId) throw new Error("Een ploeg kan niet tegen zichzelf spelen.");
        if (!date || !time || !venue) throw new Error("Kies datum, uur en locatie.");
        const match = {
            id: "m" + (++state.seq), homeId: challengerId, awayId: opponentId,
            date, time, venue, status: "planned",
            liveHome: 0, liveAway: 0, rounds: [],
            homeScore: null, awayScore: null, attendees: [], comments: []
        };
        state.matches.push(match);
        state.log.unshift(`🔔 Push naar iedereen met meldingen aan + beide kapiteins: “Nieuwe wedstrijd: ${uitdager.name} daagt ${uitgedaagde.name} uit, ${date} om ${time} aan ${venue}. Kom kijken!”`);
        return match;
    }

    function speelRonde(state, matchId, kant, punten) {
        const match = state.matches.find(m => m.id === matchId);
        if (!match) throw new Error("Wedstrijd niet gevonden.");
        if (match.status !== "planned" && match.status !== "playing")
            throw new Error("Deze wedstrijd kan niet meer gespeeld worden.");
        const p = Number(punten);
        if (!Number.isInteger(p) || p < 1 || p > 6) throw new Error("Een ronde levert 1 tot 6 punten op.");
        match.status = "playing";
        if (kant === "home") match.liveHome = Math.min(13, match.liveHome + p);
        else match.liveAway = Math.min(13, match.liveAway + p);
        match.rounds.push({ home: match.liveHome, away: match.liveAway });
        if (match.liveHome === 13 || match.liveAway === 13) match.status = "played";
        return match;
    }

    function simuleerRonde(state, matchId, willekeur = Math.random) {
        const kant = willekeur() < 0.5 ? "home" : "away";
        const punten = 1 + Math.floor(willekeur() * 3);
        return speelRonde(state, matchId, kant, punten);
    }

    function geefScoreIn(state, matchId, homeScore, awayScore) {
        const match = state.matches.find(m => m.id === matchId);
        if (!match) throw new Error("Wedstrijd niet gevonden.");
        const geldig = (homeScore === 13 && awayScore >= 0 && awayScore <= 12) ||
                       (awayScore === 13 && homeScore >= 0 && homeScore <= 12);
        if (!geldig) throw new Error("Ongeldige score: de winnaar haalt 13, de verliezer hoogstens 12.");
        if (!["planned", "playing", "played", "disputed"].includes(match.status))
            throw new Error("Voor deze wedstrijd kan geen score (meer) ingegeven worden.");
        match.homeScore = homeScore;
        match.awayScore = awayScore;
        match.status = "submitted";
        const uitdager = state.teams.find(t => t.id === match.homeId);
        const uitgedaagde = state.teams.find(t => t.id === match.awayId);
        state.log.unshift(`🔔 Push naar alleen kapitein ${kapitein(uitgedaagde)} (${uitgedaagde.name}): “${uitdager.name} gaf ${homeScore}–${awayScore} in. Bevestig of betwist de score.”`);
        return match;
    }

    function bevestigScore(state, matchId) {
        const match = state.matches.find(m => m.id === matchId);
        if (!match || match.status !== "submitted") throw new Error("Er wacht geen score op bevestiging.");
        match.status = "confirmed";
        const thuis = state.teams.find(t => t.id === match.homeId);
        const uit = state.teams.find(t => t.id === match.awayId);
        state.log.unshift(`🔔 Push naar iedereen met meldingen aan: “Definitief: ${thuis.name} ${match.homeScore}–${match.awayScore} ${uit.name}.” Het klassement is bijgewerkt.`);
        return match;
    }

    function betwistScore(state, matchId) {
        const match = state.matches.find(m => m.id === matchId);
        if (!match || match.status !== "submitted") throw new Error("Er wacht geen score op bevestiging.");
        match.status = "disputed";
        const uitdager = state.teams.find(t => t.id === match.homeId);
        const uitgedaagde = state.teams.find(t => t.id === match.awayId);
        state.log.unshift(`🔔 Push naar beide kapiteins: “${uitgedaagde.name} betwist de score ${match.homeScore}–${match.awayScore}. Kapitein ${kapitein(uitdager)} geeft een gecorrigeerde score in of de organisatie beslist.”`);
        return match;
    }

    function berekenKlassement(state) {
        const rijen = new Map(state.teams.map(team => [team.id, {
            naam: team.name, gespeeld: 0, gewonnen: 0, verloren: 0, voor: 0, tegen: 0
        }]));
        state.matches.filter(m => m.status === "confirmed").forEach(m => {
            const thuis = rijen.get(m.homeId);
            const uit = rijen.get(m.awayId);
            if (!thuis || !uit) return;
            thuis.gespeeld++; uit.gespeeld++;
            thuis.voor += m.homeScore; thuis.tegen += m.awayScore;
            uit.voor += m.awayScore; uit.tegen += m.homeScore;
            if (m.homeScore > m.awayScore) { thuis.gewonnen++; uit.verloren++; }
            else { uit.gewonnen++; thuis.verloren++; }
        });
        return [...rijen.values()].sort((a, b) =>
            b.gewonnen - a.gewonnen ||
            (b.voor - b.tegen) - (a.voor - a.tegen) ||
            b.voor - a.voor ||
            a.naam.localeCompare(b.naam, "nl"));
    }

    return { LOCATIES, nieuweDemo, kapitein, schrijfPloegIn, planWedstrijd,
             speelRonde, simuleerRonde, geefScoreIn, bevestigScore,
             betwistScore, berekenKlassement };
})();
// DEMO-CORE-END
if (typeof window !== "undefined") window.LolDemoCore = LolDemoCore;

(function demoApp() {
    const wortel = document.getElementById("demo-app");
    if (!wortel) return;
    const SLEUTEL = "lol-cup-demo-v1";
    let state;
    try {
        state = JSON.parse(localStorage.getItem(SLEUTEL)) || LolDemoCore.nieuweDemo();
    } catch (fout) {
        state = LolDemoCore.nieuweDemo();
    }
    let demoSpelersAantal = 3;

    const bewaar = () => {
        try { localStorage.setItem(SLEUTEL, JSON.stringify(state)); } catch (fout) { /* demo blijft in geheugen werken */ }
    };
    const teamVan = id => state.teams.find(t => t.id === id) || { name: "?", players: [] };
    const statusTekst = {
        planned: "Gepland — nog te spelen",
        playing: "Bezig met spelen (live tussenstand)",
        played: "Gespeeld — score nog in te geven door de uitdagende kapitein",
        submitted: "Score ingegeven — wacht op bevestiging van de uitgedaagde kapitein",
        disputed: "Score betwist — gecorrigeerde score nodig",
        confirmed: "Definitief — telt mee in het klassement"
    };

    function stappenHtml() {
        const gedaan = [
            state.teams.length > 3,
            state.matches.length > 0,
            state.matches.some(m => ["playing", "played", "submitted", "disputed", "confirmed"].includes(m.status)),
            state.matches.some(m => ["submitted", "disputed", "confirmed"].includes(m.status)),
            state.matches.some(m => m.status === "confirmed")
        ];
        const labels = ["Ploeg inschrijven", "Wedstrijd plannen", "Wedstrijd spelen",
                        "Uitslag ingeven", "Bevestigen + klassement"];
        return `<ol class="demo-stappen">${labels.map((label, i) =>
            `<li class="${gedaan[i] ? "gedaan" : ""}">${gedaan[i] ? "✓" : i + 1}. ${label}</li>`).join("")}</ol>`;
    }

    function ploegenHtml() {
        return `<h4>Ploegen in de demo (${state.teams.length})</h4>
        <div class="team-grid">${state.teams.map((team, index) => `
            <article class="team-kaart">
                <div class="team-nummer">${String(index + 1).padStart(2, "0")}</div>
                <div class="team-info">
                    <h3>${escapeHtml(team.name)}</h3>
                    ${team.street ? `<p class="muted">${escapeHtml(team.street)}</p>` : ""}
                    <ul class="team-spelers">${team.players.map(p =>
                        `<li>${escapeHtml(p.name)}${p.captain ? " <strong>(kapitein)</strong>" : ""}</li>`).join("")}
                    </ul>
                </div>
            </article>`).join("")}</div>`;
    }

    function inschrijfHtml() {
        return `<h4>1. Schrijf een ploeg in</h4>
        <form id="demo-inschrijf-form">
            <div class="formulier-grid">
                <div class="form-veld"><label for="demo-naam">Naam van de ploeg</label>
                    <input type="text" id="demo-naam" maxlength="60" required placeholder="bv. De IJzeren Balletjes"></div>
                <div class="form-veld"><label for="demo-straat">Straat</label>
                    <input type="text" id="demo-straat" maxlength="80" placeholder="bv. Kerkstraat"></div>
                <div class="form-veld"><label for="demo-email">E-mail kapitein</label>
                    <input type="email" id="demo-email" placeholder="kapitein@voorbeeld.be"></div>
            </div>
            <p class="formulier-info">Deelnemers (3 tot 6), vink de kapitein aan.</p>
            <div id="demo-spelers">${Array.from({ length: demoSpelersAantal }, (_, i) =>
                spelerRijHtml("demo", i, i < 3)).join("")}</div>
            <div class="wedstrijd-acties">
                <button type="button" class="btn secondary klein" id="demo-speler-erbij" ${demoSpelersAantal >= 6 ? "disabled" : ""}>+ Deelnemer toevoegen</button>
            </div>
            <p id="demo-inschrijf-melding" class="wedstrijd-melding hidden" aria-live="polite"></p>
            <button type="submit" class="btn primary">Ploeg inschrijven in de demo</button>
        </form>`;
    }

    function planHtml() {
        const opties = gekozen => state.teams.map(team =>
            `<option value="${team.id}"${team.id === gekozen ? " selected" : ""}>${escapeHtml(team.name)} (kapitein ${escapeHtml(LolDemoCore.kapitein(team))})</option>`).join("");
        const morgen = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);
        return `<h4>2. Plan een wedstrijd (uitdagen)</h4>
        <form id="demo-plan-form">
            <div class="formulier-grid">
                <div class="form-veld"><label for="demo-uitdager">Uitdagende ploeg</label>
                    <select id="demo-uitdager" required>${opties(state.teams[0]?.id)}</select></div>
                <div class="form-veld"><label for="demo-uitgedaagde">Uitgedaagde ploeg</label>
                    <select id="demo-uitgedaagde" required>${opties(state.teams[1]?.id)}</select></div>
                <div class="form-veld"><label for="demo-datum">Datum</label>
                    <input type="date" id="demo-datum" value="${morgen}" required></div>
                <div class="form-veld"><label for="demo-uur">Startuur</label>
                    <input type="time" id="demo-uur" value="19:30" required></div>
                <div class="form-veld"><label for="demo-locatie">Locatie</label>
                    <select id="demo-locatie" required>${LolDemoCore.LOCATIES.map(loc =>
                        `<option value="${loc}">${loc}</option>`).join("")}</select></div>
            </div>
            <p id="demo-plan-melding" class="wedstrijd-melding hidden" aria-live="polite"></p>
            <button type="submit" class="btn primary">Wedstrijd plannen</button>
        </form>`;
    }

    function wedstrijdHtml(match) {
        const thuis = teamVan(match.homeId);
        const uit = teamVan(match.awayId);
        const live = ["playing", "played"].includes(match.status);
        const scoreMidden = match.status === "confirmed" || match.status === "submitted" || match.status === "disputed"
            ? `${match.homeScore}–${match.awayScore}`
            : (live || match.rounds.length ? `${match.liveHome}–${match.liveAway}` : "VS");
        let acties = "";
        if (match.status === "planned" || match.status === "playing") {
            acties = `<div class="demo-speel">
                <p class="muted">3. Speel zogezegd de wedstrijd: ken per ronde punten toe aan de ploeg die de ronde wint (1 tot 6), of laat de app een ronde simuleren. Eerst aan 13 wint.</p>
                <div class="wedstrijd-acties">
                    <label>Punten <select data-demo-punten="${match.id}">
                        ${[1, 2, 3, 4, 5, 6].map(p => `<option value="${p}">${p}</option>`).join("")}
                    </select></label>
                    <button type="button" class="btn secondary klein" data-demo-ronde="home" data-match="${match.id}">Ronde voor ${escapeHtml(thuis.name)}</button>
                    <button type="button" class="btn secondary klein" data-demo-ronde="away" data-match="${match.id}">Ronde voor ${escapeHtml(uit.name)}</button>
                    <button type="button" class="btn secondary klein" data-demo-simuleer="${match.id}">Simuleer een ronde</button>
                    <button type="button" class="btn secondary klein" data-demo-simuleer-alles="${match.id}">Simuleer de hele wedstrijd</button>
                </div>
                ${match.rounds.length ? `<p class="muted">Verloop: ${match.rounds.map(r => `${r.home}–${r.away}`).join(" · ")}</p>` : ""}
            </div>`;
        }
        if (["planned", "playing", "played", "disputed"].includes(match.status)) {
            const voorThuis = match.status === "disputed" ? match.homeScore : (match.liveHome || "");
            const voorUit = match.status === "disputed" ? match.awayScore : (match.liveAway || "");
            acties += `<form class="score-formulier" data-demo-score-form="${match.id}">
                <span>4. Als kapitein ${escapeHtml(LolDemoCore.kapitein(thuis))} (${escapeHtml(thuis.name)}, uitdager) geef ik de uitslag in:</span>
                <label>${escapeHtml(thuis.name)} <input type="number" name="thuis" min="0" max="13" value="${voorThuis}" required></label>
                <span>–</span>
                <label><input type="number" name="uit" min="0" max="13" value="${voorUit}" required> ${escapeHtml(uit.name)}</label>
                <button type="submit" class="btn primary klein">Uitslag ingeven</button>
            </form>`;
        }
        if (match.status === "submitted") {
            acties += `<div class="wedstrijd-acties">
                <span>5. Als kapitein ${escapeHtml(LolDemoCore.kapitein(uit))} (${escapeHtml(uit.name)}, uitgedaagde):</span>
                <button type="button" class="btn primary klein" data-demo-bevestig="${match.id}">Score ${match.homeScore}–${match.awayScore} bevestigen</button>
                <button type="button" class="btn secondary klein" data-demo-betwist="${match.id}">Betwisten</button>
            </div>`;
        }
        const reacties = match.comments.map(c =>
            `<div class="reactie"><strong>${escapeHtml(c.name)}</strong><p>${escapeHtml(c.text)}</p></div>`).join("");
        return `<article class="kalender-wedstrijd">
            <div class="kalender-datum">${escapeHtml(match.date)} · ${escapeHtml(match.time)} uur · ${escapeHtml(match.venue)}</div>
            <div class="kalender-ploegen">
                <div class="kalender-ploeg">${escapeHtml(thuis.name)}</div>
                <div class="kalender-tegen">${scoreMidden}</div>
                <div class="kalender-ploeg">${escapeHtml(uit.name)}</div>
            </div>
            <p class="muted">Status: ${statusTekst[match.status]} · 👀 ${match.attendees.length} toeschouwer(s)${match.attendees.length ? ": " + match.attendees.map(escapeHtml).join(", ") : ""}</p>
            ${acties}
            <div class="wedstrijd-acties">
                <button type="button" class="btn secondary klein" data-demo-kijken="${match.id}">👀 Ik kom kijken</button>
            </div>
            <div class="reacties">${reacties}</div>
            <form class="reactie-formulier" data-demo-reactie-form="${match.id}">
                <input type="text" name="tekst" maxlength="500" placeholder="Geef commentaar op deze wedstrijd…" required>
                <button type="submit" class="btn secondary klein">Plaats reactie</button>
            </form>
        </article>`;
    }

    function klassementHtml() {
        const rijen = LolDemoCore.berekenKlassement(state);
        return `<h4>Klassement in de demo</h4>
        <div class="klassement-tabel-wrap"><table class="klassement-tabel">
            <thead><tr><th>#</th><th>Ploeg</th><th>Gespeeld</th><th>Gewonnen</th><th>Verloren</th><th>Voor</th><th>Tegen</th><th>Saldo</th></tr></thead>
            <tbody>${rijen.map((rij, i) => `<tr><td>${i + 1}</td><td><strong>${escapeHtml(rij.naam)}</strong></td>
                <td>${rij.gespeeld}</td><td>${rij.gewonnen}</td><td>${rij.verloren}</td>
                <td>${rij.voor}</td><td>${rij.tegen}</td>
                <td>${rij.voor - rij.tegen > 0 ? "+" : ""}${rij.voor - rij.tegen}</td></tr>`).join("")}
            </tbody></table></div>`;
    }

    function teken() {
        wortel.innerHTML = `
            ${stappenHtml()}
            ${inschrijfHtml()}
            ${ploegenHtml()}
            ${planHtml()}
            <h4>Wedstrijden in de demo (${state.matches.length})</h4>
            ${state.matches.length
                ? state.matches.map(wedstrijdHtml).join("")
                : '<p class="muted">Nog geen wedstrijd gepland. Plan er hierboven een.</p>'}
            ${klassementHtml()}
            <h4>Meldingen die verstuurd zouden worden</h4>
            ${state.log.length
                ? `<ul class="demo-log">${state.log.map(regel => `<li>${escapeHtml(regel)}</li>`).join("")}</ul>`
                : '<p class="muted">Nog geen meldingen. Plan een wedstrijd en zie wie welke push krijgt.</p>'}
            <div class="wedstrijd-acties">
                <button type="button" class="btn secondary" id="demo-reset-alles">Demo opnieuw beginnen</button>
            </div>`;
        bind();
    }

    function meldingBij(id, tekst) {
        const el = document.getElementById(id);
        if (el) { el.textContent = tekst; el.classList.remove("hidden"); }
    }

    function bind() {
        document.getElementById("demo-speler-erbij")?.addEventListener("click", () => {
            const bewaard = leesSpelers("demo", document.getElementById("demo-spelers"));
            if (demoSpelersAantal < 6) demoSpelersAantal++;
            teken();
            herstelSpelers("demo", bewaard);
            const radio = wortel.querySelector(
                `input[name="demo-kapitein"][value="${bewaard.kapiteinIndex}"]`);
            if (radio) radio.checked = true;
        });

        document.getElementById("demo-inschrijf-form")?.addEventListener("submit", (event) => {
            event.preventDefault();
            try {
                const { spelers: alleSpelers, kapiteinIndex } = leesSpelers("demo", document.getElementById("demo-spelers"));
                if (!alleSpelers[kapiteinIndex]?.compleet) throw new Error("De aangeduide kapitein heeft nog geen volledige naam (voor- én achternaam).");
                const namen = alleSpelers.filter(speler => !speler.leeg);
                if (namen.some(speler => !speler.compleet)) throw new Error("Vul bij elke deelnemer zowel de voornaam als de achternaam in.");
                const echteIndex = alleSpelers.slice(0, kapiteinIndex).filter(speler => !speler.leeg).length;
                LolDemoCore.schrijfPloegIn(state, {
                    name: document.getElementById("demo-naam").value,
                    street: document.getElementById("demo-straat").value,
                    email: document.getElementById("demo-email").value,
                    players: namen, captainIndex: echteIndex
                });
                demoSpelersAantal = 3;
                bewaar();
                teken();
            } catch (fout) {
                meldingBij("demo-inschrijf-melding", fout.message);
            }
        });

        document.getElementById("demo-plan-form")?.addEventListener("submit", (event) => {
            event.preventDefault();
            try {
                LolDemoCore.planWedstrijd(state, {
                    challengerId: document.getElementById("demo-uitdager").value,
                    opponentId: document.getElementById("demo-uitgedaagde").value,
                    date: document.getElementById("demo-datum").value,
                    time: document.getElementById("demo-uur").value,
                    venue: document.getElementById("demo-locatie").value
                });
                bewaar();
                teken();
            } catch (fout) {
                meldingBij("demo-plan-melding", fout.message);
            }
        });

        wortel.querySelectorAll("[data-demo-ronde]").forEach(knop =>
            knop.addEventListener("click", () => {
                const punten = wortel.querySelector(`[data-demo-punten="${knop.dataset.match}"]`)?.value || 1;
                try {
                    LolDemoCore.speelRonde(state, knop.dataset.match, knop.dataset.demoRonde, punten);
                    bewaar(); teken();
                } catch (fout) { alert(fout.message); }
            }));
        wortel.querySelectorAll("[data-demo-simuleer]").forEach(knop =>
            knop.addEventListener("click", () => {
                LolDemoCore.simuleerRonde(state, knop.dataset.demoSimuleer);
                bewaar(); teken();
            }));
        wortel.querySelectorAll("[data-demo-simuleer-alles]").forEach(knop =>
            knop.addEventListener("click", () => {
                let match = state.matches.find(m => m.id === knop.dataset.demoSimuleerAlles);
                let veiligheid = 0;
                while (match && match.status !== "played" && veiligheid++ < 100) {
                    match = LolDemoCore.simuleerRonde(state, match.id);
                }
                bewaar(); teken();
            }));
        wortel.querySelectorAll("[data-demo-bevestig]").forEach(knop =>
            knop.addEventListener("click", () => {
                LolDemoCore.bevestigScore(state, knop.dataset.demoBevestig);
                bewaar(); teken();
            }));
        wortel.querySelectorAll("[data-demo-betwist]").forEach(knop =>
            knop.addEventListener("click", () => {
                LolDemoCore.betwistScore(state, knop.dataset.demoBetwist);
                bewaar(); teken();
            }));
        wortel.querySelectorAll("[data-demo-kijken]").forEach(knop =>
            knop.addEventListener("click", () => {
                const match = state.matches.find(m => m.id === knop.dataset.demoKijken);
                const naam = prompt("Je naam als toeschouwer:", "Lieven");
                if (match && naam && naam.trim() && !match.attendees.includes(naam.trim())) {
                    match.attendees.push(naam.trim());
                    bewaar(); teken();
                }
            }));
        wortel.querySelectorAll("[data-demo-score-form]").forEach(formulier =>
            formulier.addEventListener("submit", (event) => {
                event.preventDefault();
                try {
                    LolDemoCore.geefScoreIn(state, formulier.dataset.demoScoreForm,
                        Number(formulier.thuis.value), Number(formulier.uit.value));
                    bewaar(); teken();
                } catch (fout) { alert(fout.message); }
            }));
        wortel.querySelectorAll("[data-demo-reactie-form]").forEach(formulier =>
            formulier.addEventListener("submit", (event) => {
                event.preventDefault();
                const match = state.matches.find(m => m.id === formulier.dataset.demoReactieForm);
                const tekst = formulier.tekst.value.trim();
                if (match && tekst) {
                    match.comments.push({ name: "Lieven", text: tekst });
                    bewaar(); teken();
                }
            }));
        document.getElementById("demo-reset-alles")?.addEventListener("click", () => {
            if (!confirm("Demo opnieuw beginnen? Je demo-ploegen en wedstrijden op dit toestel worden gewist.")) return;
            state = LolDemoCore.nieuweDemo();
            demoSpelersAantal = 3;
            bewaar();
            teken();
        });
    }

    teken();
})();

laadKlassement();


async function laadMijnPloeg() {
    const inhoud = document.getElementById("mijn-ploeg-inhoud");
    if (!inhoud || !mijnDeelnemerTeams.size) return;
    const { data: ploegen } = await supabaseClient
        .from("teams")
        .select("id, name, street, status")
        .in("id", [...mijnDeelnemerTeams]);
    const { data: spelers } = await supabaseClient
        .from("players")
        .select("team_id, first_name, last_name, is_captain")
        .in("team_id", [...mijnDeelnemerTeams])
        .order("is_captain", { ascending: false });
    inhoud.innerHTML = (ploegen || []).map(ploeg => {
        const leden = (spelers || []).filter(speler => speler.team_id === ploeg.id);
        const status = ploeg.status === "pending"
            ? " · wacht op goedkeuring"
            : ploeg.status === "rejected" ? " · afgekeurd" : "";
        return `<p><strong>${escapeHtml(ploeg.name)}</strong>${ploeg.street ? " · " + escapeHtml(ploeg.street) : ""}${status}</p>
            <ul>${leden.map(lid => `<li>${escapeHtml(lid.first_name)} ${escapeHtml(lid.last_name)}${lid.is_captain ? " (kapitein)" : ""}</li>`).join("")}</ul>`;
    }).join("") || '<p class="muted">Geen ploeg gevonden.</p>';
}


document.getElementById("ververs-knop")?.addEventListener("click", () => {
    window.location.reload();
});
