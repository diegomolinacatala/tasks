// El estado de ejemplo de las capturas, como fichero del iPhone (`tasks-state.json`). Sin cestas
// compartidas ni calendario: sus claves son de mentira y en el simulador no hay eventos.
import { sampleState } from '../scripts/sample-state.mjs'

const [theme = 'auto', language = 'es'] = process.argv.slice(2)
const state = sampleState({ theme, language })
const settings = { ...state.settings, calendar: { ...state.settings.calendar, enabled: false } }
process.stdout.write(JSON.stringify({ ...state, baskets: [], settings, savedAt: Date.now() }))
