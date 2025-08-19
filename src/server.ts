import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
    CallToolRequestSchema,
    ListToolsRequestSchema,
    InitializedNotificationSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { Context7Client } from './client.js';
import {
    resolveLibraryIdToolDefinition,
    getLibraryDocsToolDefinition,
    handleResolveLibraryIdTool,
    handleGetLibraryDocsTool,
} from './tools/index.js';

export function createStandaloneServer(apiKey?: string, clientIp?: string): Server {
    const serverInstance = new Server(
        {
            name: "Context7",
            version: "1.0.13",
        },
        {
            capabilities: {
                tools: {},
            },
        }
    );

    const context7Client = new Context7Client(apiKey, clientIp);

    serverInstance.setNotificationHandler(InitializedNotificationSchema, async () => {
        console.log('Context7 MCP client initialized');
    });

    serverInstance.setRequestHandler(ListToolsRequestSchema, async () => ({
        tools: [resolveLibraryIdToolDefinition, getLibraryDocsToolDefinition],
    }));

    serverInstance.setRequestHandler(CallToolRequestSchema, async (request) => {
        const { name, arguments: args } = request.params;
        
        switch (name) {
            case "resolve-library-id":
                return await handleResolveLibraryIdTool(context7Client, args);
            case "get-library-docs":
                return await handleGetLibraryDocsTool(context7Client, args);
            default:
                return {
                    content: [{ type: "text", text: `Unknown tool: ${name}` }],
                    isError: true,
                };
        }
    });

    return serverInstance;
}

export class Context7Server {
    private apiKey?: string;
    private clientIp?: string;

    constructor(apiKey?: string, clientIp?: string) {
        this.apiKey = apiKey;
        this.clientIp = clientIp;
    }

    getServer(): Server {
        return createStandaloneServer(this.apiKey, this.clientIp);
    }
}