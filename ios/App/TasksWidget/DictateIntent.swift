import AppIntents

/**
 * El intent del control del micrófono (`DictateControl`, iOS 18): abre la app ya escuchando. Con
 * `openAppWhenRun` iOS lo ejecuta en el proceso de la app, así que se compila en los dos objetivos, como
 * `WidgetMoveOverdueIntent`, y allí `DictateOpener` deja la acción `dictate` directamente (la misma vía que
 * `DictateTaskIntent`). No pasa por el enlace `<esquema>://dictate`: iOS solo garantiza `OpenURLIntent`
 * con enlaces universales.
 */
@available(iOS 18.0, *)
struct DictateIntent: AppIntent {
    static var title: LocalizedStringResource = "Dictar tarea"
    static var description = IntentDescription("Abre Tasks escuchando para dictar una tarea.")
    static var openAppWhenRun: Bool = true
    /// En Atajos ya está "Dictar tarea" de la app (`DictateTaskIntent`): este no se enseña dos veces.
    static var isDiscoverable: Bool = false

    @MainActor
    func perform() async throws -> some IntentResult {
        DictateOpener.open()
        return .result()
    }
}
