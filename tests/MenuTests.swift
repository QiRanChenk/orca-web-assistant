import Foundation
import Darwin

@main struct MenuTests {
    static func main() throws {
        umask(0o077)
        let fs = FileManager.default
        let root = fs.temporaryDirectory.resolvingSymlinksInPath().appendingPathComponent(UUID().uuidString)
        try fs.createDirectory(at: root.appendingPathComponent("Library/Application Support"), withIntermediateDirectories: true)
        defer { try? fs.removeItem(at: root) }
        let install = Install(home: root)
        guard case .held(let fd) = install.lock() else { fatalError("lock") }
        defer { close(fd) }
        guard case .duplicate = install.lock() else { fatalError("duplicate") }
        var homepage = Homepage()
        homepage.load(from: install.support)
        precondition(homepage.onLaunch() == nil)
        try homepage.save("https://example.org/start", to: install.support)
        precondition(homepage.onLaunch() == nil)
        var next = Homepage()
        next.load(from: install.support)
        precondition(next.onLaunch()?.absoluteString == "https://example.org/start")
        precondition(next.onLaunch() == nil && next.url != nil)
        let invalid = ["file:///sample", "http://example.org/", "https://localhost/", "https://127.0.0.1/",
                       "https://example.org/#fragment", "https://example.org/?query", "https://example.org:99999/",
                       "https://example.org/%2F", "https://example.org/../", "https://@example.org/"]
        for s in invalid {
            do { _ = try Homepage.parse(s); fatalError("invalid URL accepted") } catch Homepage.Invalid.url {}
        }
        try next.save("", to: install.support)
        precondition(next.url == nil)
        try next.save("https://example.org/", to: install.support)
        try fs.setAttributes([.posixPermissions: 0o644], ofItemAtPath: install.support.appendingPathComponent("homepage.json").path)
        next.load(from: install.support)
        precondition(next.url == nil)

        let arguments = CommandLine.arguments
        let child = try ServiceProcess(node: arguments[1], install: install, script: arguments[2])
        var step = 0, exited = false
        child.onResponse = { line in
            if step == 0 && line.hasPrefix("READY ") {
                step = 1
                precondition(child.check(1))
            } else if step == 1 && line == "STATUS 1 ok" {
                step = 2
                precondition(child.check(2, open: true))
            } else if step == 2 && line.range(of: #"^STATUS 2 ok [A-F0-9]{12}$"#, options: .regularExpression) != nil {
                step = 3
                child.stop()
            } else { fatalError("Unexpected service response") }
        }
        child.onExit = { exited = true }
        let deadline = Date().addingTimeInterval(10)
        while !exited && Date() < deadline { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
        precondition(step == 3 && exited)
        print("菜单配置、单实例锁、受控子进程与关闭检查通过")
    }
}
