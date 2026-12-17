// WebKit probe for the LabForge plugin-isolation fixture.
//
// The fixture is synced to the shipped seq-598 inline bootstrap:
// fixture/plugin-isolation.html + plugin-isolation.js are byte copies
// of public/plugin-isolation.html/.js (the dev `<script src>` form the
// Vite build inlines), and fixture/plugin-hash.html is that same HTML
// with the bootstrap inlined — the form the `hash` mode authorizes by
// SHA-256. Keep them in sync when public/ changes; a stale fixture
// would prove only the pre-598 external-script architecture.
// fixture/index.html is the host page every mode loads first (it loads
// host.js after the sandboxed #plugin frame; host.js's tail driver
// queries #plugin and posts the embedded entry source as
// titer-plugin-init — the source must be sent from the host page, never
// fetched whole into the frame); fixture/plugin-modified.html is the
// hash file with one tampered bootstrap byte, so modified mode must
// fail the sha256 CSP. (Low#2, r4852196953.)
//
// Usage:
//   swift probe.swift <fixture-dir> [header|control|hash|modified] [sha256-hash]
// The hash argument is required for the hash and modified modes.

import AppKit
import Foundation
import WebKit

func usageError(_ message: String) -> Never {
    FileHandle.standardError.write(Data("probe.swift: \(message)\n".utf8))
    FileHandle.standardError.write(Data("usage: swift probe.swift <fixture-dir> [header|control|hash|modified] [sha256-hash]\n".utf8))
    exit(2)
}

let args = CommandLine.arguments
guard args.count >= 2 else { usageError("missing fixture directory argument") }
let fixture = URL(fileURLWithPath: args[1])
// The config lives at the repo root — resolve it from the script's own
// location (qa/labforge-598/, two levels below the root), not from the
// process working directory, so the probe runs from anywhere.
let scriptDir = URL(fileURLWithPath: #filePath).deletingLastPathComponent().standardizedFileURL
let configURL = scriptDir
    .deletingLastPathComponent()
    .deletingLastPathComponent()
    .appendingPathComponent("src-tauri/tauri.conf.json")
let appConfig: [String: Any]
do {
    let configData = try Data(contentsOf: configURL)
    guard let parsed = try JSONSerialization.jsonObject(with: configData) as? [String: Any] else {
        usageError("\(configURL.path) is not a JSON object")
    }
    appConfig = parsed
} catch {
    usageError("cannot read \(configURL.path): \(error)")
}
guard let app = appConfig["app"] as? [String: Any] else {
    usageError("\(configURL.path) has no \"app\" object")
}
guard let security = app["security"] as? [String: Any] else {
    usageError("\(configURL.path) has no \"app.security\" object")
}
guard let directives = security["csp"] as? [String: String] else {
    usageError("\(configURL.path) has no \"app.security.csp\" string map")
}
let mainCSP = directives.sorted(by: { $0.key < $1.key }).map { "\($0.key) \($0.value)" }.joined(separator: "; ")
let mode = args.count > 2 ? args[2] : "header"
guard mode == "header" || mode == "control" || mode == "hash" || mode == "modified" else {
    usageError("unknown mode '\(mode)' (expected header, control, hash or modified)")
}
if mode == "hash" || mode == "modified" {
    guard args.count >= 4 else { usageError("mode '\(mode)' requires a sha256-hash argument") }
}

final class Probe: NSObject, WKURLSchemeHandler, WKScriptMessageHandler, WKNavigationDelegate {
    var complete = false
    var requests = [String]()
    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        guard let u = task.request.url else { return }
        let name = u.lastPathComponent
        let asset = name == "plugin-isolation.html" && (mode == "hash" || mode == "modified") ? "plugin-"+mode+".html" : name
        requests.append(name)
        print("request", name)
        let js = name.hasSuffix(".js")
        do {
            let data = try Data(contentsOf: fixture.appendingPathComponent(asset))
            var headers = ["Content-Type": js ? "text/javascript" : "text/html; charset=utf-8",
                           "Access-Control-Allow-Origin": "tauri://localhost"]
            if !js && (name != "plugin-isolation.html" || mode != "control") {
                var csp = mainCSP
                if name == "plugin-isolation.html" && (mode == "hash" || mode == "modified") {
                    let hash = args[3]
                    csp = csp.replacingOccurrences(of: " 'unsafe-eval';", with: " 'unsafe-eval' 'sha256-\(hash)';")
                }
                headers["Content-Security-Policy"] = csp
            }
            let response = HTTPURLResponse(url: u, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!
            task.didReceive(response)
            task.didReceive(data)
            task.didFinish()
        } catch {
            task.didFailWithError(error)
        }
    }
    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {}
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? String else { return }
        print(message.frameInfo.isMainFrame ? "parent" : "frame", body)
        if body == "document has LabForge mount" || body == "synthetic entry reached" { complete = true }
    }
}

let probe = Probe()
let config = WKWebViewConfiguration()
config.websiteDataStore = .nonPersistent()
config.setURLSchemeHandler(probe, forURLScheme: "tauri")
config.userContentController.add(probe, name: "report")
config.userContentController.addUserScript(WKUserScript(source: """
(function () {
  const log = (text) => window.webkit.messageHandlers.report.postMessage(text);
  document.addEventListener('securitypolicyviolation', (e) => log('CSP ' + e.violatedDirective + ' ' + e.blockedURI));
  window.addEventListener('error', (e) => log('error ' + (e.message || e.target?.src || '' )), true);
  window.addEventListener('unhandledrejection', (e) => log('rejection ' + String(e.reason)));
  window.addEventListener('message', (e) => {
    if (e.data?.type === 'titer-plugin-ready') log('saw ready');
    if (e.data?.type === 'titer-plugin-init') log('saw init');
  });
  if (window !== window.top) {
    document.addEventListener('DOMContentLoaded', () => {
      log('body ready');
      new MutationObserver(() => {
        if (document.querySelector('#labforge-plugin')) log('document has LabForge mount');
        if (document.querySelector('#synthetic')) log('synthetic entry reached');
      }).observe(document.body, {childList:true,subtree:true});
      if (document.querySelector('#labforge-plugin')) log('document has LabForge mount');
      if (document.querySelector('#synthetic')) log('synthetic entry reached');
    });
  }
})();
""", injectionTime: .atDocumentStart, forMainFrameOnly: false))
let view = WKWebView(frame: CGRect(x:0,y:0,width:800,height:700), configuration: config)
view.navigationDelegate = probe
view.load(URLRequest(url: URL(string:"tauri://localhost/index.html")!))
let deadline = Date().addingTimeInterval(6)
while !probe.complete && Date() < deadline {
    _ = RunLoop.main.run(mode: .default, before: Date().addingTimeInterval(0.1))
}
print("result", probe.complete ? "mounted" : "empty")
