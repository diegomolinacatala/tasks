import type { Invitation } from '../../lib/sync/links'

/**
 * La invitación vigente de cada cesta en este dispositivo: se reutiliza hasta un día antes de caducar, porque el
 * servidor admite pocas vivas y cada una es un enlace más suelto. Echar a alguien las anula todas, también desde otro
 * dispositivo, y aquí nadie lo dice: por eso va con quién estaba. Si falta alguien (o se fue por su cuenta, que no se
 * distingue), se pide otra.
 */
interface Kept {
  invitation?: Invitation
  /** Cuándo se pidió (epoch ms). */
  at?: number
  members?: string[]
}

const KEY = (id: string) => `tasks:invite:${id}`
const REUSE_MS = 6 * 24 * 60 * 60 * 1000

function read(id: string): Kept | null {
  try {
    return JSON.parse(localStorage.getItem(KEY(id)) ?? 'null') as Kept | null
  } catch {
    return null
  }
}

/** `members`: los ids de quienes están en la cesta. */
export function keepInvite(id: string, invitation: Invitation, members: readonly string[], at: number): void {
  try {
    localStorage.setItem(KEY(id), JSON.stringify({ invitation, at, members }))
  } catch {
    // Sin almacenamiento se pide otra la próxima vez.
  }
}

export function forgetInvite(id: string): void {
  try {
    localStorage.removeItem(KEY(id))
  } catch {
    // Nada que borrar.
  }
}

/** La que sigue valiendo, si la hay. `present`: quién está ahora; vacío si no se ha podido leer (nunca está vacía). */
export function keptInvite(id: string, present: readonly string[], now: number): Invitation | null {
  const kept = read(id)
  if (!kept?.invitation || typeof kept.at !== 'number' || now - kept.at > REUSE_MS || kept.invitation.room !== id) return null
  if (!present.length) return kept.invitation
  const before = Array.isArray(kept.members) ? kept.members : []
  if (!before.length || before.some((member) => !present.includes(member))) {
    forgetInvite(id)
    return null
  }
  // Quien ha entrado después también cuenta: si lo echan, esta tampoco valdrá.
  keepInvite(id, kept.invitation, present, kept.at)
  return kept.invitation
}
