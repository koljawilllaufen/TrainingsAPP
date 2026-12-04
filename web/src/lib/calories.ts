// Kalorienempfehlung für den Tag: Grundumsatz + Alltag + erledigtes Training + kleines Plus zum Zunehmen.

import type { Activity } from './types'

/** DEINE DATEN. Hier ändern, wenn sich etwas ändert. */
export const KOERPER = {
  groesseCm: 190,
  gewichtKg: 71,
  alter: 25,
  maennlich: true,
  /** Alltag ohne Sport: 1,3 = viel sitzen, 1,4 = Studium mit etwas Bewegung, 1,5 = viel auf den Beinen. */
  alltag: 1.4,
  /** Plus pro Tag zum leichten Zunehmen (kcal). */
  plus: 200,
}

export interface CalorieDay {
  grundumsatz: number
  alltag: number
  training: number
  einheiten: number
  plus: number
  gesamt: number
  /** Eiweiß in Gramm: 1,8 g pro kg Körpergewicht. */
  eiweissG: number
}

/** Grundumsatz nach Mifflin-St Jeor (kcal pro Tag). */
export function grundumsatz(k = KOERPER): number {
  return 10 * k.gewichtKg + 6.25 * k.groesseCm - 5 * k.alter + (k.maennlich ? 5 : -161)
}

/**
 * Garmin zählt bei einer Einheit auch die Kalorien, die du in der Zeit sowieso verbraucht hättest.
 * Die ziehen wir ab, damit sie nicht doppelt im Alltag und im Training stehen.
 */
export function trainingKcal(a: Pick<Activity, 'calories' | 'duration_s'>, bmr: number, alltag: number): number {
  if (!a.calories) return 0
  const sowieso = ((bmr * alltag) / 86400) * (a.duration_s ?? 0)
  return Math.max(0, a.calories - sowieso)
}

export function caloriesFor(activities: Activity[], date: string, k = KOERPER): CalorieDay {
  const bmr = grundumsatz(k)
  const heute = activities.filter((a) => a.local_date === date)
  const training = heute.reduce((s, a) => s + trainingKcal(a, bmr, k.alltag), 0)
  const alltag = bmr * (k.alltag - 1)
  const r = (x: number) => Math.round(x / 10) * 10
  return {
    grundumsatz: r(bmr),
    alltag: r(alltag),
    training: r(training),
    einheiten: heute.length,
    plus: k.plus,
    gesamt: r(bmr + alltag + training + k.plus),
    eiweissG: Math.round(k.gewichtKg * 1.8),
  }
}
