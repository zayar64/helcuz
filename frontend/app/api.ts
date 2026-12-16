import { cookies } from "next/headers";

export type EventInfo = {
    id: number;
    name: string;
    status: "draft" | "groups" | "review" | "live" | "complete";
    starts_at: string | null;
    group_count: number;
    elimination_per_group: number;
    best_of: number;
    final_best_of: number;
    champion: number | null;
    banner_url: string;
};
export type Account = { username: string; events: EventInfo[] };
export type Entry = {
    id: number;
    team_id: number;
    name: string;
    logo: string;
    seed: number;
    group: number | null;
    players: { player_id: number; ign: string; substitute: boolean }[];
};
export type Row = {
    group: number;
    rank: number;
    team_id: number;
    name: string;
    wins: number;
    losses: number;
    games_won: number;
    difference: number;
    placement: "upper" | "lower" | "eliminated";
};
export type Match = {
    id: number;
    group: number | null;
    round: number;
    stage: string;
    best_of: number;
    scheduled_at: string | null;
    team_a: number | null;
    team_b: number | null;
    winner: number | null;
    ready: boolean;
    score_a: number | null;
    score_b: number | null;
    source_a: number | null;
    source_b: number | null;
    loser_a: boolean;
    loser_b: boolean;
};

export const session = "nexus_session";
export class ApiError extends Error {
    constructor(
        message: string,
        readonly status: number
    ) {
        super(message);
    }
}
export function readable(error: unknown) {
    return error instanceof ApiError
        ? error.message
        : "Cannot reach Django. Check the server and DJANGO_API_URL.";
}
async function request<T>(
    path: string,
    data: object | undefined,
    method: string,
    token?: string
): Promise<T> {
    const base = process.env.DJANGO_API_URL || "http://127.0.0.1:8000/api";
    const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json"
    };
    
    if (token && path !== "auth/login/")
        headers.Authorization = "Token " + token;
    
    const response = await fetch(base.replace(/\/$/, "") + "/" + path, {
        method,
        headers,
        body: JSON.stringify(data),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(20000)
    });
    if (response.status === 204) return undefined as T;
    const result = await response.json().catch(() => {
        throw new ApiError(
            "Unexpected Django response (HTTP " +
                response.status +
                "). Check the API URL and Django logs.",
            response.status
        );
    });
    if (!response.ok) {
        const message = Object.values(result ?? {})
            .flat()
            .find(v => typeof v === "string");
        throw new ApiError(
            typeof message === "string"
                ? message
                : "Request failed. Check your inputs.",
            response.status
        );
    }
    return result;
}

export async function api<T>(
    path: string,
    data?: object,
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" = data ? "POST" : "GET"
): Promise<T> {
    return request<T>(
        path,
        data,
        method,
        (await cookies()).get(session)?.value
    );
}

// Public reads: no token, so draft events stay hidden and only published fields leak out.
export async function publicApi<T>(path: string): Promise<T> {
    return request<T>(path, undefined, "GET");
}
