import AppKit

enum Actions {
    #if EXTERNAL_ENTRY
    static let external = URL(string: Bundle.main.infoDictionary!["OWExternal"] as! String)!
    #endif

    // The only URL handoff. Launch Services chooses the user's current default handler.
    static func open(_ url: URL) -> Bool {
        NSWorkspace.shared.open(url)
    }

    #if EXTERNAL_ENTRY
    static func copyExternal() -> Bool {
        let target = NSPasteboard.general
        target.clearContents()
        return target.setString(external.absoluteString, forType: .string)
    }
    #endif
}
