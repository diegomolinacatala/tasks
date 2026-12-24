import { useState } from 'react'
import { toHref } from '../../lib/notes/links'
import { useCopy } from '../../state/LanguageProvider'
import { SettingsSheetTitle } from '../settings/SettingsRow'
import { Sheet } from '../ui/Sheet'

const COPY = {
  es: { title: 'Enlace', address: 'Dirección', text: 'Texto', textHint: 'Lo que se lee en la nota', save: 'Enlazar', remove: 'Quitar el enlace', bad: 'Esa dirección no parece válida.' },
  en: { title: 'Link', address: 'Address', text: 'Text', textHint: 'What the note shows', save: 'Link', remove: 'Remove link', bad: 'That address doesn’t look right.' },
} as const

interface LinkSheetProps {
  open: boolean
  href: string | null
  text: string
  /** `null` quita el enlace. */
  onSave: (href: string | null, text: string) => void
  onClose: () => void
}

/** Poner, cambiar o quitar el enlace de un trozo de la nota. */
export function LinkSheet({ open, href, text, onSave, onClose }: LinkSheetProps) {
  const copy = useCopy(COPY)
  const [address, setAddress] = useState((href ?? '').replace(/^mailto:/i, ''))
  const [label, setLabel] = useState(text)
  const [tried, setTried] = useState(false)
  const target = toHref(address)

  return (
    <Sheet open={open} onClose={onClose} title={copy.title} screen="note-link" className="sheet--over">
      <SettingsSheetTitle>{copy.title}</SettingsSheetTitle>
      {/* `noValidate`: el navegador rechazaría «lisboa.pt» por no llevar https, y eso se lo pone `toHref` */}
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (target) onSave(target, label)
          else setTried(true)
        }}
      >
        <label className="link-label" htmlFor="note-link-href">
          {copy.address}
        </label>
        <input
          id="note-link-href"
          className="link-field"
          type="url"
          inputMode="url"
          value={address}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          placeholder="tasks.app"
          autoFocus
          aria-invalid={tried && !target}
          onChange={(event) => setAddress(event.target.value)}
        />
        {tried && !target && (
          <p className="sheet__note" role="alert">
            {copy.bad}
          </p>
        )}
        <label className="link-label" htmlFor="note-link-text">
          {copy.text}
        </label>
        <input id="note-link-text" className="link-field" value={label} placeholder={copy.textHint} autoComplete="off" onChange={(event) => setLabel(event.target.value)} />
        <button type="submit" className="sheet__primary" disabled={!address.trim()}>
          {copy.save}
        </button>
        {href && (
          <button type="button" className="sheet__row sheet__row--danger" onClick={() => onSave(null, label)}>
            {copy.remove}
          </button>
        )}
      </form>
    </Sheet>
  )
}
