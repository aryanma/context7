import { createServer, IncomingMessage, ServerResponse } from 'http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { randomUUID } from 'crypto';
import { createStandaloneServer } from '../server.js';
import { Config } from '../config.js';

const sessions = new Map<string, { transport: StreamableHTTPServerTransport; server: any }>();

function getClientIp(req: IncomingMessage): string | undefined {
    const forwardedFor = req.headers["x-forwarded-for"] || req.headers["X-Forwarded-For"];

    if (forwardedFor) {
        const ips = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor;
        const ipList = ips.split(",").map((ip) => ip.trim());

        for (const ip of ipList) {
            const plainIp = ip.replace(/^::ffff:/, "");
            if (
                !plainIp.startsWith("10.") &&
                !plainIp.startsWith("192.168.") &&
                !/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(plainIp)
            ) {
                return plainIp;
            }
        }
        return ipList[0].replace(/^::ffff:/, "");
    }

    if (req.socket?.remoteAddress) {
        return req.socket.remoteAddress.replace(/^::ffff:/, "");
    }
    return undefined;
}

function extractHeaderValue(value: string | string[] | undefined): string | undefined {
    if (!value) return undefined;
    return typeof value === "string" ? value : value[0];
}

function extractBearerToken(authHeader: string | string[] | undefined): string | undefined {
    const header = extractHeaderValue(authHeader);
    if (!header) return undefined;

    if (header.startsWith("Bearer ")) {
        return header.substring(7).trim();
    }

    return header;
}

export function startHttpTransport(config: Config): void {
    const httpServer = createServer();

    httpServer.on('request', async (req, res) => {
        const url = new URL(req.url!, `http://${req.headers.host}`);
        
        // Set CORS headers for all responses
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS,DELETE");
        res.setHeader(
            "Access-Control-Allow-Headers",
            "Content-Type, MCP-Session-Id, MCP-Protocol-Version, X-Context7-API-Key, Context7-API-Key, X-API-Key, Authorization"
        );
        res.setHeader("Access-Control-Expose-Headers", "MCP-Session-Id");

        // Handle preflight OPTIONS requests
        if (req.method === "OPTIONS") {
            res.writeHead(200);
            res.end();
            return;
        }

        try {
            switch (url.pathname) {
                case '/mcp':
                    await handleMcpRequest(req, res, config);
                    break;
                case '/sse':
                    await handleSSERequest(req, res, config);
                    break;
                case '/messages':
                    await handleMessagesRequest(req, res, config);
                    break;
                case '/health':
                    handleHealthCheck(res);
                    break;
                case '/ping':
                    handlePing(res);
                    break;
                default:
                    handleNotFound(res);
            }
        } catch (error) {
            console.error("Error handling request:", error);
            if (!res.headersSent) {
                res.writeHead(500);
                res.end("Internal Server Error");
            }
        }
    });

    const host = config.isProduction ? '0.0.0.0' : 'localhost';
    
    httpServer.listen(config.port, host, () => {
        logServerStart(config);
    });
}

async function handleMcpRequest(
    req: IncomingMessage,
    res: ServerResponse,
    config: Config
): Promise<void> {
    const sessionId = req.headers['mcp-session-id'] as string | undefined;

    if (sessionId) {
        const session = sessions.get(sessionId);
        if (!session) {
            res.statusCode = 404;
            res.end('Session not found');
            return;
        }
        return await session.transport.handleRequest(req, res);
    }

    if (req.method === 'POST') {
        await createNewSession(req, res, config);
        return;
    }

    res.statusCode = 400;
    res.end('Invalid request');
}

async function handleSSERequest(
    req: IncomingMessage,
    res: ServerResponse,
    config: Config
): Promise<void> {
    const clientIp = getClientIp(req);
    const apiKey = extractApiKey(req);
    
    const serverInstance = createStandaloneServer(config.apiKey || apiKey, clientIp);
    const transport = new SSEServerTransport('/sse', res);
    
    try {
        await serverInstance.connect(transport);
        console.log('SSE connection established');
    } catch (error) {
        console.error('SSE connection error:', error);
        res.statusCode = 500;
        res.end('SSE connection failed');
    }
}

async function createNewSession(
    req: IncomingMessage,
    res: ServerResponse,
    config: Config
): Promise<void> {
    const clientIp = getClientIp(req);
    const apiKey = extractApiKey(req);
    
    const serverInstance = createStandaloneServer(config.apiKey || apiKey, clientIp);
    const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (sessionId) => {
            sessions.set(sessionId, { transport, server: serverInstance });
            console.log('New Context7 session created:', sessionId);
        }
    });

    transport.onclose = () => {
        if (transport.sessionId) {
            sessions.delete(transport.sessionId);
            console.log('Context7 session closed:', transport.sessionId);
        }
    };

    try {
        await serverInstance.connect(transport);
        await transport.handleRequest(req, res);
    } catch (error) {
        console.error('Streamable HTTP connection error:', error);
        res.statusCode = 500;
        res.end('Internal server error');
    }
}

function extractApiKey(req: IncomingMessage): string | undefined {
    return (
        extractBearerToken(req.headers.authorization) ||
        extractHeaderValue(req.headers["Context7-API-Key"]) ||
        extractHeaderValue(req.headers["X-API-Key"]) ||
        extractHeaderValue(req.headers["context7-api-key"]) ||
        extractHeaderValue(req.headers["x-api-key"]) ||
        extractHeaderValue(req.headers["Context7_API_Key"]) ||
        extractHeaderValue(req.headers["X_API_Key"]) ||
        extractHeaderValue(req.headers["context7_api_key"]) ||
        extractHeaderValue(req.headers["x_api_key"])
    );
}

async function handleMessagesRequest(
    req: IncomingMessage,
    res: ServerResponse,
    config: Config
): Promise<void> {
    // Store SSE transports by session ID
    const sseTransports: Record<string, SSEServerTransport> = {};

    if (req.method === "POST") {
        // Get session ID from query parameters
        const sessionId =
            new URL(req.url || "", `http://${req.headers.host}`).searchParams.get("sessionId") ??
            "";

        if (!sessionId) {
            res.writeHead(400);
            res.end("Missing sessionId parameter");
            return;
        }

        // Get existing transport for this session
        const sseTransport = sseTransports[sessionId];
        if (!sseTransport) {
            res.writeHead(400);
            res.end(`No transport found for sessionId: ${sessionId}`);
            return;
        }

        // Handle the POST message with the existing transport
        await sseTransport.handlePostMessage(req, res);
    } else {
        res.writeHead(405);
        res.end("Method not allowed");
    }
}

function handleHealthCheck(res: ServerResponse): void {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ 
        status: 'healthy', 
        timestamp: new Date().toISOString(),
        service: 'context7-mcp',
        version: '1.0.13'
    }));
}

function handlePing(res: ServerResponse): void {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('pong');
}

function handleNotFound(res: ServerResponse): void {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
}

function logServerStart(config: Config): void {
    const displayUrl = config.isProduction 
        ? `Port ${config.port}` 
        : `http://localhost:${config.port}`;
    
    console.log(`Context7 MCP Server listening on ${displayUrl}`);

    if (!config.isProduction) {
        console.log('Put this in your client config:');
        console.log(JSON.stringify({
            "mcpServers": {
                "context7": {
                    "url": `http://localhost:${config.port}/mcp`
                }
            }
        }, null, 2));
        console.log('For backward compatibility, you can also use the /sse endpoint.');
    }
}