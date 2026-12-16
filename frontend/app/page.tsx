import type { Metadata } from "next";
import { publicApi, readable, type EventInfo } from "./api";
import { Brand } from "../components/brand";
import { Refresh } from "../components/refresh";

export const metadata: Metadata = {
    title: "Nexus · MLBB Tournaments",
    description: "Browse the MLBB tournaments published by Nexus organizers."
};

const labels: Record<EventInfo["status"], string> = {
    draft: "Draft",
    groups: "Group stage",
    review: "Playoffs seeded",
    live: "Playoffs",
    complete: "Complete"
};

const clock = (iso: string) =>
    new Date(iso).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
    });

export default async function Page() {
    // Public reads only: no organizer session, so drafts never reach this page.
    let events: EventInfo[] = [];
    let error: unknown = null;
    try {
        events = await publicApi<EventInfo[]>("tournaments/");
    } catch (e) {
        error = e;
    }
    // Active events only; finished ones stay on their own /tournaments/{id} page.
    const active = events.filter(event => event.status !== "complete");

    return (
        <>
            <header className="border-b border-white/10 bg-[#0c1020]">
                <div className="wrap flex items-center justify-between gap-3 py-5">
                    <a href="/" aria-label="Home">
                        <Brand />
                    </a>
                </div>
            </header>
            <main className="wrap py-7">
                <Refresh seconds={60} />
                <h1 className="display text-3xl sm:text-4xl">
                    ongoing tournaments
                </h1>

                {error ? (
                    <p role="alert" className="error my-6">
                        {readable(error)}
                    </p>
                ) : active.length === 0 ? (
                    <p className="panel muted my-6 p-8 text-center">
                        No active tournaments right now. Check back soon.
                    </p>
                ) : (
                    <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                        {active.map(event => (
                            <a
                                key={event.id}
                                href={`/tournaments/${event.id}`}
                                className="panel relative block overflow-hidden p-5 transition-colors hover:border-lime-300/60"
                            >
                                {event.banner_url && (
                                    <img
                                        src={event.banner_url}
                                        alt=""
                                        aria-hidden
                                        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25"
                                    />
                                )}
                                <div className="relative">
                                    <p className="kicker">
                                        {labels[event.status] ?? event.status} ·
                                        BO{event.best_of} / Final BO
                                        {event.final_best_of}
                                    </p>
                                    <h2 className="display my-3 break-words text-2xl sm:text-3xl">
                                        {event.name}
                                    </h2>
                                    <p className="text-sm text-slate-300">
                                        {event.group_count}{" "}
                                        {event.group_count === 1
                                            ? "group"
                                            : "groups"}
                                        {event.starts_at
                                            ? " · Starts " +
                                              clock(event.starts_at)
                                            : ""}
                                    </p>
                                    <span className="mt-4 inline-block text-sm font-bold text-lime-300">
                                        Standings & bracket ↗
                                    </span>
                                </div>
                            </a>
                        ))}
                    </div>
                )}

                <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 pb-6 text-xs text-slate-400">
                    <span>Powered by ZYTECH</span>
                    <span>Updates automatically every minute.</span>
                </footer>
            </main>
        </>
    );
}
