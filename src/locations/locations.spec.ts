import { describe, expect, it } from "vitest";
import { DIVISIONS } from "../common/constants.js";
import { BD_LOCATIONS } from "./bd-locations.data.js";
import {
  areaInfo,
  chosenAreas,
  codeForPlaceName,
  divisionsOf,
  isAreaCode,
  normalizeAreas,
  publicAreas,
  searchKeys,
  storageKeys,
} from "./locations.js";

describe("location data", () => {
  it("has the 8 divisions, 64 districts and every upazila / city thana once", () => {
    expect(BD_LOCATIONS.map((d) => d.name).sort()).toEqual([...DIVISIONS].sort());
    expect(BD_LOCATIONS.flatMap((d) => d.districts)).toHaveLength(64);
    const upazilas = BD_LOCATIONS.flatMap((d) => d.districts.flatMap((x) => x.upazilas));
    expect(upazilas.length).toBeGreaterThanOrEqual(495 + 60);
    expect(areaInfo("dhaka/dhaka/mirpur-model")).toMatchObject({ level: "upazila", name: "Mirpur Model", division: "Dhaka" });
    expect(areaInfo("chattogram/chattogram/panchlaish")?.bn).toBe("পাঁচলাইশ");
    expect(isAreaCode("dhaka/nowhere")).toBe(false);
  });
});

describe("storage and search keys", () => {
  const worker = (codes: string[]) => storageKeys(codes);
  const finds = (keys: string[], area: string) => searchKeys(area).some((k) => keys.includes(k));

  it("a worker in one thana is found by the thana, its district and its division, not by a neighbour", () => {
    const keys = worker(["dhaka/dhaka/mirpur-model"]);
    expect(keys).toEqual(["dhaka/dhaka/mirpur-model", "~dhaka", "~dhaka/dhaka"]);
    expect(finds(keys, "dhaka/dhaka/mirpur-model")).toBe(true);
    expect(finds(keys, "dhaka/dhaka")).toBe(true);
    expect(finds(keys, "dhaka")).toBe(true);
    expect(finds(keys, "dhaka/dhaka/uttara-east")).toBe(false);
    expect(finds(keys, "dhaka/gazipur")).toBe(false);
  });

  it("a worker serving a whole district or division is found in every place inside it", () => {
    expect(finds(worker(["dhaka/gazipur"]), "dhaka/gazipur/kaliakair")).toBe(true);
    expect(finds(worker(["dhaka"]), "dhaka/dhaka/uttara-east")).toBe(true);
    expect(finds(worker(["dhaka"]), "sylhet")).toBe(false);
  });

  it("normalises the chosen areas and derives the divisions", () => {
    expect(normalizeAreas(["dhaka/gazipur", "dhaka", "dhaka", "sylhet/sylhet"])).toEqual(["dhaka", "sylhet/sylhet"]);
    expect(divisionsOf(["sylhet/sylhet", "dhaka/dhaka/banani"])).toEqual(["Dhaka", "Sylhet"]);
    expect(chosenAreas(storageKeys(["dhaka/dhaka/banani", "khulna"]))).toEqual(["dhaka/dhaka/banani", "khulna"]);
    expect(publicAreas(storageKeys(["dhaka/dhaka/banani", "khulna"]))).toEqual([
      { code: "khulna", level: "division", name: "Khulna", bn: "খুলনা" },
      { code: "dhaka/dhaka/banani", level: "upazila", name: "Banani", bn: "বনানী" },
    ]);
  });

  it("maps division and district names to codes", () => {
    expect(codeForPlaceName("Dhaka")).toBe("dhaka");
    expect(codeForPlaceName("Gazipur")).toBe("dhaka/gazipur");
    expect(codeForPlaceName("Narnia")).toBeUndefined();
  });
});
