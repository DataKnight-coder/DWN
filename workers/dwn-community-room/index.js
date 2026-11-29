// WebSocket relay only. D1 and the Pages API remain the source of truth.
// Cost notes: keep-alive "ping" is answered by Cloudflare without waking this object, and each
// socket's channel access is re-checked against D1 at most every 10 minutes (and always on connect).
const RECHECK_MS = 10 * 60 * 1000;

export class CommunityRoom {
  constructor(state, env) {
    this.state = state; this.env = env;
    this.state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  async allowed(userId, channelId) {
    const row = await this.env.DB.prepare(`SELECT u.status,u.verified_at,c.tier,c.is_archived FROM community_users u
      JOIN community_channels c ON c.id=? WHERE u.id=?`).bind(channelId, userId).first();
    if (!row || row.status !== 'active' || !row.verified_at || row.is_archived) return false;
    if (row.tier === 'free') return true;
    const now = new Date().toISOString();
    return !!await this.env.DB.prepare(`SELECT id FROM community_memberships WHERE user_id=? AND status='active'
      AND starts_at<=? AND expires_at>? UNION ALL SELECT id FROM community_users WHERE id=? AND role='admin' LIMIT 1`).bind(userId, now, now, userId).first();
  }
  async fetch(request) {
    const url = new URL(request.url), userId = request.headers.get('X-Community-User'), channelId = request.headers.get('X-Community-Channel');
    if (!channelId) return new Response('Forbidden', { status: 403 });
    if (url.pathname === '/connect') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket' || !userId || !await this.allowed(userId, channelId))
        return new Response('Forbidden', { status: 403 });
      const pair = new WebSocketPair(); const client = pair[0], server = pair[1];
      this.state.acceptWebSocket(server);
      server.serializeAttachment({ userId, channelId, checkedAt: Date.now() });
      return new Response(null, { status: 101, webSocket: client });
    }
    if (url.pathname === '/broadcast') {
      const now = Date.now();
      for (const socket of this.state.getWebSockets()) {
        const subject = socket.deserializeAttachment();
        if (subject.channelId !== channelId) { socket.close(1008, 'Wrong channel'); continue; }
        if (now - (subject.checkedAt || 0) > RECHECK_MS) {
          if (!await this.allowed(subject.userId, channelId)) { socket.close(1008, 'Membership changed'); continue; }
          socket.serializeAttachment({ ...subject, checkedAt: now });
        }
        socket.send(JSON.stringify({ type: 'changed' }));
      }
      return new Response('ok');
    }
    return new Response('Not found', { status: 404 });
  }
  // Only reached for messages other than the auto-answered "ping": re-check access, then reply.
  async webSocketMessage(socket, data) {
    const subject = socket.deserializeAttachment();
    if (!await this.allowed(subject.userId, subject.channelId)) { socket.close(1008, 'Membership changed'); return; }
    socket.serializeAttachment({ ...subject, checkedAt: Date.now() });
    socket.send('pong');
  }
}
export default { fetch() { return new Response('Not found', { status: 404 }); } };
