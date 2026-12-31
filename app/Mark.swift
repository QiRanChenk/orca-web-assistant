import AppKit

// A speech bubble with a single wave cut through it. Paths use 20 pt, with y increasing up.
enum Mark {
    static func draw(in box: CGRect, color: NSColor) {
        guard let c = NSGraphicsContext.current?.cgContext else { return }
        c.saveGState()
        c.translateBy(x: box.minX, y: box.minY)
        c.scaleBy(x: box.width / 20, y: box.height / 20)
        c.beginTransparencyLayer(auxiliaryInfo: nil)
        c.setFillColor(color.cgColor)
        c.move(to: CGPoint(x: 5.7, y: 18.0))
        c.addLine(to: CGPoint(x: 14.3, y: 18.0))
        c.addCurve(to: CGPoint(x: 19, y: 13.3), control1: CGPoint(x: 17.4, y: 18), control2: CGPoint(x: 19, y: 16.4))
        c.addLine(to: CGPoint(x: 19, y: 9.1))
        c.addCurve(to: CGPoint(x: 14.3, y: 4.4), control1: CGPoint(x: 19, y: 6.0), control2: CGPoint(x: 17.4, y: 4.4))
        c.addLine(to: CGPoint(x: 9.3, y: 4.4))
        c.addLine(to: CGPoint(x: 4.9, y: 1.45))
        c.addCurve(to: CGPoint(x: 3.85, y: 2.1), control1: CGPoint(x: 4.35, y: 1.08), control2: CGPoint(x: 3.85, y: 1.32))
        c.addLine(to: CGPoint(x: 3.85, y: 4.74))
        c.addCurve(to: CGPoint(x: 1, y: 9.1), control1: CGPoint(x: 2.0, y: 5.35), control2: CGPoint(x: 1, y: 6.73))
        c.addLine(to: CGPoint(x: 1, y: 13.3))
        c.addCurve(to: CGPoint(x: 5.7, y: 18), control1: CGPoint(x: 1, y: 16.4), control2: CGPoint(x: 2.6, y: 18))
        c.closePath()
        c.fillPath()
        c.setBlendMode(.clear)
        c.setLineCap(.round)
        c.setLineWidth(1.95)
        c.move(to: CGPoint(x: 4.65, y: 10.35))
        c.addCurve(to: CGPoint(x: 10, y: 11.1), control1: CGPoint(x: 6.6, y: 13.55), control2: CGPoint(x: 8.1, y: 13.0))
        c.addCurve(to: CGPoint(x: 15.35, y: 11.85), control1: CGPoint(x: 11.9, y: 9.2), control2: CGPoint(x: 13.4, y: 8.65))
        c.strokePath()
        c.endTransparencyLayer()
        c.restoreGState()
    }

    static func template() -> NSImage {
        let image = NSImage(size: NSSize(width: 20, height: 20), flipped: false) { box in
            draw(in: box, color: .black)
            return true
        }
        image.isTemplate = true
        image.accessibilityDescription = "Orca 网页助手"
        return image
    }
}
