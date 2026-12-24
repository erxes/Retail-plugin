import SwiftUI

/// The till: one page in a web view, on the screen for as long as the store is open.
@main
struct TillApp: App {
    var body: some Scene {
        WindowGroup {
            TillScreen()
        }
    }
}
