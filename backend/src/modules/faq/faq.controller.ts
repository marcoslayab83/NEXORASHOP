import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateFaqCategoryDto, CreateFaqEntryDto, UpdateFaqEntryDto } from './dto/faq.dto';
import { FaqService } from './faq.service';

@UseGuards(JwtAuthGuard)
@Controller('faq')
export class FaqController {
  constructor(private readonly service: FaqService) {}

  @Get('categories')
  listCategories() {
    return this.service.listCategories();
  }

  @Post('categories')
  createCategory(@Body() dto: CreateFaqCategoryDto) {
    return this.service.createCategory(dto);
  }

  @Get('entries')
  listEntries(@Query('categoryId') categoryId?: string) {
    return this.service.listEntries(categoryId);
  }

  @Post('entries')
  createEntry(@Body() dto: CreateFaqEntryDto) {
    return this.service.createEntry(dto);
  }

  @Patch('entries/:id')
  updateEntry(@Param('id') id: string, @Body() dto: UpdateFaqEntryDto) {
    return this.service.updateEntry(id, dto);
  }

  @Post('entries/:id/attachment')
  @UseInterceptors(FileInterceptor('file'))
  uploadAttachment(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.service.saveAttachment(id, file);
  }
}
