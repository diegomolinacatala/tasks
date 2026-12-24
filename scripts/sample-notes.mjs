// Notas y carpetas de ejemplo para las capturas (y para revisar el diseño), en español o en inglés.
// Cada línea es `[tipo, texto]`, con `x` delante del texto de una casilla marcada y trozos con formato
// como `[texto, marcas]`. Las de «Reunión con Jorge» acompañan a la tarea del mismo nombre.

const HOUR = 3_600_000
const DAY = 24 * HOUR

const FOLDERS = {
  es: { viajes: 'Viajes', trabajo: 'Trabajo', recetas: 'Recetas' },
  en: { viajes: 'Trips', trabajo: 'Work', recetas: 'Recipes' },
}

const NOTES = {
  es: [
    {
      id: 'lisboa',
      folder: 'viajes',
      pinned: true,
      ago: 40 * 60_000,
      lines: [
        ['title', 'Viaje a Lisboa con Carlota'],
        ['body', 'Del 5 al 8 de febrero. El vuelo sale a las 9:40.'],
        ['heading', 'Antes de salir'],
        ['check', 'x', 'Reservar el hotel en Alfama'],
        ['check', 'x', 'Sacar los billetes'],
        ['check', 'Pedirle la maleta a Sarita mañana'],
        ['check', 'Descargar los mapas'],
        ['heading', 'No perderse'],
        ['bullet', 'El tranvía 28, ', ['a primera hora', 'b']],
        ['bullet', 'Pastéis de Belém, ', ['recién hechos', 'h']],
        ['bullet', 'Cena en casa de Aitana, el sábado'],
      ],
    },
    {
      id: 'reunion',
      folder: 'trabajo',
      taskId: 'jorge',
      ago: 2.2 * HOUR,
      lines: [
        ['title', 'Reunión con Jorge'],
        ['number', 'Fechas de la obra'],
        ['number', 'El presupuesto de David'],
        ['number', 'Quién lleva las fotos'],
        ['body', 'Le mando el resumen el jueves.'],
      ],
    },
    {
      id: 'victor',
      ago: 26 * HOUR,
      lines: [
        ['title', 'Ideas para el regalo de Victor'],
        ['dash', 'Una cafetera italiana, de las de toda la vida'],
        ['dash', 'Entradas para el concierto de marzo'],
        ['dash', 'El libro que dejó a medias'],
      ],
    },
    {
      id: 'arroz',
      folder: 'recetas',
      ago: 3 * DAY,
      lines: [
        ['title', 'Arroz al horno de mi madre'],
        ['body', 'Para cuatro: 400 g de arroz, un litro de caldo, garbanzos, morcilla, tomate y una cabeza de ajos.'],
        ['number', 'Sofreír la carne y el tomate'],
        ['number', 'Añadir el arroz y el caldo hirviendo'],
        ['number', 'Al horno, 20 minutos a 220 °C'],
      ],
    },
    {
      id: 'libros',
      ago: 5 * DAY,
      lines: [
        ['title', 'Libros para el año que viene'],
        ['check', 'x', 'El que me dejó Adriana'],
        ['check', 'Una novela larga para el verano'],
        ['check', 'Algo de historia'],
      ],
    },
    {
      id: 'mudanza',
      ago: 19 * DAY,
      lines: [
        ['title', 'La mudanza de Xoxi'],
        ['body', 'Llevamos dos coches. Ibán trae la furgoneta de su primo.'],
      ],
    },
    {
      id: 'padel',
      ago: 75 * DAY,
      lines: [
        ['title', 'Torneo de pádel'],
        ['body', 'Parejas: Miguel y David, Ibán y yo.'],
      ],
    },
  ],
  en: [
    {
      id: 'lisboa',
      folder: 'viajes',
      pinned: true,
      ago: 40 * 60_000,
      lines: [
        ['title', 'Lisbon trip with Carlota'],
        ['body', 'February 5 to 8. The flight leaves at 9:40.'],
        ['heading', 'Before we go'],
        ['check', 'x', 'Book the hotel in Alfama'],
        ['check', 'x', 'Get the tickets'],
        ['check', 'Borrow Sarita’s suitcase tomorrow'],
        ['check', 'Download the maps'],
        ['heading', 'Don’t miss'],
        ['bullet', 'Tram 28, ', ['early in the morning', 'b']],
        ['bullet', 'Pastéis de Belém, ', ['fresh from the oven', 'h']],
        ['bullet', 'Dinner at Aitana’s on Saturday'],
      ],
    },
    {
      id: 'reunion',
      folder: 'trabajo',
      taskId: 'jorge',
      ago: 2.2 * HOUR,
      lines: [
        ['title', 'Meeting with Jorge'],
        ['number', 'Dates for the works'],
        ['number', 'David’s quote'],
        ['number', 'Who takes the photos'],
        ['body', 'I’ll send him the summary on Thursday.'],
      ],
    },
    {
      id: 'victor',
      ago: 26 * HOUR,
      lines: [
        ['title', 'Gift ideas for Victor'],
        ['dash', 'A stovetop espresso maker'],
        ['dash', 'Tickets for the concert in March'],
        ['dash', 'The book he never finished'],
      ],
    },
    {
      id: 'arroz',
      folder: 'recetas',
      ago: 3 * DAY,
      lines: [
        ['title', 'Mom’s oven-baked rice'],
        ['body', 'Serves four: 2 cups of rice, 1 quart of broth, chickpeas, sausage, tomato and a head of garlic.'],
        ['number', 'Brown the meat and the tomato'],
        ['number', 'Add the rice and the boiling broth'],
        ['number', 'Bake for 20 minutes at 425 °F'],
      ],
    },
    {
      id: 'libros',
      ago: 5 * DAY,
      lines: [
        ['title', 'Books for next year'],
        ['check', 'x', 'The one Adriana lent me'],
        ['check', 'A long novel for the summer'],
        ['check', 'Some history'],
      ],
    },
    {
      id: 'mudanza',
      ago: 19 * DAY,
      lines: [
        ['title', 'Xoxi’s move'],
        ['body', 'We’re taking two cars. Ibán is bringing his cousin’s van.'],
      ],
    },
    {
      id: 'padel',
      ago: 75 * DAY,
      lines: [
        ['title', 'Padel tournament'],
        ['body', 'Pairs: Miguel and David, Ibán and me.'],
      ],
    },
  ],
}

/** El sitio de cada línea: dos cifras en base 62, de sobra para una nota de ejemplo. */
const position = (index) => `V${'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'[index]}V`

export function sampleNotes(language = 'es') {
  const now = Date.now()
  return {
    noteFolders: Object.entries(FOLDERS[language]).map(([id, name], order) => ({ id, name, order })),
    notes: NOTES[language].map(({ id, folder = null, pinned = false, taskId = null, ago, lines }) => ({
      id: `nota-${id}`,
      folderId: folder,
      pinned,
      taskId,
      createdAt: now - ago - 2 * DAY,
      updatedAt: now - ago,
      deletedAt: null,
      blocks: lines.map(([kind, ...rest], index) => {
        const checked = kind === 'check' && rest[0] === 'x'
        return { id: `${id}-${index}`, pos: position(index), kind, text: checked ? rest.slice(1) : rest, ...(checked ? { checked } : {}) }
      }),
    })),
  }
}
