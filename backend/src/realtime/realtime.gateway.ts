import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { getCorsOrigins } from '../common/cors.helper';

@WebSocketGateway({
  cors: {
    origin: getCorsOrigins(),
    credentials: true,
  },
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  handleConnection(_client: Socket) {
    // Conexión establecida
  }

  handleDisconnect(_client: Socket) {
    // Cliente desconectado
  }

  emitInventoryUpdated(payload: { action: string; productId?: string; count?: number }) {
    this.server?.emit('inventory:updated', payload);
  }

  emitExchangeRateUpdated(payload: { rate: string; source: string; effectiveDate: Date }) {
    this.server?.emit('exchange-rate:updated', payload);
  }

  emitWhatsappMessage(payload: { conversationId: string; message: unknown }) {
    this.server?.emit('whatsapp:message', payload);
  }

  emitWhatsappPaused(payload: { conversationId: string; reason: string }) {
    this.server?.emit('whatsapp:auto-paused', payload);
  }
}
