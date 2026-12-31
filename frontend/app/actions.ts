"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { api, readable, session, upload } from "./api";

const slugPattern = /^[a-z0-9][a-z0-9-]{0,139}$/;
const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const text = (form: FormData, key: string) =>
    String(form.get(key) ?? "").trim();

const count = (form: FormData, key: string, fallback: number) => {
    const value = Number.parseInt(text(form, key), 10);
    return Number.isFinite(value) ? value : fallback;
};

/** form date → "YYYY-MM-DD" for DRF's DateField; empty means "no date yet". */
const when = (form: FormData, key: string) => {
    const raw = text(form, key);
    if (!raw) return null;
    // Form input type="date" returns "YYYY-MM-DD".
    // We send this directly as Django's DateField accepts it.
    return raw;
};

const file = (form: FormData, key: string) => {
    const value = form.get(key);
    return value instanceof File && value.size > 0 ? value : null;
};

const go = (target: string, params: Record<string, string | number>) =>
    target +
    (target.includes("?") ? "&" : "?") +
    new URLSearchParams(
        Object.entries(params).map(([key, value]) => [key, String(value)])
    ).toString();

// ---------------------------------------------------------------- session

export async function login(form: FormData) {
    const jar = await cookies();
    try {
        const { token } = await api<{ token: string }>(
            "auth/login/",
            {
                username: text(form, "username"),
                password: form.get("password")
            },
            "POST"
        );

        jar.set(session, token, {
            httpOnly: true,
            sameSite: "lax",
            path: "/",
            secure: process.env.NODE_ENV === "production"
        });
        
    } catch (error) {
        redirect(go("/admin", { error: readable(error) }));
    }
    redirect("/admin");
}

export async function logout() {
    const jar = await cookies();
    try {
        await api("auth/logout/", {}, "POST");
    } catch {
        /* Also allow local sign out when offline. */
    }
    jar.delete(session);
    redirect("/admin");
}

// ------------------------------------------------------------ tournament

/** Create / update / delete a tournament, and its lifecycle (start, complete). */
export async function tournament(form: FormData) {
    const op = text(form, "op");
    const slug = text(form, "event");
    let target = "/admin";
    try {
        const known = slugPattern.test(slug);
        if (op === "create" || (op === "update" && known)) {
            const fields = {
                name: text(form, "name"),
                description: text(form, "description"),
                default_best_of: count(form, "best", 3),
                max_teams: count(form, "max", 8),
                scheduled_start: when(form, "starts")
            };
            const banner = file(form, "banner");
            const path =
                op === "create"
                    ? "organizer/tournaments/"
                    : "organizer/tournaments/" + slug + "/";
            let saved: { slug: string };
            if (banner) {
                // ImageField uploads need multipart; omit empty values so PATCH stays partial.
                const body = new FormData();
                for (const [key, value] of Object.entries(fields))
                    if (value !== null && value !== "")
                        body.append(key, String(value));
                body.append("banner", banner);
                saved = await upload(
                    path,
                    body,
                    op === "create" ? "POST" : "PATCH"
                );
            } else {
                saved = await api(
                    path,
                    fields,
                    op === "create" ? "POST" : "PATCH"
                );
            }
            target = go("/admin", {
                event: saved.slug,
                tab: op === "create" ? "stages" : "settings"
            });
        } else if (op === "delete" && known) {
            target = "/admin";
            await api(
                "organizer/tournaments/" + slug + "/",
                undefined,
                "DELETE"
            );
        } else if ((op === "start" || op === "complete") && known) {
            target = go("/admin", {
                event: slug,
                tab: op === "start" ? "matches" : "settings"
            });
            await api(
                "organizer/tournaments/" + slug + "/" + op + "/",
                {},
                "POST"
            );
        } else {
            return;
        }
    } catch (error) {
        redirect(go(target, { error: readable(error) }));
    }
    redirect(go(target, { saved: 1 }));
}

// ---------------------------------------------------------------- stages

export async function stage(form: FormData) {
    const op = text(form, "op");
    const slug = text(form, "event");
    const id = text(form, "id");
    const target = go("/admin", { event: slug, tab: "stages" });
    try {
        if (!slugPattern.test(slug)) return;
        const base = "organizer/tournaments/" + slug + "/stages/";
        if (op === "delete" && /^\d+$/.test(id)) {
            await api(base + id + "/", undefined, "DELETE");
        } else if (op === "create" || (op === "update" && /^\d+$/.test(id))) {
            const body = {
                order: count(form, "order", 1),
                name: text(form, "name"),
                format: text(form, "format"),
                best_of: count(form, "best", 3),
                group_count: count(form, "groups", 1),
                grand_final_best_of: count(form, "grand_final", 0) || null
            };
            await api(
                op === "create" ? base : base + id + "/",
                body,
                op === "create" ? "POST" : "PATCH"
            );
        } else {
            return;
        }
    } catch (error) {
        redirect(go(target, { error: readable(error) }));
    }
    redirect(go(target, { saved: 1 }));
}

// ----------------------------------------------------------------- rules

export async function rule(form: FormData) {
    const op = text(form, "op");
    const slug = text(form, "event");
    const id = text(form, "id");
    const target = go("/admin", { event: slug, tab: "rules" });
    try {
        if (!slugPattern.test(slug)) return;
        const base = "organizer/tournaments/" + slug + "/rules/";
        if (op === "delete" && /^\d+$/.test(id)) {
            await api(base + id + "/", undefined, "DELETE");
        } else if (op === "create") {
            const to = text(form, "to_stage");
            await api(
                base,
                {
                    from_stage: count(form, "from_stage", 0),
                    rank_from: count(form, "rank_from", 1),
                    rank_to: text(form, "rank_to")
                        ? count(form, "rank_to", 1)
                        : null,
                    outcome: text(form, "outcome"),
                    to_stage: to ? Number(to) : null
                },
                "POST"
            );
        } else {
            return;
        }
    } catch (error) {
        redirect(go(target, { error: readable(error) }));
    }
    redirect(go(target, { saved: 1 }));
}

// ------------------------------------------------------------ registrations

/** Register a squad with its locked lineup, or drop a registration from a draft. */
export async function entry(form: FormData) {
    const op = text(form, "op");
    const slug = text(form, "event");
    const id = text(form, "id");
    const target = go("/admin", { event: slug, tab: "teams" });
    try {
        if (!slugPattern.test(slug)) return;
        const base = "organizer/tournaments/" + slug + "/teams/";
        if (op === "delete" && uuidPattern.test(id)) {
            await api(base + id + "/", undefined, "DELETE");
        } else if (op === "create") {
            let players: unknown;
            try {
                players = JSON.parse(String(form.get("players") || "[]"));
            } catch {
                throw new Error("Lineup payload is not valid JSON.");
            }
            if (!Array.isArray(players) || !players.length)
                throw new Error(
                    "Add five starting players before registering."
                );
            await api(
                base,
                {
                    sq_id: text(form, "sq_id"),
                    name: text(form, "name"),
                    tag: text(form, "tag"),
                    players
                },
                "POST"
            );
        } else {
            return;
        }
    } catch (error) {
        redirect(go(target, { error: readable(error) }));
    }
    redirect(go(target, { saved: 1 }));
}

// ---------------------------------------------------------------- matches

/** Kickoff times and game-by-game results (a series ends itself at best_of). */
export async function match(form: FormData) {
    const op = text(form, "op");
    const slug = text(form, "event");
    const id = text(form, "match");
    const target = go("/admin", {
        event: slug,
        tab: text(form, "tab") === "bracket" ? "bracket" : "matches"
    });
    try {
        if (!slugPattern.test(slug) || !uuidPattern.test(id)) return;
        if (op === "schedule") {
            await api(
                "organizer/tournaments/" + slug + "/matches/" + id + "/",
                { scheduled_at: when(form, "scheduled_at") },
                "PATCH"
            );
        } else if (op === "game") {
            const winner = text(form, "winner");
            if (!uuidPattern.test(winner))
                throw new Error("Pick the team that won this game.");
            const body = new FormData();
            body.append("game_number", String(count(form, "game_number", 1)));
            body.append("winner", winner);
            body.append(
                "team_a_blue_side",
                text(form, "side") === "b" ? "false" : "true"
            );
            const kills_a = text(form, "kills_a");
            if (/^\d+$/.test(kills_a)) body.append("team_a_kills", kills_a);
            const kills_b = text(form, "kills_b");
            if (/^\d+$/.test(kills_b)) body.append("team_b_kills", kills_b);
            const duration = Number(text(form, "duration"));
            if (Number.isFinite(duration) && duration > 0)
                body.append(
                    "duration_seconds",
                    String(Math.round(duration * 60))
                );
            const draft = file(form, "draft");
            if (draft) body.append("draft", draft);
            const result = file(form, "result");
            if (result) body.append("result", result);
            await upload("organizer/matches/" + id + "/games/", body);
        } else {
            return;
        }
    } catch (error) {
        redirect(go(target, { error: readable(error) }));
    }
    redirect(go(target, { saved: 1 }));
}
