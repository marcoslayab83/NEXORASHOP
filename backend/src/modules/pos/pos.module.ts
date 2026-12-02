import { Module } from '@nestjs/common';
import { ExchangeRateModule } from '../exchange-rate/exchange-rate.module';
import { PosController } from './pos.controller';
import { PosService } from './pos.service';

@Module({
  imports: [ExchangeRateModule],
  controllers: [PosController],
  providers: [PosService],
  exports: [PosService],
})
export class PosModule {}
