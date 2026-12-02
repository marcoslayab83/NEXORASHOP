import { Module } from '@nestjs/common';
import { AuthModule } from './modules/auth/auth.module';
import { CashRegisterModule } from './modules/cash-register/cash-register.module';
import { CustomersModule } from './modules/customers/customers.module';
import { ExchangeRateModule } from './modules/exchange-rate/exchange-rate.module';
import { FaqModule } from './modules/faq/faq.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { PosModule } from './modules/pos/pos.module';
import { QuotesModule } from './modules/quotes/quotes.module';
import { ReportsModule } from './modules/reports/reports.module';
import { WhatsappModule } from './modules/whatsapp/whatsapp.module';
import { PrismaModule } from './prisma/prisma.module';
import { RealtimeModule } from './realtime/realtime.module';

@Module({
  imports: [
    PrismaModule,
    RealtimeModule,
    AuthModule,
    ExchangeRateModule,
    InventoryModule,
    CustomersModule,
    QuotesModule,
    PosModule,
    CashRegisterModule,
    ReportsModule,
    FaqModule,
    WhatsappModule,
  ],
})
export class AppModule {}
