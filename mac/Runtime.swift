import Darwin
import Foundation

struct Install {
    let home: URL
    let support: URL
    let entry: URL?
    init(home: URL = FileManager.default.homeDirectoryForCurrentUser, resources: URL? = Bundle.main.resourceURL) {
        self.home = home
        support = home.appendingPathComponent("Library/Application Support/WebAssistantCommunity", isDirectory: true)
        entry = resources?.appendingPathComponent("Service/service.cjs")
    }
    // Finder has a minimal PATH. Do not source the interactive shell or search writable CWD.
    var node: String? {
        ["/opt/homebrew/opt/node@22/bin/node", "/opt/homebrew/opt/node@24/bin/node", "/opt/homebrew/bin/node",
         "/usr/local/opt/node@22/bin/node", "/usr/local/opt/node@24/bin/node", "/usr/local/bin/node"].first { path in
            var st = stat()
            return stat(path, &st) == 0 && st.st_mode & S_IFMT == S_IFREG &&
                   (st.st_uid == getuid() || st.st_uid == 0) && st.st_mode & 0o022 == 0 && access(path, X_OK) == 0
        }
    }

    enum Lock { case held(Int32), duplicate, unsafe }
    func lock() -> Lock {
        guard getuid() != 0 else { return .unsafe }
        if mkdir(support.path, 0o700) != 0 && errno != EEXIST { return .unsafe }
        var st = stat()
        guard lstat(support.path, &st) == 0, st.st_uid == getuid(),
              st.st_mode & S_IFMT == S_IFDIR, st.st_mode & 0o777 == 0o700,
              support.resolvingSymlinksInPath().path == support.path else { return .unsafe }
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
    var onResponse: (String) -> Void = { _ in }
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
        #if compiler(>=6.2)
        if #available(macOS 26, *) {
            try check(posix_spawn_file_actions_addchdir(&actions, install.support.path))
        } else {
            try check(posix_spawn_file_actions_addchdir_np(&actions, install.support.path))
        }
        #else
        try check(posix_spawn_file_actions_addchdir_np(&actions, install.support.path))
        #endif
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
                    onResponse(line)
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

    func check(_ number: Int, open: Bool = false) -> Bool {
        guard !closing, running(), !input.isCancelled else { return false }
        let text = (open ? "OPEN " : "CHECK ") + "\(number)\n"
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
