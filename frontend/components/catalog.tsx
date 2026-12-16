"use client";

/**
 * Kept for compatibility only.
 *
 * The Django API has no global team/player catalog: squads are registered per
 * tournament as entries, so the screens that used this module were replaced by
 * `components/roster.tsx` (registered squads) and `components/editor.tsx`
 * (the shared modal). Nothing imports this file any more.
 */
export { Editor } from "./editor";
