import { DIVISIONS } from "../common/constants.js";
import { BD_LOCATIONS } from "./bd-locations.data.js";

/*
 * Exact service locations. Every area has a path code:
 *   division  "dhaka"
 *   district  "dhaka/gazipur"
 *   upazila   "dhaka/dhaka/mirpur-model"   (rural upazilas and the Dhaka / Chattogram city thanas)
 *
 * A worker's chosen areas are stored as searchable keys (WorkerProfile.serviceAreaKeys): each chosen code, plus
 * "~" + every ancestor of it ("~dhaka/dhaka", "~dhaka"), meaning "serves part of". A search for area L matches a
 * worker whose keys contain:
 *   - L itself or one of L's ancestors (the worker serves all of L, or a bigger area containing it), or
 *   - "~L" (the worker serves part of L: searching a district finds the workers of its thanas).
 * That is one GIN-indexed `hasSome` on the array (see searchKeys).
 */

export type Division = (typeof DIVISIONS)[number];

export type UpazilaNode = { slug: string; name: string; bn: string; kind: "upazila" | "thana" };
export type DistrictNode = { slug: string; name: string; bn: string; upazilas: UpazilaNode[] };
export type DivisionNode = { slug: string; name: string; bn: string; districts: DistrictNode[] };
export type LocationData = DivisionNode[];

export type AreaLevel = "division" | "district" | "upazila";
export type AreaInfo = { code: string; level: AreaLevel; name: string; bn: string; division: Division };

/** Longest allowed list of chosen areas per worker. */
export const MAX_SERVICE_AREAS = 30;
export const AREA_CODE_PATTERN = /^[a-z0-9-]{1,40}(\/[a-z0-9-]{1,40}){0,2}$/;

const INDEX = new Map<string, AreaInfo>();
for (const dv of BD_LOCATIONS) {
  const division = dv.name as Division;
  INDEX.set(dv.slug, { code: dv.slug, level: "division", name: dv.name, bn: dv.bn, division });
  for (const ds of dv.districts) {
    const dsCode = `${dv.slug}/${ds.slug}`;
    INDEX.set(dsCode, { code: dsCode, level: "district", name: ds.name, bn: ds.bn, division });
    for (const up of ds.upazilas) {
      const upCode = `${dsCode}/${up.slug}`;
      INDEX.set(upCode, { code: upCode, level: "upazila", name: up.name, bn: up.bn, division });
    }
  }
}
// The tree's division names must be the platform's divisions.
for (const d of DIVISIONS) if (!INDEX.has(divisionCode(d))) throw new Error(`Location data is missing division ${d}`);

export function areaInfo(code: string): AreaInfo | undefined {
  return INDEX.get(code);
}

export function isAreaCode(code: string): boolean {
  return INDEX.has(code);
}

/** "Dhaka" -> "dhaka". */
export function divisionCode(division: Division): string {
  return division.toLowerCase();
}

/** The code and its ancestors, broadest first: "dhaka/dhaka/x" -> ["dhaka", "dhaka/dhaka", "dhaka/dhaka/x"]. */
export function lineage(code: string): string[] {
  const parts = code.split("/");
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}

/**
 * Drops duplicates and any code already covered by a broader chosen code (choosing "dhaka" and "dhaka/gazipur" is
 * just "dhaka"). Unknown codes must be rejected before this (validation).
 */
export function normalizeAreas(codes: readonly string[]): string[] {
  const unique = [...new Set(codes)];
  return unique
    .filter((code) => !lineage(code).slice(0, -1).some((ancestor) => unique.includes(ancestor)))
    .sort();
}

/** What to store in serviceAreaKeys for the chosen areas. */
export function storageKeys(codes: readonly string[]): string[] {
  const keys = new Set<string>();
  for (const code of normalizeAreas(codes)) {
    keys.add(code);
    for (const ancestor of lineage(code).slice(0, -1)) keys.add(`~${ancestor}`);
  }
  return [...keys].sort();
}

/** The chosen areas back from stored keys. */
export function chosenAreas(keys: readonly string[]): string[] {
  return keys.filter((k) => !k.startsWith("~") && INDEX.has(k)).sort();
}

/** The divisions (names) the chosen areas lie in: WorkerProfile.serviceAreas. */
export function divisionsOf(codes: readonly string[]): Division[] {
  const set = new Set(codes.map((c) => INDEX.get(c)?.division).filter((d): d is Division => Boolean(d)));
  return DIVISIONS.filter((d) => set.has(d));
}

/** The `hasSome` list that finds every worker serving area `code` (all of it, or part of it). */
export function searchKeys(code: string): string[] {
  return [...lineage(code), `~${code}`];
}

/** Public projection of a worker's chosen areas, broadest first, with display names. */
export function publicAreas(keys: readonly string[]): { code: string; level: AreaLevel; name: string; bn: string }[] {
  return chosenAreas(keys)
    .map((code) => INDEX.get(code)!)
    .sort((a, b) => a.code.split("/").length - b.code.split("/").length || a.name.localeCompare(b.name))
    .map(({ code, level, name, bn }) => ({ code, level, name, bn }));
}

/** The code of a division or district by its English name ("Dhaka" -> "dhaka", "Gazipur" -> "dhaka/gazipur"). */
export function codeForPlaceName(name: string): string | undefined {
  const wanted = name.trim().toLowerCase();
  for (const info of INDEX.values()) {
    if (info.level !== "upazila" && info.name.toLowerCase() === wanted) return info.code;
  }
  return undefined;
}
