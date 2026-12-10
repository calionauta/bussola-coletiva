export interface RealtimeMessage {
  type?: string;
  event?: string;
  data?: { version?: number; code?: string };
  [key: string]: unknown;
}

export interface RealtimeConnection {
  broadcast(event: string, data?: unknown): boolean;
  presence(data?: unknown): boolean;
  close(): void;
}

export interface ConnectRealtimeOptions {
  ticketUrl?: string;
  room: string;
  onMessage?: (message: RealtimeMessage) => void;
  onStatus?: (status: string) => void;
  websocketUrl?: (url: string) => string;
  ticketHeaders?: Record<string, string>;
  ticketBody?: Record<string, unknown>;
}

export declare function connectRealtime(options: ConnectRealtimeOptions): RealtimeConnection;
