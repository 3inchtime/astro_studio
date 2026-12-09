import type { GenerationJobStage } from "../features/generation/commands";
import type { PromoCandidate, PromoDocument, PromoTarget } from "../features/promo/types";
export interface Generation {
  id: string;
  prompt: string;
  engine: string;
  request_kind: string;
  size: string;
  quality: string;
  background: ImageBackground;
  output_format: ImageOutputFormat;
  output_compression: number;
  moderation: ImageModeration;
  input_fidelity: ImageInputFidelity;
  image_count: number;
  source_image_count: number;
  source_image_paths: string[];
  request_metadata?: string | null;
  status: string;
  error_message?: string | null;
  created_at: string;
  deleted_at: string | null;
}

export interface GeneratedImage {
  variant_number?: number;
  id: string;
  generation_id: string;
  file_path: string;
  thumbnail_path: string;
  width: number;
  height: number;
  file_size: number;
}

export interface GenerationResult {
  active_job_id?: string;
  active_job_stage?: GenerationJobStage;
  generation: Generation;
  images: GeneratedImage[];
}

export interface Conversation {
  id: string;
  project_id: string;
  project_name?: string | null;
  title: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  pinned_at: string | null;
  deleted_at: string | null;
  generation_count: number;
  latest_generation_at: string | null;
  latest_thumbnail: string | null;
}

export interface Project {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  pinned_at: string | null;
  deleted_at: string | null;
  conversation_count: number;
  image_count: number;
}

export type CanvasTool =
  | "select"
  | "brush"
  | "eraser"
  | "pan"
  | "rectangle"
  | "ellipse"
  | "line"
  | "arrow"
  | "text";

export interface CanvasStrokeObject {
  type: "stroke";
  id: string;
  tool: "brush" | "eraser";
  points: number[];
  color: string;
  size: number;
  opacity: number;
}

export interface CanvasImageObject {
  asset_id?: string;
  type: "image";
  id: string;
  image_path: string;
  x: number;
  y: number;
  width: number;
  height: number;
  original_width: number;
  original_height: number;
  rotation: number;
  opacity: number;
}

export interface CanvasShapeObject {
  type: "rectangle" | "ellipse";
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  color: string;
  size: number;
  opacity: number;
  fill: string;
}

export interface CanvasLineObject {
  type: "line" | "arrow";
  id: string;
  points: number[];
  color: string;
  size: number;
  opacity: number;
  headSize?: number;
}

export interface CanvasTextStyle {
  fontFamily: string;
  fontWeight: "normal" | "bold";
  fontStyle: "normal" | "italic";
  textAlign: "left" | "center" | "right";
  letterSpacing: number;
  lineHeight: number;
}

export interface CanvasTextObject extends Partial<CanvasTextStyle> {
  wrapText?: boolean;
  type: "text";
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  text: string;
  fontSize: number;
  color: string;
  opacity: number;
}

export type CanvasObject =
  | CanvasStrokeObject
  | CanvasImageObject
  | CanvasShapeObject
  | CanvasLineObject
  | CanvasTextObject;

export interface CanvasLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  objects: CanvasObject[];
}

export interface CanvasViewport {
  x: number;
  y: number;
  scale: number;
}

export interface CanvasFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  aspect: string;
}

export interface CanvasGenerationRequest {
  promoTarget?: PromoTarget;
  promoCandidates?: PromoCandidate[];
  locallyImported?: boolean;
  error_code?: string;
  source_image_path?: string;
  parameters?: GenerationParams;
  request_id: string;
  generation_id?: string;
  project_id: string | null;
  frame: CanvasFrame;
  prompt: string;
  status: "pending" | "completed" | "failed" | "cancelled";
  image_ids: string[];
  error?: string;
  created_at: string;
}

export interface CanvasDocumentContent {
  promo?: PromoDocument;
  version: number;
  viewport: CanvasViewport;
  frame: CanvasFrame;
  layers: CanvasLayer[];
  generation_requests?: CanvasGenerationRequest[];
}

export interface CanvasDocument {
  revision: number;
  id: string;
  project_id: string;
  name: string;
  document_path: string;
  preview_path: string | null;
  width: number;
  height: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CanvasMissingAsset {
  object_id: string;
  asset_id?: string | null;
  image_path: string;
}

export interface CanvasDocumentWithContent extends CanvasDocument {
  missing_assets?: CanvasMissingAsset[];
  content: CanvasDocumentContent;
}

export interface SearchResult {
  generations: GenerationResult[];
  total: number;
  page: number;
  page_size: number;
}

export interface GenerationSearchFilters {
  model?: ImageModel | "";
  created_from?: string;
  created_to?: string;
}

export interface ImageAdvancedOptions {
  complexity?: "low" | "medium" | "high";
  frameCount?: number;
  frameDurationMs?: number;
  svg?: {
    model: string;
    reasoning?: {
      effort: "none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";
    };
  };
  markupPath?: string;
  maskPath?: string;
  stream?: boolean;
  partialImages?: number;
}

export interface GenerationParams {
  documentId?: string;
  providerProfileId?: string;
  providerOverrideConfirmed?: boolean;
  sourceGenerationId?: string;
  advancedOptions?: ImageAdvancedOptions;
  prompt: string;
  clientRequestId?: string;
  model?: ImageModel;
  aspectRatio?: string;
  resolution?: string;
  size?: ImageSize;
  quality?: ImageQuality;
  background?: ImageBackground;
  outputFormat?: ImageOutputFormat;
  outputCompression?: number;
  moderation?: ImageModeration;
  imageCount?: number;
  conversationId?: string | null;
  projectId?: string | null;
}

export type ComposerMode = "direct" | "deep-thinking";

export interface PromptAgentSuggestedParams {
  model?: ImageModel;
  size?: ImageSize;
  quality?: ImageQuality;
  background?: ImageBackground;
  output_format?: ImageOutputFormat;
  moderation?: ImageModeration;
  image_count?: number;
}

export interface PromptAgentSession {
  id: string;
  conversation_id?: string | null;
  project_id?: string | null;
  status: "active" | "accepted" | "cancelled";
  original_prompt: string;
  draft_prompt?: string | null;
  accepted_prompt?: string | null;
  selected_skill_ids: string[];
  suggested_params: PromptAgentSuggestedParams;
  created_at: string;
  updated_at: string;
}

export interface PromptAgentVisualContext {
  source_image_indices?: number[];
  version: number;
  analysis_model: string;
  analysis_protocol: string;
  image_hashes: string[];
  observations: string[];
  preserve: string[];
  changes: string[];
  user_request: string;
  text_only: boolean;
}

export interface PromptAgentMessage {
  visual_context?: PromptAgentVisualContext | null;
  id: string;
  session_id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  draft_prompt?: string | null;
  selected_skill_ids: string[];
  suggested_params: PromptAgentSuggestedParams;
  ready_to_generate: boolean;
  created_at: string;
}

export interface PromptAgentTurnResponse {
  session: PromptAgentSession;
  messages: PromptAgentMessage[];
}

export interface MessageImage {
  model?: string;
  variantNumber?: number;
  title?: string;
  imageId: string;
  generationId: string;
  path: string;
  thumbnailPath?: string;
}

export interface EditSourceImage {
  id: string;
  path: string;
  label: string;
  imageId?: string;
  generationId?: string;
}

export interface RetryGenerationRequest {
  providerProfileId?: string;
  providerOverrideConfirmed?: boolean;
  sourceGenerationId?: string;
  advancedOptions?: ImageAdvancedOptions;
  outputCompression?: number;
  prompt: string;
  clientRequestId?: string;
  model: ImageModel;
  aspectRatio?: string;
  resolution?: string;
  size: ImageSize;
  quality: ImageQuality;
  background: ImageBackground;
  outputFormat: ImageOutputFormat;
  moderation: ImageModeration;
  inputFidelity: ImageInputFidelity;
  imageCount: number;
  conversationId?: string | null;
  projectId?: string | null;
  editSources: EditSourceImage[];
}

export interface Message {
  activeJobId?: string;
  jobStage?: GenerationJobStage;
  partialPreview?: string;
  id: string;
  role: "user" | "assistant";
  content: string;
  generationId?: string;
  images?: MessageImage[];
  sourceImages?: MessageImage[];
  status: "complete" | "processing" | "failed" | "cancelled";
  error?: string;
  retryRequest?: RetryGenerationRequest;
  createdAt: string;
}

export type ImageSize =
  | `${number}x${number}`
  | "1024x1024"
  | "1536x1024"
  | "1024x1536"
  | "2048x2048"
  | "2048x1152"
  | "3840x2160"
  | "2160x3840"
  | "auto";
export type ImageQuality = "low" | "medium" | "high" | "xhigh" | "max" | "auto";
export type ImageBackground = "auto" | "opaque" | "transparent";
export type ImageModeration = "auto" | "low";
export type ImageInputFidelity = "low" | "high";
export type ImageOutputFormat = "png" | "jpeg" | "webp" | "svg" | "gif";

export interface GenerateResponse {
  generation_id: string;
  conversation_id: string;
  images: GeneratedImage[];
}

export interface Folder {
  id: string;
  name: string;
  created_at: string;
}

export interface PromptFavorite {
  id: string;
  prompt: string;
  created_at: string;
  updated_at: string;
}

export interface PromptExtraction {
  id: string;
  image_path: string;
  prompt: string;
  llm_config_id: string;
  created_at: string;
  updated_at: string;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  log_type: "api_request" | "api_response" | "generation" | "system";
  level: "debug" | "info" | "warn" | "error";
  message: string;
  generation_id: string | null;
  metadata: string | null;
  response_file: string | null;
}

export interface RuntimeLogEntry {
  sequence: number;
  timestamp: string;
  level: "debug" | "info" | "warn" | "error" | string;
  target: string;
  message: string;
}

export interface LogSearchResult {
  logs: LogEntry[];
  total: number;
  page: number;
  page_size: number;
}

export interface LogSettings {
  enabled: boolean;
  retention_days: number;
}

export interface TrashSettings {
  retention_days: number;
}

export type AppFontSize = "small" | "medium" | "large";
export type ImageModel = keyof typeof import("../../shared/model-catalog.v1.json").imageModels;
export type EndpointMode = "base_url" | "full_url";

export interface EndpointSettings {
  mode: EndpointMode;
  base_url: string;
  generation_url: string;
  edit_url: string;
}

export type CredentialUpdate = { action: "keep" } | { action: "clear" } | { action: "replace"; value: string };
export interface CredentialStatus { api_key_configured: boolean; api_key_masked: string | null; }

export interface ModelProviderProfile {
  generation_available?: boolean;
  edit_available?: boolean;
  id: string;
  name: string;
  /** Unsaved input only; never returned by the backend. */
  api_key: string;
  api_key_configured?: boolean;
  api_key_masked?: string | null;
  credential_update?: CredentialUpdate;
  endpoint_settings: EndpointSettings;
}

export interface ModelProviderProfilesState {
  active_provider_id: string;
  profiles: ModelProviderProfile[];
}

export interface ModelConnectionDefaults {
  baseUrl: string;
  generationUrl: string;
  editUrl: string;
}

export interface ModelParameterDefaults {
  aspectRatio?: string;
  resolution?: string;
  size: ImageSize;
  quality: ImageQuality;
  background: ImageBackground;
  outputFormat: ImageOutputFormat;
  moderation: ImageModeration;
  inputFidelity: ImageInputFidelity;
  imageCount: number;
}

export interface ModelParameterCapabilities {
  aspectRatios?: string[];
  resolutions?: string[];
  sizes: ImageSize[];
  experimentalSizes?: ImageSize[];
  qualities: ImageQuality[];
  backgrounds: ImageBackground[];
  outputFormats: ImageOutputFormat[];
  moderationLevels: ImageModeration[];
  inputFidelityOptions: ImageInputFidelity[];
  imageCounts: number[];
}

export interface ImageModelCatalogEntry {
  id: ImageModel;
  label: string;
  customGatewayOnly?: boolean;
  deprecated?: boolean;
  shutdownDate?: string;
  i18nKey: string;
  provider: string;
  providerModelId: string;
  protocol:
    | "openai-images"
    | "gemini-generate-content"
    | "gemini-interactions";
  advancedOptions: boolean;
  supportsEdit: boolean;
  maxReferenceImages?: number;
  connectionDefaults: ModelConnectionDefaults;
  parameterDefaults: ModelParameterDefaults;
  parameterCapabilities: ModelParameterCapabilities;
  localSaveAspectRatiosByResolution?: Readonly<Record<string, readonly string[]>>;
}

export interface LlmConfig {
  id: string;
  name: string;
  protocol: keyof typeof import("../../shared/model-catalog.v1.json").llm.protocols;
  model: string;
  /** Unsaved input only; never returned by the backend. */
  api_key: string;
  api_key_configured?: boolean;
  api_key_masked?: string | null;
  credential_update?: CredentialUpdate;
  base_url: string;
  capability: "text" | "multimodal";
  enabled: boolean;
}
