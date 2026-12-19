// Neue Schwelle, gleicher Plan: Nur die Zieltempos künftiger Einheiten ändern sich. Tage, Art der Einheit,
// Phasen, Entlastungswochen und Kilometer bleiben. Dazu ein Vorschlag aus deinen eigenen harten Einheiten.

import { analysisFor } from './analyze'
import { addDays, mondayOf } from './dates'
import { fmtPace, pacesFor, paceSchedule } from './generate'
import type { EventType, PlanWorkout, RaceEvent, Step, WorkStep } from './types'
import type { Activity } from '../types'

const flat = (xs: Step[]): WorkStep[] => xs.flatMap((s) => (s.type === 'repeat' ? s.steps : [s]))

/** Schwelle, mit der eine Einheit gerechnet ist: aus ihrem lockeren Abschnitt (fester Abstand zur Schwelle). */
function impliedThreshold(w: PlanWorkout, type: EventType): number | null {
  const unit = pacesFor(type, 1)
  if (!unit || !w.steps) return null
  const s = flat(w.steps).find((x) => x.pace != null && x.pace_slow != null)
  return s ? s.pace! / (unit.easy[0] / unit.threshold) : null
}

/**
 * Rechnet die Tempos aller künftigen geplanten Einheiten eines Rennens auf die neue Schwelle um.
 * Die Steigerung bis zum Ziel bleibt: Woche für Woche geht es von der neuen Schwelle zum Ziel.
 * Das Wettkampftempo (Zielzeit) bleibt unverändert.
 */
export function retunePaces(all: PlanWorkout[], event: RaceEvent, newThreshold: number, today: string): PlanWorkout[] {
  const future = all
    .filter((w) => w.event_id === event.id && w.date > today && w.status === 'planned' && w.sport === 'run' && w.steps?.length)
    .sort((a, b) => a.date.localeCompare(b.date))
  if (!future.length) return []
  // Bisherige Schwelle je Woche, aus den lockeren Abschnitten der Woche.
  const oldByWeek = new Map<string, number>()
  for (const w of future) {
    const t = impliedThreshold(w, event.type)
    const m = mondayOf(w.date)
    if (t && !oldByWeek.has(m)) oldByWeek.set(m, t)
  }
  const weeks = [...new Set(future.map((w) => mondayOf(w.date)))].sort()
  const buildWeeks = future.filter((w) => w.phase !== 'taper').map((w) => mondayOf(w.date))
  const schedule = paceSchedule(event.type, event.goal_time_s, newThreshold, new Set(buildWeeks).size)
  const goalRace = pacesFor(event.type, event.goal_time_s)?.race ?? null
  const first = mondayOf(addDays(today, 1))
  let lastOld: number | null = null
  const ratioFor = new Map<string, number>()
  for (const m of weeks) {
    const old: number | null = oldByWeek.get(m) ?? lastOld
    if (old) lastOld = old
    const idx = Math.round((Date.parse(m) - Date.parse(first)) / (7 * 86400_000))
    const target = schedule(Math.max(0, idx))?.threshold
    if (old && target) ratioFor.set(m, target / old)
  }

  const changed: PlanWorkout[] = []
  for (const w of future) {
    const r = ratioFor.get(mondayOf(w.date))
    if (!r || Math.abs(r - 1) < 0.002) continue
    const scale = (p: number) => (goalRace && Math.abs(p - goalRace) <= 1 ? p : Math.round(p * r))
    const steps = w.steps!.map((s) =>
      s.type === 'repeat'
        ? { ...s, steps: s.steps.map((c) => (c.pace ? { ...c, pace: scale(c.pace), ...(c.pace_slow ? { pace_slow: scale(c.pace_slow) } : {}) } : c)) }
        : s.pace
          ? { ...s, pace: scale(s.pace), ...(s.pace_slow ? { pace_slow: scale(s.pace_slow) } : {}) }
          : s,
    )
    // Tempoangaben in der Beschreibung mitziehen (Bereiche zuerst, dann einzelne Tempos).
    let description = w.description ?? null
    if (description) {
      const before = flat(w.steps!)
      const after = flat(steps)
      const pairs: [string, string][] = []
      before.forEach((s, i) => {
        const n = after[i]
        if (!s.pace || !n.pace || s.pace === n.pace) return
        if (s.pace_slow && n.pace_slow) pairs.push([`${fmtPace(s.pace_slow)}–${fmtPace(s.pace)}/km`, `${fmtPace(n.pace_slow)}–${fmtPace(n.pace)}/km`])
        pairs.push([`${fmtPace(s.pace)}/km`, `${fmtPace(n.pace)}/km`])
      })
      for (const [from, to] of pairs) description = description.split(from).join(to)
    }
    changed.push({ ...w, steps, description })
  }
  return changed
}

export const RETUNE_STEP = 5
const HARD_KINDS = ['tempo', 'intervals', 'race_pace', 'fartlek']

export interface ThresholdSuggestion {
  /** Neue Schwelle in s/km. */
  pace: number
  direction: 'faster' | 'slower'
  reasons: string[]
}

/**
 * Vorschlag aus deinen harten Einheiten der letzten 3 Wochen: deine Bewertung, sonst die automatische
 * Auswertung (Anstrengung, Puls-Zonen, Trainingseffekt), dazu ob du schneller warst als geplant.
 * Mindestens 2 klare Signale in eine Richtung und keins dagegen.
 */
export function suggestThreshold(workouts: PlanWorkout[], activities: Activity[] | undefined, current: number, today: string): ThresholdSuggestion | null {
  const since = addDays(today, -21)
  const hard = workouts.filter((w) => w.sport === 'run' && HARD_KINDS.includes(w.kind) && w.status === 'done' && w.date >= since && w.date <= today)
  let easy = 0
  let tough = 0
  const reasons: string[] = []
  for (const w of hard) {
    const a = w.activity_id != null ? activities?.find((x) => x.id === w.activity_id) : undefined
    const verdict = w.feedback ?? analysisFor(w, activities)?.verdict ?? null
    const plannedPace = w.duration_min && w.distance_km ? (w.duration_min * 60) / w.distance_km : null
    const actualPace = a?.avg_speed_mps ? 1000 / a.avg_speed_mps : a?.distance_m && a.duration_s ? (a.duration_s / a.distance_m) * 1000 : null
    const faster = plannedPace && actualPace ? actualPace < plannedPace * 0.97 : false
    const label = `${w.title} am ${w.date.slice(8, 10)}.${w.date.slice(5, 7)}.`
    if (verdict === 'hard') {
      tough++
      reasons.push(`${label}: zu hart.`)
    } else if (verdict === 'easy' || faster) {
      easy++
      reasons.push(`${label}: ${verdict === 'easy' ? 'zu leicht' : 'passend bewertet'}${faster ? `, schneller gelaufen als geplant (${fmtPace(actualPace!)} statt ${fmtPace(plannedPace!)}/km im Schnitt)` : ''}.`)
    }
  }
  if (easy >= 2 && tough === 0) return { pace: current - RETUNE_STEP, direction: 'faster', reasons }
  if (tough >= 2 && easy === 0) return { pace: current + RETUNE_STEP, direction: 'slower', reasons }
  return null
}

/** Frühester Tag je Rennen im Plan: ursprünglicher Planstart, damit die Phasen beim Neurechnen bleiben. */
export function planStarts(workouts: PlanWorkout[]): Map<string, string> {
  const m = new Map<string, string>()
  for (const w of workouts) if (!m.has(w.event_id) || w.date < m.get(w.event_id)!) m.set(w.event_id, w.date)
  return m
}
