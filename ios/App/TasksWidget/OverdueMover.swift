/**
 * Solo en el widget. `WidgetMoveOverdueIntent` corre en el proceso de la app, donde está el de
 * verdad (`QuickAdd.swift`); este existe para que el intent compile también aquí.
 */
enum OverdueMover {
    static func moveToToday() async throws -> String {
        ""
    }
}

/** Lo mismo para el control del micrófono (`DictateIntent`): el de verdad está en `AppIntents.swift`. */
enum DictateOpener {
    static func open() {}
}
