"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Match } from "../app/api";
import { Score } from "./game";
import styles from "./bracket.module.css";

type Stage = "upper" | "lower" | "final" | "reset";
type Node = { m: Match; stage: Stage; x: number; y: number };
type Feeder = { from: Match; slot: "a" | "b"; loser: boolean };
type Edge = {
    key: string;
    from: string;
    to: string;
    drop: boolean;
    done: boolean;
    d: string;
};

const width = 216,
    pitch = 300,
    row = 132,
    pad = 20;
const titles: Record<Stage, string> = {
    upper: "Upper",
    lower: "Lower",
    final: "Grand final",
    reset: "Bracket reset"
};
const stages = Object.keys(titles) as Stage[];
const sides = ["a", "b"] as const;

function layout(
    matches: Match[],
    stageOf: Map<string, Stage>,
    feeders: Map<string, Feeder[]>
) {
    const rounds = new Map<string, Match[]>();
    let last = 0;
    for (const m of matches) {
        const stage = stageOf.get(m.id)!;
        const key =
            stage === "upper" || stage === "lower"
                ? stage + m.round_number
                : stage;
        if (!rounds.has(key)) rounds.set(key, []);
        rounds.get(key)!.push(m);
        if (stage === "upper") last = Math.max(last, 2 * m.round_number - 1);
        if (stage === "lower") last = Math.max(last, m.round_number);
    }
    const depth = (stage: Stage) =>
        row *
        Math.max(
            0,
            ...Array.from(rounds.values(), r =>
                stageOf.get(r[0].id) === stage ? r.length : 0
            )
        );
    const upper = depth("upper"),
        lower = depth("lower");
    const gap = upper && lower ? 92 : 0;
    const height = Math.max(row, upper + gap + lower);
    const nodes = new Map<string, Node>();
    const headings: { x: number; y: number; label: string; stage: Stage }[] =
        [];
    let right = 0;
    for (const group of rounds.values()) {
        const stage = stageOf.get(group[0].id)!;
        const round = group[0].round_number;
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
            .sort((a, b) => a.match_number - b.match_number)
            .forEach((m, i) => {
                nodes.set(m.id, {
                    m,
                    stage,
                    x,
                    y: top + ((i + 0.5) * span) / group.length - 52
                });
            });
    }

    const edges: Edge[] = [];
    const tracks = new Map<number, number>();
    for (const { m, stage, x, y } of nodes.values()) {
        for (const feeder of feeders.get(m.id) ?? []) {
            const from = nodes.get(feeder.from.id);
            if (!from) continue;
            const side = feeder.slot;
            const drop = feeder.loser;
            const sx = from.x + width,
                sy =
                    from.y +
                    (stage === "reset" ? (drop ? 46 : 84) : drop ? 80 : 52);
            const ty = y + (side === "a" ? 46 : 84);
            let route = "H" + (x - 25) + " V" + ty;
            if (drop && stage === "lower") {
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
            } else if (stage === "reset") {
                route = "H" + (x - (drop ? 52 : 26)) + " V" + ty;
            } else if (x - from.x > pitch && from.stage === stage) {
                // A collapsed bye can skip occupied columns. Go around the outside.
                route =
                    "H" +
                    (sx + 66) +
                    " V" +
                    (stage === "upper" ? 6 : height + 60) +
                    " H" +
                    (x - 14) +
                    " V" +
                    ty;
            }
            edges.push({
                key: feeder.from.id + ":" + m.id + side,
                from: feeder.from.id,
                to: m.id,
                drop,
                done: feeder.from.status === "completed",
                d: "M" + sx + " " + sy + " " + route + " H" + x
            });
        }
    }
    return { nodes, edges, headings, width: right, height: height + 74 };
}

const DEFAULT_ZOOM = 55;

export function Bracket({
    matches,
    slug,
    tab = "bracket",
    readOnly = false
}: {
    matches: Match[];
    slug: string;
    tab?: "matches" | "bracket";
    readOnly?: boolean;
}) {
    const viewport = useRef<HTMLDivElement>(null);
    const [zoom, setZoom] = useState(DEFAULT_ZOOM);
    const [open, setOpen] = useState<Match | null>(null);
    const [highlight, setHighlight] = useState<string | null>(null);
    const scale = zoom / 100;
    const previous = useRef(scale);

    // Keep the same part of the bracket in view while zooming.
    useLayoutEffect(() => {
        const view = viewport.current;
        const ratio = scale / previous.current;
        previous.current = scale;
        if (view && ratio !== 1) {
            view.scrollLeft *= ratio;
            view.scrollTop *= ratio;
        }
    }, [scale]);

    const rows = matches.filter(m => !m.group && m.bracket);
    if (!rows.length)
        return (
            <p className="muted p-6 text-center">
                Start playoffs to reveal the bracket.
            </p>
        );

    const playable = (m: Match) =>
        !!m.team_a && !!m.team_b && m.status !== "completed";

    // The first grand final match is the final; any later ones are resets.
    const stageOf = new Map<string, Stage>();
    const finals = rows
        .filter(m => m.bracket === "grand_final")
        .sort(
            (a, b) =>
                a.round_number - b.round_number ||
                a.match_number - b.match_number
        );
    for (const m of rows)
        if (m.bracket !== "grand_final") stageOf.set(m.id, m.bracket as Stage);
    finals.forEach((m, i) => stageOf.set(m.id, i === 0 ? "final" : "reset"));

    /** Who feeds each slot of a match, so empty slots can read "Winner of #12". */
    const feeders = new Map<string, Feeder[]>();
    for (const m of rows) {
        const push = (target: string | null, slot: string, loser: boolean) => {
            if (!target) return;
            const list = feeders.get(target) ?? [];
            list.push({ from: m, slot: slot === "b" ? "b" : "a", loser });
            feeders.set(target, list);
        };
        push(m.next_match_winner, m.next_slot_winner, false);
        push(m.next_match_loser, m.next_slot_loser, true);
    }
    const feederFor = (m: Match, slot: "a" | "b") =>
        (feeders.get(m.id) ?? []).find(f => f.slot === slot);

    const board = layout(rows, stageOf, feeders);
    const current = open ? board.nodes.get(open.id)?.m : null;

    return (
        <section aria-label="Playoff bracket">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3">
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
                                setZoom(step ? zoom + step * 15 : DEFAULT_ZOOM)
                            }
                        >
                            {step === 0 ? zoom + "%" : step < 0 ? "−" : "+"}
                        </button>
                    ))}
                </div>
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
                                        key={e.key}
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
                            const ready = playable(m);
                            const done = m.status === "completed";
                            const Card =
                                ready && !readOnly ? "button" : "article";
                            return (
                                <Card
                                    key={m.id}
                                    className={styles.card}
                                    style={{ left: x, top: y, width }}
                                    aria-label={
                                        ready && !readOnly
                                            ? `Report result for match ${m.match_number}`
                                            : undefined
                                    }
                                    onMouseEnter={() => setHighlight(m.id)}
                                    onMouseLeave={() => setHighlight(null)}
                                    onFocus={() => setHighlight(m.id)}
                                    onBlur={() => setHighlight(null)}
                                    onClick={
                                        ready && !readOnly
                                            ? () => setOpen(m)
                                            : undefined
                                    }
                                >
                                    <span className={styles.meta}>
                                        #{m.match_number} · BO{m.best_of}
                                        <span>
                                            {m.status === "live"
                                                ? "Live"
                                                : readOnly
                                                  ? done
                                                      ? "Final"
                                                      : ready
                                                        ? "Upcoming"
                                                        : "TBD"
                                                  : ready
                                                    ? "Ready +"
                                                    : done
                                                      ? "Finished"
                                                      : "Waiting"}
                                        </span>
                                    </span>
                                    {sides.map(side => {
                                        const entry =
                                            side === "a" ? m.team_a : m.team_b;
                                        const score =
                                            side === "a"
                                                ? m.score_a
                                                : m.score_b;
                                        const feeder = feederFor(m, side);
                                        const drop = !!feeder?.loser;
                                        const won =
                                            !!entry && m.winner === entry.id;
                                        const origin = feeder
                                            ? (drop ? "Loser" : "Winner") +
                                              " of #" +
                                              feeder.from.match_number
                                            : "";
                                        const name = entry
                                            ? entry.name
                                            : origin || "TBD";
                                        return (
                                            <span
                                                key={side}
                                                className={styles.team}
                                                data-won={won}
                                                data-empty={!entry}
                                                title={
                                                    entry && origin
                                                        ? name + " · " + origin
                                                        : name
                                                }
                                            >
                                                {drop && (
                                                    <span className="text-warning">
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
                                                {entry && <b>{score}</b>}
                                            </span>
                                        );
                                    })}
                                </Card>
                            );
                        })}
                    </div>
                </div>
            </div>
            {open && current && (
                <Score
                    key={open.id + ":" + open.games.length}
                    m={open}
                    slug={slug}
                    tab={tab}
                    close={() => setOpen(null)}
                />
            )}
        </section>
    );
}
