"use client";

import { useLayoutEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { match as submit } from "../app/actions";
import type { Game, Match } from "../app/api";

function Save() {
    const { pending } = useFormStatus();
    return (
        <button className="primary" disabled={pending}>
            {pending ? "Saving…" : "Save result"}
        </button>
    );
}

const winnerName = (m: Match, game: Game) =>
    game.winner === m.team_a?.id
        ? (m.team_a?.name ?? "Team A")
        : game.winner === m.team_b?.id
          ? (m.team_b?.name ?? "Team B")
          : "—";

/**
 * Reports one game of a series. The backend recomputes the match winner and
 * advances the bracket once a side reaches `ceil(best_of / 2)` game wins.
 */
export function Score({
    m,
    slug,
    tab,
    close
}: {
    m: Match;
    slug: string;
    tab: "matches" | "bracket";
    close: () => void;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    useLayoutEffect(() => {
        dialog.current?.showModal();
    }, []);
    const a = m.team_a;
    const b = m.team_b;
    const number = m.games.length + 1;
    const target = Math.ceil(m.best_of / 2);
    if (!a || !b) return null;
    return (
        <dialog
            ref={dialog}
            onClose={close}
            aria-label="Enter game result"
            className="panel m-auto w-[min(92vw,430px)] p-6"
        >
            <form
                className="grid gap-5"
                action={submit}
                encType="multipart/form-data"
            >
                <input type="hidden" name="event" value={slug} />
                <input type="hidden" name="match" value={m.id} />
                <input type="hidden" name="op" value="game" />
                <input type="hidden" name="tab" value={tab} />
                <input type="hidden" name="game_number" value={number} />
                <p className="kicker">
                    Game {number} · BO{m.best_of} · first to {target}
                </p>
                <h2 className="flex flex-wrap items-baseline gap-2 break-words text-xl font-bold">
                    <span className="text-lime-300">{m.score_a}</span>
                    <span className="muted">–</span>
                    <span className="text-lime-300">{m.score_b}</span>
                    <span className="text-sm font-normal">
                        {a.name} vs {b.name}
                    </span>
                </h2>
                {!!m.games.length && (
                    <p className="muted break-words text-xs">
                        {m.games
                            .map(
                                g =>
                                    `G${g.game_number} ${winnerName(m, g)}`
                            )
                            .join(" · ")}
                    </p>
                )}
                <label>
                    Winner
                    <select required name="winner" defaultValue="">
                        <option value="" disabled>
                            Choose team
                        </option>
                        <option value={a.id}>{a.name}</option>
                        <option value={b.id}>{b.name}</option>
                    </select>
                </label>
                <div className="grid grid-cols-2 gap-3">
                    <label>
                        {a.name} kills
                        <input
                            name="kills_a"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={3}
                            placeholder="optional"
                        />
                    </label>
                    <label>
                        {b.name} kills
                        <input
                            name="kills_b"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={3}
                            placeholder="optional"
                        />
                    </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <label>
                        Duration (min)
                        <input
                            name="duration"
                            inputMode="decimal"
                            placeholder="optional"
                        />
                    </label>
                    <label>
                        Blue side
                        <select name="side" defaultValue="a">
                            <option value="a">{a.name}</option>
                            <option value="b">{b.name}</option>
                        </select>
                    </label>
                </div>
                <div className="grid gap-3">
                    <label>
                        Draft screenshot (optional)
                        <input type="file" name="draft" accept="image/*" />
                    </label>
                    <label>
                        Result screenshot (optional)
                        <input type="file" name="result" accept="image/*" />
                    </label>
                </div>
                <div className="flex justify-between">
                    <button
                        type="button"
                        onClick={() => dialog.current?.close()}
                    >
                        Cancel
                    </button>
                    <Save />
                </div>
            </form>
        </dialog>
    );
}
