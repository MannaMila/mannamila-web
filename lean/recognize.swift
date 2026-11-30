// macOS Vision performs text recognition on device.
import Foundation
import Vision
let input = FileHandle.standardInput.readDataToEndOfFile()
do {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["en-US"]
    request.usesLanguageCorrection = false
    try VNImageRequestHandler(data: input).perform([request])
    print((request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n"))
} catch {
    FileHandle.standardError.write(Data("Could not read this image.".utf8))
    exit(1)
}
