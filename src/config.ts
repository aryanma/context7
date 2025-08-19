import dotenv from 'dotenv';
dotenv.config();

export interface Config {
    apiKey?: string;
    port: number;
    isProduction: boolean;
}

export function loadConfig(): Config {
    const apiKey = process.env['CONTEXT7_API_KEY'];
    
    const port = parseInt(process.env.PORT || '8080', 10);
    const isProduction = process.env.NODE_ENV === 'production';

    return { apiKey, port, isProduction };
}