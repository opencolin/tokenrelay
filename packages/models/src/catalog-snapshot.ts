/**
 * Offline fallback copy of the live Nebius Token Factory catalog
 * (`GET /v1/models?verbose=true`), captured 2026-12-02 by
 * scripts/refresh-catalog-snapshot.mjs. Do not hand-edit: re-run the script.
 */

import type { NebiusApiModel } from "./index.js";

export const CATALOG_SNAPSHOT: readonly NebiusApiModel[] = [
  {
    id: "deepseek-ai/DeepSeek-V4-Pro-0813",
    name: "DeepSeek-V4-Pro-0813",
    description:
      "DeepSeek V4 Pro 0813 is DeepSeek's official V4 Pro release for advanced reasoning, coding, tool use, and long-horizon agentic workflows.",
    context_length: 1048576,
    architecture: {
      modality: "text->text",
    },
    pricing: {
      prompt: "0.00000132",
      completion: "0.00000396",
      input_cache_read: "0.00000004",
      image: "0",
    },
  },
  {
    id: "deepseek-ai/DeepSeek-V4.1-Flash-1017",
    name: "DeepSeek V4.1 Flash 1017",
    description:
      "DeepSeek’s multimodal Flash model for reasoning, coding and tool-driven workflows, with text and image input and text output.",
    context_length: 1048576,
    architecture: {
      modality: "text+image->text",
    },
    pricing: {
      prompt: "0.0000003",
      completion: "0.0000012",
      input_cache_read: "0.000000006",
      image: "0",
    },
  },
  {
    id: "deepseek-ai/DeepSeek-V4.1-Flash-1017-fast",
    name: "DeepSeek V4.1 Flash 1017 fast",
    description:
      "DeepSeek’s multimodal Flash model for reasoning, coding and tool-driven workflows, with text and image input and text output.",
    context_length: 1048576,
    architecture: {
      modality: "text+image->text",
    },
    pricing: {
      prompt: "0.0000006",
      completion: "0.0000024",
      input_cache_read: "0.000000012",
      image: "0",
    },
  },
  {
    id: "google/gemma-3-27b-it",
    name: "Gemma-3-27b-it",
    description:
      "Google’s mid-size model optimized for high-quality instruction following, coding, and multilingual performance.",
    context_length: 110000,
    architecture: {
      modality: "text->text",
    },
    pricing: {
      prompt: "0.0000001",
      completion: "0.0000003",
      input_cache_read: "0.00000004",
      image: "0",
    },
  },
  {
    id: "meta-models/muse-spark-open",
    name: "Muse Spark Open",
    description:
      "Meta’s 816B-parameter mixture-of-experts model for coding and agentic workflows, with about 42B active parameters, image and video input, reasoning and tool use.",
    context_length: 1048576,
    architecture: {
      modality: "text+image->text",
    },
    pricing: {
      prompt: "0.00000125",
      completion: "0.00000425",
      input_cache_read: "0.00000015",
      image: "0",
    },
  },
  {
    id: "MiniMaxAI/MiniMax-M3",
    name: "MiniMax-M3",
    description:
      "MiniMax-M3 is a 428B MoE reasoning model with 1M context, served on B200 via vLLM with EAGLE3 speculative decoding.",
    context_length: 1048576,
    architecture: {
      modality: "text->text",
    },
    pricing: {
      prompt: "0.0000003",
      completion: "0.0000012",
      input_cache_read: "0.00000006",
      image: "0",
    },
  },
  {
    id: "MiniMaxAI/MiniMax-M3.1-Flash",
    name: "MiniMax-M3.1-Flash",
    description:
      "MiniMax-M3.1-Flash is a native multimodal mixture-of-experts model for coding, agentic workflows, computer use, and cybersecurity. It supports text, image, and video inputs with a context window of up to 1M tokens.",
    context_length: 1048576,
    architecture: {
      modality: "text+image->text",
    },
    pricing: {
      prompt: "0.00000015",
      completion: "0.0000006",
      input_cache_read: "0.000000015",
      image: "0",
    },
  },
  {
    id: "moonshotai/Kimi-K3",
    name: "Kimi-K3",
    description:
      "Moonshot AI's Kimi K3 frontier open-weights MoE model (NVFP4, 1M context) with DSpark speculative decoding, strong agentic tool use, reasoning, and coding.",
    context_length: 1048576,
    architecture: {
      modality: "text+image->text",
    },
    pricing: {
      prompt: "0.000003",
      completion: "0.000015",
      input_cache_read: "0.0000003",
      image: "0",
    },
  },
  {
    id: "moonshotai/Kimi-K3.1-Pro",
    name: "Kimi-K3.1-Pro",
    description:
      "Moonshot AI’s open-weight multimodal mixture-of-experts model for reasoning, coding and agentic tool use. It accepts text and images and generates text, with a 1M-token context window, 2.8T total parameters and 104B active parameters.",
    context_length: 1048576,
    architecture: {
      modality: "text+image->text",
    },
    pricing: {
      prompt: "0.000002",
      completion: "0.00001",
      input_cache_read: "0.0000002",
      image: "0",
    },
  },
  {
    id: "NousResearch/Hermes-4-405B",
    name: "Hermes-4-405B",
    description:
      "Hybrid-reasoning model trained on verified CoT traces for strong math, coding, and step-by-step reliability.",
    context_length: 131072,
    architecture: {
      modality: "text->text",
    },
    pricing: {
      prompt: "0.000001",
      completion: "0.000003",
      input_cache_read: "0.0000002",
      image: "0",
    },
  },
  {
    id: "nvidia/Nemotron-3_5-Lightning",
    name: "Nemotron-3.5-Lightning",
    description:
      "NVIDIA's 30B-parameter hybrid MoE model with 3B active parameters per token, designed for efficient agentic reasoning, tool use, coding, and long-context workflows.",
    context_length: 1048576,
    architecture: {
      modality: "text->text",
    },
    pricing: {
      prompt: "0.00000006",
      completion: "0.00000024",
      input_cache_read: "0.00000003",
      image: "0",
    },
  },
  {
    id: "nvidia/nemotron-3-super-120b-a12b",
    name: "Nemotron-3-Super-120b-a12b",
    description:
      "Nemotron 3 Super is a 120B hybrid MoE model optimized for efficient multi-agent AI and complex reasoning tasks.",
    context_length: 262144,
    architecture: {
      modality: "text->text",
    },
    pricing: {
      prompt: "0.0000003",
      completion: "0.0000009",
      input_cache_read: "0.00000006",
      image: "0",
    },
  },
  {
    id: "nvidia/Nemotron-3-Ultra-550b-a55b",
    name: "Nemotron-3-Ultra-550b-a55b",
    description:
      "Nemotron 3 Ultra is a 550B hybrid MoE model from NVIDIA, optimized for the most demanding multi-agent AI and complex reasoning tasks.",
    context_length: 1048576,
    architecture: {
      modality: "text->text",
    },
    pricing: {
      prompt: "0.000001",
      completion: "0.000003",
      input_cache_read: "0.00000012",
      image: "0",
    },
  },
  {
    id: "nvidia/Nemotron-3.5-Super-VL",
    name: "Nemotron 3.5 Super VL",
    description:
      "NVIDIA's multimodal model for visual understanding, coding, reasoning, and tool use. It processes text, images, and video to generate text responses.",
    context_length: 1048576,
    architecture: {
      modality: "text+image->text",
    },
    pricing: {
      prompt: "0.0000003",
      completion: "0.0000009",
      input_cache_read: "0.00000006",
      image: "0",
    },
  },
  {
    id: "nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B",
    name: "Nemotron-3-Nano-30B-A3B",
    description:
      "Compact MoE model optimized for efficient reasoning, chat, and coding with strong multilingual support and long-context RAG/agent workflows.",
    context_length: 262144,
    architecture: {
      modality: "text->text",
    },
    pricing: {
      prompt: "0.00000006",
      completion: "0.00000024",
      input_cache_read: "0.000000012",
      image: "0",
    },
  },
  {
    id: "openai/gpt-oss-120b",
    name: "gpt-oss-120b",
    description:
      "Open-weight agentic model with configurable reasoning, full CoT visibility, strong tool use, and fine-tuning support.",
    context_length: 131072,
    architecture: {
      modality: "text->text",
    },
    pricing: {
      prompt: "0.00000015",
      completion: "0.0000006",
      input_cache_read: "0.0000001",
      image: "0",
    },
  },
  {
    id: "Qwen/Qwen3-30B-A3B-Instruct-2507",
    name: "Qwen3-30B-A3B-Instruct-2507",
    description:
      "Versatile 30B instruct model optimized for high-quality chat, reasoning, and coding.",
    context_length: 262144,
    architecture: {
      modality: "text->text",
    },
    pricing: {
      prompt: "0.0000001",
      completion: "0.0000003",
      input_cache_read: "0.0000001",
      image: "0",
    },
  },
  {
    id: "Qwen/Qwen3-Embedding-8B",
    name: "Qwen3-Embedding-8B",
    description:
      "Qwen embedding model optimized for high-precision dense retrieval with multilingual coverage.",
    context_length: 40960,
    architecture: {
      modality: "text->embedding",
    },
    pricing: {
      prompt: "0.00000001",
      completion: "0.0",
      input_cache_read: "0",
      image: "0",
    },
  },
  {
    id: "Qwen/Qwen3.8-27B",
    name: "Qwen3.8-27B",
    description:
      "Qwen3.8-27B is Qwen's dense 27B-parameter reasoning model for coding, professional work, research, and long-horizon agentic tasks. This NVFP4 serverless deployment supports tool calling and a 1M-token context window.",
    context_length: 1000000,
    architecture: {
      modality: "text+image->text",
    },
    pricing: {
      prompt: "0.00000045",
      completion: "0.000003",
      input_cache_read: "0.0000001",
      image: "0",
    },
  },
  {
    id: "reflection/beam",
    name: "Reflection Beam 1.0",
    description:
      "Beam is Reflection’s open-weight, instruction-tuned text model for coding, reasoning and agentic tool use. Its mixture-of-experts architecture has 501.3B total parameters and 23.4B active parameters. It supports a 1M-token context window, was developed predominantly for English, and has a knowledge cutoff of June 30, 2026.",
    context_length: 1048576,
    architecture: {
      modality: "text->text",
    },
    pricing: {
      prompt: "0.00000025",
      completion: "0.000001",
      input_cache_read: "0.00000005",
      image: "0",
    },
  },
  {
    id: "thinkingmachines/Inkling-2-Small",
    name: "Inkling-2-Small",
    description:
      "Thinking Machines Lab's multimodal model. It accepts text and images and generates text, with a 1M-token context window and 594B total parameters.",
    context_length: 1048576,
    architecture: {
      modality: "text+image->text",
    },
    pricing: {
      prompt: "0.0000003",
      completion: "0.000001",
      input_cache_read: "0.00000006",
      image: "0",
    },
  },
  {
    id: "zai-org/GLM-5.2",
    name: "GLM-5.2",
    description:
      "Zhipu AI's latest flagship multimodal model with strong bilingual (Chinese-English) reasoning, long-context understanding, advanced tool use, and agent-oriented capabilities.",
    context_length: 1048576,
    architecture: {
      modality: "text->text",
    },
    pricing: {
      prompt: "0.0000014",
      completion: "0.0000044",
      input_cache_read: "0.00000014",
      image: "0",
    },
  },
  {
    id: "zai-org/GLM-5.3",
    name: "GLM-5.3",
    description:
      "Z.ai's GLM-5.3 in NVFP4 with DFlash2 speculative decoding: a 750B-parameter mixture-of-experts model for coding, agentic workflows, reasoning, tool use, and long-context tasks over a 1M-token window.",
    context_length: 1048576,
    architecture: {
      modality: "text->text",
    },
    pricing: {
      prompt: "0.0000014",
      completion: "0.0000044",
      input_cache_read: "0.00000026",
      image: "0",
    },
  },
  {
    id: "zai-org/GLM-5.3-Flash",
    name: "GLM-5.3-Flash",
    description:
      "Z.ai's 320B-parameter, 18B-active mixture-of-experts model for coding, agentic workflows, reasoning, tool use, and long-context tasks.",
    context_length: 1048576,
    architecture: {
      modality: "text+image->text",
    },
    pricing: {
      prompt: "0.00000015",
      completion: "0.0000005",
      input_cache_read: "0.00000003",
      image: "0",
    },
  },
  {
    id: "zai-org/GLM-5.4",
    name: "GLM-5.4",
    description:
      "GLM-5.4 is Z.ai's reasoning model for multi-step software engineering. Its 1M-token context window lets it work with source code, test output, and tool results together. It supports function calling and schema-constrained JSON for code review and debugging workflows.",
    context_length: 1048576,
    architecture: {
      modality: "text->text",
    },
    pricing: {
      prompt: "0.0000014",
      completion: "0.0000044",
      input_cache_read: "0.00000026",
      image: "0",
    },
  },
];
