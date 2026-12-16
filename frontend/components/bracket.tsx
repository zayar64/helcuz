"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { change } from "../app/actions";
import type { Match } from "../app/api";
import styles from "./bracket.module.css";

type Props = {
    matches: Match[];
    names: Map<number, string>;
    event: number;
    readOnly?: boolean;
};
type Node = { m: Match; x: number; y: number };
const width = 216,
    pitch = 300,
    row = 132,
    pad = 20;
const titles: Record<string, string> = {
    upper: "Upper",
    lower: "Lower",
    final: "Grand final",
    reset: "Bracket reset"
};
const sides = ["a", "b"] as const;

function layout(matches: Match[]) {
    const rounds = new Map<string, Match[]>();
    let last = 0;
    for (const m of matches) {
        if (!Object.hasOwn(titles, m.stage)) continue;
        const key = m.stage + m.round;
        if (!rounds.has(key)) rounds.set(key, []);
        rounds.get(key)!.push(m);
        if (m.stage === "upper") last = Math.max(last, 2 * m.round - 1);
        if (m.stage === "lower") last = Math.max(last, m.round);
    }
    const depth = (stage: string) =>
        row *
        Math.max(
            0,
            ...Array.from(rounds.values(), r =>
                r[0].stage === stage ? r.length : 0
            )
        );
    const upper = depth("upper"),
        lower = depth("lower");
    const gap = upper && lower ? 92 : 0;
    const height = Math.max(row, upper + gap + lower);
    const nodes = new Map<number, Node>();
    const headings = [];
    let right = 0;
    for (const group of rounds.values()) {
        const { stage, round } = group[0];
        // Each upper round feeds the next even lower round, with a shared routing gutter.
        const col =
            stage === "upper"
                ? 2 * round - 2
                : stage === "lower"
                  ? round - 1
                  : stage === "final"
                    ? last
                    : last + 1;
        const x = pad + pitch * col;
        const top = 54 + (stage === "lower" ? upper + gap : 0);
        const span =
            stage === "upper" ? upper : stage === "lower" ? lower : height;
        const label =
            titles[stage] +
            (stage === "upper" || stage === "lower" ? " · R" + round : "");
        headings.push({ x, y: top - 40, label, stage });
        right = Math.max(right, x + width + pad);
        group
            .sort((a, b) => a.id - b.id)
            .forEach((m, i) => {
                nodes.set(m.id, {
                    m,
                    x,
                    y: top + ((i + 0.5) * span) / group.length - 52
                });
            });
    }
    const edges = [];
    const tracks = new Map<number, number>();
    for (const { m, x, y } of nodes.values()) {
        for (const side of sides) {
            const id = side === "a" ? m.source_a : m.source_b;
            const from = id == null ? undefined : nodes.get(id);
            if (!from) continue;
            const drop = side === "a" ? m.loser_a : m.loser_b;
            const sx = from.x + width,
                sy =
                    from.y +
                    (m.stage === "reset" ? (drop ? 46 : 84) : drop ? 80 : 52);
            const ty = y + (side === "a" ? 46 : 84);
            let route = "H" + (x - 25) + " V" + ty;
            if (drop && m.stage === "lower") {
                const index = tracks.get(from.x) ?? 0;
                tracks.set(from.x, index + 1);
                const lane = sx + 10 + index * 3;
                route = "H" + lane + " V" + ty;
                if (x - from.x > pitch)
                    route =
                        "H" +
                        lane +
                        " V" +
                        (upper + 62 + index * 2) +
                        " H" +
                        (x - 16) +
                        " V" +
                        ty;
            } else if (m.stage === "reset") {
                route = "H" + (x - (drop ? 52 : 26)) + " V" + ty;
            } else if (x - from.x > pitch && from.m.stage === m.stage) {
                // A collapsed bye can skip occupied columns. Go around the outside.
                route =
                    "H" +
                    (sx + 66) +
                    " V" +
                    (m.stage === "upper" ? 6 : height + 60) +
                    " H" +
                    (x - 14) +
                    " V" +
                    ty;
            }
            edges.push({
                from: id,
                to: m.id,
                side,
                drop,
                done: from.m.winner != null,
                d: "M" + sx + " " + sy + " " + route + " H" + x
            });
        }
    }
    return { nodes, edges, headings, width: right, height: height + 74 };
}

function Save() {
    const { pending } = useFormStatus();
    return (
        <button className="primary" disabled={pending}>
            {pending ? "Saving…" : "Save score"}
        </button>
    );
}

function Score({
    m,
    event,
    names,
    close
}: { m: Match; close: () => void } & Pick<Props, "event" | "names">) {
    const dialog = useRef<HTMLDialogElement>(null);
    useLayoutEffect(() => {
        dialog.current?.showModal();
    }, []);
    const a = names.get(m.team_a!) || "Team " + m.team_a;
    const b = names.get(m.team_b!) || "Team " + m.team_b;
    const target = Math.ceil(m.best_of / 2);
    const options = Array.from({ length: target }, (_, i) => [
        target + ":" + i,
        i + ":" + target
    ]).flat();
    return (
        <dialog
            ref={dialog}
            onClose={close}
            aria-label="Enter final score"
            className="panel m-auto w-[min(92vw,400px)] p-6"
        >
            <form
                className="grid gap-5"
                action={change}
                onSubmit={e => {
                    const score = new FormData(e.currentTarget).get("result");
                    if (
                        !confirm(
                            a +
                                " " +
                                score +
                                " " +
                                b +
                                " — save this final score? It cannot be edited."
                        )
                    )
                        e.preventDefault();
                }}
            >
                <input type="hidden" name="event" value={event} />
                <input type="hidden" name="match" value={m.id} />
                <input type="hidden" name="op" value="score" />
                <input type="hidden" name="tab" value="bracket" />
                <p className="kicker">
                    #{m.id} · {titles[m.stage]} · BO{m.best_of}
                </p>
                <h2 className="break-words text-xl font-bold">
                    {a} <span className="muted">vs</span> {b}
                </h2>
                <label>
                    Final score
                    <select required name="result" defaultValue="">
                        <option disabled value="">
                            Choose score
                        </option>
                        {options.map(o => (
                            <option key={o} value={o}>
                                {o}
                            </option>
                        ))}
                    </select>
                </label>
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

export function Bracket({ matches, names, event, readOnly = false }: Props) {
    const board = layout(matches);
    const viewport = useRef<HTMLDivElement>(null);
    const [zoom, setZoom] = useState(100);
    const [selected, setSelected] = useState<number | null>(null);
    const [highlight, setHighlight] = useState<number | null>(null);
    const current = selected == null ? null : board.nodes.get(selected)?.m;
    const scale = zoom / 100;
    const previous = useRef(scale);
    useLayoutEffect(() => {
        const view = viewport.current;
        const ratio = scale / previous.current;
        previous.current = scale;
        if (view && ratio !== 1) {
            view.scrollLeft *= ratio;
            view.scrollTop *= ratio;
        }
    }, [scale]);
    if (!board.nodes.size)
        return (
            <p className="muted p-6 text-center">Start playoffs to reveal the bracket.</p>
        );
    return (
        <section aria-label="Playoff bracket">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="flex flex-wrap gap-2">
                    {Object.keys(titles).map(stage => {
                        const first = board.headings
                            .filter(h => h.stage === stage)
                            .sort((a, b) => a.x - b.x)[0];
                        return (
                            first && (
                                <button
                                    type="button"
                                    className={styles.control}
                                    key={stage}
                                    onClick={() =>
                                        viewport.current?.scrollTo({
                                            left: (first.x - pad) * scale,
                                            top: (first.y - 10) * scale
                                        })
                                    }
                                >
                                    {titles[stage]}
                                </button>
                            )
                        );
                    })}
                </div>
                <div className="flex gap-1">
                    {[-1, 0, 1].map(step => (
                        <button
                            type="button"
                            key={step}
                            className={styles.control}
                            aria-label={
                                step === 0
                                    ? "Reset zoom"
                                    : step < 0
                                      ? "Zoom out"
                                      : "Zoom in"
                            }
                            disabled={
                                zoom + step * 15 < 40 || zoom + step * 15 > 160
                            }
                            onClick={() =>
                                setZoom(step ? zoom + step * 15 : 100)
                            }
                        >
                            {step === 0 ? zoom + "%" : step < 0 ? "−" : "+"}
                        </button>
                    ))}
                </div>
            </div>
            <div className="flex flex-wrap gap-x-4 px-4 pb-3 text-xs text-slate-300">
                <span>
                    {readOnly
                        ? "Scroll to explore · Times and scores update automatically"
                        : "Scroll to explore · Select a ready match to score"}
                </span>
                <span className="text-orange-300">┄ Loser drops</span>
            </div>
            <div
                ref={viewport}
                className={styles.viewport}
                tabIndex={0}
                role="region"
                aria-label="Scrollable matches"
            >
                <div
                    style={{
                        width: board.width * scale,
                        height: board.height * scale,
                        overflow: "hidden"
                    }}
                >
                    <div
                        className="relative origin-top-left"
                        style={{
                            width: board.width,
                            height: board.height,
                            transform: "scale(" + scale + ")"
                        }}
                    >
                        <svg
                            aria-hidden="true"
                            width={board.width}
                            height={board.height}
                            className="absolute inset-0"
                            fill="none"
                        >
                            {board.edges.map(e => {
                                const active =
                                    highlight === e.from || highlight === e.to;
                                return (
                                    <path
                                        key={e.to + e.side}
                                        d={e.d}
                                        stroke={
                                            e.drop
                                                ? "#ffab70"
                                                : e.done
                                                  ? "#adff57"
                                                  : "#8195bf"
                                        }
                                        strokeDasharray={
                                            e.drop ? "5 5" : undefined
                                        }
                                        strokeWidth={active ? 3 : 1.6}
                                        opacity={
                                            active
                                                ? 1
                                                : highlight != null
                                                  ? 0.15
                                                  : e.drop
                                                    ? 0.5
                                                    : 0.75
                                        }
                                    />
                                );
                            })}
                        </svg>
                        {board.headings.map(h => (
                            <h3
                                key={h.label}
                                className={styles.heading}
                                data-stage={h.stage}
                                style={{ left: h.x, top: h.y }}
                            >
                                {h.label}
                            </h3>
                        ))}
                        {Array.from(board.nodes.values(), ({ m, x, y }) => {
                            const Card =
                                m.ready && !readOnly ? "button" : "article";
                            return (
                                <Card
                                    key={m.id}
                                    className={styles.card}
                                    style={{ left: x, top: y, width }}
                                    onMouseEnter={() => setHighlight(m.id)}
                                    onMouseLeave={() => setHighlight(null)}
                                    onFocus={() => setHighlight(m.id)}
                                    onBlur={() => setHighlight(null)}
                                    onClick={
                                        m.ready && !readOnly
                                            ? () => setSelected(m.id)
                                            : undefined
                                    }
                                >
                                    <span className={styles.meta}>
                                        #{m.id} · BO{m.best_of}
                                        <span>
                                            {readOnly
                                                ? m.winner != null
                                                    ? "Final"
                                                    : m.ready
                                                      ? "Upcoming"
                                                      : "TBD"
                                                : m.ready
                                                  ? "Ready +"
                                                  : m.winner != null
                                                    ? "Finished"
                                                    : "Waiting"}
                                        </span>
                                    </span>
                                    {sides.map(side => {
                                        const [team, source, drop, score] =
                                            side === "a"
                                                ? ([
                                                      m.team_a,
                                                      m.source_a,
                                                      m.loser_a,
                                                      m.score_a
                                                  ] as const)
                                                : ([
                                                      m.team_b,
                                                      m.source_b,
                                                      m.loser_b,
                                                      m.score_b
                                                  ] as const);
                                        const won =
                                            team != null && team === m.winner;
                                        const origin =
                                            source == null
                                                ? ""
                                                : (drop ? "Loser" : "Winner") +
                                                  " of #" +
                                                  source;
                                        const name =
                                            team == null
                                                ? origin || "Bye"
                                                : names.get(team) ||
                                                  "Team " + team;
                                        return (
                                            <span
                                                key={side}
                                                className={styles.team}
                                                data-won={won}
                                                data-empty={team == null}
                                                title={
                                                    team != null && origin
                                                        ? name + " · " + origin
                                                        : name
                                                }
                                            >
                                                {drop && (
                                                    <span className="text-orange-300">
                                                        ↘
                                                    </span>
                                                )}
                                                <span className="truncate">
                                                    {name}
                                                </span>
                                                {won && (
                                                    <span aria-label="Winner">
                                                        ✓
                                                    </span>
                                                )}
                                                <b>{score ?? "–"}</b>
                                            </span>
                                        );
                                    })}
                                </Card>
                            );
                        })}
                    </div>
                </div>
            </div>
            {!readOnly && current?.ready && (
                <Score
                    m={current}
                    names={names}
                    event={event}
                    close={() => setSelected(null)}
                />
            )}
        </section>
    );
}
