export interface CliOptions {
    port?: number;
    stdio?: boolean;
    apiKey?: string;
}

export function parseArgs(): CliOptions {
    const args = process.argv.slice(2);
    const options: CliOptions = {};
    
    for (let i = 0; i < args.length; i++) {
        switch (args[i]) {
            case '--port':
                if (i + 1 < args.length) {
                    options.port = parseInt(args[i + 1], 10);
                    i++;
                } else {
                    throw new Error('--port flag requires a value');
                }
                break;
            case '--stdio':
                options.stdio = true;
                break;
            case '--api-key':
                if (i + 1 < args.length) {
                    options.apiKey = args[i + 1];
                    i++;
                } else {
                    throw new Error('--api-key flag requires a value');
                }
                break;
            case '--help':
                printHelp();
                process.exit(0);
                break;
        }
    }
    return options;
}

function printHelp(): void {
    console.log(`
Context7 MCP Server

USAGE:
    context7-mcp [OPTIONS]

OPTIONS:
    --port <PORT>    Run HTTP server on specified port (default: 8080)
    --stdio          Use STDIO transport instead of HTTP
    --api-key <KEY>  Context7 API key for authentication
    --help           Print this help message

ENVIRONMENT VARIABLES:
    CONTEXT7_API_KEY    Context7 API key
    PORT               HTTP server port (default: 8080)
    NODE_ENV           Set to 'production' for production mode
`);
}