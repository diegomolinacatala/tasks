import XCTest

/// Recorre la app como lo haría un dedo y deja una captura en cada paso ("Simulador" en CLAUDE.md). Los
/// fallos que importan se ven en las imágenes; aquí solo se exige lo que deja la prueba sin sentido.
final class AppTests: XCTestCase {
    private let app = XCUIApplication(bundleIdentifier: "io.github.diegomolinacatala.tasks")
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    override func setUp() {
        continueAfterFailure = true
    }

    private func shot(_ name: String) {
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/shots/\(name).png"))
    }

    /// Una línea en log.txt, junto a las capturas.
    private func log(_ text: String) {
        let line = text + "\n"
        let url = URL(fileURLWithPath: "/tmp/shots/log.txt")
        if let handle = try? FileHandle(forWritingTo: url) {
            handle.seekToEndOfFile()
            handle.write(Data(line.utf8))
            try? handle.close()
        } else {
            try? Data(line.utf8).write(to: url)
        }
    }

    private func pause(_ seconds: Double) {
        RunLoop.current.run(until: Date().addingTimeInterval(seconds))
    }

    /// Los permisos de iOS (avisos): se aceptan para que no tapen nada.
    private func acceptAlerts() {
        for _ in 0..<3 {
            let alert = springboard.alerts.firstMatch
            guard alert.waitForExistence(timeout: 2) else { return }
            log("aviso del sistema: \(alert.label)")
            for label in ["Permitir", "Abrir", "Allow", "Open", "OK"] {
                let button = alert.buttons[label]
                if button.exists {
                    button.tap()
                    break
                }
            }
            pause(0.8)
        }
    }

    /// Un botón, también los que están puestos o quitados (iOS los da como interruptores).
    private func button(_ label: String) -> XCUIElement {
        app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == %@ AND elementType IN %@", label, [
            XCUIElement.ElementType.button.rawValue, XCUIElement.ElementType.switch.rawValue, XCUIElement.ElementType.toggle.rawValue,
            XCUIElement.ElementType.checkBox.rawValue, XCUIElement.ElementType.popUpButton.rawValue,
        ])).firstMatch
    }

    @discardableResult
    private func tap(_ label: String, wait: Double = 8) -> Bool {
        let target = button(label)
        guard target.waitForExistence(timeout: wait) else {
            log("NO ENCUENTRO «\(label)»")
            shot("falta-\(label.replacingOccurrences(of: " ", with: "_"))")
            return false
        }
        target.tap()
        return true
    }

    private func keyboardInfo(_ label: String) {
        let keyboard = app.keyboards.firstMatch
        let done = app.toolbars.firstMatch
        log("\(label): teclado \(keyboard.exists ? "\(keyboard.frame)" : "no"), barra del sistema \(done.exists ? "\(done.frame)" : "no")")
        for name in ["Lista de casillas", "Formato del texto", "Listo"] {
            let item = button(name)
            if item.exists { log("   \(name): \(item.frame)") }
        }
    }

    /// Escribir una nota, leer otra, volver con el dedo y buscar.
    func testNotes() {
        app.launch()
        acceptAlerts()
        XCTAssertTrue(button("Notas").waitForExistence(timeout: 30))
        pause(1.5)
        shot("01-agenda")
        tap("Notas")
        pause(1.2)
        shot("02-notas")

        // Una nota nueva: el teclado sale solo y la barra de formato va justo encima.
        tap("Nueva nota")
        pause(1.8)
        shot("03-nueva")
        keyboardInfo("nota nueva")
        app.typeText("Lista del viaje")
        pause(0.4)
        app.typeText("\n")
        tap("Lista de casillas")
        pause(0.4)
        app.typeText("Pasaportes\nCargador\n")
        pause(0.6)
        shot("04-casillas")
        app.typeText("\n")
        pause(0.4)
        app.typeText("Llamar a Carlota ")
        pause(0.8)
        shot("05-escrita")
        tap("Formato del texto")
        pause(0.8)
        shot("06-formato")
        keyboardInfo("con el formato")
        tap("Formato del texto")
        tap("Listo")
        pause(1.2)
        shot("07-listo")
        tap("Notas")
        pause(1.2)
        shot("08-lista")

        // Una que ya existe: se lee, se toca abajo y el cursor queda a la vista encima del teclado.
        let lisbon = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS 'Lisboa'")).firstMatch
        if lisbon.waitForExistence(timeout: 5) { lisbon.tap() } else { log("NO ENCUENTRO Lisboa") }
        pause(1.2)
        shot("09-lisboa")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.66)).tap()
        pause(1.6)
        shot("10-lisboa-teclado")
        keyboardInfo("tocar abajo")
        app.typeText(" y más")
        pause(0.8)
        shot("11-lisboa-escribir")
        app.swipeUp()
        pause(0.8)
        shot("12-lisboa-arriba")
        tap("Listo")
        pause(0.8)
        // Volver con el dedo desde el borde.
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.004, dy: 0.5))
        start.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5)))
        pause(1.2)
        shot("13-volver")

        // Buscar.
        let search = app.webViews.searchFields.firstMatch
        if search.waitForExistence(timeout: 4) {
            search.tap()
            pause(1)
            app.typeText("jorge")
            pause(1)
            shot("14-buscar")
            keyboardInfo("buscar")
            app.typeText("\n")
        } else {
            log("NO ENCUENTRO el buscador")
        }
        pause(0.8)
        shot("15-buscado")
    }

    /// La nota de una tarea: se crea desde su panel, se escribe y se vuelve.
    func testTaskNote() {
        app.launch()
        acceptAlerts()
        XCTAssertTrue(button("Agenda").waitForExistence(timeout: 30))
        pause(1.5)
        let task = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS 'Enviar el presupuesto'")).firstMatch
        if task.waitForExistence(timeout: 5) { task.tap() } else { log("NO ENCUENTRO la tarea") }
        pause(1.2)
        shot("20-tarea")
        let row = app.webViews.buttons.matching(NSPredicate(format: "label BEGINSWITH[c] 'nota'")).firstMatch
        for _ in 0..<4 where !(row.exists && row.isHittable) { app.swipeUp() }
        pause(0.8)
        shot("21-tarea-abajo")
        row.tap()
        pause(1.8)
        shot("22-nota-de-tarea")
        keyboardInfo("nota desde la tarea")
        app.typeText("De centeno")
        pause(1)
        shot("23-nota-escrita")
        tap("Volver")
        pause(1.4)
        shot("24-vuelta")
    }

    /// Un enlace del widget con la app cerrada y con ella abierta: una nota nueva con el teclado fuera.
    func testLinks() {
        XCUIDevice.shared.system.open(URL(string: "io.github.diegomolinacatala.tasks://note")!)
        acceptAlerts()
        // La primera vez el simulador tarda mucho en abrir la web.
        XCTAssertTrue(button("Listo").waitForExistence(timeout: 60))
        pause(1.5)
        shot("30-enlace-nota")
        keyboardInfo("enlace, app cerrada")
        app.typeText("Desde el widget")
        pause(1)
        shot("31-enlace-escrita")
        XCUIDevice.shared.system.open(URL(string: "io.github.diegomolinacatala.tasks://note/nota-lisboa")!)
        acceptAlerts()
        pause(2.5)
        shot("32-enlace-lisboa")
        XCUIDevice.shared.system.open(URL(string: "io.github.diegomolinacatala.tasks://notes")!)
        acceptAlerts()
        pause(2)
        shot("33-enlace-notas")
    }

    /// Mantener pulsado el icono: los cuatro accesos rápidos.
    func testQuickActions() {
        app.terminate()
        XCUIDevice.shared.press(.home)
        pause(1)
        let icon = springboard.icons["Tasks"].firstMatch
        for _ in 0..<3 where !icon.isHittable { springboard.swipeLeft() }
        guard icon.waitForExistence(timeout: 5) else { return log("NO ENCUENTRO el icono") }
        icon.press(forDuration: 1.4)
        pause(1.2)
        shot("40-accesos")
        let action = springboard.buttons["Nueva nota"].firstMatch
        if action.waitForExistence(timeout: 3) {
            action.tap()
            XCTAssertTrue(button("Listo").waitForExistence(timeout: 40))
            pause(1.5)
            shot("41-acceso-nota")
            keyboardInfo("acceso rápido")
        } else {
            log("NO ENCUENTRO el acceso rápido")
        }
    }

    /// De noche: la lista y una nota con el teclado y el formato.
    func testDark() {
        XCUIDevice.shared.appearance = .dark
        app.launch()
        acceptAlerts()
        XCTAssertTrue(button("Notas").waitForExistence(timeout: 40))
        tap("Notas")
        pause(1.4)
        shot("60-noche-notas")
        let lisbon = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS 'Lisboa'")).firstMatch
        if lisbon.waitForExistence(timeout: 5) { lisbon.tap() } else { log("NO ENCUENTRO Lisboa") }
        pause(1.2)
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.66)).tap()
        pause(1.6)
        tap("Formato del texto")
        pause(0.8)
        shot("61-noche-formato")
        XCUIDevice.shared.appearance = .light
        pause(1.2)
        shot("62-de-dia")
    }

    /// Los widgets de Notas, en la app que los enseña (Host/Gallery.swift).
    func testGallery() {
        let gallery = XCUIApplication()
        gallery.launch()
        pause(1.5)
        shot("50-widgets")
        gallery.swipeUp()
        pause(0.8)
        shot("51-widgets-abajo")
    }
}
