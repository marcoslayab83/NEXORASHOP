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
import { AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BulkImportService } from './bulk-import.service';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { CreateProductDto, UpdateProductDto } from './dto/product.dto';
import { InventoryService } from './inventory.service';

@UseGuards(JwtAuthGuard)
@Controller('inventory')
export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly bulkImportService: BulkImportService,
  ) {}

  @Get('categories')
  listCategories() {
    return this.inventoryService.listCategories();
  }

  @Post('categories')
  createCategory(@Body() body: { name: string; description?: string }) {
    return this.inventoryService.createCategory(body.name, body.description);
  }

  @Get('products')
  listProducts(
    @Query('search') search?: string,
    @Query('categoryId') categoryId?: string,
    @Query('lowStockOnly') lowStockOnly?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventoryService.listProducts({
      search,
      categoryId,
      lowStockOnly: lowStockOnly === 'true',
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 25,
    });
  }

  @Post('products')
  createProduct(@Body() dto: CreateProductDto, @CurrentUser() user: AuthUser) {
    return this.inventoryService.createProduct(dto, user.id);
  }

  @Patch('products/:id')
  updateProduct(@Param('id') id: string, @Body() dto: UpdateProductDto) {
    return this.inventoryService.updateProduct(id, dto);
  }

  @Post('products/:id/adjust')
  adjustStock(
    @Param('id') id: string,
    @Body() dto: AdjustStockDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.inventoryService.adjustStock(id, dto, user.id);
  }

  @Get('kardex')
  getKardex(
    @Query('productId') productId?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventoryService.getKardex(productId, limit ? Number(limit) : 50);
  }

  @Get('bulk-import/template')
  async downloadTemplate(@Res() res: Response) {
    const buffer = await this.bulkImportService.generateTemplateBuffer();
    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition':
        'attachment; filename="plantilla_inventario_nexorashop.xlsx"',
    });
    res.send(buffer);
  }

  @Post('bulk-import/preview')
  @UseInterceptors(FileInterceptor('file'))
  previewBulkImport(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthUser,
  ) {
    return this.bulkImportService.previewFile(file, user.id);
  }

  @Post('bulk-import/:batchId/commit')
  commitBulkImport(
    @Param('batchId') batchId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.bulkImportService.commitBatch(batchId, user.id);
  }

  @Get('bulk-import/batches')
  listBatches() {
    return this.bulkImportService.listBatches();
  }
}
