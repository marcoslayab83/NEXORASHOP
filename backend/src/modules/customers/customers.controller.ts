import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CustomersBulkImportService } from './customers-bulk-import.service';
import { CustomersService } from './customers.service';
import { CreateCustomerDto, UpdateCustomerDto } from './dto/customer.dto';

@UseGuards(JwtAuthGuard)
@Controller('customers')
export class CustomersController {
  constructor(
    private readonly service: CustomersService,
    private readonly bulkImportService: CustomersBulkImportService,
  ) {}

  @Get()
  list(@Query('search') search?: string) {
    return this.service.list(search);
  }

  @Get('bulk-import/template')
  async downloadTemplate(@Res() res: Response) {
    const buffer = await this.bulkImportService.generateTemplateBuffer();
    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition':
        'attachment; filename="plantilla_clientes_nexorashop.xlsx"',
    });
    res.send(buffer);
  }

  @Post('bulk-import/preview')
  @UseInterceptors(FileInterceptor('file'))
  previewBulkImport(@UploadedFile() file: Express.Multer.File) {
    return this.bulkImportService.previewFile(file);
  }

  @Post('bulk-import/commit')
  @UseInterceptors(FileInterceptor('file'))
  commitBulkImport(@UploadedFile() file: Express.Multer.File) {
    return this.bulkImportService.commitFile(file);
  }

  @Get(':id')
  getOne(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Post()
  create(@Body() dto: CreateCustomerDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateCustomerDto) {
    return this.service.update(id, dto);
  }
}
