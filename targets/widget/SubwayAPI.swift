import Foundation

/// 앱이 App Group 에 써 둔 위젯 설정. src/widget/snapshot.ts 의 WidgetConfig 와 같은 구조다.
struct WidgetConfig: Codable {
  let lineId: String
  let lineName: String
  let color: String
  let station: String
  let sequence: [String]
  let centerIndex: Int
  let radius: Int
  let apiKey: String

  static let storageKey = "widgetConfig"
  static let appGroup = "group.com.yunjae305.thisstation.widget"

  /// App Group 의 UserDefaults 에서 설정을 읽는다.
  static func load() -> WidgetConfig? {
    guard let defaults = UserDefaults(suiteName: appGroup),
          let raw = defaults.string(forKey: storageKey),
          let data = raw.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(WidgetConfig.self, from: data)
  }
}

/// 실시간 도착정보 API 의 한 행에서 위젯이 쓰는 필드만 추린 것.
struct Arrival: Decodable {
  let subwayId: String
  let bstatnNm: String?
  let barvlDt: String?
  let btrainSttus: String?
  let arvlMsg2: String?
  let arvlMsg3: String?
  let lstcarAt: String?
}

private struct ArrivalResponse: Decodable {
  let realtimeArrivalList: [Arrival]?
  let errorMessage: ErrorMessage?
  let code: String?

  struct ErrorMessage: Decodable {
    let code: String?
    let message: String?
  }
}

enum SubwayAPIError: Error {
  case badResponse
  case api(String)
}

enum SubwayAPI {
  /// 'sample' 키는 한 번에 5행까지만 돌려준다.
  private static let rowLimitCode = "ERROR-336"

  static func fetchArrivals(station: String, apiKey: String) async throws -> [Arrival] {
    let key = apiKey.isEmpty ? "sample" : apiKey
    do {
      return try await request(station: station, apiKey: key, rows: 20)
    } catch SubwayAPIError.api(let code) where code == rowLimitCode {
      return try await request(station: station, apiKey: key, rows: 5)
    }
  }

  private static func request(station: String, apiKey: String, rows: Int) async throws -> [Arrival] {
    var components = URLComponents()
    components.scheme = "http"
    components.host = "swopenapi.seoul.go.kr"
    components.path = "/api/subway/\(apiKey)/json/realtimeStationArrival/0/\(rows)/\(station)"
    guard let url = components.url else { throw SubwayAPIError.badResponse }

    var request = URLRequest(url: url)
    request.timeoutInterval = 10

    let (data, response) = try await URLSession.shared.data(for: request)
    guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
      throw SubwayAPIError.badResponse
    }
    let decoded = try JSONDecoder().decode(ArrivalResponse.self, from: data)
    let code = decoded.errorMessage?.code ?? decoded.code
    if let code, code != "INFO-000", code != "INFO-200" {
      throw SubwayAPIError.api(code)
    }
    return decoded.realtimeArrivalList ?? []
  }
}
