"use server";

import { redirect } from "next/navigation";
import { api, readable } from "./api";

export async function manage(form: FormData): Promise<void> {
    const kind = form.get("kind");
    const op = form.get("op");
    const id = String(form.get("id"));
    const event = String(form.get("event"));
    const valid = /^[1-9]\d*$/;
    if (kind !== "entries" && kind !== "teams" && kind !== "players") return;
    if (kind === "entries" && !valid.test(event)) return;
    if (
        op !== "create" &&
        ((op !== "update" && op !== "delete") || !valid.test(id))
    )
        return;
    // Organizer pages live under /admin; / itself is the public listing.
    const target =
        kind === "entries"
            ? "/admin?event=" + event + "&tab=teams"
            : "/admin?view=" + kind;
    const collection =
        kind === "entries" ? "tournaments/" + event + "/teams/" : kind + "/";
    const path = collection + (op === "create" ? "" : id + "/");
    const name = form.get("name") || "";
    const payload =
        kind === "teams"
            ? { name, logo_url: String(form.get("logo_url") || "") }
            : kind === "players"
              ? {
                    name,
                    ign: form.get("ign"),
                    game_id: form.get("game_id"),
                    server_id: form.get("server_id")
                }
              : {
                    team_id: Number(form.get("team_id")),
                    seed: Number(form.get("seed")),
                    players: ["starters", "subs"].flatMap(key =>
                        form.getAll(key).map(value => ({
                            player_id: Number(value),
                            substitute: key === "subs"
                        }))
                    )
                };
    try {
        if (op === "delete") await api(path, undefined, "DELETE");
        else await api(path, payload, op === "create" ? "POST" : "PUT");
    } catch (error) {
        redirect(target + "&error=" + encodeURIComponent(readable(error)));
    }
    redirect(target + "&saved=1");
}
