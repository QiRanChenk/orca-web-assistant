import Darwin
import Foundation

struct Install {
    private let bundle = Bundle.main
    let home = FileManager.default.homeDirectoryForCurrentUser
    let port = (Bundle.main.infoDictionary?["OWPort"] as? NSNumber)?.uint16Value ?? 0
    let webVersion = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
    let folder = Bundle.main.infoDictionary?["OWStorage"] as? String ?? ""
    var support: URL {
        home.appendingPathComponent("Library/Application Support", isDirectory: true)
            .appendingPathComponent(folder, isDirectory: true)
    }
    var entry: URL? { bundle.resourceURL?.appendingPathComponent("Service/start.cjs") }
    var url: URL { URL(string: "http://127.0.0.1:\(port)/")! }
    let orca = "/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/cli/runtime/client.js"
    // Finder has a minimal PATH. Do not source the interactive shell or search writable CWD.
    var node: String? {
        ["/opt/homebrew/opt/node@22/bin/node", "/opt/homebrew/bin/node",
         "/usr/local/opt/node@22/bin/node", "/usr/local/bin/node"].first { path in
            var st = stat()
            return stat(path, &st) == 0 && st.st_mode & S_IFMT == S_IFREG &&
                   st.st_mode & 0o002 == 0 && access(path, X_OK) == 0
        }
    }

    private func canonical(_ path: String) -> Bool {
        // Foundation also rewrites /private/tmp to /tmp on macOS. Compare
        // physical paths so a symlink is rejected without alias normalization.
        guard let resolved = realpath(path, nil) else { return false }
        defer { free(resolved) }
        return String(cString: resolved) == path
    }

    // A build/rollback copy must never accidentally launch a second release.
    var atInstallPath: Bool {
        guard let name = bundle.infoDictionary?["CFBundleName"] as? String,
              let resolved = realpath(bundle.bundleURL.path, nil) else { return false }
        defer { free(resolved) }
        let expected = home.appendingPathComponent("Applications", isDirectory: true)
            .appendingPathComponent(name + ".app", isDirectory: true)
        return String(cString: resolved) == expected.path && canonical(expected.path)
    }

    enum Lock { case held(Int32), duplicate, unsafe }
    func lock() -> Lock {
        guard getuid() != 0, port > 1024, !folder.isEmpty, folder != ".", folder != "..",
              !folder.contains("/"), !webVersion.isEmpty else { return .unsafe }
        if mkdir(support.path, 0o700) != 0 && errno != EEXIST { return .unsafe }
        var st = stat()
        guard lstat(support.path, &st) == 0, st.st_uid == getuid(),
              st.st_mode & S_IFMT == S_IFDIR, st.st_mode & 0o777 == 0o700,
              canonical(support.path) else { return .unsafe }
        // Lock the directory itself. No stale PID file, no process discovery or force takeover.
        let fd = open(support.path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC)
        guard fd >= 0 else { return .unsafe }
        guard fstat(fd, &st) == 0, st.st_uid == getuid(), st.st_mode & 0o777 == 0o700
        else { close(fd); return .unsafe }
        if flock(fd, LOCK_EX | LOCK_NB) != 0 {
            let conflict = errno == EWOULDBLOCK
            close(fd)
            return conflict ? .duplicate : .unsafe
        }
        return .held(fd)
    }

    // Bind only. An existing listener receives no requests, credentials or stop commands.
    func portIssue() -> String? {
        let fd = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP)
        guard fd >= 0 else { return "failed" }
        defer { close(fd) }
        var reuse: Int32 = 1
        _ = setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &reuse, socklen_t(MemoryLayout.size(ofValue: reuse)))
        var addr = sockaddr_in()
        addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        addr.sin_family = sa_family_t(AF_INET)
        addr.sin_port = port.bigEndian
        addr.sin_addr.s_addr = inet_addr("127.0.0.1")
        let rc = withUnsafePointer(to: &addr) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                bind(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
            }
        }
        if rc == 0 { return nil }
        return errno == EADDRINUSE ? "busy" : "failed"
    }
}

// All I/O and reaping happen on the main queue. Only an unreaped child created here can
// receive a signal. Even a very fast PID reuse cannot turn a delayed stop into a stray kill.
final class ServiceProcess {
    private let pid: pid_t
    private let channel: Int32
    private let input: DispatchSourceRead
    private let exit: DispatchSourceProcess
    private var bytes = [UInt8]()
    private var closing = false
    private var ended = false
    var onLine: (String) -> Void = { _ in }
    var onExit: () -> Void = {}

    enum SpawnError: Error { case invalid }
    private static func check(_ result: Int32) throws {
        if result != 0 { throw SpawnError.invalid }
    }

    private static func spawn(node: String, install: Install, script: String, socket: Int32) throws -> pid_t {
        var actions: posix_spawn_file_actions_t?
        var attrs: posix_spawnattr_t?
        try check(posix_spawn_file_actions_init(&actions))
        defer { posix_spawn_file_actions_destroy(&actions) }
        try check(posix_spawnattr_init(&attrs))
        defer { posix_spawnattr_destroy(&attrs) }
        try check(posix_spawnattr_setflags(&attrs, Int16(POSIX_SPAWN_CLOEXEC_DEFAULT)))
        for fd: Int32 in 0...2 {
            try check(posix_spawn_file_actions_addopen(&actions, fd, "/dev/null", O_RDWR, 0))
        }
        try check(posix_spawn_file_actions_adddup2(&actions, socket, 3))
        if #available(macOS 26, *) {
            try check(posix_spawn_file_actions_addchdir(&actions, install.support.path))
        } else {
            try check(posix_spawn_file_actions_addchdir_np(&actions, install.support.path))
        }
        var argv = [node, "--no-global-search-paths", script].map { strdup($0) }
        var envp = ["HOME=" + install.home.path, "USER=" + NSUserName(),
                    "PATH=/usr/bin:/bin:/usr/sbin:/sbin", "LANG=zh_CN.UTF-8"].map { strdup($0) }
        defer {
            for p in argv { free(p) }
            for p in envp { free(p) }
        }
        guard !argv.contains(where: { $0 == nil }), !envp.contains(where: { $0 == nil })
        else { throw SpawnError.invalid }
        argv.append(nil)
        envp.append(nil)
        var pid: pid_t = 0
        try check(posix_spawn(&pid, node, &actions, &attrs, &argv, &envp))
        return pid
    }

    init(node: String, install: Install, script: String) throws {
        var sockets = [Int32](repeating: -1, count: 2)
        try Self.check(socketpair(AF_UNIX, SOCK_STREAM, 0, &sockets))
        let fd = sockets[0]
        defer { close(sockets[1]) }
        do {
            var one: Int32 = 1
            try Self.check(setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &one, socklen_t(MemoryLayout.size(ofValue: one))))
            pid = try Self.spawn(node: node, install: install, script: script, socket: sockets[1])
        } catch {
            close(fd)
            throw error
        }
        channel = fd
        input = DispatchSource.makeReadSource(fileDescriptor: fd, queue: .main)
        exit = DispatchSource.makeProcessSource(identifier: pid, eventMask: .exit, queue: .main)
        input.setEventHandler { [weak self] in self?.read() }
        input.setCancelHandler { close(fd) }
        exit.setEventHandler { [weak self] in _ = self?.running() }
        input.resume()
        exit.resume()
        // Handle a child that exited before the process source was registered.
        DispatchQueue.main.async { [weak self] in _ = self?.running() }
    }

    private func read() {
        guard !input.isCancelled else { return }
        var chunk = [UInt8](repeating: 0, count: 256)
        while true {
            let n = recv(channel, &chunk, chunk.count, MSG_DONTWAIT)
            if n < 0 && errno == EINTR { continue }
            if n < 0 && (errno == EAGAIN || errno == EWOULDBLOCK) { return }
            if n <= 0 {
                if !closing && !ended { stop() }
                input.cancel()
                return
            }
            for byte in chunk.prefix(n) {
                if byte == 10 {
                    let line = String(decoding: bytes, as: UTF8.self)
                    bytes.removeAll(keepingCapacity: true)
                    onLine(line)
                } else if bytes.count < 96 { bytes.append(byte) }
                else { stop(); return }
            }
        }
    }

    func running() -> Bool {
        guard !ended else { return false }
        var status: Int32 = 0
        var value: Int32
        repeat { value = waitpid(pid, &status, WNOHANG) } while value == -1 && errno == EINTR
        if value == 0 { return true }
        ended = true
        read()
        exit.cancel()
        input.cancel()
        onExit()
        return false
    }

    func check(_ number: Int) -> Bool {
        guard !closing, running(), !input.isCancelled else { return false }
        let text = "CHECK \(number)\n"
        return text.withCString { send(channel, $0, text.utf8.count, MSG_DONTWAIT) == text.utf8.count }
    }

    func stop() {
        guard !ended, !closing else { return }
        closing = true
        if !input.isCancelled { _ = shutdown(channel, SHUT_WR) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
            guard let self, self.running() else { return }
            _ = kill(self.pid, SIGKILL)
        }
    }

    var canServe: Bool { !closing && !ended && !input.isCancelled && running() }
}
