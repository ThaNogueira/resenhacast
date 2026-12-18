import Foundation

final class RealtimeSocket {
    private var task: URLSessionWebSocketTask?
    private var pingTimer: Timer?
    private var reconnectTask: Task<Void, Never>?
    private var isActive = false
    private var retryDelay: UInt64 = 1_000_000_000 // 1s

    var onEvent: (([String: Any]) -> Void)?
    var onConnectionStateChange: ((Bool) -> Void)?

    func connect() {
        isActive = true
        retryDelay = 1_000_000_000
        openSocket()
    }

    func disconnect() {
        isActive = false
        reconnectTask?.cancel()
        reconnectTask = nil
        pingTimer?.invalidate()
        pingTimer = nil
        task?.cancel(with: .normalClosure, reason: nil)
        task = nil
        Task { @MainActor in
            self.onConnectionStateChange?(false)
        }
    }

    func send(_ payload: [String: Any]) {
        guard let task,
              let data = try? JSONSerialization.data(withJSONObject: payload),
              let text = String(data: data, encoding: .utf8) else { return }
        task.send(.string(text)) { _ in }
    }

    private func openSocket() {
        guard isActive else { return }
        task?.cancel(with: .goingAway, reason: nil)

        var req = URLRequest(url: AppConstants.wsURL)
        req.setValue(AppConstants.baseURLString, forHTTPHeaderField: "Origin")
        let cookies = HTTPCookieStorage.shared.cookies(for: AppConstants.baseURL) ?? []
        let cookieHeader = HTTPCookie.requestHeaderFields(with: cookies)
        for (k, v) in cookieHeader {
            req.setValue(v, forHTTPHeaderField: k)
        }

        let wsTask = APIClient.shared.session.webSocketTask(with: req)
        self.task = wsTask
        wsTask.resume()

        startPingLoop(for: wsTask)
        receiveLoop(for: wsTask)
    }

    private func startPingLoop(for wsTask: URLSessionWebSocketTask) {
        DispatchQueue.main.async { [weak self] in
            self?.pingTimer?.invalidate()
            self?.pingTimer = Timer.scheduledTimer(withTimeInterval: 18.0, repeats: true) { [weak self, weak wsTask] _ in
                guard let self, let wsTask, self.task === wsTask else { return }
                wsTask.sendPing { err in
                    if err != nil {
                        self.scheduleReconnect(failedTask: wsTask)
                    }
                }
            }
        }
    }

    private func receiveLoop(for wsTask: URLSessionWebSocketTask) {
        wsTask.receive { [weak self] result in
            guard let self, self.task === wsTask else { return }
            switch result {
            case .success(let message):
                Task { @MainActor in
                    self.retryDelay = 1_000_000_000
                    self.onConnectionStateChange?(true)
                }
                switch message {
                case .string(let text):
                    if let data = text.data(using: .utf8),
                       let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                        Task { @MainActor in
                            self.onEvent?(json)
                        }
                    }
                case .data(let data):
                    if let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                        Task { @MainActor in
                            self.onEvent?(json)
                        }
                    }
                @unknown default:
                    break
                }
                self.receiveLoop(for: wsTask)
            case .failure:
                self.scheduleReconnect(failedTask: wsTask)
            }
        }
    }

    private func scheduleReconnect(failedTask: URLSessionWebSocketTask) {
        guard isActive, task === failedTask else { return }
        task = nil
        DispatchQueue.main.async { [weak self] in
            self?.pingTimer?.invalidate()
            self?.pingTimer = nil
        }
        Task { @MainActor in
            self.onConnectionStateChange?(false)
        }
        reconnectTask?.cancel()
        let delay = retryDelay
        retryDelay = min(8_000_000_000, retryDelay * 2)
        reconnectTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: delay)
            guard !Task.isCancelled else { return }
            self?.openSocket()
        }
    }
}
