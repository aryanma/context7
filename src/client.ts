import { SearchResponse } from './lib/types.js';
import { generateHeaders } from './lib/encryption.js';

const CONTEXT7_API_BASE_URL = "https://context7.com/api";
const DEFAULT_TYPE = "txt";

export class Context7Client {
    private apiKey?: string;
    private clientIp?: string;

    constructor(apiKey?: string, clientIp?: string) {
        this.apiKey = apiKey;
        this.clientIp = clientIp;
    }

    async searchLibraries(query: string): Promise<SearchResponse> {
        try {
            const url = new URL(`${CONTEXT7_API_BASE_URL}/v1/search`);
            url.searchParams.set("query", query);

            const headers = generateHeaders(this.clientIp, this.apiKey);

            const response = await fetch(url, { headers });
            if (!response.ok) {
                const errorCode = response.status;
                if (errorCode === 429) {
                    return {
                        results: [],
                        error: "Rate limited due to too many requests. Please try again later.",
                    };
                }
                if (errorCode === 401) {
                    return {
                        results: [],
                        error: "Unauthorized. Please check your API key.",
                    };
                }
                return {
                    results: [],
                    error: `Failed to search libraries. Please try again later. Error code: ${errorCode}`,
                };
            }
            return await response.json();
        } catch (error) {
            return { results: [], error: `Error searching libraries: ${error}` };
        }
    }

    async fetchLibraryDocumentation(
        libraryId: string,
        options: {
            tokens?: number;
            topic?: string;
        } = {}
    ): Promise<string | null> {
        try {
            if (libraryId.startsWith("/")) {
                libraryId = libraryId.slice(1);
            }
            const url = new URL(`${CONTEXT7_API_BASE_URL}/v1/${libraryId}`);
            if (options.tokens) url.searchParams.set("tokens", options.tokens.toString());
            if (options.topic) url.searchParams.set("topic", options.topic);
            url.searchParams.set("type", DEFAULT_TYPE);

            const headers = generateHeaders(this.clientIp, this.apiKey, { "X-Context7-Source": "mcp-server" });

            const response = await fetch(url, { headers });
            if (!response.ok) {
                const errorCode = response.status;
                if (errorCode === 429) {
                    return "Rate limited due to too many requests. Please try again later.";
                }
                if (errorCode === 404) {
                    return "The library you are trying to access does not exist. Please try with a different library ID.";
                }
                if (errorCode === 401) {
                    return "Unauthorized. Please check your API key.";
                }
                return `Failed to fetch documentation. Please try again later. Error code: ${errorCode}`;
            }
            const text = await response.text();
            if (!text || text === "No content available" || text === "No context data available") {
                return null;
            }
            return text;
        } catch (error) {
            return `Error fetching library documentation. Please try again later. ${error}`;
        }
    }
}