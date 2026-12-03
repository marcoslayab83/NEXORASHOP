import { Module } from '@nestjs/common';
import { CustomersBulkImportService } from './customers-bulk-import.service';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';

@Module({
  controllers: [CustomersController],
  providers: [CustomersService, CustomersBulkImportService],
  exports: [CustomersService],
})
export class CustomersModule {}
