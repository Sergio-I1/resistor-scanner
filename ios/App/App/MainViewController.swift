import UIKit
import Capacitor

/// The one screen of the app: a web view, plus the Shop plugin below.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(ShopPlugin())
    }
}
