import { z } from "zod";
import { extname } from "path";
import type { DrawThingsClient } from "../client/drawthings.js";
import { compareExpected } from "../checks.js";
import type { ExpectedLora, SavedImage } from "../types.js";

/** Parameters shared by generate_image and transform_image. */
export const sharedShape = {
  negative_prompt: z
    .string()
    .optional()
    .describe("Elements to exclude. If omitted, the value set in Draw Things is used."),
  steps: z
    .number()
    .int()
    .min(1)
    .max(150)
    .optional()
    .describe("Number of inference steps. If omitted, the value set in Draw Things is used."),
  cfg_scale: z
    .number()
    .min(0)
    .max(30)
    .optional()
    .describe(
      "Guidance scale (Draw Things 'Guidance Scale'). If omitted, the value set in Draw Things is used."
    ),
  guidance_scale: z
    .number()
    .min(0)
    .max(30)
    .optional()
    .describe("Alias of cfg_scale."),
  seed: z
    .number()
    .int()
    .optional()
    .describe(
      "Random seed (-1 for random). If omitted, the seed set in Draw Things is used."
    ),
  sampler: z
    .string()
    .optional()
    .describe("Sampler name. If omitted, the sampler set in Draw Things is used."),
  output_path: z
    .string()
    .optional()
    .describe(
      "File path for the result. An existing file is never replaced unless overwrite is true: a numeric suffix (_2, _3...) is added and reported."
    ),
  overwrite: z
    .boolean()
    .optional()
    .describe("Allow replacing an existing output_path file (default: false)."),
  expect_model: z
    .string()
    .optional()
    .describe(
      "Check that this model is loaded in Draw Things (file name, or part of it, case-insensitive). If not, nothing is generated and an error is returned."
    ),
  expect_loras: z
    .array(
      z.object({
        file: z.string().describe("LoRA file name, or part of it"),
        weight: z.number().optional().describe("Expected weight, if it matters"),
      })
    )
    .optional()
    .describe(
      "Check that exactly these LoRAs are loaded in Draw Things (empty list = no LoRA). If not, nothing is generated and an error is returned."
    ),
};

export function alias<T>(
  name: string,
  aliasName: string,
  value: T | undefined,
  aliasValue: T | undefined
): T | undefined {
  if (value !== undefined && aliasValue !== undefined && value !== aliasValue) {
    throw new Error(`${name} and ${aliasName} are the same parameter: pass only one.`);
  }
  return value ?? aliasValue;
}

/** Returns an error message when the loaded model/LoRAs are not the expected ones. */
export async function checkExpected(
  client: DrawThingsClient,
  expectModel?: string,
  expectLoras?: ExpectedLora[]
): Promise<string | undefined> {
  if (expectModel === undefined && expectLoras === undefined) return undefined;
  const config = await client.getConfig();
  const problems = compareExpected(config, expectModel, expectLoras);
  if (problems.length === 0) return undefined;
  return (
    "Error: the model/LoRA loaded in Draw Things is not the expected one, nothing was generated:\n- " +
    problems.join("\n- ") +
    "\nChange it in Draw Things and try again."
  );
}

function withIndex(path: string, index: number): string {
  const ext = extname(path);
  return `${path.slice(0, path.length - ext.length)}_${index}${ext}`;
}

export async function saveAll(
  client: DrawThingsClient,
  images: string[],
  options: { outputPath?: string; overwrite?: boolean; protectPath?: string }
): Promise<SavedImage[]> {
  const saved: SavedImage[] = [];
  for (let i = 0; i < images.length; i++) {
    const outputPath =
      options.outputPath && images.length > 1
        ? withIndex(options.outputPath, i + 1)
        : options.outputPath;
    saved.push(
      await client.saveImage(images[i], {
        outputPath,
        overwrite: options.overwrite,
        protectPath: options.protectPath,
      })
    );
  }
  return saved;
}

export function report(
  saved: SavedImage[],
  extra: Record<string, unknown>
): { type: "text"; text: string }[] {
  const renamed = saved.filter((s) => s.requested_path);
  return [
    {
      type: "text",
      text: JSON.stringify(
        {
          success: true,
          message: `Generated ${saved.length} image(s)`,
          files: saved.map((s) => s.path),
          ...(renamed.length && {
            note: "A file with the requested name already existed, so a new name was used (nothing was overwritten). Pass overwrite: true to replace it.",
            requested_paths: renamed.map((s) => s.requested_path),
          }),
          ...extra,
          applied_settings: saved[0]?.settings ?? "not found in the PNG metadata",
        },
        null,
        2
      ),
    },
  ];
}
