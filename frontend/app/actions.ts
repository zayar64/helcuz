"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { api, readable, session } from "./api";

export async function login(form: FormData) {
    const jar = await cookies();
    try {
        const { token } = await api<{ token: string }>("auth/login/", {
            username: form.get("username"),
            password: form.get("password")
        });
        jar.set(session, token, {
            httpOnly: true,
            sameSite: "lax",
            path: "/",
            secure: process.env.NODE_ENV === "production"
        });
    } catch (error) {
        redirect("/admin?error=" + encodeURIComponent(readable(error)));
    }
    redirect("/admin");
}

export async function logout() {
    const jar = await cookies();
    try {
        await api("auth/logout/", {});
    } catch {
        /* Also allow local sign out when offline. */
    }
    jar.delete(session);
    redirect("/admin");
}

export async function change(form: FormData) {
    const id = String(form.get("event"));
    const match = String(form.get("match"));
    const op = form.get("op");
    const base = "tournaments/";
    // Organizer pages live under /admin; / itself is the public listing.
    let target = "/admin";
    try {
        const validId = /^[1-9]\d*$/.test(id);
        if (op === "delete" && validId) {
            target = "/admin?event=" + id;
            await api(base + id + "/", undefined, "DELETE");
            target = "/admin?view=overview";
        } else if (op === "create" || (op === "update" && validId)) {
            if (op === "update") target = "/admin?event=" + id;
            const event = await api<{ id: number }>(
                op === "create" ? base : base + id + "/",
                {
                    name: form.get("name"),
                    group_count: form.get("groups"),
                    elimination_per_group: form.get("elimination_per_group"),
                    starts_at: form.has("starts_at")
                        ? form.get("starts_at") || null
                        : undefined,
                    banner_url: form.get("banner") || "",
                    best_of: form.get("best"),
                    final_best_of: form.get("final")
                },
                op === "create" ? "POST" : "PATCH"
            );
            target =
                op === "create"
                    ? "/admin?event=" + event.id + "&tab=teams"
                    : "/admin?event=" + event.id + "&tab=settings";
        } else if (op === "groups" && validId) {
            target = "/admin?event=" + id + "&tab=groups";
            let assignments: unknown;
            try {
                assignments = JSON.parse(
                    String(form.get("assignments") || "{}")
                );
            } catch {
                throw new Error("Group assignment payload is not valid JSON.");
            }
            await api(base + id + "/groups/", { groups: assignments }, "PUT");
        } else if (/^[1-9]\d*$/.test(id)) {
            const bracket =
                op === "start-playoffs" || form.get("tab") === "bracket";
            target =
                "/admin?event=" +
                id +
                "&tab=" +
                (bracket ? "bracket" : "matches");
            if (op === "schedule" && /^[1-9]\d*$/.test(match)) {
                const value = String(form.get("scheduled_at") || "");
                const when = value ? new Date(value) : null;
                if (when && Number.isNaN(when.getTime()))
                    throw new Error("Enter a valid date and time.");
                await api(base + id + "/matches/" + match + "/schedule/", {
                    scheduled_at: when ? when.toISOString() : null
                });
            } else if (op === "score" && /^[1-9]\d*$/.test(match)) {
                const [score_a, score_b] = String(form.get("result"))
                    .split(":")
                    .map(Number);
                await api(base + id + "/matches/" + match + "/score/", {
                    score_a,
                    score_b
                });
            } else if (op === "start" || op === "start-playoffs") {
                await api(base + id + "/" + op + "/", {});
            } else {
                return;
            }
        } else {
            return;
        }
    } catch (error) {
        redirect(
            target +
                (target.includes("?") ? "&" : "?") +
                "error=" +
                encodeURIComponent(readable(error))
        );
    }
    redirect(target + (target.includes("?") ? "&" : "?") + "saved=1");
}
