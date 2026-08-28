/**
 * Every embedding provider must implement this interface.
 * `dimension` must be known statically (before any API call) because it
 * determines the Pinecone index dimension for this deployment.
 */
export interface EmbeddingProvider {
  readonly name: string;
  readonly dimension: number;
  /** Checks credentials/reachability without doing real work. Cheap and fast. */
  isAvailable(): Promise<boolean>;
  /** Embeds a batch of texts. Returned order matches input order. */
  embed(texts: string[]): Promise<number[][]>;
}
