import AppKit

enum Mark {
    // Coordinates in a square, measured up from its bottom edge.
    static func draw(side: CGFloat, ink: NSColor, accent: NSColor) {
        func line(_ points: [(CGFloat, CGFloat)], _ color: NSColor) {
            let shape = NSBezierPath()
            for (i, pair) in points.enumerated() {
                let p = NSPoint(x: side * pair.0 / 20, y: side * pair.1 / 20)
                if i == 0 { shape.move(to: p) } else { shape.line(to: p) }
            }
            shape.lineJoinStyle = .round
            shape.lineCapStyle = .round
            shape.lineWidth = side * 0.09
            color.setStroke()
            shape.stroke()
        }
        line([(2,16),(18,16),(18,6),(11,6),(7,2.5),(7,6),(2,6),(2,16)], ink)
        line([(6.5,11),(13.5,11)], accent)
    }

    static func template() -> NSImage {
        let image = NSImage(size: NSSize(width: 18, height: 18), flipped: false) { box in
            draw(side: box.width, ink: .black, accent: .black)
            return true
        }
        image.isTemplate = true
        return image
    }
}
