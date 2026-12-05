/**
 * Draw Things API Types
 */

export interface DrawThingsLora {
  file?: string;
  weight?: number;
  mode?: string;
  [key: string]: unknown;
}

export interface DrawThingsConfig {
  model?: string;
  loras?: DrawThingsLora[];
  sampler?: string;
  steps?: number;
  guidance_scale?: number;
  strength?: number;
  width?: number;
  height?: number;
  seed?: number;
  [key: string]: unknown;
}

/**
 * Every optional field that is left undefined is NOT sent to Draw Things,
 * so the value currently set in the app is used.
 */
export interface Txt2ImgRequest {
  prompt: string;
  negative_prompt?: string;
  width?: number;
  height?: number;
  steps?: number;
  cfg_scale?: number;
  seed?: number;
  sampler?: string;
  model?: string;
}

export interface Img2ImgRequest {
  prompt: string;
  init_images: string[];
  negative_prompt?: string;
  width?: number;
  height?: number;
  denoising_strength?: number;
  steps?: number;
  cfg_scale?: number;
  seed?: number;
  sampler?: string;
}

export interface GenerationResponse {
  images: string[];
  parameters?: Record<string, unknown>;
  info?: string;
}

export interface ExpectedLora {
  file: string;
  weight?: number;
}

export interface SavedImage {
  path: string;
  requested_path?: string;
  settings?: Record<string, string>;
}
