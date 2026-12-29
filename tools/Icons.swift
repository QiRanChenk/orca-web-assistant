import AppKit

@main struct Icons {
    static func main() throws {
        let output = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        for size in [16, 32, 128, 256, 512] {
            for scale in [1, 2] {
                let pixels = size * scale
                let side = CGFloat(pixels)
                let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels,
                    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                    colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
                NSGraphicsContext.saveGraphicsState()
                NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
                let square = NSRect(x: side * 0.08, y: side * 0.08, width: side * 0.84, height: side * 0.84)
                NSColor(srgbRed: 0.15, green: 0.36, blue: 0.85, alpha: 1).setFill()
                NSBezierPath(roundedRect: square, xRadius: side * 0.2, yRadius: side * 0.2).fill()
                NSGraphicsContext.current?.cgContext.translateBy(x: side * 0.19, y: side * 0.19)
                Mark.draw(side: side * 0.62, ink: .white, accent: NSColor(srgbRed: 0.56, green: 0.93, blue: 0.88, alpha: 1))
                NSGraphicsContext.restoreGraphicsState()
                let name = "icon_\(size)x\(size)" + (scale == 2 ? "@2x" : "") + ".png"
                try bitmap.representation(using: .png, properties: [:])!.write(to: output.appendingPathComponent(name))
            }
        }
    }
}
