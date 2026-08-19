import SwiftUI
import WidgetKit

// MARK: - 전광판 색상

private enum Led {
  static let background = Color(red: 0.031, green: 0.047, blue: 0.039)
  static let bright = Color(red: 0.224, green: 1.0, blue: 0.478)
  static let dim = Color(red: 0.110, green: 0.478, blue: 0.235)
  static let muted = Color(red: 0.059, green: 0.239, blue: 0.125)
  static let amber = Color(red: 1.0, green: 0.714, blue: 0.153)
  static let faint = Color(red: 0.290, green: 0.353, blue: 0.322)
}

// MARK: - 타임라인

struct BoardEntry: TimelineEntry {
  let date: Date
  let board: WidgetBoard?
  let message: String?
}

struct BoardProvider: TimelineProvider {
  func placeholder(in context: Context) -> BoardEntry {
    BoardEntry(date: Date(), board: WidgetBoard.placeholder(), message: nil)
  }

  func getSnapshot(in context: Context, completion: @escaping (BoardEntry) -> Void) {
    if context.isPreview {
      completion(placeholder(in: context))
      return
    }
    Task { completion(await load()) }
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<BoardEntry>) -> Void) {
    Task {
      let entry = await load()
      // 실시간 정보라 자주 갱신해야 하지만, WidgetKit 이 실제 주기를 조절한다.
      let next = Calendar.current.date(byAdding: .minute, value: 5, to: Date()) ?? Date().addingTimeInterval(300)
      completion(Timeline(entries: [entry], policy: .after(next)))
    }
  }

  private func load() async -> BoardEntry {
    guard let config = WidgetConfig.load() else {
      return BoardEntry(date: Date(), board: nil, message: "앱에서 역을 선택해주세요")
    }
    do {
      let arrivals = try await SubwayAPI.fetchArrivals(station: config.station, apiKey: config.apiKey)
      return BoardEntry(date: Date(), board: BoardBuilder.build(config: config, arrivals: arrivals), message: nil)
    } catch {
      return BoardEntry(date: Date(), board: nil, message: "실시간 정보를 불러오지 못했어요")
    }
  }
}

// MARK: - 화면

struct TrackView: View {
  let track: WidgetTrack
  let compact: Bool

  private var occupiedSlots: Set<Int> {
    Set(track.trains.compactMap(\.slotIndex))
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 3) {
      HStack {
        if track.movesRight {
          Text(track.headline)
            .font(.system(size: compact ? 9 : 10, weight: .bold, design: .monospaced))
            .foregroundStyle(Led.bright)
          Spacer(minLength: 4)
          Text(track.trains.first?.etaLabel ?? "")
            .font(.system(size: compact ? 9 : 10, weight: .bold, design: .monospaced))
            .foregroundStyle(Led.amber)
        } else {
          Text(track.trains.first?.etaLabel ?? "")
            .font(.system(size: compact ? 9 : 10, weight: .bold, design: .monospaced))
            .foregroundStyle(Led.amber)
          Spacer(minLength: 4)
          Text(track.headline)
            .font(.system(size: compact ? 9 : 10, weight: .bold, design: .monospaced))
            .foregroundStyle(Led.bright)
        }
      }

      HStack(spacing: 0) {
        ForEach(Array(track.stations.enumerated()), id: \.offset) { index, station in
          VStack(spacing: 2) {
            Rectangle()
              .fill(occupiedSlots.contains(index) ? Led.bright : Led.muted)
              .frame(width: occupiedSlots.contains(index) ? 16 : 6, height: occupiedSlots.contains(index) ? 8 : 3)
              .clipShape(RoundedRectangle(cornerRadius: 2))
            Text(station)
              .font(.system(size: compact ? 8 : 9, weight: .semibold, design: .monospaced))
              .foregroundStyle(index == track.centerSlot ? .white : Led.dim)
              .lineLimit(1)
              .minimumScaleFactor(0.6)
          }
          .frame(maxWidth: .infinity)
        }
      }
    }
  }
}

struct BoardWidgetView: View {
  var entry: BoardEntry
  @Environment(\.widgetFamily) private var family

  private var compact: Bool { family == .systemSmall }

  var body: some View {
    Group {
      if let board = entry.board {
        VStack(alignment: .leading, spacing: 6) {
          HStack {
            Text(board.station)
              .font(.system(size: compact ? 13 : 15, weight: .bold, design: .monospaced))
              .foregroundStyle(.white)
            Spacer(minLength: 4)
            Text(board.lineName)
              .font(.system(size: 9, weight: .semibold, design: .monospaced))
              .foregroundStyle(Led.dim)
          }

          TrackView(track: board.forward, compact: compact)
          Rectangle().fill(Led.muted).frame(height: 1)
          TrackView(track: board.backward, compact: compact)

          Spacer(minLength: 0)

          Text(board.updatedAt, style: .time)
            .font(.system(size: 8, design: .monospaced))
            .foregroundStyle(Led.faint)
        }
      } else {
        VStack(spacing: 6) {
          Text("지하철 전광판")
            .font(.system(size: 12, weight: .bold, design: .monospaced))
            .foregroundStyle(Led.bright)
          Text(entry.message ?? "앱에서 역을 선택해주세요")
            .font(.system(size: 10, design: .monospaced))
            .foregroundStyle(Led.dim)
            .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .containerBackground(Led.background, for: .widget)
  }
}

@main
struct SubwayBoardWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "SubwayBoardWidget", provider: BoardProvider()) { entry in
      BoardWidgetView(entry: entry)
    }
    .configurationDisplayName("지하철 전광판")
    .description("앱에서 고른 역의 실시간 열차 위치를 홈 화면에서 바로 확인하세요.")
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}
