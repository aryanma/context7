export interface SearchResult {
  id: string;
  title: string;
  description: string;
  branch: string;
  lastUpdateDate: string;
  state: DocumentState;
  totalTokens: number;
  totalSnippets: number;
  totalPages: number;
  stars?: number;
  trustScore?: number;
  versions?: string[];
}

export interface SearchResponse {
  error?: string;
  results: SearchResult[];
}

export type DocumentState = "initial" | "finalized" | "error" | "delete";

export interface Context7ToolArgs {
  libraryName?: string;
  context7CompatibleLibraryID?: string;
  topic?: string;
  tokens?: number;
}
