import SwiftUI
import WidgetKit

/// Los widgets, uno debajo de otro y a su tamaño, para verlos en una captura: en el simulador no
/// hay forma de ponerlos en la pantalla de inicio sin manos.
@main
struct GalleryApp: App {
    var body: some Scene {
        WindowGroup { Gallery() }
    }
}

/// Un widget de la pantalla de inicio, con su papel y sus esquinas.
struct HomeFrame<Content: View>: View {
    let width: CGFloat
    let height: CGFloat
    @ViewBuilder let content: () -> Content

    var body: some View {
        content()
            .padding(16)
            .frame(width: width, height: height)
            .background(Palette.background)
            .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
    }
}

/// Uno de la pantalla de bloqueo, en blanco sobre oscuro como lo pinta iOS.
struct LockFrame<Content: View>: View {
    let width: CGFloat
    let height: CGFloat
    @ViewBuilder let content: () -> Content

    var body: some View {
        content()
            .frame(width: width, height: height)
            .padding(10)
            .background(RoundedRectangle(cornerRadius: 16).fill(Color.black.opacity(0.75)))
            .foregroundStyle(.white)
    }
}

struct Gallery: View {
    private let entry = NotesEntry.sample(Date())
    private let empty = NotesEntry(date: Date(), notes: [])

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                HStack(spacing: 14) {
                    HomeFrame(width: 170, height: 170) { NotesWidgetView(family: .systemSmall, entry: entry) }
                    HomeFrame(width: 170, height: 170) { NotesWidgetView(family: .systemSmall, entry: empty) }
                }
                HomeFrame(width: 354, height: 170) { NotesWidgetView(family: .systemMedium, entry: entry) }
                HStack(spacing: 14) {
                    LockFrame(width: 72, height: 72) { NotesWidgetView(family: .accessoryCircular, entry: entry) }
                    LockFrame(width: 172, height: 72) { NotesWidgetView(family: .accessoryRectangular, entry: entry) }
                }
                HomeFrame(width: 354, height: 372) { NotesWidgetView(family: .systemLarge, entry: entry) }
            }
            .padding(.vertical, 20)
            .frame(maxWidth: .infinity)
        }
        .background(Color(white: 0.6))
    }
}
