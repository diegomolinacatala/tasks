/** Las primeras `max` letras de un texto, sin partir un emoji por la mitad: media pareja rompe el JSON que lee Swift. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text
  const last = text.charCodeAt(max - 1)
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? max - 1 : max)
}

/** En una sola línea, sin espacios de más y con `max` letras como mucho. */
export const oneLine = (text: string, max: number = Infinity): string => clip(text.replace(/\s+/g, ' ').trim(), max)
