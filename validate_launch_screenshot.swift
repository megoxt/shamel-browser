import AppKit
import Foundation

guard CommandLine.arguments.count == 2 else {
  fputs("usage: validate_launch_screenshot.swift <screenshot.png>\n", stderr)
  exit(2)
}

let path = CommandLine.arguments[1]
guard
  let image = NSImage(contentsOfFile: path),
  let tiff = image.tiffRepresentation,
  let bitmap = NSBitmapImageRep(data: tiff)
else {
  fputs("could not read simulator screenshot\n", stderr)
  exit(2)
}

let xStart = bitmap.pixelsWide / 12
let xEnd = bitmap.pixelsWide * 11 / 12
let yStart = bitmap.pixelsHigh / 8
let yEnd = bitmap.pixelsHigh * 7 / 8
var samples = 0
var nonWhite = 0
var visibleInk = 0

for y in stride(from: yStart, to: yEnd, by: 4) {
  for x in stride(from: xStart, to: xEnd, by: 4) {
    guard let color = bitmap.colorAt(x: x, y: y)?.usingColorSpace(.deviceRGB) else { continue }
    let red = color.redComponent
    let green = color.greenComponent
    let blue = color.blueComponent
    samples += 1
    let minimum = min(red, min(green, blue))
    let maximum = max(red, max(green, blue))
    if minimum < 0.975 { nonWhite += 1 }
    if minimum < 0.82 || maximum - minimum > 0.08 { visibleInk += 1 }
  }
}

guard samples > 0 else {
  fputs("screenshot contained no readable pixels\n", stderr)
  exit(2)
}

let nonWhiteRatio = Double(nonWhite) / Double(samples)
let inkRatio = Double(visibleInk) / Double(samples)
print(String(format: "launch screenshot: non-white %.2f%%, visible ink %.2f%%", nonWhiteRatio * 100, inkRatio * 100))

// A deliberately minimal or auto-hidden browser chrome can leave most of the
// page white even while both WebViews are fully rendered. Reject genuinely
// blank captures by requiring substantial rendered ink as well as a small
// non-white floor, instead of treating the old 25% chrome-heavy ratio as UI.
if nonWhiteRatio < 0.10 || inkRatio < 0.01 {
  fputs("launch screenshot is blank or contains no rendered application UI\n", stderr)
  exit(1)
}
