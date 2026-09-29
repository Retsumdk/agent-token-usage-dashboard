import { describe, test, expect } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { TokenUsageAggregator } from "../src/core/aggregator";
import { TokenUsageVisualizer } from "../src/core/visualizer";
import { TokenUsageExporter } from "../src/core/exporter";
import { TokenUsageRecord } from "../src/core/types";
import { Logger, LogLevel } from "../src/utils/logger";

function rec(over: Partial<TokenUsageRecord> = {}): TokenUsageRecord {
  return {
    timestamp: "2026-09-28T12:00:00Z",
    agentId: "agent-1",
    agentName: "Scout",
    model: "gpt-test",
    promptTokens: 100,
    completionTokens: 50,
    totalTokens: 150,
    costEstimate: 0.01,
    ...over,
  };
}

describe("TokenUsageAggregator", () => {
  test("aggregates totals, by-agent, and by-model breakdowns", () => {
    const agg = new TokenUsageAggregator([
      rec(),
      rec({ agentId: "agent-2", agentName: "Runner", model: "gpt-alt", promptTokens: 10, completionTokens: 5, totalTokens: 15, costEstimate: 0.002 }),
      rec({ agentId: "agent-1", agentName: "Scout", model: "gpt-test", promptTokens: 1, completionTokens: 2, totalTokens: 3, costEstimate: 0.001 }),
    ]);
    const s = agg.aggregate();
    expect(s.totals.promptTokens).toBe(111);
    expect(s.totals.completionTokens).toBe(57);
    expect(s.totals.totalTokens).toBe(168);
    expect(Math.abs(s.totals.estimatedCost - 0.013) < 1e-9).toBe(true);
    expect(s.byAgent["agent-1"].recordsCount).toBe(2);
    expect(s.byAgent["agent-1"].totalTokens).toBe(153);
    expect(s.byAgent["agent-2"].totalTokens).toBe(15);
    expect(s.byModel["gpt-test"].recordsCount).toBe(2);
    expect(s.byModel["gpt-alt"].totalTokens).toBe(15);
    expect(s.period.start <= s.period.end).toBe(true);
  });

  test("returns an empty summary for zero records", () => {
    const s = new TokenUsageAggregator().aggregate();
    expect(s.totals.totalTokens).toBe(0);
    expect(Object.keys(s.byAgent)).toHaveLength(0);
    expect(Object.keys(s.byModel)).toHaveLength(0);
  });

  test("addRecord accumulates records", () => {
    const agg = new TokenUsageAggregator();
    agg.addRecord(rec());
    agg.addRecord(rec());
    expect(agg.aggregate().byAgent["agent-1"].recordsCount).toBe(2);
  });
});

describe("TokenUsageVisualizer", () => {
  test("generates HTML and SVG chart containing the data", () => {
    const summary = new TokenUsageAggregator([rec()]).aggregate();
    const viz = new TokenUsageVisualizer(summary, { title: "Usage Test" });
    const html = viz.generateHTML();
    expect(html).toContain("Usage Test");
    const svg = viz.generateSVGChart();
    expect(svg).toContain("<svg");
  });
});

describe("TokenUsageExporter", () => {
  test("exports JSON and CSV to disk", () => {
    const dir = mkdtempSync(join(tmpdir(), "token-dash-"));
    try {
      const summary = new TokenUsageAggregator([rec()]).aggregate();
      const exp = new TokenUsageExporter(summary);
      exp.exportJSON(join(dir, "summary.json"));
      exp.exportCSV(join(dir, "summary.csv"));
      const json = JSON.parse(readFileSync(join(dir, "summary.json"), "utf-8"));
      expect(json.totals.totalTokens).toBe(150);
      const csv = readFileSync(join(dir, "summary.csv"), "utf-8");
      expect(csv).toContain("TOTAL,All,100,50,150");
      expect(csv).toContain("Agent,Scout (agent-1)");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Logger", () => {
  test("constructs at each level and logs without throwing", () => {
    for (const level of [LogLevel.DEBUG, LogLevel.INFO, LogLevel.WARN, LogLevel.ERROR]) {
      const l = new Logger(level);
      expect(typeof l.info).toBe("function");
      l.info("hello");
      l.warn("careful");
      l.error("boom");
    }
  });
});
