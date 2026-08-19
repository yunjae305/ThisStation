import Foundation

/// 위젯 한 칸에 놓이는 열차.
struct WidgetTrain: Identifiable {
  let id = UUID()
  /// 트랙 칸 인덱스. 칸 밖이면 nil
  let slotIndex: Int?
  let etaSeconds: Int?
  let express: Bool
  let terminalName: String

  var etaLabel: String {
    guard let etaSeconds else { return "" }
    if etaSeconds <= 30 { return "곧 도착" }
    return "\(Int((Double(etaSeconds) / 60).rounded()))분"
  }
}

/// 한쪽 방면의 트랙.
struct WidgetTrack {
  let label: String
  /// 화면 왼쪽 → 오른쪽 순서의 칸 이름
  let stations: [String]
  let centerSlot: Int
  let movesRight: Bool
  let trains: [WidgetTrain]

  var headline: String {
    movesRight ? "\(label) →" : "← \(label)"
  }
}

struct WidgetBoard {
  let station: String
  let lineName: String
  let color: String
  let forward: WidgetTrack
  let backward: WidgetTrack
  let updatedAt: Date

  /// 앱이 아직 역을 고르지 않았을 때 보여줄 자리표시자.
  static func placeholder(station: String = "신논현") -> WidgetBoard {
    WidgetBoard(
      station: station,
      lineName: "9호선",
      color: "#BB8336",
      forward: WidgetTrack(
        label: "중앙보훈병원 방면",
        stations: ["고속터미널", "사평", station],
        centerSlot: 2,
        movesRight: true,
        trains: [WidgetTrain(slotIndex: 1, etaSeconds: 90, express: false, terminalName: "중앙보훈병원")]
      ),
      backward: WidgetTrack(
        label: "개화 방면",
        stations: [station, "언주", "선정릉"],
        centerSlot: 0,
        movesRight: false,
        trains: [WidgetTrain(slotIndex: 2, etaSeconds: 240, express: false, terminalName: "개화")]
      ),
      updatedAt: Date()
    )
  }
}

/// 도착정보를 위젯이 그릴 모양으로 바꾼다.
/// src/widget/snapshot.ts 의 buildWidgetSnapshot 과 같은 규칙을 따른다.
enum BoardBuilder {
  static func build(config: WidgetConfig, arrivals: [Arrival], now: Date = Date()) -> WidgetBoard {
    WidgetBoard(
      station: config.station,
      lineName: config.lineName,
      color: config.color,
      forward: track(config: config, arrivals: arrivals, sign: 1),
      backward: track(config: config, arrivals: arrivals, sign: -1),
      updatedAt: now
    )
  }

  /// 중심역에서 목표 역으로 가려면 계통 배열 인덱스가 커지는지 작아지는지.
  private static func signTowards(sequence: [String], from: Int, target: String) -> Int? {
    guard let index = sequence.lastIndex(of: target), index != from else { return nil }
    return index > from ? 1 : -1
  }

  private static func slotIndices(config: WidgetConfig, sign: Int) -> [Int] {
    var indices: [Int] = []
    for k in stride(from: config.radius, through: 0, by: -1) {
      let index = config.centerIndex - k * sign
      guard index >= 0, index < config.sequence.count else { continue }
      indices.append(index)
    }
    return indices.sorted()
  }

  private static func track(config: WidgetConfig, arrivals: [Arrival], sign: Int) -> WidgetTrack {
    let indices = slotIndices(config: config, sign: sign)
    let stations = indices.map { config.sequence[$0] }

    var trains: [WidgetTrain] = []
    for arrival in arrivals where arrival.subwayId == config.lineId {
      guard let terminal = arrival.bstatnNm,
            signTowards(sequence: config.sequence, from: config.centerIndex, target: terminal) == sign
      else { continue }

      // arvlMsg3 은 그 열차가 지금 있는 역 이름이다.
      var slot: Int? = nil
      if let at = arrival.arvlMsg3, let sequenceIndex = config.sequence.firstIndex(of: at) {
        slot = indices.firstIndex(of: sequenceIndex)
      }
      let eta = Int(arrival.barvlDt ?? "")
      trains.append(
        WidgetTrain(
          slotIndex: slot,
          etaSeconds: (eta ?? 0) > 0 ? eta : nil,
          express: arrival.btrainSttus == "급행",
          terminalName: terminal
        )
      )
    }
    trains.sort { ($0.etaSeconds ?? Int.max) < ($1.etaSeconds ?? Int.max) }

    let destinationIndex = sign == 1 ? config.sequence.count - 1 : 0
    let destination = config.sequence.indices.contains(destinationIndex)
      ? config.sequence[destinationIndex]
      : config.station

    return WidgetTrack(
      label: "\(destination) 방면",
      stations: stations,
      centerSlot: sign == 1 ? max(stations.count - 1, 0) : 0,
      movesRight: sign == 1,
      trains: Array(trains.prefix(3))
    )
  }
}
