import { Card } from '../components/ui'
import { caloriesFor } from '../lib/calories'
import type { Activity } from '../lib/types'

/** Wie viel heute essen: Grundumsatz, Alltag, erledigtes Training und ein kleines Plus zum Zunehmen. */
export function CaloriesCard({ activities, today }: { activities: Activity[]; today: string }) {
  const c = caloriesFor(activities, today)
  const rows: [string, string][] = [
    ['Grundumsatz', `${c.grundumsatz} kcal`],
    ['Alltag', `${c.alltag} kcal`],
    [c.einheiten ? `Training (${c.einheiten} ${c.einheiten === 1 ? 'Einheit' : 'Einheiten'})` : 'Training (noch keins)', `${c.training} kcal`],
    ['Plus zum Zunehmen', `${c.plus} kcal`],
  ]
  return (
    <Card title="Essen heute" subtitle="Empfehlung inkl. erledigtem Training" action={<span className="text-[17px] font-semibold">{c.gesamt.toLocaleString('de-DE')} kcal</span>}>
      <div className="space-y-1.5 text-sm">
        {rows.map(([l, v]) => (
          <div key={l} className="flex justify-between gap-3">
            <span className="text-ink-2">{l}</span>
            <span className="font-medium tabular-nums">{v}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-ink-2">
        Davon etwa {c.eiweissG} g Eiweiß. Trainierst du heute noch, steigt der Wert nach dem nächsten Sync.
      </p>
    </Card>
  )
}
