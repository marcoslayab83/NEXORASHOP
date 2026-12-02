import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  cors: {
    origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
    credentials: true,
  },
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  handleConnection(_client: Socket) {
    // Conexión establecida para actualizaciones de inventario, tasa BCV y WhatsApp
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
}
