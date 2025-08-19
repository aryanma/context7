import { Tool, CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { Context7Client } from '../client.js';
import { Context7ToolArgs, SearchResponse } from '../lib/types.js';
import { formatSearchResults } from '../lib/utils.js';

const DEFAULT_MINIMUM_TOKENS = 10000;

export const resolveLibraryIdToolDefinition: Tool = {
    name: "resolve-library-id",
    description: `Resolves a package/product name to a Context7-compatible library ID and returns a list of matching libraries.

You MUST call this function before 'get-library-docs' to obtain a valid Context7-compatible library ID UNLESS the user explicitly provides a library ID in the format '/org/project' or '/org/project/version' in their query.

Selection Process:
1. Analyze the query to understand what library/package the user is looking for
2. Return the most relevant match based on:
- Name similarity to the query (exact matches prioritized)
- Description relevance to the query's intent
- Documentation coverage (prioritize libraries with higher Code Snippet counts)
- Trust score (consider libraries with scores of 7-10 more authoritative)

Response Format:
- Return the selected library ID in a clearly marked section
- Provide a brief explanation for why this library was chosen
- If multiple good matches exist, acknowledge this but proceed with the most relevant one
- If no good matches exist, clearly state this and suggest query refinements

For ambiguous queries, request clarification before proceeding with a best-guess match.`,
    inputSchema: {
        type: "object",
        properties: {
            libraryName: {
                type: "string",
                description: "Library name to search for and retrieve a Context7-compatible library ID."
            }
        },
        required: ["libraryName"],
    },
};

export const getLibraryDocsToolDefinition: Tool = {
    name: "get-library-docs",
    description:
        "Fetches up-to-date documentation for a library. You must call 'resolve-library-id' first to obtain the exact Context7-compatible library ID required to use this tool, UNLESS the user explicitly provides a library ID in the format '/org/project' or '/org/project/version' in their query.",
    inputSchema: {
        type: "object",
        properties: {
            context7CompatibleLibraryID: {
                type: "string",
                description: "Exact Context7-compatible library ID (e.g., '/mongodb/docs', '/vercel/next.js', '/supabase/supabase', '/vercel/next.js/v14.3.0-canary.87') retrieved from 'resolve-library-id' or directly from user query in the format '/org/project' or '/org/project/version'."
            },
            topic: {
                type: "string",
                description: "Topic to focus documentation on (e.g., 'hooks', 'routing')."
            },
            tokens: {
                type: "number",
                description: `Maximum number of tokens of documentation to retrieve (default: ${DEFAULT_MINIMUM_TOKENS}). Higher values provide more context but consume more tokens.`
            }
        },
        required: ["context7CompatibleLibraryID"],
    },
};

function isResolveLibraryArgs(args: unknown): args is { libraryName: string } {
    return (
        typeof args === "object" &&
        args !== null &&
        "libraryName" in args &&
        typeof (args as { libraryName: unknown }).libraryName === "string"
    );
}

function isGetLibraryDocsArgs(args: unknown): args is { context7CompatibleLibraryID: string; topic?: string; tokens?: number } {
    return (
        typeof args === "object" &&
        args !== null &&
        "context7CompatibleLibraryID" in args &&
        typeof (args as { context7CompatibleLibraryID: unknown }).context7CompatibleLibraryID === "string"
    );
}

export async function handleResolveLibraryIdTool(
    client: Context7Client,
    args: unknown
): Promise<CallToolResult> {
    try {
        if (!args) {
            throw new Error("No arguments provided");
        }

        if (!isResolveLibraryArgs(args)) {
            throw new Error("Invalid arguments for resolve-library-id");
        }

        const searchResponse: SearchResponse = await client.searchLibraries(args.libraryName);

        if (!searchResponse.results || searchResponse.results.length === 0) {
            return {
                content: [
                    {
                        type: "text",
                        text: searchResponse.error
                            ? searchResponse.error
                            : "Failed to retrieve library documentation data from Context7",
                    },
                ],
                isError: false,
            };
        }

        const resultsText = formatSearchResults(searchResponse);

        return {
            content: [
                {
                    type: "text",
                    text: `Available Libraries (top matches):

Each result includes:
- Library ID: Context7-compatible identifier (format: /org/project)
- Name: Library or package name
- Description: Short summary
- Code Snippets: Number of available code examples
- Trust Score: Authority indicator
- Versions: List of versions if available. Use one of those versions if and only if the user explicitly provides a version in their query.

For best results, select libraries based on name match, trust score, snippet coverage, and relevance to your use case.

----------

${resultsText}`,
                },
            ],
            isError: false,
        };
    } catch (error) {
        return {
            content: [
                {
                    type: "text",
                    text: `Error: ${error instanceof Error ? error.message : String(error)}`,
                },
            ],
            isError: true,
        };
    }
}

export async function handleGetLibraryDocsTool(
    client: Context7Client,
    args: unknown
): Promise<CallToolResult> {
    try {
        if (!args) {
            throw new Error("No arguments provided");
        }

        if (!isGetLibraryDocsArgs(args)) {
            throw new Error("Invalid arguments for get-library-docs");
        }

        const tokens = args.tokens && args.tokens < DEFAULT_MINIMUM_TOKENS ? DEFAULT_MINIMUM_TOKENS : (args.tokens || DEFAULT_MINIMUM_TOKENS);

        const fetchDocsResponse = await client.fetchLibraryDocumentation(
            args.context7CompatibleLibraryID,
            {
                tokens,
                topic: args.topic || "",
            }
        );

        if (!fetchDocsResponse) {
            return {
                content: [
                    {
                        type: "text",
                        text: "Documentation not found or not finalized for this library. This might have happened because you used an invalid Context7-compatible library ID. To get a valid Context7-compatible library ID, use the 'resolve-library-id' with the package name you wish to retrieve documentation for.",
                    },
                ],
                isError: false,
            };
        }

        return {
            content: [
                {
                    type: "text",
                    text: fetchDocsResponse,
                },
            ],
            isError: false,
        };
    } catch (error) {
        return {
            content: [
                {
                    type: "text",
                    text: `Error: ${error instanceof Error ? error.message : String(error)}`,
                },
            ],
            isError: true,
        };
    }
}