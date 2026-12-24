/**
 * Los campos de un panel abierto sobre algo que también puede cambiar desde fuera (otro dispositivo vinculado).
 * Mientras uno no se toca enseña lo guardado, también lo que llegue; en cuanto se cambia, manda lo de aquí. Y solo
 * se guarda lo cambiado, comparado con lo que se vio y no con lo que hay ahora: si no, cerrar el panel sin haber
 * tocado nada devolvería el nombre viejo.
 */
export interface LiveEdit<T extends object> {
  /** Lo guardado de lo que partía cada campo. */
  seen: T
  /** Lo que se ve en el panel. */
  value: T
}

/** Son textos, números o listas y objetos pequeños: iguales si dicen lo mismo. */
const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b)

/** De `source`, solo los campos que cumplen `keep`. */
function only<T extends object>(source: T, keep: (key: keyof T) => boolean): Partial<T> {
  const keys = (Object.keys(source) as (keyof T)[]).filter(keep)
  return Object.fromEntries(keys.map((key) => [key, source[key]])) as Partial<T>
}

export const startEdit = <T extends object>(saved: T): LiveEdit<T> => ({ seen: saved, value: saved })

/** Se cambia algo en el panel. */
export const edited = <T extends object>(edit: LiveEdit<T>, patch: Partial<NoInfer<T>>): LiveEdit<T> => ({
  ...edit,
  value: { ...edit.value, ...patch },
})

/** Se ha guardado: vuelve a ser un campo sin tocar. */
export const settled = <T extends object>(edit: LiveEdit<T>, patch: Partial<NoInfer<T>>): LiveEdit<T> => ({
  seen: { ...edit.seen, ...patch },
  value: { ...edit.value, ...patch },
})

/** Ha cambiado lo guardado: lo enseñan los campos sin tocar. */
export function followed<T extends object>(edit: LiveEdit<T>, saved: NoInfer<T>): LiveEdit<T> {
  const news = only(saved, (key) => !same(saved[key], edit.seen[key]) && same(edit.value[key], edit.seen[key]))
  return Object.keys(news).length ? settled(edit, news) : edit
}

/** Lo que hay que guardar. */
export const changesOf = <T extends object>(edit: LiveEdit<T>): Partial<T> => only(edit.value, (key) => !same(edit.value[key], edit.seen[key]))
