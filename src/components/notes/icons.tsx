import { Icon } from '../ui/Icons'
import type { IconProps } from '../ui/Icons'

/** Los iconos de Notas: van en su trozo, no en el de arranque. */

export const IconCompose = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12.5 4.75H7A2.25 2.25 0 0 0 4.75 7v10A2.25 2.25 0 0 0 7 19.25h10A2.25 2.25 0 0 0 19.25 17v-5.5" />
    <path d="M18.3 3.9a1.9 1.9 0 0 1 2.7 2.7l-7.7 7.7-3.4.8.8-3.4z" />
  </Icon>
)

/** Una chincheta de corcho: la nota queda arriba. (La de los lugares es otra.) */
export const IconTack = (props: IconProps) => (
  <Icon {...props}>
    <path d="M9 4h6l-.8 5.2 3 3.3v1.7H6.8v-1.7l3-3.3z" />
    <path d="M12 14.4V20" />
  </Icon>
)

export const IconFolder = (props: IconProps) => (
  <Icon {...props}>
    <path d="M3.75 7.5A1.75 1.75 0 0 1 5.5 5.75h3.9l2 2.25h7.1a1.75 1.75 0 0 1 1.75 1.75v7a1.75 1.75 0 0 1-1.75 1.75h-13a1.75 1.75 0 0 1-1.75-1.75z" />
  </Icon>
)

export const IconShare = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 14.5V3.75M8.25 7.25 12 3.5l3.75 3.75" />
    <path d="M8 10.5H6.5a1.5 1.5 0 0 0-1.5 1.5v7a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16" />
  </Icon>
)

export const IconChecklist = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="6" cy="7" r="2.5" />
    <path d="M12 7h8.5M12 17h8.5" />
    <path d="m3.7 17 1.7 1.8 3.2-3.6" />
  </Icon>
)

export const IconBullets = (props: IconProps) => (
  <Icon {...props}>
    <path d="M10 7h10.5M10 12h10.5M10 17h10.5" />
    <circle cx="5" cy="7" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="5" cy="12" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="5" cy="17" r="1.1" fill="currentColor" stroke="none" />
  </Icon>
)

export const IconDashes = (props: IconProps) => (
  <Icon {...props}>
    <path d="M10 7h10.5M10 12h10.5M10 17h10.5M3.5 7H6M3.5 12H6M3.5 17H6" />
  </Icon>
)

export const IconNumbers = (props: IconProps) => (
  <Icon {...props}>
    <path d="M10.5 7h10M10.5 12h10M10.5 17h10" />
    <path d="M4 5.6 5.3 5v4M3.9 15.1c.5-.9 2.4-.8 2.4.5 0 1.1-2.4 1.7-2.4 3.2h2.5" strokeWidth={1.4} />
  </Icon>
)

export const IconIndent = (props: IconProps) => (
  <Icon {...props}>
    <path d="M3.5 5.5h17M10.5 12h10M3.5 18.5h17M3.5 9.5 6.3 12l-2.8 2.5" />
  </Icon>
)

export const IconOutdent = (props: IconProps) => (
  <Icon {...props}>
    <path d="M3.5 5.5h17M10.5 12h10M3.5 18.5h17M6.3 9.5 3.5 12l2.8 2.5" />
  </Icon>
)

export const IconRedo = (props: IconProps) => (
  <Icon {...props}>
    <path d="m15 14 5-5-5-5" />
    <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
  </Icon>
)

export const IconLink = (props: IconProps) => (
  <Icon {...props}>
    <path d="M10 14.2a3.7 3.7 0 0 0 5.3 0l3.6-3.6a3.75 3.75 0 1 0-5.3-5.3l-1.4 1.4" />
    <path d="M14 9.8a3.7 3.7 0 0 0-5.3 0l-3.6 3.6a3.75 3.75 0 1 0 5.3 5.3l1.4-1.4" />
  </Icon>
)

export const IconQuote = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4.5 5v14" strokeWidth={2.4} />
    <path d="M9 7.5h11M9 12h11M9 16.5h6.5" />
  </Icon>
)

/** Rotulador: resaltar. */
export const IconMarker = (props: IconProps) => (
  <Icon {...props}>
    <path d="m9.5 13.5 7.8-8.6 2.8 2.5-7.8 8.6-3.4.9z" />
    <path d="M4 20h9" strokeWidth={2.4} />
  </Icon>
)

/** Una línea de la nota que pasa a ser tarea. */
export const IconToTask = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="8.5" cy="12" r="4.75" />
    <path d="m6.6 12 1.4 1.5 2.5-2.9" />
    <path d="M16 12h5M18.5 9.5v5" />
  </Icon>
)
