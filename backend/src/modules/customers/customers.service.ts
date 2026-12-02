import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCustomerDto, UpdateCustomerDto } from './dto/customer.dto';

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(search?: string, limit = 50) {
    const where: Prisma.CustomerWhereInput = search
      ? {
          OR: [
            { name: { contains: search.trim(), mode: 'insensitive' } },
            { rif: { contains: search.trim(), mode: 'insensitive' } },
            { phone: { contains: search.trim(), mode: 'insensitive' } },
          ],
        }
      : {};

    return this.prisma.customer.findMany({
      where,
      take: limit,
      orderBy: { name: 'asc' },
    });
  }

  async findById(id: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException('Cliente no encontrado');
    return customer;
  }

  async create(dto: CreateCustomerDto) {
    const rif = dto.rif.trim().toUpperCase();
    const existing = await this.prisma.customer.findUnique({ where: { rif } });
    if (existing) {
      throw new ConflictException(`Ya existe un cliente registrado con el RIF ${rif}`);
    }

    return this.prisma.customer.create({
      data: {
        name: dto.name.trim(),
        rif,
        phone: dto.phone?.trim() || null,
        address: dto.address?.trim() || null,
        isSpecialTaxpayer: dto.isSpecialTaxpayer ?? false,
        email: dto.email?.trim() || null,
      },
    });
  }

  async update(id: string, dto: UpdateCustomerDto) {
    await this.findById(id);
    return this.prisma.customer.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        phone: dto.phone !== undefined ? dto.phone.trim() || null : undefined,
        address: dto.address !== undefined ? dto.address.trim() || null : undefined,
        isSpecialTaxpayer: dto.isSpecialTaxpayer,
        email: dto.email !== undefined ? dto.email.trim() || null : undefined,
      },
    });
  }
}
