import { readFile, mkdir, writeFile, realpath } from "fs/promises";
import { dirname, extname, join, resolve, basename } from "path";
import { homedir } from "os";
import type {
  DrawThingsConfig,
  Txt2ImgRequest,
  Img2ImgRequest,
  GenerationResponse,
  SavedImage,
} from "../types.js";

/** Expand a leading ~ and make the path absolute. */
export function resolveUserPath(p: string): string {
  if (p === "~") return homedir();
  if (p.startsWith("~/")) return join(homedir(), p.slice(2));
  return resolve(p);
}

/** Drop undefined values so that unspecified settings stay as set in the app. */
function compact<T extends Record<string, unknown>>(obj: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== undefined)
  ) as Partial<T>;
}

/**
 * Read the generation settings Draw Things writes into the PNG (XMP text,
 * e.g. "Steps: 4, Sampler: ..., Guidance Scale: 1.0, Seed: 2002, ...").
 */
export function readSettingsFromPng(buffer: Buffer): Record<string, string> | undefined {
  const text = buffer.toString("utf8");
  const match = text.match(/Steps: [^<\n]*/);
  if (!match) return undefined;
  const settings: Record<string, string> = {};
  for (const part of match[0].split(/, (?=[A-Z][A-Za-z ]*: )/)) {
    const idx = part.indexOf(": ");
    if (idx > 0) settings[part.slice(0, idx)] = part.slice(idx + 2).trim();
  }
  return Object.keys(settings).length ? settings : undefined;
}

/**
 * Draw Things HTTP API Client
 * Communicates with the Draw Things app running on localhost
 */
export class DrawThingsClient {
  private baseUrl: string;
  private outputDir: string;

  constructor() {
    const host = process.env.DRAWTHINGS_HOST || "localhost";
    const port = process.env.DRAWTHINGS_PORT || "7860";
    this.baseUrl = `http://${host}:${port}`;
    this.outputDir =
      process.env.DRAWTHINGS_OUTPUT_DIR ||
      join(homedir(), "Pictures", "drawthings-mcp");
  }

  /**
   * Check if the Draw Things API server is running
   */
  async checkStatus(): Promise<{ running: boolean; message: string }> {
    try {
      const response = await fetch(this.baseUrl);
      if (response.ok) {
        return {
          running: true,
          message: `Draw Things API server is running at ${this.baseUrl}`,
        };
      }
      return {
        running: false,
        message: `Draw Things API server returned status ${response.status}`,
      };
    } catch {
      return {
        running: false,
        message: `Cannot connect to Draw Things API at ${this.baseUrl}. Make sure Draw Things is running and the API Server is enabled in settings.`,
      };
    }
  }

  /**
   * Get the current Draw Things configuration
   */
  async getConfig(): Promise<DrawThingsConfig> {
    const response = await fetch(this.baseUrl);
    if (!response.ok) {
      throw new Error(
        `Failed to get config: ${response.status} ${response.statusText}`
      );
    }
    return (await response.json()) as DrawThingsConfig;
  }

  private async post(
    path: string,
    label: string,
    body: Record<string, unknown>
  ): Promise<GenerationResponse> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(compact(body)),
    });

    if (!response.ok) {
      const errorText = await response.text();
      let hint = "";
      if (/doesn't match/i.test(errorText)) {
        hint =
          " (the source image size must match the width and height sent to Draw Things)";
      }
      throw new Error(
        `${label} failed: ${response.status} ${response.statusText} - ${errorText}${hint}`
      );
    }

    return (await response.json()) as GenerationResponse;
  }

  /**
   * Generate an image from a text prompt (txt2img)
   */
  txt2img(request: Txt2ImgRequest): Promise<GenerationResponse> {
    return this.post("/sdapi/v1/txt2img", "txt2img", {
      prompt: request.prompt,
      negative_prompt: request.negative_prompt,
      width: request.width,
      height: request.height,
      steps: request.steps,
      cfg_scale: request.cfg_scale,
      seed: request.seed,
      sampler: request.sampler,
      model: request.model,
    });
  }

  /**
   * Transform an image using a prompt (img2img)
   */
  img2img(request: Img2ImgRequest): Promise<GenerationResponse> {
    return this.post("/sdapi/v1/img2img", "img2img", {
      prompt: request.prompt,
      init_images: request.init_images,
      negative_prompt: request.negative_prompt,
      width: request.width,
      height: request.height,
      denoising_strength: request.denoising_strength,
      steps: request.steps,
      cfg_scale: request.cfg_scale,
      seed: request.seed,
      sampler: request.sampler,
    });
  }

  /**
   * Read an image file
   */
  async readImage(imagePath: string): Promise<Buffer> {
    return readFile(resolveUserPath(imagePath));
  }

  /**
   * Save a base64 image to disk.
   * Never replaces an existing file unless `overwrite` is true: otherwise a
   * numeric suffix (_2, _3, ...) is added to the name and reported.
   * The source image is never overwritten, not even with `overwrite`.
   */
  async saveImage(
    base64Data: string,
    options: {
      outputPath?: string;
      overwrite?: boolean;
      protectPath?: string;
    } = {}
  ): Promise<SavedImage> {
    const base64Clean = base64Data.replace(/^data:image\/\w+;base64,/, "");
    const buffer = Buffer.from(base64Clean, "base64");
    const settings = readSettingsFromPng(buffer);

    const requested = options.outputPath
      ? resolveUserPath(options.outputPath)
      : join(this.outputDir, `image_${Date.now()}.png`);

    if (options.overwrite && options.protectPath) {
      const protectedPath = resolveUserPath(options.protectPath);
      const realOf = async (p: string) => {
        try {
          return await realpath(p);
        } catch {
          return p;
        }
      };
      if ((await realOf(requested)) === (await realOf(protectedPath))) {
        throw new Error(
          `output_path is the source image itself (${requested}): the original is never overwritten, even with overwrite. Choose another file name.`
        );
      }
    }

    await mkdir(dirname(requested), { recursive: true });

    if (options.overwrite) {
      await writeFile(requested, buffer);
      return { path: requested, settings };
    }

    const ext = extname(requested);
    const stem = join(dirname(requested), basename(requested, ext));
    for (let n = 1; n <= 999; n++) {
      const candidate = n === 1 ? requested : `${stem}_${n}${ext}`;
      try {
        await writeFile(candidate, buffer, { flag: "wx" });
        return n === 1
          ? { path: candidate, settings }
          : { path: candidate, requested_path: requested, settings };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    throw new Error(`Could not find a free file name next to ${requested}`);
  }
}
