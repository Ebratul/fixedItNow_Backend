/**
 * Adds 50 labelled SAMPLE professionals, spread over Bangladesh with exact service areas (division, district or
 * upazila / city thana), so the directory and its location search can be tried on a fresh site.
 *
 *   npm run samples:seed                         # the database in .env (refuses a non-local host)
 *   npm run samples:seed -- --allow-remote       # e.g. the production database, on purpose
 *   DOTENV_CONFIG_PATH=.env.perf npm run samples:seed
 *
 * What a sample is, and is not:
 *   - WorkerProfile.isSample = true: the web app shows "Sample profile" (never "Verified") and a notice on the profile;
 *     the API refuses bookings (SAMPLE_PROFILE), and they have no working hours.
 *   - Users at @sample.fixeditnow.test with no password or sign-in account: nobody can log in as them.
 *   - No reviews or ratings, no bookings, no payments: nothing invented beyond the profile itself.
 *   - Deterministic (seeded): the same 50 every time. Remove them all with `npm run samples:clean`.
 */
import { randomBytes } from "node:crypto";
import type { PricingModel } from "../src/generated/prisma/enums.js";
import { BD_LOCATIONS } from "../src/locations/bd-locations.data.js";
import { divisionsOf, storageKeys } from "../src/locations/locations.js";
import { createScriptClient } from "./db.js";
import { guardDatabase, parseArgs } from "./perf-common.js";

export const SAMPLE_EMAIL_DOMAIN = "sample.fixeditnow.test";
const COUNT = 50;

// mulberry32: a small seeded generator, so the samples are reproducible.
let seed = 20261203;
function rand() {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const pick = <T,>(items: readonly T[]) => items[Math.floor(rand() * items.length)]!;
const step = (min: number, max: number, by: number) => Math.round(int(min, max) / by) * by;

const MALE = ["Rahim", "Karim", "Jamal", "Shafiq", "Rubel", "Tanvir", "Arif", "Sohel", "Imran", "Hasan", "Mahmud", "Rakib", "Nayeem", "Fahim", "Habib", "Kamal", "Faruk", "Shahin", "Monir", "Jahid", "Tareq", "Anis", "Delwar", "Emon", "Faisal", "Golam", "Ibrahim", "Kawsar", "Liton", "Masud", "Nasir", "Parvez", "Rasel", "Sabbir", "Tuhin", "Zahid"];
const FEMALE = ["Nusrat", "Fatema", "Ayesha", "Sumaiya", "Tahmina", "Shirin", "Rokeya", "Nasrin", "Farzana", "Sadia", "Lamia", "Nadia", "Rumana", "Sharmin", "Tania", "Afsana", "Dilruba", "Habiba", "Jesmin", "Maliha", "Nabila", "Rehana", "Sabrina", "Tasnim"];
const SURNAMES = ["Ahmed", "Hossain", "Rahman", "Islam", "Khan", "Chowdhury", "Uddin", "Mia", "Akter", "Sarkar", "Talukder", "Bhuiyan", "Sheikh", "Mollah", "Haque", "Alam", "Kabir", "Siddique", "Roy", "Das", "Barua", "Majumder", "Hasan", "Mondal", "Paul", "Saha"];

/** Per category: what the professional says about the work, and realistic starting prices (taka). */
const TRADES: Record<string, { headlines: string[]; work: string; prices: [PricingModel, number, number][] }> = {
  electrical: { headlines: ["House wiring and fan, light & switch repair", "Licensed electrician for homes and shops", "Electrical fault finding and new wiring"], work: "house wiring, switchboards, fans, lights and fault finding", prices: [["FIXED", 300, 900], ["HOURLY", 300, 600]] },
  plumbing: { headlines: ["Leak repair, pipes and bathroom fittings", "Plumber for taps, basins, commodes and tanks", "Water line and drainage specialist"], work: "leaks, pipes, taps, basins, commodes and water tanks", prices: [["FIXED", 350, 1200], ["HOURLY", 300, 600]] },
  "ac-repair": { headlines: ["AC servicing, gas refill and installation", "Split AC repair and servicing", "Air conditioner installation and maintenance"], work: "AC servicing, gas refill, installation and repair", prices: [["FIXED", 800, 2200], ["QUOTE", 0, 0]] },
  "home-cleaning": { headlines: ["Deep cleaning for flats and offices", "Kitchen, bathroom and sofa cleaning", "Move-in / move-out home cleaning"], work: "deep cleaning of homes, kitchens, bathrooms and sofas", prices: [["FIXED", 1500, 5000]] },
  "appliance-repair": { headlines: ["Fridge, washing machine and oven repair", "Home appliance repair at your door", "Refrigerator and microwave repair"], work: "fridges, washing machines, ovens, microwaves and geysers", prices: [["FIXED", 500, 1500], ["QUOTE", 0, 0]] },
  painting: { headlines: ["Interior and exterior painting", "Wall painting, putty and polish", "Home and office painter"], work: "interior and exterior painting, putty and wall finishing", prices: [["QUOTE", 0, 0], ["FIXED", 2500, 8000]] },
  carpentry: { headlines: ["Furniture repair, doors and cabinets", "Carpenter for woodwork and fittings", "Kitchen cabinet and door repair"], work: "furniture repair, doors, cabinets and woodwork", prices: [["HOURLY", 400, 800], ["FIXED", 600, 2500]] },
  "moving-shifting": { headlines: ["House and office shifting with packing", "Movers with covered van and packing", "Safe home relocation in the city"], work: "packing, loading and house or office shifting", prices: [["QUOTE", 0, 0], ["FIXED", 5000, 15000]] },
  "pest-control": { headlines: ["Cockroach, termite and rodent control", "Pest control for homes and restaurants", "Termite and bed bug treatment"], work: "cockroach, termite, rodent and bed bug control", prices: [["FIXED", 1500, 4000]] },
  "computer-it": { headlines: ["Laptop, desktop and network support", "Computer repair, Windows and Wi-Fi setup", "Home and office IT support"], work: "laptop and desktop repair, Windows installs, Wi-Fi and printers", prices: [["HOURLY", 300, 800], ["FIXED", 500, 1500]] },
};

/** How many samples per division (roughly by population), and the districts to favour in each. */
const PLAN: [string, number, string[]][] = [
  ["dhaka", 16, ["dhaka", "dhaka", "dhaka", "dhaka", "gazipur", "narayanganj", "tangail", "narsingdi"]],
  ["chattogram", 10, ["chattogram", "chattogram", "chattogram", "cumilla", "coxs-bazar", "noakhali", "feni"]],
  ["rajshahi", 5, ["rajshahi", "bogura", "pabna", "sirajganj"]],
  ["khulna", 5, ["khulna", "jashore", "kushtia", "satkhira"]],
  ["sylhet", 4, ["sylhet", "moulvibazar", "habiganj"]],
  ["rangpur", 4, ["rangpur", "dinajpur", "kurigram"]],
  ["barishal", 3, ["barishal", "patuakhali", "bhola"]],
  ["mymensingh", 3, ["mymensingh", "jamalpur", "netrakona"]],
];

/** The city thanas people search most; samples in the two big cities favour them. */
const POPULAR: Record<string, string[]> = {
  "dhaka/dhaka": ["mirpur-model", "uttara-east", "uttara-west", "dhanmondi", "gulshan", "mohammadpur", "badda", "banani", "khilgaon", "motijheel", "pallabi", "tejgaon"],
  "chattogram/chattogram": ["panchlaish", "double-mooring", "halishahar", "khulshi", "chandgaon", "kotwali"],
};

/** The first samples of the two big cities are pinned to the areas people search most, so each has someone. */
const PINNED: Record<string, string[][]> = {
  dhaka: [
    ["dhaka/dhaka/mirpur-model", "dhaka/dhaka/pallabi"], ["dhaka/dhaka/uttara-east", "dhaka/dhaka/uttara-west"],
    ["dhaka/dhaka/dhanmondi"], ["dhaka/dhaka/gulshan", "dhaka/dhaka/banani"], ["dhaka/dhaka/mohammadpur"],
    ["dhaka/dhaka/mirpur-model"], ["dhaka/dhaka/badda"], ["dhaka/dhaka/khilgaon"], ["dhaka/dhaka/motijheel"],
    ["dhaka/dhaka/dhanmondi", "dhaka/dhaka/mohammadpur"],
  ],
  chattogram: [
    ["chattogram/chattogram/panchlaish"], ["chattogram/chattogram/double-mooring", "chattogram/chattogram/halishahar"],
    ["chattogram/chattogram/khulshi"], ["chattogram/chattogram/chandgaon"],
  ],
};

/** 1-2 exact areas for one sample in `divisionSlug`: mostly a thana/upazila, sometimes a district or the division. */
function areasFor(divisionSlug: string, districts: string[]): string[] {
  const dv = BD_LOCATIONS.find((d) => d.slug === divisionSlug)!;
  const ds = dv.districts.find((d) => d.slug === pick(districts)) ?? pick(dv.districts);
  const roll = rand();
  if (roll < 0.15) return [dv.slug];
  if (roll < 0.4) return [`${dv.slug}/${ds.slug}`];
  // City thanas first where they exist (that is where most people search).
  const thanas = ds.upazilas.filter((u) => u.kind === "thana");
  const popular = POPULAR[`${dv.slug}/${ds.slug}`];
  const favourites = popular ? thanas.filter((u) => popular.includes(u.slug)) : [];
  const pool = favourites.length && rand() < 0.75 ? favourites : thanas.length && rand() < 0.8 ? thanas : ds.upazilas;
  const first = pick(pool);
  const areas = [`${dv.slug}/${ds.slug}/${first.slug}`];
  if (rand() < 0.5) {
    const second = pick(pool.filter((u) => u.slug !== first.slug));
    if (second) areas.push(`${dv.slug}/${ds.slug}/${second.slug}`);
  }
  return areas;
}

function areaNames(codes: string[]): string {
  return codes
    .map((code) => {
      const [dvSlug, dsSlug, upSlug] = code.split("/");
      const dv = BD_LOCATIONS.find((d) => d.slug === dvSlug)!;
      const ds = dsSlug ? dv.districts.find((d) => d.slug === dsSlug) : undefined;
      const up = upSlug ? ds?.upazilas.find((u) => u.slug === upSlug) : undefined;
      return up ? `${up.name} (${ds!.name})` : ds ? `all of ${ds.name} district` : `all of ${dv.name} division`;
    })
    .join(" and ");
}

async function main() {
  const args = parseArgs();
  const host = guardDatabase(args, "add sample professionals");
  const prisma = createScriptClient();
  try {
    const existing = await prisma.user.count({ where: { email: { endsWith: `@${SAMPLE_EMAIL_DOMAIN}` } } });
    if (existing > 0) {
      console.error(`${existing} sample users already exist on ${host}. Run "npm run samples:clean" first to recreate them.`);
      process.exitCode = 1;
      return;
    }
    const categories = await prisma.serviceCategory.findMany({ where: { isActive: true, slug: { in: Object.keys(TRADES) } }, select: { id: true, slug: true, name: true } });
    if (categories.length === 0) throw new Error("No active service categories found: run the normal seed first.");

    const now = Date.now();
    const DAY = 86_400_000;
    let n = 0;
    const summary: Record<string, number> = {};
    await prisma.$transaction(
      async (tx) => {
        for (const [divisionSlug, count, districts] of PLAN) {
          for (let i = 0; i < count; i++) {
            n++;
            const female = rand() < 0.35;
            const name = `${pick(female ? FEMALE : MALE)} ${pick(SURNAMES)}`;
            const codes = PINNED[divisionSlug]?.[i] ?? areasFor(divisionSlug, districts);
            const chosen = [...new Set([pick(categories), ...(rand() < 0.4 ? [pick(categories)] : [])])];
            const main = TRADES[chosen[0]!.slug]!;
            const services = chosen.map((c) => {
              const [model, min, max] = pick(TRADES[c.slug]!.prices);
              return { categoryId: c.id, pricingModel: model, basePriceBdt: model === "QUOTE" ? null : step(min, max, 50), pricingNotes: model === "QUOTE" ? "Price after inspection." : null };
            });
            const priced = services.flatMap((s) => (s.basePriceBdt === null ? [] : [s.basePriceBdt]));
            const years = int(2, 22);
            const joined = now - int(30, 300) * DAY;
            await tx.user.create({
              data: {
                // Better Auth style id (the API's AuthIdPipe accepts [A-Za-z0-9_-]{8,64}).
                id: randomBytes(16).toString("base64url"),
                name,
                email: `sample.${String(n).padStart(2, "0")}@${SAMPLE_EMAIL_DOMAIN}`,
                emailVerified: true,
                createdAt: new Date(joined),
                workerProfile: {
                  create: {
                    isSample: true,
                    onboardingStatus: "SUBMITTED",
                    onboardingStep: 5,
                    displayName: name,
                    headline: pick(main.headlines),
                    bio: `Sample profile. ${years} years of experience with ${main.work}. Works in ${areaNames(codes)}.`,
                    experienceYears: years,
                    languages: rand() < 0.5 ? ["Bangla", "English"] : ["Bangla"],
                    serviceAreas: divisionsOf(codes),
                    serviceAreaKeys: storageKeys(codes),
                    submittedAt: new Date(joined + 2 * DAY),
                    verificationStatus: "VERIFIED",
                    reviewedAt: new Date(joined + 3 * DAY),
                    slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${randomBytes(4).toString("hex")}`,
                    publishedAt: new Date(joined + 4 * DAY),
                    startingPriceBdt: priced.length ? Math.min(...priced) : null,
                    services: { create: services },
                  },
                },
              },
            });
            summary[divisionSlug] = (summary[divisionSlug] ?? 0) + 1;
          }
        }
      },
      { timeout: 120_000 },
    );
    console.log(`Added ${n} sample professionals on ${host}:`, summary);
  } finally {
    await prisma.$disconnect();
  }
}

await main();
