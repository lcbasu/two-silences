import { describe, expect, it } from "vitest";
import { N_BANDS } from "../src/core/bands";
import { LOUDNESS_FACT, loudnessDifferenceDb, VALIDATION, type ValidationSummary } from "../src/content";
import { groupLevels } from "../src/recordings/levels";
import type { Recording } from "../src/recordings/recording";
import { escapeHtml } from "../src/render/escape";
import { heatmapRangeText, heatmapScale, heatmapSvg, HEATMAP_RANGE_DB } from "../src/render/heatmap";
import { kpisView, loudnessFactView, stripHeading, validationPanelView } from "../src/render/homeViews";
import { rampColour } from "../src/render/palette";
import { traceSvg } from "../src/render/trace";
import {
  conversionDetail,
  formatDuration,
  formatRate,
  loadingView,
  recordingView,
  sampleListItems,
  uploadErrorView,
  uploadView,
  WAV_INPUT_ID,
} from "../src/render/tryViews";

function matrix(minutes: number, value = 1e-6): Float64Array[] {
  return Array.from({ length: minutes }, () => new Float64Array(N_BANDS).fill(value));
}

function recording(overrides: Partial<Recording> = {}): Recording {
  return {
    id: "synthetic-test",
    title: "Test passage",
    classLabel: "Cargo",
    provenance: { kind: "synthetic", note: "Made for tests." },
    sampleRateHz: 32000,
    durationS: 180,
    shipNearby: true,
    minutes: matrix(3),
    backgroundLowBandP95DbFs: null,
    ...overrides,
  };
}

const count = (html: string, needle: string): number => html.split(needle).length - 1;

describe("escapeHtml", () => {
  it("escapes markup in file names and labels", () => {
    expect(escapeHtml(`<img src=x onerror="a">&'`)).toBe("&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;");
  });
});

describe("heatmap", () => {
  it("draws one cell per band and minute", () => {
    const svg = heatmapSvg(matrix(4), { idPrefix: "t", ariaLabel: "x" });
    expect(count(svg, "<rect x=")).toBe(4 * N_BANDS);
  });

  it("hatches bands that were not measured instead of colouring them", () => {
    const m = matrix(2);
    for (const row of m) row[24] = Number.NaN;
    const svg = heatmapSvg(m, { idPrefix: "nyq", ariaLabel: "x" });
    expect(count(svg, 'fill="url(#nyq-not-measured)"')).toBe(2);
  });

  it("scales colour over the top 40 dB", () => {
    const m = matrix(1);
    (m[0] as Float64Array)[0] = 1e-2;
    expect(heatmapScale(m)).toEqual({ maxDb: -20, minDb: -20 - HEATMAP_RANGE_DB });
    expect(heatmapRangeText(m)).toBe("Colour: -60 (light) to -20 dB FS (dark), uncalibrated");
    expect(heatmapScale([new Float64Array(N_BANDS).fill(Number.NaN)])).toBeNull();
  });

  it("escapes the accessible label", () => {
    expect(heatmapSvg(matrix(1), { idPrefix: "a", ariaLabel: '"><script>' })).not.toContain("<script>");
  });

  it("ramps from paper to deep petrol and clamps", () => {
    expect(rampColour(0)).toBe("#f2eee3");
    expect(rampColour(1)).toBe("#05262d");
    expect(rampColour(-3)).toBe(rampColour(0));
    expect(rampColour(Number.NaN)).toBe(rampColour(0));
  });
});

describe("trace", () => {
  it("draws a line per measured band group", () => {
    const svg = traceSvg(groupLevels(matrix(3)), "trace");
    expect(count(svg, "<polyline")).toBe(3);
  });

  it("draws points for a single minute and a message when nothing is measured", () => {
    expect(count(traceSvg(groupLevels(matrix(1)), "t"), "<circle")).toBe(3);
    expect(traceSvg(groupLevels(matrix(2, Number.NaN)), "t")).toContain("No band measured");
  });
});

describe("try views", () => {
  it("labels a synthetic sample as not a recording", () => {
    expect(recordingView(recording())).toContain("Synthetic sample, not a recording.");
  });

  it("never shows a model score: only converted band levels", () => {
    const html = recordingView(recording());
    expect(html).toContain("Band levels (median minute)");
    expect(html).toContain("The model itself is not on this page");
    expect(html).not.toMatch(/Window estimate|95 % interval/);
  });

  it("shows the no-ship note for a background clip", () => {
    const html = recordingView(
      recording({
        classLabel: "Background",
        shipNearby: false,
        provenance: {
          kind: "vtuad",
          clipId: "2e8bc822ee699cb9",
          recordedAt: "2016-06-01T01:52:00Z",
          hydrophone: "ICLISTENAF2523",
          ais: "no ship within 6 km",
        },
      }),
    );
    expect(html).toContain("AIS shows no vessel within 6 km");
    expect(html).toContain("Background, 1 Jun 2016 01:52 UTC");
  });

  it("shows the below-the-floor note when the loudest low-band minute sits inside background", () => {
    const html = recordingView(recording({ backgroundLowBandP95DbFs: -40 }));
    expect(html).toContain("Below the detection floor.");
    expect(html).toContain("95th percentile −40.0 dB FS");
  });

  it("explains bands above Nyquist for a low-rate upload", () => {
    const m = matrix(2);
    for (const row of m) row[24] = Number.NaN;
    const html = recordingView(
      recording({ sampleRateHz: 16000, minutes: m, shipNearby: null, provenance: { kind: "upload", fileName: "a.wav" } }),
    );
    expect(html).toContain("1 of 25 bands not measured.");
    expect(html).toContain("no sound above 8 kHz");
    expect(html).toContain("read in this tab, never uploaded");
  });

  it("escapes an uploaded file name everywhere it appears", () => {
    const name = "<b>x</b>.wav";
    const html = recordingView(
      recording({ title: name, shipNearby: null, provenance: { kind: "upload", fileName: name } }),
    );
    expect(html).not.toContain("<b>x</b>");
    const error = uploadErrorView({ code: "wrong-format", fileName: name, detail: "is not a WAV file." });
    expect(error).toContain("&lt;b&gt;x&lt;/b&gt;.wav");
    expect(error).toContain("This file was not read.");
  });

  it("marks the active sample in the list", () => {
    const list = sampleListItems([recording(), recording({ id: "synthetic-other" })], "synthetic-other");
    expect(count(list, 'aria-current="page"')).toBe(1);
    expect(list).toContain('href="#synthetic-other"');
  });

  it("shows honest progress: what is computed, for how long", () => {
    expect(conversionDetail(32000, 240, 61.2)).toBe("Computing 25 band levels for 240 s at 32 kHz… 61 %");
    expect(loadingView({ heading: "h", detail: "d", percent: 61.2 })).toContain('value="61"');
    expect(loadingView({ heading: "h", detail: "d", percent: null })).not.toContain("value=");
  });

  it("formats durations and rates", () => {
    expect(formatDuration(420)).toBe("7:00");
    expect(formatDuration(61.9)).toBe("1:01");
    expect(formatRate(44100)).toBe("44.1 kHz");
    expect(formatRate(32000)).toBe("32 kHz");
  });
});

describe("home views", () => {
  it("derives the loudness gap from the two clip levels", () => {
    expect(loudnessDifferenceDb()).toBe(18.6);
    expect(loudnessFactView()).toContain(LOUDNESS_FACT.noShip.clipId);
    expect(loudnessFactView()).toContain("−75.6 dB FS");
  });

  it("says a result is pending rather than showing a placeholder number", () => {
    expect(VALIDATION.rocAuc).toBeNull();
    expect(kpisView(VALIDATION)).toContain("Not run yet");
    expect(validationPanelView(VALIDATION)).toContain("appear here once that scoring run is done");
  });

  it("shows the score and per-class chart once they are filled in", () => {
    const filled: ValidationSummary = {
      rocAuc: { value: 0.861, lo: 0.79, hi: 0.92 },
      heldOutRecordings: 76,
      perClass: [
        { label: "Cargo", n: 15, median: 0.7, q1: 0.55, q3: 0.84, noShip: false },
        { label: "Background (no ship)", n: 5, median: 0.08, q1: 0.03, q3: 0.16, noShip: true },
      ],
    };
    expect(kpisView(filled)).toContain("<b>0.86</b>");
    const chart = validationPanelView(filled);
    expect(chart).toContain("n = 15");
    expect(chart).toContain("20 test recordings");
  });

  it("labels a synthetic home passage and refuses to feature an upload", () => {
    expect(stripHeading(recording())).toContain("One synthetic passage, not a recording.");
    expect(() =>
      stripHeading(recording({ provenance: { kind: "upload", fileName: "a.wav" } })),
    ).toThrow(/never shown on the home page/);
  });
});

describe("public-data rule", () => {
  it("no page view mentions South African results with numbers", () => {
    const text = [kpisView(VALIDATION), validationPanelView(VALIDATION), loudnessFactView()].join(" ");
    expect(text).toContain("South African minutes on this site");
    expect(text).not.toMatch(/Richards Bay|Algoa|St Croix/);
  });
});

describe("upload view order (regression: stale result above a new error)", () => {
  const error = { code: "too-short", fileName: "b.wav", detail: "lasts 30.0 s." } as const;

  it("puts the drop zone first, then the error, then the last converted file", () => {
    const html = uploadView(recording({ title: "a.wav" }), error);
    expect(html.indexOf("Upload your own file")).toBeLessThan(html.indexOf("This file was not read"));
    expect(html.indexOf("This file was not read")).toBeLessThan(html.indexOf("a.wav"));
  });

  it("shows only the drop zone before any file", () => {
    const html = uploadView(null, null);
    expect(html).toContain("Upload your own file");
    expect(html).not.toContain("This file was not read");
    expect(html).toContain(WAV_INPUT_ID);
  });
});
