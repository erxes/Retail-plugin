import XCTest
@testable import App

final class PrinterTests: XCTestCase {
    func testReadsTheIdTheTillKeeps() {
        let counter = Printer(id: "tcp:192.168.1.50:9100")

        XCTAssertEqual(counter?.host, "192.168.1.50")
        XCTAssertEqual(counter?.port, 9_100)
        XCTAssertEqual(Printer(id: "tcp:printer.local:9100")?.host, "printer.local")
    }

    func testKnowsNoPrinterByAnyOtherId() {
        let others = ["", "lpt:1", "bt:00:11:22:33:44:55", "usb:1155:22339", "tcp:192.168.1.50"]
            + ["tcp::9100", "tcp:192.168.1.50:0", "tcp:192.168.1.50:70000"]

        for id in others { XCTAssertNil(Printer(id: id), id) }
    }
}
