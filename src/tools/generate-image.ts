import { z } from "zod";
import type { DrawThingsClient } from "../client/drawthings.js";
import { resolveSize } from "../checks.js";
import {
  sharedShape,
  alias,
  checkExpected,
  saveAll,
  report,
} from "./common.js";

export const generateImageSchema = z.object({
  prompt: z.string().describe("Text description of the image to generate"),
  width: z
    .number()
    .int()
    .optional()
    .describe(
      "Width in pixels, multiple of 64. If omitted, the width set in Draw Things is used."
    ),
  height: z
    .number()
    .int()
    .optional()
    .describe(
      "Height in pixels, multiple of 64. If omitted, the height set in Draw Things is used."
    ),
  model: z
    .string()
    .optional()
    .describe("Model filename to use for generation. If omitted, the loaded model is used."),
  ...sharedShape,
});

export const generateImageDescription =
  "Generate an image from a text prompt using the Draw Things app. Any parameter that is not given keeps the value set in the app. The image is saved to disk (never over an existing file unless overwrite is true) and the file path returned.";

export async function generateImage(
  client: DrawThingsClient,
  params: z.infer<typeof generateImageSchema>
): Promise<{ type: "text"; text: string }[]> {
  try {
    const cfgScale = alias("cfg_scale", "guidance_scale", params.cfg_scale, params.guidance_scale);
    const { width, height } = resolveSize(
      { width: params.width, height: params.height }
    );

    const status = await client.checkStatus();
    if (!status.running) {
      return [{ type: "text", text: `Error: ${status.message}` }];
    }

    const mismatch = await checkExpected(client, params.expect_model, params.expect_loras);
    if (mismatch) return [{ type: "text", text: mismatch }];

    const response = await client.txt2img({
      prompt: params.prompt,
      negative_prompt: params.negative_prompt,
      width,
      height,
      steps: params.steps,
      cfg_scale: cfgScale,
      seed: params.seed,
      sampler: params.sampler,
      model: params.model,
    });

    if (!response.images || response.images.length === 0) {
      return [{ type: "text", text: "Error: No images were generated" }];
    }

    const saved = await saveAll(client, response.images, {
      outputPath: params.output_path,
      overwrite: params.overwrite,
    });

    return report(saved, {
      prompt: params.prompt,
      sent_parameters: {
        width,
        height,
        steps: params.steps,
        cfg_scale: cfgScale,
        seed: params.seed,
        sampler: params.sampler,
        model: params.model,
        negative_prompt: params.negative_prompt,
      },
      note_parameters:
        "Parameters not listed in sent_parameters use the values set in Draw Things; applied_settings shows what Draw Things actually used.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return [{ type: "text", text: `Error generating image: ${message}` }];
  }
}
