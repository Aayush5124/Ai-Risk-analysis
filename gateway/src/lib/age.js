/**
 * Age handling. Brackets use *corrected* age for preterm infants (born < 37 weeks gestation):
 *   corrected = chronological - (40 - gestational_weeks)
 * which is standard developmental-pediatrics practice up to ~24 months and prevents a
 * healthy preterm baby from being compared against term-born norms.
 */
const WEEK_MS = 7 * 24 * 3600 * 1000;

export function ageWeeks(dob, at = new Date(), gestationalWeeks = 40) {
  const chrono = (new Date(at).getTime() - new Date(dob).getTime()) / WEEK_MS;
  const correction = gestationalWeeks < 37 ? 40 - gestationalWeeks : 0;
  return {
    chronological: round2(chrono),
    corrected: round2(Math.max(0, chrono - correction)),
    correction_weeks: correction,
  };
}

export function bracket(weeks) {
  if (weeks < 13) return '0-3M';
  if (weeks < 26) return '3-6M';
  if (weeks < 39) return '6-9M';
  return '9-12M';
}

const round2 = (x) => Math.round(x * 100) / 100;
