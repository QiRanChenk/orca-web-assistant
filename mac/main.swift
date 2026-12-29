import AppKit
import Darwin

final class WebAssistant: NSObject, NSApplicationDelegate, NSMenuDelegate {
    enum Phase: Equatable { case stopped, starting, listening, stopping }
    private let install = Install()
    private var lease: Int32 = -1
    private var child: ServiceProcess?
    private var phase: Phase = .stopped
    private var problem: String?
    private var quitting = false
    private var sequence = 0
    private var pending: Int?
    private var requestedOpen = false
    private var requestTime: TimeInterval = 0
    private var lastCheck: TimeInterval = 0
    private var heartbeat: Timer?
    private lazy var item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    private let menu = NSMenu()
    private let status = NSMenuItem()
    private let hint = NSMenuItem()
    private let openPage = NSMenuItem(title: "打开本机网页并获取登录码", action: #selector(openClicked), keyEquivalent: "")
    private let toggle = NSMenuItem(title: "启动本机服务", action: #selector(toggleClicked), keyEquivalent: "")
    private let external = NSMenuItem(title: "打开外网首页", action: #selector(externalClicked), keyEquivalent: "")
    private let settings = NSMenuItem(title: "设置外网首页…", action: #selector(configure), keyEquivalent: ",")
    private var homepage = Homepage()
    private var port: UInt16?
    private let quit = NSMenuItem(title: "退出网页助手", action: #selector(quitClicked), keyEquivalent: "q")
    private var clock: TimeInterval { ProcessInfo.processInfo.systemUptime }

    func applicationDidFinishLaunching(_ notification: Notification) {
        switch install.lock() {
        case .duplicate: NSApp.terminate(nil); return
        case .unsafe:
            if let id = Bundle.main.bundleIdentifier,
               NSRunningApplication.runningApplications(withBundleIdentifier: id)
                .contains(where: { $0.processIdentifier < getpid() }) {
                NSApp.terminate(nil); return
            }
            problem = "private"
        case .held(let fd): lease = fd
        }
        item.button?.image = Mark.template()
        item.button?.setAccessibilityLabel("网页助手 · 社区版")
        menu.autoenablesItems = false
        menu.delegate = self
        for row in [status, hint] {
            row.isEnabled = false
            menu.addItem(row)
        }
        menu.addItem(.separator())
        for row in [openPage, toggle] {
            row.target = self
            menu.addItem(row)
        }
        menu.addItem(.separator())
        for row in [external, settings] {
            row.target = self
            menu.addItem(row)
        }
        external.image = image("safari")
        settings.image = image("gearshape")
        menu.addItem(.separator())
        quit.target = self
        menu.addItem(quit)
        item.menu = menu
        openPage.image = image("safari")
        quit.image = image("power")
        update()
        if lease >= 0 {
            homepage.load(from: install.support)
            update()
            start()
            if let url = homepage.onLaunch() { openExternal(url) }
        }
        let timer = Timer(timeInterval: 30, repeats: true) { [weak self] _ in
            self?.check()
        }
        timer.tolerance = 3
        RunLoop.main.add(timer, forMode: .common)
        heartbeat = timer
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(wake),
            name: NSWorkspace.didWakeNotification, object: nil)
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        // Finder reopen never opens Safari, changes the user's stopped state or creates a second service.
        false
    }

    private func image(_ name: String) -> NSImage? {
        NSImage(systemSymbolName: name, accessibilityDescription: nil)?
            .withSymbolConfiguration(.init(pointSize: 13, weight: .regular))
    }

    private func update() {
        var title = "本机服务已停止", detail = ""
        var symbol = "circle"
        let active = phase == .listening
        if phase == .stopping {
            title = "正在停止本机服务…"
        } else if let problem {
            symbol = "exclamationmark.triangle"
            switch problem {
            case "offline":
                title = "Orca 桌面未就绪"
                detail = active ? "请打开 Orca 桌面，再重启服务" : "请先打开 Orca 桌面，再点「启动本机服务」"
            case "runtime": title = "Orca 已重开，请重启服务"
            case "version": title = "Orca 版本不兼容，请检查版本"
            case "orca": title = "未找到可用的 Orca 桌面应用"
            case "private":
                title = "本机资料目录不可用"
                detail = "请检查资料目录和访问权限"
            case "node": title = "未找到可用的 Node.js 22 或 24"
            case "browser":
                title = "本机服务运行中，浏览器打开失败"
                detail = "请检查默认浏览器，再点「打开本机网页并获取登录码」"
            case "health": title = "网页服务未响应，请重启服务"
            case "timeout": title = "连接超时，请重新启动本机服务"
            default: title = "服务未正常运行，请重新启动"
            }
        } else if phase == .starting {
            title = "正在启动本机服务…"
            symbol = "clock"
        } else if active {
            title = "本机服务运行中"
            symbol = "checkmark.circle"
        }
        status.title = title
        status.image = image(symbol)
        hint.title = detail
        hint.isHidden = detail.isEmpty
        external.isEnabled = !quitting && homepage.url != nil
        external.toolTip = homepage.url?.absoluteString
        settings.isEnabled = !quitting && lease >= 0
        openPage.isEnabled = active && (problem == nil || problem == "browser") && !requestedOpen && !quitting
        toggle.title = (active || phase == .starting) ? "停止本机服务" : "启动本机服务"
        toggle.image = image((active || phase == .starting) ? "stop.circle" : "play.circle")
        toggle.isEnabled = phase != .stopping && !quitting && lease >= 0
        quit.isEnabled = !quitting
        item.button?.toolTip = "网页助手 · 社区版 · " + title
    }

    private func fail(_ code: String) {
        problem = code
        if let child {
            phase = .stopping
            cancelCheck()
            child.stop()
        } else { phase = .stopped }
        update()
    }

    private func start() {
        guard !quitting, lease >= 0, child == nil, phase == .stopped else { return }
        port = nil
        guard let node = install.node else { fail("node"); return }
        guard let entry = install.entry, access(entry.path, R_OK) == 0 else { fail("failed"); return }
        problem = nil
        phase = .starting
        update()
        do {
            let owned = try ServiceProcess(node: node, install: install, script: entry.path)
            child = owned
            owned.onResponse = { [weak self, weak owned] line in
                guard let self, let owned, self.child === owned else { return }
                self.receive(line)
            }
            owned.onExit = { [weak self, weak owned] in
                guard let self, let owned, self.child === owned else { return }
                self.child = nil
                if self.phase != .stopping && self.problem == nil { self.problem = "failed" }
                self.phase = .stopped
                self.cancelCheck()
                self.update()
                if self.quitting { NSApp.reply(toApplicationShouldTerminate: true) }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 28) { [weak self, weak owned] in
                guard let self, let owned, self.child === owned, self.phase == .starting else { return }
                self.fail("timeout")
            }
        } catch { fail("failed") }
    }

    private func cancelCheck() {
        pending = nil
        requestedOpen = false
    }

    private func check(open: Bool = false) {
        guard !quitting, phase == .listening, let owned = child else { return }
        // Clicks must be verified by a fresh round trip that starts after the click.
        if open { requestedOpen = true; requestTime = clock; update() }
        guard pending == nil else { return }
        sequence += 1
        let current = sequence
        pending = current
        if !owned.check(current, open: checkForOpen == current) { fail("failed"); return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 16) { [weak self] in
            guard let self, self.pending == current else { return }
            self.fail("timeout")
        }
    }

    private var checkForOpen: Int?
    private func receive(_ line: String) {
        guard phase != .stopping, !quitting else { return }
        if line.hasPrefix("FAIL ") { fail(String(line.dropFirst(5))); return }
        let fields = line.split(separator: " ")
        if phase == .starting, fields.count == 2, fields[0] == "READY",
           let bound = UInt16(fields[1]), bound > 1024, child?.canServe == true {
            port = bound
            phase = .listening
            lastCheck = clock
            update()
            return
        }
        guard phase == .listening, let current = pending, (3...4).contains(fields.count), fields[0] == "STATUS",
              Int(fields[1]) == current else { fail("failed"); return }
        pending = nil
        lastCheck = clock
        problem = fields[2] == "ok" ? nil : String(fields[2])
        if requestedOpen && problem == nil && clock - requestTime < 12 {
            if checkForOpen != current {
                checkForOpen = sequence + 1
                check()
                return
            }
            guard fields.count == 4, let port, child?.canServe == true,
                  let url = URL(string: "http://127.0.0.1:\(port)/") else { fail("failed"); return }
            let code = String(fields[3])
            requestedOpen = false
            checkForOpen = nil
            update()
            if NSWorkspace.shared.open(url) { showCode(code) } else { problem = "browser" }
        }
        requestedOpen = false
        checkForOpen = nil
        update()
    }

    @objc private func wake() {
        requestedOpen = false
        check()
    }

    func menuWillOpen(_ menu: NSMenu) {
        if clock - lastCheck > 2 { check() }
    }
    @objc private func openClicked() {
        guard openPage.isEnabled else { return }
        checkForOpen = sequence + 1
        check(open: true)
    }
    private func showCode(_ code: String) {
        let alert = NSAlert()
        alert.messageText = "请在刚打开的本机网页输入"
        alert.informativeText = "登录码 3 分钟内有效，仅可使用一次。切勿向其他人或网站提供。"
        let field = NSTextField(labelWithString: code)
        field.isSelectable = true
        field.font = .monospacedSystemFont(ofSize: 23, weight: .medium)
        field.sizeToFit()
        alert.accessoryView = field
        alert.addButton(withTitle: "关闭")
        alert.window.sharingType = .none
        NSApp.activate(ignoringOtherApps: true)
        alert.runModal()
        field.stringValue = ""
    }

    private func openExternal(_ url: URL) {
        if !NSWorkspace.shared.open(url) { inform("无法打开外网首页，请检查浏览器设置。") }
    }
    private func inform(_ message: String) {
        let alert = NSAlert()
        alert.messageText = message
        alert.runModal()
    }
    @objc private func externalClicked() {
        if let url = homepage.url { openExternal(url) }
    }
    @objc private func configure() {
        let alert = NSAlert()
        alert.messageText = "外网首页"
        alert.informativeText = "填写可信的 HTTPS 网址。助手每次启动会打开一次，留空可关闭。请勿填写登录链接。"
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 350, height: 26))
        field.stringValue = homepage.url?.absoluteString ?? ""
        field.placeholderString = "https://example.org/"
        alert.accessoryView = field
        alert.window.initialFirstResponder = field
        alert.addButton(withTitle: "保存")
        alert.addButton(withTitle: "取消")
        NSApp.activate(ignoringOtherApps: true)
        guard alert.runModal() == .alertFirstButtonReturn else { return }
        do {
            try homepage.save(field.stringValue, to: install.support)
            update()
        } catch Homepage.Invalid.url {
            inform("请使用 HTTPS 域名和普通路径，去掉账号、参数和片段。")
        } catch { inform("无法安全保存设置。") }
    }
    @objc private func toggleClicked() {
        if phase == .stopped { start() }
        else if phase == .listening || phase == .starting { stop() }
    }
    private func stop() {
        cancelCheck()
        problem = nil
        phase = .stopping
        update()
        child?.stop()
    }
    @objc private func quitClicked() { NSApp.terminate(nil) }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        quitting = true
        guard child != nil else { return .terminateNow }
        stop()
        return .terminateLater
    }
    func applicationWillTerminate(_ notification: Notification) {
        heartbeat?.invalidate()
        if lease >= 0 { close(lease) }
    }
}

umask(0o077)
_ = signal(SIGCHLD, SIG_DFL)
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let delegate = WebAssistant()
app.delegate = delegate
app.run()
