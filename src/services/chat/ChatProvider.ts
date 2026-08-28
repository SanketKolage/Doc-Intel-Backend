export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatProvider {
  readonly name: string;
  isAvailable(): Promise<boolean>;
  /** Streams response text chunks as they arrive from the underlying LLM. */
  generateStream(systemPrompt: string, messages: ChatMessage[]): AsyncGenerator<string>;
}
