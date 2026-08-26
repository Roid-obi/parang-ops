import { Response } from "express";

interface SseClient {
  res: Response;
}

const clients = new Set<SseClient>();

export function addSseClient(client: SseClient) {
  clients.add(client);
}

export function removeSseClient(client: SseClient) {
  clients.delete(client);
}

/** Pushes an event to every connected client (i.e. every open Sales
 * Log page). The frontend listens for this to refresh Recent Sales
 * Logs and the dashboard "within seconds... without requiring a page
 * refresh" — the spec's description of live webhook behavior. */
export function broadcast(event: string, data: unknown) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of clients) {
    client.res.write(payload);
  }
}
