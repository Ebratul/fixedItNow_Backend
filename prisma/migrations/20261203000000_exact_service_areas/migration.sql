-- Exact service locations (division / district / upazila or city thana) and labelled sample profiles.
-- Additive only: the code already deployed ignores both columns, so this can run before the new code ships.

-- AlterTable
ALTER TABLE "worker_profile" ADD COLUMN     "isSample" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "serviceAreaKeys" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Existing profiles serve whole divisions: their keys are the division slugs ("Dhaka" -> "dhaka"). Only real
-- division names are converted (some demo rows also list districts such as "Gazipur"; their division is listed too).
UPDATE "worker_profile"
SET "serviceAreaKeys" = ARRAY(
  SELECT DISTINCT lower(area) FROM unnest("serviceAreas") AS area
  WHERE area IN ('Dhaka', 'Chattogram', 'Rajshahi', 'Khulna', 'Barishal', 'Sylhet', 'Rangpur', 'Mymensingh')
)
WHERE cardinality("serviceAreas") > 0;

-- CreateIndex
CREATE INDEX "worker_profile_serviceAreaKeys_idx" ON "worker_profile" USING GIN ("serviceAreaKeys");
