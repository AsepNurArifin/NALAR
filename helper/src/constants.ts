export const HELPER_NAME = "web-opencode-helper";
export const HELPER_VERSION = "0.1.0";
export const HELPER_SERVICE_ID = "web-opencode-helper" as const;

export const OPENCODE_VERSION = "1.19.6";
export const DEFAULT_OPENCODE_MODEL = "opencode/deepseek-v4.1-flash-free";
export const PREFERRED_FREE_MODELS = [
  "opencode/deepseek-v4.1-flash-free",
  "opencode/gpt-5-nano",
  "opencode/grok-code",
  "opencode/big-pickle",
];

export const DEFAULT_HELPER_PORT = 4097;
export const HELPER_PORT_RANGE = [4097, 4098, 4099, 4100, 4101, 4102, 4103, 4104, 4105, 4106] as const;
export const HELPER_USERNAME = "opencode";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const MAX_FILES_PER_MESSAGE = 5;

export const UV_VERSION = "0.12.9";
export const PYTHON_SERIES = "3.13";
export const PYTHON_PACKAGES = ["pandas", "openpyxl", "pypdf", "python-docx"];

export const NALAR_AGENT_NAMES = ["chat-umum", "tanya-dokumen", "olah-data", "buat-web"] as const;

export const WORKSPACE_SUBDIRS = ["uploads", "outputs", "projects"] as const;
