import type { NoteBlock, NoteLine } from '../../types'
import { byPosition, reuseBlocks, sameLine } from './model'

/**
 * Lo que llega de otro dispositivo mientras se escribe. `base` es lo último que vieron los dos, `local` lo que hay en el
 * editor (puede llevar un rato sin guardar) y `remote` lo recién llegado. Cada línea se queda con el cambio de quien la
 * tocó; si fueron los dos, con lo que se está escribiendo aquí. Entre borrar una línea y cambiarla, gana cambiarla.
 */
export function mergeBlocks(
  base: readonly NoteBlock[],
  local: readonly NoteLine[],
  remote: readonly NoteBlock[],
  writer?: string,
): readonly NoteBlock[] {
  const mine = reuseBlocks(base, local, writer)
  if (mine === base) return remote
  const before = new Map(base.map((block) => [block.id, block]))
  const ours = new Map(mine.map((block) => [block.id, block]))
  const theirs = new Set(remote.map((block) => block.id))
  const touched = (block: NoteBlock) => {
    const was = before.get(block.id)
    return !was || was.pos !== block.pos || !sameLine(was, block)
  }
  const kept = remote.flatMap((block) => {
    const my = ours.get(block.id)
    if (!my) return touched(block) ? [block] : []
    const was = before.get(block.id)
    const content = was && sameLine(was, my) ? block : my
    return [{ ...content, pos: was && was.pos === my.pos ? block.pos : my.pos }]
  })
  const added = mine.filter((block) => !theirs.has(block.id) && touched(block))
  return [...kept, ...added].sort(byPosition)
}
