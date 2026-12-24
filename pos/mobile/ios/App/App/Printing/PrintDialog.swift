import UIKit
import WebKit

/// Opens iPadOS's own print dialog on the page, for AirPrint printers, until it needs the page no more.
@MainActor
func openPrintDialog(on page: WKWebView) async -> PrintProblem? {
    guard UIPrintInteractionController.isPrintingAvailable else { return .noPrinter }

    let dialog = UIPrintInteractionController.shared
    let job = UIPrintInfo.printInfo()

    job.jobName = "erxes POS"
    job.outputType = .grayscale
    dialog.printInfo = job
    dialog.printFormatter = page.viewPrintFormatter()

    return await withCheckedContinuation { closed in
        let middle = CGRect(x: page.bounds.midX, y: page.bounds.midY, width: 0, height: 0)

        dialog.present(from: middle, in: page, animated: true) { _, _, error in
            closed.resume(returning: error == nil ? nil : .failed)
        }
    }
}
