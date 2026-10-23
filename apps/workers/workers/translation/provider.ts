import type { TranslationProvider } from "@karakeep/shared/translation";
import serverConfig from "@karakeep/shared/config";
import {
  OllamaInferenceClient,
  OpenAIInferenceClient,
} from "@karakeep/shared/inference";
import {
  translationPrompt,
  translationResponseSchema,
} from "@karakeep/shared/translation";

export function createTranslationProvider(): TranslationProvider | null {
  const config = serverConfig.inference;
  const translation = serverConfig.translation;
  const client = config.openAIApiKey
    ? new OpenAIInferenceClient({
        apiKey: config.openAIApiKey,
        baseURL: config.openAIBaseUrl,
        proxyUrl: config.openAIProxyUrl,
        timeoutSec: translation.timeoutSec,
        serviceTier: config.openAIServiceTier,
        textModel: translation.model,
        imageModel: config.imageModel,
        contextLength: translation.chunkChars * 4,
        maxOutputTokens: translation.maxOutputTokens,
        disableThinking: config.disableThinking,
        useMaxCompletionTokens: config.useMaxCompletionTokens,
        outputSchema: config.outputSchema,
        reasoningEffort: config.openAIReasoningEffort,
      })
    : config.ollamaBaseUrl
      ? new OllamaInferenceClient({
          baseUrl: config.ollamaBaseUrl,
          textModel: translation.model,
          imageModel: config.imageModel,
          contextLength: translation.chunkChars * 4,
          maxOutputTokens: translation.maxOutputTokens,
          keepAlive: config.ollamaKeepAlive,
          outputSchema: config.outputSchema,
        })
      : null;
  if (!client) return null;
  return async (segments, abortSignal, request) => {
    const response = await client.inferFromText(
      translationPrompt(segments, request?.repair),
      {
        schema: translationResponseSchema,
        abortSignal,
      },
    );
    return JSON.parse(response.response) as unknown;
  };
}
