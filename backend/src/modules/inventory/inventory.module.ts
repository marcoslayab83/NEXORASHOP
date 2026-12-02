import { Module } from '@nestjs/common';
import { ExchangeRateModule } from '../exchange-rate/exchange-rate.module';
import { BulkImportService } from './bulk-import.service';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';

@Module({
  imports: [ExchangeRateModule],
  controllers: [InventoryController],
  providers: [InventoryService, BulkImportService],
  exports: [InventoryService],
})
export class InventoryModule {}
