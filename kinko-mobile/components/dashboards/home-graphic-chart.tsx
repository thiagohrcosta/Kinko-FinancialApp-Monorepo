import { useCallback, useMemo, useState } from "react";
import { StyleSheet, View, Text, TouchableOpacity, Pressable, useWindowDimensions } from "react-native";
import {
  Canvas,
  Path,
  Skia,
  Circle,
  Line,
} from "@shopify/react-native-skia";
import * as d3 from "d3-shape";
import { scaleLinear } from "d3-scale";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { LoadState } from "@/components/ui/form";
import { useFocusedData } from "@/hooks/use-focused-data";
import { dayOfMonth, shortDay } from "@/utils/dates";
import { getInsights, type InsightRange, type InsightsResponse } from "@/services/get-insights";

const NO_DATA: InsightsResponse = { dates: [], income: [], expenses: [] };

export default function InsightChart() {
  const [range, setRange] = useState<InsightRange>("7D");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const { data, error, reload } = useFocusedData(useCallback(() => getInsights(range), [range]));
  const { dates, income, expenses } = data ?? NO_DATA;

  function changeRange(next: InsightRange) {
    setActiveIndex(null);
    setRange(next);
  }

  // The card has 20 points of margin and 20 of padding on each side.
  const width = Math.min(useWindowDimensions().width, 600) - 80;
  const height = 200;
  const padding = 35;

  const hasData = income.length > 1 && [...income, ...expenses].some((value) => value > 0);

  const { yScale, ticks } = useMemo(() => {
    const allValues = [...income, ...expenses];
    const scale = scaleLinear().domain([0, Math.max(1, ...allValues)]).nice(5);
    const [niceMin, niceMax] = scale.domain();
    const generatedTicks = scale.ticks(4);

    const yScale = (value: number) => {
      const scaled =
        ((value - niceMin) / (niceMax - niceMin)) *
        (height - padding * 2);
      return height - padding - scaled;
    };

    return { yScale, ticks: generatedTicks };
  }, [income, expenses]);

  const xScale = (index: number, length: number) =>
    padding + (index * (width - padding * 2)) / (length - 1);

  const createLine = (data: number[]) => {
    const line = d3
      .line<number>()
      .x((_, i) => xScale(i, data.length))
      .y((d) => yScale(d))
      .curve(d3.curveMonotoneX);

    return Skia.Path.MakeFromSVGString(line(data) ?? "")!;
  };

  const createArea = (data: number[]) => {
    const area = d3
      .area<number>()
      .x((_, i) => xScale(i, data.length))
      .y0(height - padding)
      .y1((d) => yScale(d))
      .curve(d3.curveMonotoneX);

    return Skia.Path.MakeFromSVGString(area(data) ?? "")!;
  };

  // Thirty numbers don't fit under the chart.
  const labelEvery = Math.ceil(dates.length / 14);

  const incomeLine = createLine(income);
  const expensesLine = createLine(expenses);
  const incomeArea = createArea(income);
  const expensesArea = createArea(expenses);

  // Tap: select a point and keep it selected after lifting the finger.
  // Pan: dragging across the chart moves the selection live; up or down scrolls the page.
  // Neither clears on release — the tooltip stays until the user taps
  // outside the chart (see the Pressable wrapping the card below) or
  // switches the date range.
  const select = (x: number) => {
    const step = (width - padding * 2) / (income.length - 1);
    const index = Math.round((x - padding) / step);
    if (index >= 0 && index < income.length) setActiveIndex(index);
  };
  const gesture = Gesture.Race(
    Gesture.Pan().activeOffsetX([-10, 10]).failOffsetY([-10, 10]).runOnJS(true).withTestId("chart-pan").onUpdate((e) => select(e.x)),
    Gesture.Tap().runOnJS(true).withTestId("chart-tap").onEnd((e) => select(e.x))
  );

  const formatCurrency = (value: number) => {
    if (value >= 1000000) return `$${(value / 1000000).toFixed(1)}M`;
    if (value >= 1000) return `$${(value / 1000).toFixed(1)}k`;
    return `$${Math.round(value)}`;
  };

  return (
    <Pressable
      // Otherwise a screen reader sees one big button and can't reach the ones inside.
      accessible={false}
      style={styles.card}
      onPress={() => setActiveIndex(null)}
    >
      <View style={styles.header}>
        <Text style={styles.title}>Insight Dashboard</Text>
        <View style={styles.filters}>
          {(["7D", "14D", "30D"] as const).map((r) => (
            <TouchableOpacity
              key={r}
              accessibilityRole="button"
              accessibilityState={{ selected: range === r }}
              onPress={() => changeRange(r)}
              style={[
                styles.filterBtn,
                range === r && styles.activeFilter,
              ]}
            >
              <Text
                style={[
                  styles.filterText,
                  range === r && styles.activeFilterText,
                ]}
              >
                {r}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.legend}>
        <Text style={{ color: "#57A773" }}>● Income</Text>
        <Text style={{ color: "#FF3B30" }}>● Expenses</Text>
      </View>

      {data === null ? (
        <View style={[styles.stretched, { height }]}>
          <LoadState error={error} onRetry={reload} />
        </View>
      ) : !hasData ? (
        <View style={[styles.centered, { height }]}>
          <Text style={styles.emptyText}>No transactions in this period</Text>
        </View>
      ) : (
      <GestureDetector gesture={gesture}>
        <View>
          <Canvas style={{ width, height }}>
            {ticks.map((tick, i) => {
              const y = yScale(tick);
              const path = Skia.Path.Make();
              path.moveTo(padding, y);
              path.lineTo(width - padding, y);

              return (
                <Path
                  key={i}
                  path={path}
                  color="rgba(0,0,0,0.06)"
                  style="stroke"
                  strokeWidth={1}
                />
              );
            })}

            <Path path={incomeArea} color="rgba(31, 182, 69, 0.12)" />
            <Path path={expensesArea} color="rgba(242, 1, 1, 0.12)" />

            <Path path={incomeLine} color="#57A773" style="stroke" strokeWidth={3} />
            <Path path={expensesLine} color="#FF3B30" style="stroke" strokeWidth={3} />

            {activeIndex !== null && (
              <>
                <Line
                  p1={{ x: xScale(activeIndex, income.length), y: padding }}
                  p2={{
                    x: xScale(activeIndex, income.length),
                    y: height - padding,
                  }}
                  color="rgba(0,0,0,0.2)"
                  strokeWidth={1}
                />
                <Circle
                  cx={xScale(activeIndex, income.length)}
                  cy={yScale(income[activeIndex])}
                  r={5}
                  color="#57A773"
                />
                <Circle
                  cx={xScale(activeIndex, income.length)}
                  cy={yScale(expenses[activeIndex])}
                  r={5}
                  color="#FF3B30"
                />
              </>
            )}
          </Canvas>

          {/* Y Axis RIGHT */}
          {ticks.map((tick) => (
            <Text key={tick} style={[styles.yLabel, { top: yScale(tick) - 7, left: width - padding + 4 }]}>
              {formatCurrency(tick)}
            </Text>
          ))}

          {activeIndex !== null && (
            <View
              style={[
                styles.tooltip,
                { left: Math.min(Math.max(xScale(activeIndex, income.length) - 60, 0), width - 120) },
              ]}
            >
              <Text style={styles.tooltipText}>
                {shortDay(dates[activeIndex])}
              </Text>
              <Text style={{ color: "#57A773" }}>
                Income: {formatCurrency(income[activeIndex])}
              </Text>
              <Text style={{ color: "#FF3B30" }}>
                Expenses: {formatCurrency(expenses[activeIndex])}
              </Text>
            </View>
          )}
        </View>
      </GestureDetector>
      )}

      {hasData && (
        <View style={styles.daysRow}>
          {dates.map((d, i) => (
            <Text key={i} style={[styles.dayText, { left: xScale(i, dates.length) - 10 }]}>
              {i % labelEvery === 0 ? dayOfMonth(d) : ""}
            </Text>
          ))}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stretched: {
    justifyContent: "center",
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    color: "#888",
    fontSize: 13,
  },
  card: {
    marginHorizontal: 20,
    padding: 20,
    borderRadius: 20,
    backgroundColor: "#fff",
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: {
    fontSize: 16,
    fontWeight: "600",
  },
  filters: {
    flexDirection: "row",
  },
  filterBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: "#eee",
    marginLeft: 8,
  },
  activeFilter: {
    backgroundColor: "#FF3B30",
  },
  filterText: {
    fontSize: 12,
    color: "#333",
  },
  activeFilterText: {
    color: "#fff",
  },
  legend: {
    flexDirection: "row",
    gap: 16,
    marginVertical: 10,
  },
  yLabel: {
    position: "absolute",
    fontSize: 10,
    color: "#888",
  },
  daysRow: {
    height: 14,
  },
  dayText: {
    position: "absolute",
    width: 20,
    textAlign: "center",
    fontSize: 10,
    color: "#888",
  },
  tooltip: {
    position: "absolute",
    top: 10,
    width: 120,
    backgroundColor: "#fff",
    padding: 8,
    borderRadius: 8,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  tooltipText: {
    fontWeight: "600",
    marginBottom: 4,
  },
});
