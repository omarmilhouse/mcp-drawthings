import { z } from "zod";
import type { DrawThingsClient } from "../client/drawthings.js";
import { readImageSize } from "../image-size.js";
import { resolveSize } from "../checks.js";
import {
  sharedShape,
  alias,
  checkExpected,
  saveAll,
  report,
} from "./common.js";

export const transformImageSchema = z.object({
  prompt: z
    .string()
    .describe("Text description of the desired transformation"),
  image_path: z
    .string()
    .optional()
    .describe("Path to the source image file to transform"),
  image_base64: z
    .string()
    .optional()
    .describe("Base64-encoded source image (alternative to image_path)"),
  denoising_strength: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe(
      "Strength of the transformation (0.0-1.0). If omitted, the value set in Draw Things is used."
    ),
  strength: z.number().min(0).max(1).optional().describe("Alias of denoising_strength."),
  width: z
    .number()
    .int()
    .optional()
    .describe(
      "Width in pixels, multiple of 64. Default: the width of the source image."
    ),
  height: z
    .number()
    .int()
    .optional()
    .describe(
      "Height in pixels, multiple of 64. Default: the height of the source image."
    ),
  ...sharedShape,
});

export const transformImageDescription =
  "Transform an existing image using a text prompt (img2img). Either image_path or image_base64 must be provided. Width and height are taken from the source image (they must be multiples of 64). Any generation parameter that is not given keeps the value set in the Draw Things app. Results are never saved over an existing file unless overwrite is true. expect_model / expect_loras can verify the loaded model and LoRAs before generating.";

export async function transformImage(
  client: DrawThingsClient,
  params: z.infer<typeof transformImageSchema>
): Promise<{ type: "text"; text: string }[]> {
  try {
    if (!params.image_path && !params.image_base64) {
      return [
        {
          type: "text",
          text: "Error: Either image_path or image_base64 must be provided",
        },
      ];
    }

    const cfgScale = alias("cfg_scale", "guidance_scale", params.cfg_scale, params.guidance_scale);
    const strength = alias(
      "denoising_strength",
      "strength",
      params.denoising_strength,
      params.strength
    );

    // Read the source image and work out the size
    let imageBuffer: Buffer;
    if (params.image_path) {
      try {
        imageBuffer = await client.readImage(params.image_path);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return [{ type: "text", text: `Error reading image file: ${message}` }];
      }
    } else {
      imageBuffer = Buffer.from(
        params.image_base64!.replace(/^data:image\/\w+;base64,/, ""),
        "base64"
      );
    }

    const imageSize = readImageSize(imageBuffer);
    if (!imageSize && (params.width === undefined || params.height === undefined)) {
      return [
        {
          type: "text",
          text: "Error: could not read the size of the source image (supported: PNG, JPEG, WebP). Pass both width and height.",
        },
      ];
    }
    const { width, height } = resolveSize(
      { width: params.width, height: params.height },
      imageSize
    );

    // Check if server is running first
    const status = await client.checkStatus();
    if (!status.running) {
      return [{ type: "text", text: `Error: ${status.message}` }];
    }

    const mismatch = await checkExpected(client, params.expect_model, params.expect_loras);
    if (mismatch) return [{ type: "text", text: mismatch }];

    const response = await client.img2img({
      prompt: params.prompt,
      init_images: [imageBuffer.toString("base64")],
      negative_prompt: params.negative_prompt,
      width,
      height,
      denoising_strength: strength,
      steps: params.steps,
      cfg_scale: cfgScale,
      seed: params.seed,
      sampler: params.sampler,
    });

    if (!response.images || response.images.length === 0) {
      return [{ type: "text", text: "Error: No images were generated" }];
    }

    const saved = await saveAll(client, response.images, {
      outputPath: params.output_path,
      overwrite: params.overwrite,
      protectPath: params.image_path,
    });

    return report(saved, {
      prompt: params.prompt,
      source: params.image_path || "(base64 input)",
      sent_parameters: {
        width,
        height,
        denoising_strength: strength,
        steps: params.steps,
        cfg_scale: cfgScale,
        seed: params.seed,
        sampler: params.sampler,
        negative_prompt: params.negative_prompt,
      },
      note_parameters:
        "Parameters not listed in sent_parameters use the values set in Draw Things; applied_settings shows what Draw Things actually used.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return [{ type: "text", text: `Error transforming image: ${message}` }];
  }
}
