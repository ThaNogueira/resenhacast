import Foundation

struct APIError: LocalizedError {
    let status: Int
    let message: String

    var errorDescription: String? { message }
}

private struct ErrorBody: Decodable {
    let error: String?
}

final class APIClient {
    static let shared = APIClient()

    let session: URLSession
    private let decoder = JSONDecoder()

    private init() {
        let config = URLSessionConfiguration.default
        config.httpCookieAcceptPolicy = .always
        config.httpShouldSetCookies = true
        config.httpCookieStorage = .shared
        config.urlCache = URLCache(
            memoryCapacity: 30 * 1024 * 1024,
            diskCapacity: 150 * 1024 * 1024,
            diskPath: "resenhacast-http-cache"
        )
        config.timeoutIntervalForRequest = 25
        config.waitsForConnectivity = true
        session = URLSession(configuration: config)
    }

    func request<T: Decodable>(
        _ path: String,
        method: String = "GET",
        body: Encodable? = nil
    ) async throws -> T {
        let url = buildAPIURL(path)
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue("1", forHTTPHeaderField: "X-ResenhaCast")
        req.setValue(AppConstants.baseURLString, forHTTPHeaderField: "Origin")
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONEncoder().encode(AnyEncodable(body))
        }
        return try await execute(req)
    }

    func requestEmpty(
        _ path: String,
        method: String = "POST",
        body: Encodable? = nil
    ) async throws {
        struct EmptyResponse: Decodable {
            let ok: Bool?
        }
        let _: EmptyResponse = try await request(path, method: method, body: body)
    }

    func uploadBinary<T: Decodable>(
        _ path: String,
        data: Data
    ) async throws -> T {
        let url = buildAPIURL(path)
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        req.setValue("1", forHTTPHeaderField: "X-ResenhaCast")
        req.setValue(AppConstants.baseURLString, forHTTPHeaderField: "Origin")
        req.httpBody = data
        req.timeoutInterval = 120
        return try await execute(req)
    }

    private func buildAPIURL(_ path: String) -> URL {
        let clean = path.hasPrefix("/") ? path : "/\(path)"
        return URL(string: "\(AppConstants.baseURLString)/api\(clean)")!
    }

    private func execute<T: Decodable>(_ req: URLRequest) async throws -> T {
        let (data, response) = try await session.data(for: req)
        guard let http = response as? HTTPURLResponse else {
            throw APIError(status: 0, message: "Resposta inválida do servidor.")
        }
        if !(200...299).contains(http.statusCode) {
            let err = try? decoder.decode(ErrorBody.self, from: data)
            throw APIError(status: http.statusCode, message: err?.error ?? "Erro HTTP \(http.statusCode)")
        }
        if data.isEmpty, T.self == EmptyUnit.self {
            return EmptyUnit() as! T
        }
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw APIError(status: http.statusCode, message: "Falha ao ler resposta do servidor.")
        }
    }
}

struct EmptyUnit: Decodable {}

private struct AnyEncodable: Encodable {
    private let encodeImpl: (Encoder) throws -> Void
    init(_ value: Encodable) {
        self.encodeImpl = value.encode
    }
    func encode(to encoder: Encoder) throws {
        try encodeImpl(encoder)
    }
}
