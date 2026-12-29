import Darwin
import Foundation

struct Homepage {
    enum Invalid: Error { case url, file }
    private struct Settings: Codable {
        let homepage: String
    }
    private(set) var url: URL?
    private var opened = false

    static func parse(_ value: String) throws -> URL? {
        let text = value.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { return nil }
        // A plain HTTPS domain with optional port and a short, non-encoded path.
        let syntax = #"^https://(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?::[1-9][0-9]{0,4})?(?:/[a-z0-9_.~-]{0,40})*$"#
        guard text.utf8.count <= 512, text.utf8.allSatisfy({ $0 < 128 }),
              text.range(of: syntax, options: [.regularExpression, .caseInsensitive]) != nil,
              let parts = URLComponents(string: text),
              let host = parts.host?.lowercased(), host.count <= 253,
              let suffix = host.split(separator: ".").last,
              !["localhost", "local", "internal", "lan", "home", "arpa", "onion", "corp"].contains(String(suffix)),
              (parts.port ?? 443) <= 65535,
              !parts.path.contains("//"), !parts.path.split(separator: "/").contains(where: { $0 == "." || $0 == ".." }),
              parts.user == nil, parts.password == nil, parts.query == nil, parts.fragment == nil,
              let url = parts.url else { throw Invalid.url }
        return url
    }

    mutating func onLaunch() -> URL? {
        guard !opened else { return nil }
        opened = true
        return url
    }

    mutating func load(from directory: URL) {
        url = nil
        let file = directory.appendingPathComponent("homepage.json")
        let fd = open(file.path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC)
        guard fd >= 0 else { return }
        defer { close(fd) }
        var st = stat()
        guard fstat(fd, &st) == 0, st.st_uid == getuid(), st.st_nlink == 1, st.st_size <= 4096,
              st.st_mode & S_IFMT == S_IFREG, st.st_mode & 0o077 == 0 else { return }
        var data = [UInt8](repeating: 0, count: 4097)
        let count = read(fd, &data, 4097)
        guard count == st.st_size, let settings = try? JSONDecoder().decode(Settings.self, from: Data(data.prefix(count))) else { return }
        url = try? Self.parse(settings.homepage)
    }

    mutating func save(_ value: String, to directory: URL) throws {
        let address = try Self.parse(value)
        let file = directory.appendingPathComponent("homepage.json")
        let data = try JSONEncoder().encode(Settings(homepage: address?.absoluteString ?? ""))
        try data.write(to: file, options: .atomic)
        guard chmod(file.path, 0o600) == 0 else { throw Invalid.file }
        url = address
    }
}
