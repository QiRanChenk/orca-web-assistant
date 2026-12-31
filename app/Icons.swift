import AppKit

@main
struct Icons {
    static func png(_ file: URL, size: Int, _ drawing: (CGContext) -> Void) throws {
        let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        let gc = NSGraphicsContext(bitmapImageRep: rep)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = gc
        let c = gc.cgContext
        c.scaleBy(x: CGFloat(size)/1024, y: CGFloat(size)/1024)
        drawing(c)
        gc.flushGraphics()
        NSGraphicsContext.restoreGraphicsState()
        try rep.representation(using: .png, properties: [:])!.write(to: file)
    }

    static func main() throws {
        let out = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        let iconset = out.appendingPathComponent("AppIcon.iconset", isDirectory: true)
        try FileManager.default.createDirectory(at: iconset, withIntermediateDirectories: false)
        for pt in [16,32,128,256,512] {
            for scale in [1,2] {
                let suffix = scale == 1 ? "" : "@2x"
                try png(iconset.appendingPathComponent("icon_\(pt)x\(pt)\(suffix).png"), size: pt*scale) { c in
                    let tile = NSBezierPath(roundedRect: CGRect(x: 100, y: 100, width: 824, height: 824),
                                            xRadius: 191, yRadius: 191)
                    c.saveGState()
                    c.setShadow(offset: CGSize(width: 0,height: -15), blur: 25,
                        color: NSColor(calibratedWhite: 0, alpha: 0.23).cgColor)
                    NSColor.white.setFill()
                    tile.fill()
                    c.restoreGState()
                    let gradient = NSGradient(colors: [
                        NSColor(srgbRed: 0.034, green: 0.78, blue: 0.70, alpha: 1),
                        NSColor(srgbRed: 0.01, green: 0.45, blue: 0.71, alpha: 1),
                        NSColor(srgbRed: 0.065, green: 0.19, blue: 0.43, alpha: 1)])!
                    gradient.draw(in: tile, angle: -66)
                    tile.lineWidth = 3
                    NSColor(white: 1,alpha: 0.23).setStroke()
                    tile.stroke()
                    c.saveGState()
                    c.setShadow(offset: CGSize(width: 0,height: -8), blur: 17,
                        color: NSColor(white: 0,alpha: 0.10).cgColor)
                    Mark.draw(in: CGRect(x: 215,y: 201,width: 594,height: 594), color: .white)
                    c.restoreGState()
                }
            }
        }
        guard Mark.template().isTemplate else { exit(1) }
        for scale in [1,2,8] {
            try png(out.appendingPathComponent("菜单图标-\(scale)x.png"), size: 64*scale) { c in
                c.scaleBy(x: 16, y: 16)
                for i in 0...1 {
                    let y = CGFloat(i)*32
                    NSColor(white: i == 0 ? 0.13 : 0.95, alpha: 1).setFill()
                    c.fill(CGRect(x: 0,y: y,width: 64,height: 32))
                    Mark.draw(in: CGRect(x: 22,y: y+6,width: 20,height: 20), color: i == 0 ? .white : .black)
                }
            }
        }
    }
}
