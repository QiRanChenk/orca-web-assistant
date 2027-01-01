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
    private var didLaunch = false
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
    private let step = NSMenuItem()
    private let openPage = NSMenuItem(title: "打开本机聊天网页", action: #selector(openClicked), keyEquivalent: "")
    private let toggle = NSMenuItem(title: "启动本机服务", action: #selector(toggleClicked), keyEquivalent: "")
    #if EXTERNAL_ENTRY
    private let openRemote = NSMenuItem(title: "打开外网聊天网页", action: #selector(openExternal), keyEquivalent: "")
    private let openError = NSMenuItem(title: "未能打开，请检查默认浏览器", action: nil, keyEquivalent: "")
    private let copyRemote = NSMenuItem(title: "复制外网地址", action: #selector(copyClicked), keyEquivalent: "")
    private let remoteNote = NSMenuItem(title: "退出助手不会停止外网服务", action: nil, keyEquivalent: "")
    private var copyFeedback: DispatchWorkItem?
    #endif
    private let quit = NSMenuItem(title: "退出网页助手", action: #selector(quitClicked), keyEquivalent: "q")
    private var clock: TimeInterval { ProcessInfo.processInfo.systemUptime }

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard !didLaunch else { return }
        didLaunch = true
        guard install.atInstallPath else { NSApp.terminate(nil); return }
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
        item.button?.setAccessibilityLabel("Orca 网页助手")
        menu.autoenablesItems = false
        menu.delegate = self
        for row in [status, hint, step] {
            row.isEnabled = false
            menu.addItem(row)
        }
        menu.addItem(.separator())
        for row in [openPage, toggle] {
            row.target = self
            menu.addItem(row)
        }
        menu.addItem(.separator())
        #if EXTERNAL_ENTRY
        openRemote.target = self
        openRemote.image = image("globe")
        openRemote.toolTip = Actions.external.absoluteString
        menu.addItem(openRemote)
        copyRemote.target = self
        copyRemote.image = image("doc.on.doc")
        copyRemote.toolTip = Actions.external.absoluteString
        menu.addItem(copyRemote)
        openError.isEnabled = false
        openError.isHidden = true
        menu.addItem(openError)
        remoteNote.isEnabled = false
        menu.addItem(remoteNote)
        menu.addItem(.separator())
        #endif
        quit.target = self
        menu.addItem(quit)
        item.menu = menu
        openPage.image = image("safari")
        quit.image = image("power")
        update()
        // Only the primary process reaches this point. Never wait for or retry on service health.
        #if EXTERNAL_ENTRY
        openExternal()
        #endif
        if lease >= 0 { start() }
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
        // Finder reopen never opens a browser, changes the user's stopped state or creates a second service.
        false
    }

    private func image(_ name: String) -> NSImage? {
        NSImage(systemSymbolName: name, accessibilityDescription: nil)?
            .withSymbolConfiguration(.init(pointSize: 13, weight: .regular))
    }

    private func update() {
        var title = "本机服务已停止", detail = "", next = ""
        var symbol = "circle"
        let active = phase == .listening
        if phase == .stopping {
            title = "正在停止本机服务…"
        } else if let problem {
            symbol = "exclamationmark.triangle"
            switch problem {
            case "busy":
                title = "本机端口 \(install.port) 已占用"
                detail = "若旧版在运行，请另存草稿并退出网页"
                next = "请先核实占用端口的程序，再点「启动本机服务」"
            case "offline":
                title = "Orca 桌面未就绪"
                detail = active ? "请打开 Orca 桌面，再重启服务" : "请先打开 Orca 桌面，再点「启动本机服务」"
            case "runtime": title = "Orca 已重开，请重启服务"
            case "version": title = "Orca 版本不兼容，请检查版本"
            case "orca": title = "未找到可用的 Orca 桌面应用"
            case "binding":
                title = "未找到有效的本人登录绑定"
                detail = "请核对本机已有的统一登录配置"
            case "private":
                title = "本机资料目录不可用"
                detail = "请检查资料目录和访问权限"
            case "node": title = "未找到可用的 Node.js 22"
            case "browser":
                title = "本机服务运行中，浏览器打开失败"
                detail = "请检查默认浏览器，再点「打开本机聊天网页」"
            case "health": title = "网页服务未响应，请重启服务"
            case "timeout": title = "连接超时，请重新启动本机服务"
            default: title = "服务未正常运行，请重新启动"
            }
        } else if phase == .starting {
            title = "正在启动本机服务…"
            symbol = "clock"
        } else if active {
            title = "本机服务运行中 · V\(install.webVersion)"
            symbol = "checkmark.circle"
        }
        status.title = title
        status.image = image(symbol)
        hint.title = detail
        hint.isHidden = detail.isEmpty
        step.title = next
        step.isHidden = next.isEmpty
        openPage.isEnabled = active && (problem == nil || problem == "browser") && !requestedOpen && !quitting
        toggle.title = (active || phase == .starting) ? "停止本机服务" : "启动本机服务"
        toggle.image = image((active || phase == .starting) ? "stop.circle" : "play.circle")
        toggle.isEnabled = phase != .stopping && !quitting && lease >= 0
        quit.isEnabled = !quitting
        item.button?.toolTip = "Orca 网页助手 · " + title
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
        if let issue = install.portIssue() { fail(issue); return }
        guard let node = install.node else { fail("node"); return }
        guard access(install.orca, R_OK) == 0 else { fail("orca"); return }
        guard let entry = install.entry, access(entry.path, R_OK) == 0 else { fail("failed"); return }
        problem = nil
        phase = .starting
        update()
        do {
            let owned = try ServiceProcess(node: node, install: install, script: entry.path)
            child = owned
            owned.onLine = { [weak self, weak owned] line in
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
        if !owned.check(current) { fail("failed"); return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 16) { [weak self] in
            guard let self, self.pending == current else { return }
            self.fail("timeout")
        }
    }

    private var checkForOpen: Int?
    private func receive(_ line: String) {
        guard phase != .stopping, !quitting else { return }
        if line.hasPrefix("FAIL ") { fail(String(line.dropFirst(5).prefix { $0 != " " })); return }
        if phase == .starting && line == "READY \(install.port)" {
            guard child?.canServe == true else { return }
            phase = .listening
            lastCheck = clock
            update()
            return
        }
        let fields = line.split(separator: " ")
        guard phase == .listening, let current = pending, fields.count == 3, fields[0] == "STATUS",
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
            if child?.canServe == true && !Actions.open(install.url) { problem = "browser" }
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
    #if EXTERNAL_ENTRY
    @objc private func openExternal() {
        guard !quitting else { return }
        openError.isHidden = Actions.open(Actions.external)
    }
    @objc private func copyClicked() {
        guard !quitting else { return }
        copyFeedback?.cancel()
        let copied = Actions.copyExternal()
        copyRemote.title = copied ? "已复制外网地址" : "复制失败，请重试"
        copyRemote.image = image(copied ? "checkmark" : "exclamationmark.triangle")
        let reset = DispatchWorkItem { [weak self] in
            self?.copyRemote.title = "复制外网地址"
            self?.copyRemote.image = self?.image("doc.on.doc")
        }
        copyFeedback = reset
        DispatchQueue.main.asyncAfter(deadline: .now() + 3, execute: reset)
    }
    #endif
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
