import Capacitor
import UIKit
import WebKit

/// Controlador de Capacitor con el plugin propio de la app registrado y su WebView.
class TasksViewController: CAPBridgeViewController {
    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        TasksWebView(frame: frame, configuration: configuration)
    }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(TasksNativePlugin())
        if let router = bridge?.notificationRouter {
            NotificationResponder.shared.attach(router)
        }
    }
}

/// El WebView de la app. iOS pone encima del teclado su barra de los formularios (las flechas y «OK»):
/// en Notas sobra, porque la nota lleva la suya, con el formato y las casillas.
final class TasksWebView: WKWebView {
    var hidesKeyboardBar = false {
        didSet {
            guard hidesKeyboardBar != oldValue else { return }
            // Con el teclado ya fuera, se la vuelve a pedir a quien tiene el foco (la vista de contenido).
            scrollView.subviews.first(where: \.isFirstResponder)?.reloadInputViews()
        }
    }

    override var inputAccessoryView: UIView? {
        hidesKeyboardBar ? nil : super.inputAccessoryView
    }
}

extension TasksNativePlugin {
    /// Con `hidden`, sin la barra del sistema encima del teclado (mientras se está en Notas).
    @objc func setKeyboardBar(_ call: CAPPluginCall) {
        let hidden = call.getBool("hidden") ?? false
        DispatchQueue.main.async {
            (self.bridge?.webView as? TasksWebView)?.hidesKeyboardBar = hidden
            call.resolve()
        }
    }
}
