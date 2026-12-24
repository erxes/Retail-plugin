import Capacitor
import UIKit

/// The web view the till's page runs in.
final class TillViewController: CAPBridgeViewController {
    /// Hears that a page is loaded, again after each time iPadOS took the page's memory.
    var onLoaded: () -> Void = {}
    private var loading: NSKeyValueObservation?

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(TillPlugin())
        loading = webView?.observe(\.isLoading) { [weak self] page, _ in
            if !page.isLoading { self?.onLoaded() }
        }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        // The till is looked at more than it is touched.
        UIApplication.shared.isIdleTimerDisabled = true
    }
}
