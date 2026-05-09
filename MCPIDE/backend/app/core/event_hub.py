import json
import logging
from datetime import datetime, timezone

from typing import Set

from fastapi import WebSocket

logger = logging.getLogger("mcpide.eventhub")





class EventHub:

    """WebSocket event hub for real-time broadcasting to connected clients."""



    def __init__(self):

        self._clients: Set[WebSocket] = set()



    async def connect(self, ws: WebSocket):

        await ws.accept()

        self._clients.add(ws)



    def disconnect(self, ws: WebSocket):

        self._clients.discard(ws)



    @property

    def client_count(self) -> int:

        return len(self._clients)



    async def broadcast(self, event: str, payload: dict, topic: str = ""):

        if not self._clients:

            return

        message = json.dumps({

            "event": event,

            "topic": topic,

            "ts": datetime.now(timezone.utc).isoformat(),

            "payload": payload,

        }, ensure_ascii=False)

        dead: Set[WebSocket] = set()

        for client in self._clients:

            try:

                await client.send_text(message)

            except Exception:

                dead.add(client)

        if dead:
            self._clients -= dead
            logger.info("Cleaned up %d disconnected client(s), %d remaining", len(dead), len(self._clients))





hub = EventHub()

