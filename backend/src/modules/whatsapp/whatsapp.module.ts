import { Module } from '@nestjs/common';
import { FaqModule } from '../faq/faq.module';
import { QuotesModule } from '../quotes/quotes.module';
import { WhatsappController } from './whatsapp.controller';
import { WhatsappService } from './whatsapp.service';

@Module({
  imports: [FaqModule, QuotesModule],
  controllers: [WhatsappController],
  providers: [WhatsappService],
  exports: [WhatsappService],
})
export class WhatsappModule {}
