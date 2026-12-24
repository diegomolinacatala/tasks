import SwiftUI
import WidgetKit

/**
 * Notas: las últimas (las fijadas, arriba), como la lista de la app. Tocar una la abre; el lápiz abre una
 * nueva con el teclado fuera, y el resto del widget, la pestaña. En la pantalla de bloqueo, el redondo es
 * la nota nueva a un toque y el rectangular enseña la primera.
 */
struct NotesWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetStore.notesKind, provider: NotesProvider()) { entry in
            NotesWidgetView(entry: entry)
                .containerBackground(for: .widget) { Palette.background }
        }
        .configurationDisplayName(WidgetText.current.notesName)
        .description(WidgetText.current.notesDescription)
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular])
    }
}

struct NotesEntry: TimelineEntry {
    let date: Date
    /** `nil` hasta que la app escribe una foto con las notas. */
    let notes: [WidgetNote]?
    var text = WidgetText.current

    /** Para la galería de widgets, antes de tener notas de verdad. */
    static func sample(_ date: Date) -> NotesEntry {
        let text = WidgetText.current
        let hours: [Double] = [1, 26, 75, 100, 130, 160]
        let notes = text.sampleNotes.enumerated().map { index, note in
            WidgetNote(
                id: "muestra-\(index)",
                title: note.0,
                snippet: note.1,
                at: CalendarReader.millis(date.addingTimeInterval(-3600 * hours[index % hours.count])),
                pinned: index == 0
            )
        }
        return NotesEntry(date: date, notes: notes, text: text)
    }
}

/** Lo único que cambia sin abrir la app son las fechas ("19:40" pasa a "Ayer"): una entrada por medianoche. */
struct NotesProvider: TimelineProvider {
    func placeholder(in context: Context) -> NotesEntry {
        NotesEntry.sample(Date())
    }

    func getSnapshot(in context: Context, completion: @escaping (NotesEntry) -> Void) {
        let notes = WidgetStore.notes()
        if context.isPreview && (notes?.isEmpty ?? true) {
            completion(NotesEntry.sample(Date()))
        } else {
            completion(NotesEntry(date: Date(), notes: notes))
        }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<NotesEntry>) -> Void) {
        let now = Date()
        let notes = WidgetStore.notes()
        let text = WidgetText.current
        let calendar = Calendar.current
        let start = calendar.startOfDay(for: now)
        let midnights = (1...WidgetStore.days).compactMap { calendar.date(byAdding: .day, value: $0, to: start) }
        completion(Timeline(entries: ([now] + midnights).map { NotesEntry(date: $0, notes: notes, text: text) }, policy: .atEnd))
    }
}

struct NotesWidgetView: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var colorScheme
    let entry: NotesEntry

    var body: some View {
        content
            // Como el de hoy: en la pantalla de bloqueo, la paleta de noche (iOS pinta por luminosidad).
            .environment(\.colorScheme, lockScreen ? .dark : colorScheme)
            .environment(\.widgetText, entry.text)
    }

    private var lockScreen: Bool {
        family == .accessoryCircular || family == .accessoryRectangular
    }

    @ViewBuilder
    private var content: some View {
        switch family {
        case .accessoryCircular:
            NewNoteCircular()
        case .accessoryRectangular:
            NoteRectangular(entry: entry)
        case .systemSmall:
            NotesSmall(entry: entry)
        case .systemLarge:
            NotesLarge(entry: entry)
        default:
            NotesMedium(entry: entry)
        }
    }
}

// MARK: - Tamaños

/** La primera nota, como una hoja: el título en serif, lo que sigue y cuándo se tocó. */
private struct NotesSmall: View {
    @Environment(\.widgetText) var text
    let entry: NotesEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            DayLabel(label: text.notesCaps)
            if let note = entry.notes?.first {
                Text(verbatim: note.title)
                    .font(.system(size: 18, design: .serif))
                    .foregroundStyle(Palette.text)
                    .lineLimit(2)
                if !note.snippet.isEmpty {
                    Text(verbatim: note.snippet)
                        .font(.system(size: 13))
                        .foregroundStyle(Palette.text2)
                        .lineLimit(2)
                }
                Spacer(minLength: 0)
                NoteStamp(note: note, now: entry.date, size: 11)
            } else {
                Spacer(minLength: 0)
                Text(verbatim: entry.notes == nil ? text.openTasks : text.noNotes)
                    .font(.system(size: 13))
                    .foregroundStyle(Palette.text3)
                Spacer(minLength: 0)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .widgetURL(entry.notes?.first.map { WidgetLink.note($0.id) } ?? WidgetLink.newNote)
    }
}

private struct NotesMedium: View {
    @Environment(\.widgetText) var text
    let entry: NotesEntry

    var body: some View {
        HStack(alignment: .top, spacing: 16) {
            VStack(alignment: .leading, spacing: 0) {
                NewNoteLink()
                Spacer(minLength: 0)
                DayLabel(label: text.notesCaps)
            }
            .frame(minWidth: 44, maxHeight: .infinity, alignment: .leading)
            NotesList(entry: entry, slots: 3)
        }
        .widgetURL(WidgetLink.notes)
    }
}

private struct NotesLarge: View {
    @Environment(\.widgetText) var text
    let entry: NotesEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center) {
                DayLabel(label: text.notesCaps)
                Spacer(minLength: 0)
                NewNoteLink()
            }
            NotesList(entry: entry, slots: 6)
        }
        .widgetURL(WidgetLink.notes)
    }
}

/** Pantalla de bloqueo, redondo: una nota nueva a un toque. */
private struct NewNoteCircular: View {
    @Environment(\.widgetText) var text

    var body: some View {
        ZStack {
            AccessoryWidgetBackground()
            Image(systemName: "square.and.pencil")
                .font(.system(size: 21, weight: .medium))
                .widgetAccentable()
        }
        .accessibilityLabel(Text(verbatim: text.newNote))
        .widgetURL(WidgetLink.newNote)
    }
}

/** Pantalla de bloqueo, rectangular: la primera nota. */
private struct NoteRectangular: View {
    @Environment(\.widgetText) var text
    let entry: NotesEntry

    var body: some View {
        let note = entry.notes?.first
        VStack(alignment: .leading, spacing: 1) {
            Text(verbatim: note?.title ?? text.notesName)
                .font(.headline)
                .lineLimit(1)
                .widgetAccentable()
            Text(verbatim: note?.snippet ?? (entry.notes == nil ? text.openTasks : text.noNotes))
                .font(.system(size: 14))
                .foregroundStyle(.secondary)
                .lineLimit(2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .widgetURL(note.map { WidgetLink.note($0.id) } ?? WidgetLink.newNote)
    }
}

// MARK: - Piezas

/** El lápiz de la app, en el sitio del + de los demás widgets. */
private struct NewNoteLink: View {
    @Environment(\.widgetText) var text

    var body: some View {
        Link(destination: WidgetLink.newNote) {
            Image(systemName: "square.and.pencil")
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(Palette.accent)
                .frame(width: 28, height: 28)
                .background(Circle().fill(Palette.accentDim))
                .widgetAccentable()
        }
        .accessibilityLabel(Text(verbatim: text.newNote))
    }
}

/** Filas de alto fijo, como las tareas: no bailan al cambiar. */
private struct NotesList: View {
    @Environment(\.widgetText) var text
    let entry: NotesEntry
    let slots: Int

    var body: some View {
        let notes = Array((entry.notes ?? []).prefix(slots))
        if notes.isEmpty {
            Text(verbatim: entry.notes == nil ? text.openTasks : text.noNotes)
                .font(.system(size: 15))
                .foregroundStyle(Palette.text3)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        } else {
            VStack(spacing: 0) {
                ForEach(0..<slots, id: \.self) { index in
                    Group {
                        if index < notes.count {
                            NoteRow(note: notes[index], now: entry.date)
                        } else {
                            Color.clear
                        }
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .overlay(alignment: .top) {
                        if index > 0 && index < notes.count {
                            Rectangle()
                                .fill(Palette.line)
                                .frame(height: 0.5)
                        }
                    }
                }
            }
        }
    }
}

private struct NoteRow: View {
    let note: WidgetNote
    let now: Date

    var body: some View {
        Link(destination: WidgetLink.note(note.id)) {
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: note.title)
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(Palette.text)
                    .lineLimit(1)
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    NoteStamp(note: note, now: now, size: 12)
                    Text(verbatim: note.snippet)
                        .font(.system(size: 12))
                        .foregroundStyle(Palette.text3)
                        .lineLimit(1)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
    }
}

/** Cuándo se escribió por última vez y, si está fijada, su chincheta. */
private struct NoteStamp: View {
    @Environment(\.widgetText) var text
    let note: WidgetNote
    let now: Date
    let size: CGFloat

    var body: some View {
        HStack(spacing: 4) {
            if note.pinned {
                Image(systemName: "pin.fill")
                    .font(.system(size: size - 3))
                    .foregroundStyle(Palette.accent)
            }
            Text(verbatim: WidgetDates.noteDate(note.at, now: now, text: text))
                .font(.system(size: size))
                .monospacedDigit()
                .foregroundStyle(Palette.text2)
                .lineLimit(1)
                .fixedSize(horizontal: true, vertical: false)
        }
    }
}
