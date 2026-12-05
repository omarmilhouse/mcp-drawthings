import type { DrawThingsConfig, ExpectedLora } from "./types.js";

const STEP = 64;

function nearestMultiples(value: number): string {
  const lower = Math.floor(value / STEP) * STEP;
  const upper = Math.ceil(value / STEP) * STEP;
  const options = [lower, upper].filter((v) => v >= STEP);
  return options.length ? options.join(" or ") : String(STEP);
}

/**
 * Throws a clear error when a side is not a positive multiple of 64.
 */
export function assertMultipleOf64(
  label: "width" | "height",
  value: number,
  source: string
): void {
  if (!Number.isInteger(value) || value < STEP || value % STEP !== 0) {
    throw new Error(
      `${label} ${value} (${source}) is not a multiple of ${STEP}. ` +
        `Draw Things needs sizes that are multiples of ${STEP}: use ${nearestMultiples(value)}` +
        (source.startsWith("source image")
          ? ", resizing the source image first."
          : ".")
    );
  }
}

/**
 * Decide the size to send: explicit values win, otherwise the source image's.
 * Returns undefined for both when neither is known (generate_image without sizes).
 */
export function resolveSize(
  explicit: { width?: number; height?: number },
  image?: { width: number; height: number }
): { width?: number; height?: number } {
  const width = explicit.width ?? image?.width;
  const height = explicit.height ?? image?.height;
  if (width !== undefined) {
    assertMultipleOf64(
      "width",
      width,
      explicit.width !== undefined ? "requested" : "source image"
    );
  }
  if (height !== undefined) {
    assertMultipleOf64(
      "height",
      height,
      explicit.height !== undefined ? "requested" : "source image"
    );
  }
  return { width, height };
}

function sameName(loaded: string, expected: string): boolean {
  const a = loaded.toLowerCase();
  const b = expected.toLowerCase();
  return a === b || a.includes(b);
}

/**
 * Compare the model and LoRAs loaded in Draw Things with the expected ones.
 * Returns a list of problems (empty when everything matches).
 */
export function compareExpected(
  config: DrawThingsConfig,
  expectModel?: string,
  expectLoras?: ExpectedLora[]
): string[] {
  const problems: string[] = [];

  if (expectModel !== undefined) {
    const loaded = typeof config.model === "string" ? config.model : undefined;
    if (!loaded) {
      problems.push("could not read the loaded model from Draw Things");
    } else if (!sameName(loaded, expectModel)) {
      problems.push(`model: expected "${expectModel}", loaded "${loaded}"`);
    }
  }

  if (expectLoras !== undefined) {
    const loaded = Array.isArray(config.loras) ? config.loras : [];
    const loadedText = loaded.length
      ? loaded.map((l) => `${l.file ?? "?"} (weight ${l.weight ?? "?"})`).join(", ")
      : "none";

    for (const wanted of expectLoras) {
      const match = loaded.find(
        (l) => typeof l.file === "string" && sameName(l.file, wanted.file)
      );
      if (!match) {
        problems.push(
          `LoRA "${wanted.file}" is not loaded (loaded LoRAs: ${loadedText})`
        );
      } else if (
        wanted.weight !== undefined &&
        Math.abs((match.weight ?? NaN) - wanted.weight) > 0.01
      ) {
        problems.push(
          `LoRA "${wanted.file}": expected weight ${wanted.weight}, loaded ${match.weight}`
        );
      }
    }

    for (const l of loaded) {
      const wanted = expectLoras.some(
        (e) => typeof l.file === "string" && sameName(l.file, e.file)
      );
      if (!wanted) {
        problems.push(
          `LoRA "${l.file ?? "?"}" is loaded but not expected (expected: ${
            expectLoras.length ? expectLoras.map((e) => e.file).join(", ") : "none"
          })`
        );
      }
    }
  }

  return problems;
}
