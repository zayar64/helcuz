/**
 * Server-only client for the Django API (`backend/api`).
 *
 * Everything here mirrors a serializer 1:1:
 *   api.ts type           ←→  serializer
 *   EventInfo             ←→  TournamentListSerializer
 *   EventDetail           ←→  TournamentDetailSerializer
 *   OrganizerTournament   ←→  TournamentWriteSerializer
 *   Entry                 ←→  EntryDetailSerializer
 *   Match / Game          ←→  MatchSerializer / GameSerializer
 *   Stage / Group / Rule  ←→  StageSerializer / GroupSerializer / AdvancementRuleSerializer
 *
 * IDs are UUID strings (tournament, entry, match) and integers (stage, group, rule, game).
 * There is no media field named `*_url`: DRF ImageFields already return a URL in `banner`,
 * `logo` and `photo`.
 */
import { cookies } from "next/headers";

export const session = "helcuz_session";

const base = process.env.DJANGO_API_URL || "http://127.0.0.1:8000/api";

export type Status = "draft" | "live" | "completed" | "cancelled";
export type Format = "round_robin" | "single_elim" | "double_elim";
export type Outcome = "upper" | "lower" | "eliminated";
export type Bracket = "upper" | "lower" | "grand_final";
export type MatchStatus = "pending" | "scheduled" | "live" | "completed";

/** TournamentListSerializer — one row in the sidebar / public listing. */
export type EventInfo = {
    id: string;
    slug: string;
    name: string;
    banner: string | null;
    status: Status;
    scheduled_start: string | null;
    started_at: string | null;
    team_count: number;
};

/** TournamentWriteSerializer — the organizer list, create and update shape. */
export type OrganizerTournament = {
    id: string;
    slug: string;
    name: string;
    description: string;
    banner: string | null;
    default_best_of: number;
    max_teams: number;
    scheduled_start: string | null;
    status: Status;
};

export type RosterPlayer = {
    id: number;
    ign: string;
    real_name: string;
    photo: string | null;
};

/** EntryMiniSerializer — the slim team shape inside matches and standings. */
export type MiniEntry = {
    id: string;
    sq_id: string;
    name: string;
    tag: string;
    logo: string | null;
    seed: number | null;
    active: boolean;
};

/** EntryDetailSerializer — a registered team with its locked lineup. */
export type Entry = MiniEntry & { roster: RosterPlayer[] };

export type Standing = {
    rank: number | null;
    entry: MiniEntry;
    played: number;
    match_wins: number;
    match_losses: number;
    game_wins: number;
    game_losses: number;
    points: number;
    kills: number;
    deaths: number;
};

export type Group = { id: number; name: string; standings: Standing[] };

export type Rule = {
    id: number;
    from_stage: number;
    rank_from: number;
    rank_to: number | null;
    outcome: Outcome;
    to_stage: number | null;
};

export type Stage = {
    id: number;
    order: number;
    name: string;
    format: Format;
    best_of: number;
    group_count: number;
    grand_final_best_of: number | null;
    groups: Group[];
    advancement_rules: Rule[];
};

export type Game = {
    id: number;
    game_number: number;
    winner: string | null;
    duration_seconds: number | null;
    team_a_kills: number;
    team_b_kills: number;
    team_a_blue_side: boolean;
    screenshots: { draft: string | null; result: string | null }[];
};

/** MatchSerializer — one fixture; scores are derived from the games. */
export type Match = {
    id: string;
    stage: number;
    group: number | null;
    bracket: Bracket;
    round_number: number;
    match_number: number;
    team_a: MiniEntry | null;
    team_b: MiniEntry | null;
    best_of: number;
    status: MatchStatus;
    scheduled_at: string | null;
    winner: string | null;
    next_match_winner: string | null;
    next_slot_winner: "a" | "b" | "";
    next_match_loser: string | null;
    next_slot_loser: "a" | "b" | "";
    score_a: number;
    score_b: number;
    games: Game[];
};

/** TournamentDetailSerializer */
export type EventDetail = EventInfo & {
    description: string;
    default_best_of: number;
    max_teams: number;
    completed_at: string | null;
    stages: Stage[];
    teams: Entry[];
};

export class ApiError extends Error {
    status: number;

    constructor(message: string, status: number) {
        super(message);
        this.status = status;
    }
}

/** DRF errors arrive as {"field": ["msg"]} — or a list, or nested per-item dicts. */
function first(value: unknown): string | null {
    if (typeof value === "string") return value.trim() || null;
    if (Array.isArray(value)) {
        for (const item of value) {
            const found = first(item);
            if (found) return found;
        }
        return null;
    }
    if (value && typeof value === "object") {
        for (const item of Object.values(value)) {
            const found = first(item);
            if (found) return found;
        }
    }
    return null;
}

export function readable(error: unknown): string {
    if (error instanceof ApiError) return error.message;
    if (error instanceof Error)
        return error.message ||
            "Cannot reach Django. Check the server and DJANGO_API_URL.";
    return "Cannot reach Django. Check the server and DJANGO_API_URL.";
}

/** Turn a DRF payload into the value the pages expect (handles optional pagination). */
function unwrap<T>(payload: unknown): T {
    if (
        payload &&
        typeof payload === "object" &&
        "results" in payload &&
        Array.isArray((payload as { results: unknown }).results)
    )
        return (payload as { results: T }).results;
    return payload as T;
}

async function send(
    path: string,
    body: BodyInit | undefined,
    method: string,
    token?: string
): Promise<Response> {
    let response: Response;
    try {
        response = await fetch(base + "/" + path.replace(/^\/+/, ""), {
            method,
            headers: {
                Accept: "application/json",
                ...(body ? { "Content-Type": "application/json" } : {}),
                ...(token ? { Authorization: "Token " + token } : {})
            },
            body,
            // Tournament data changes while a page is open; never serve stale JSON.
            cache: "no-store"
        });
    } catch {
        throw new ApiError(
            "Cannot reach Django. Check the server and DJANGO_API_URL.",
            0
        );
    }
    if (!response.ok) {
        let detail = response.statusText || "Request failed.";
        try {
            detail = first(await response.json()) || detail;
        } catch {
            /* Non-JSON body: keep the status text. */
        }
        throw new ApiError(detail, response.status);
    }
    return response;
}

async function read<T>(response: Response): Promise<T> {
    if (response.status === 204) return undefined as T;
    return unwrap<T>(await response.json());
}

/** Authenticated call using the organizer token stored in the session cookie. */
export async function api<T = void>(
    path: string,
    data?: unknown,
    method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE" = "GET"
): Promise<T> {
    const token = (await cookies()).get(session)?.value;
    const response = await send(
        path,
        data === undefined ? undefined : JSON.stringify(data),
        method,
        token
    );
    return read<T>(response);
}

/** Authenticated multipart call for ImageField uploads (banner, screenshots). */
export async function upload<T = void>(
    path: string,
    form: FormData,
    method: "POST" | "PATCH" = "POST"
): Promise<T> {
    const token = (await cookies()).get(session)?.value;
    let response: Response;
    try {
        response = await fetch(base + "/" + path.replace(/^\/+/, ""), {
            method,
            headers: {
                Accept: "application/json",
                ...(token ? { Authorization: "Token " + token } : {})
            },
            body: form,
            cache: "no-store"
        });
    } catch {
        throw new ApiError(
            "Cannot reach Django. Check the server and DJANGO_API_URL.",
            0
        );
    }
    if (!response.ok) {
        let detail = response.statusText || "Request failed.";
        try {
            detail = first(await response.json()) || detail;
        } catch {
            /* keep status text */
        }
        throw new ApiError(detail, response.status);
    }
    return read<T>(response);
}

/** Anonymous call for the public pages (no token, no cookies). */
export async function publicApi<T>(path: string): Promise<T> {
    const response = await send(path, undefined, "GET");
    return read<T>(response);
}

export async function signedIn(): Promise<boolean> {
    const token = (await cookies()).get(session)?.value;
    if (!token) return false;
    try {
        await api("organizer/tournaments/");
        return true;
    } catch (error) {
        return !(error instanceof ApiError && error.status === 401);
    }
}
