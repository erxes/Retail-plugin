import Capacitor
import SwiftUI

/// The till's page between the iPad's bars and above its keyboard.
struct TillScreen: View {
    @State private var isLoaded = false

    var body: some View {
        TillPage { isLoaded = true }
            // White, as the till is, behind the clock and battery too.
            .background(.white)
            .overlay {
                if !isLoaded { LaunchScreen() }
            }
            .onOpenURL { SceneDelegateProxy.shared.handle(openURL: $0) }
    }
}

private struct TillPage: UIViewControllerRepresentable {
    let onLoaded: () -> Void

    func makeUIViewController(context: Context) -> TillViewController {
        let till = TillViewController()
        till.onLoaded = onLoaded

        return till
    }

    func updateUIViewController(_ till: TillViewController, context: Context) {}
}

/// What Info.plist shows while the app starts. It stays until there is something under it.
private struct LaunchScreen: View {
    var body: some View {
        Color("Violet")
            .overlay { Image("Launch") }
            .ignoresSafeArea()
    }
}
